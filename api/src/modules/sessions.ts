import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { and, asc, desc, eq, gte, inArray, lt, ne, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  exercises, painReports, personalRecords, planExercises, planWorkouts, plans, profiles, sessionSets, sessionSwaps, sessions,
} from '../db/schema.js';
import { authenticate, profileAccess } from '../plugins/auth.js';
import { bestSet, est1rm, isBetter, nextTarget, nextLevel, volumeOf, variationMove, type Level, type SessionPerf } from '../domain/rules.js';
import { eligibleExercises } from '../domain/planner.js';
import { estimateEnergy, type EnergyEstimate } from '../domain/energy.js';
import { levelInfo, streakFor } from '../domain/stats.js';
import { addDays, localDate } from '../lib/time.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';

const uuid = z.string().uuid();
const MAX_PAST_MS = 7 * 86400_000;

function checkTime(d: Date, field: string) {
  const now = Date.now();
  if (d.getTime() > now + 5 * 60_000) throw badRequest('time_in_future', `${field} no futuro`);
  if (d.getTime() < now - MAX_PAST_MS) throw badRequest('time_too_old', `${field} com mais de 7 dias`);
}

async function sessionAccess(req: FastifyRequest, sid: string) {
  const [s] = await db.select().from(sessions).where(eq(sessions.id, sid));
  if (!s) throw notFound('session_not_found');
  const access = await profileAccess(req, s.profileId);
  return { s, access };
}

// Cria a sessão com o id gerado no aparelho. Repetir a chamada devolve a mesma sessão.
async function upsertSession(req: FastifyRequest, profileId: string, sid: string, body: { plan_workout_id?: string | null; started_at: string }) {
  const { profile } = await profileAccess(req, profileId);
  const [existing] = await db.select().from(sessions).where(eq(sessions.id, sid));
  if (existing) {
    if (existing.profileId !== profile.id) throw conflict('session_id_taken');
    return { session: existing, created: false };
  }
  const started = new Date(body.started_at);
  checkTime(started, 'started_at');
  let code: string | null = null, wname: string | null = null, pwId: string | null = null;
  if (body.plan_workout_id) {
    const [pw] = await db.select({ pw: planWorkouts, plan: plans }).from(planWorkouts).innerJoin(plans, eq(plans.id, planWorkouts.planId)).where(eq(planWorkouts.id, body.plan_workout_id));
    if (!pw || pw.plan.profileId !== profile.id) throw notFound('plan_workout_not_found');
    code = pw.pw.code; wname = pw.pw.name; pwId = pw.pw.id;
  }
  const planned = pwId ? (await db.select({ n: sql<number>`coalesce(sum(${planExercises.sets}),0)::int` }).from(planExercises).where(eq(planExercises.planWorkoutId, pwId)))[0].n : 0;
  const [s] = await db.insert(sessions).values({
    id: sid, profileId: profile.id, planWorkoutId: pwId, workoutCode: code, workoutName: wname, startedAt: started, lastActivityAt: started, setsPlanned: planned,
  }).onConflictDoNothing().returning();
  if (!s) return { session: (await db.select().from(sessions).where(eq(sessions.id, sid)))[0], created: false };
  return { session: s, created: true };
}

async function recomputeTotals(sid: string) {
  const sets = await db.select({ kg: sessionSets.kg, reps: sessionSets.reps, doneAt: sessionSets.doneAt }).from(sessionSets).where(eq(sessionSets.sessionId, sid));
  const last = sets.reduce<Date | null>((m, x) => (!m || x.doneAt > m ? x.doneAt : m), null);
  await db.update(sessions).set({ volumeKg: volumeOf(sets), setsDone: sets.length, lastActivityAt: last ?? undefined, updatedAt: new Date() }).where(eq(sessions.id, sid));
}

// Gasto calórico médio estimado (só exibição; não entra na meta de calorias)
async function energyFor(list: { id: string; startedAt: Date; finishedAt: Date | null }[], profile: { weightKg: number | null; sex: string | null }) {
  const out = new Map<string, EnergyEstimate | null>();
  if (!list.length) return out;
  const rows = await db.select({ sid: sessionSets.sessionId, exerciseId: sessionSets.exerciseId, kg: sessionSets.kg, reps: sessionSets.reps, doneAt: sessionSets.doneAt, timed: exercises.timed })
    .from(sessionSets).innerJoin(exercises, eq(exercises.id, sessionSets.exerciseId)).where(inArray(sessionSets.sessionId, list.map((x) => x.id)));
  for (const s of list) {
    const sets = rows.filter((r) => r.sid === s.id).map((r) => ({ exerciseId: r.exerciseId, kg: r.kg, reps: r.reps, doneAt: r.doneAt, timed: !!r.timed }));
    out.set(s.id, estimateEnergy({ sets, bodyKg: profile.weightKg, sex: profile.sex, startedAt: s.startedAt, finishedAt: s.finishedAt }));
  }
  return out;
}

type FinishSummary = {
  session_id: string; volume_kg: number; duration_seconds: number; sets_done: number; sets_planned: number;
  records: { exercise_id: string; name: string; kg: number; reps: number; delta_kg: number | null; previous: string | null }[];
  streak_days: number; level_up: { from: string; to: string } | null; energy: EnergyEstimate | null;
  next_targets: { exercise_id: string; name: string; from_kg: number | null; to_kg: number | null; reason: string; to_exercise_id?: string; to_name?: string }[];
};

// Fecha a sessão: volume, recordes, progressão de carga e nível. Idempotente.
export async function finishSession(sid: string, finishedAt: Date, feel?: string | null): Promise<FinishSummary> {
  const [s] = await db.select().from(sessions).where(eq(sessions.id, sid));
  const [profile] = await db.select().from(profiles).where(eq(profiles.id, s.profileId));
  const sets = await db.select().from(sessionSets).where(eq(sessionSets.sessionId, sid)).orderBy(asc(sessionSets.doneAt));
  const exIds = [...new Set(sets.map((x) => x.exerciseId))];
  const exRows = exIds.length ? await db.select().from(exercises).where(inArray(exercises.id, exIds)) : [];
  const exById = new Map(exRows.map((e) => [e.id, e]));
  const planItems = s.planWorkoutId ? await db.select().from(planExercises).where(eq(planExercises.planWorkoutId, s.planWorkoutId)) : [];

  const alreadyDone = s.status === 'done';
  let eligible: Awaited<ReturnType<typeof eligibleExercises>> | undefined;
  const records: FinishSummary['records'] = [];
  const nextTargets: FinishSummary['next_targets'] = [];
  let levelUp: FinishSummary['level_up'] = null;

  if (!alreadyDone) {
    const end = finishedAt.getTime() < s.startedAt.getTime() ? new Date() : finishedAt;
    await db.update(sessions).set({
      status: 'done', finishedAt: end, feel: feel ?? s.feel, volumeKg: volumeOf(sets), setsDone: sets.length,
      durationS: Math.max(0, Math.round((end.getTime() - s.startedAt.getTime()) / 1000)), updatedAt: new Date(),
    }).where(eq(sessions.id, sid));

    for (const exId of exIds) {
      const ex = exById.get(exId)!;
      const mine = sets.filter((x) => x.exerciseId === exId);
      const item = planItems.find((p) => p.exerciseId === exId);
      const best = bestSet(mine, item?.repMin ?? 1);
      if (!best) continue;
      // recorde anterior: tabela de recordes ou, na falta, o melhor de sessões anteriores
      const [prevRec] = await db.select().from(personalRecords).where(and(eq(personalRecords.profileId, profile.id), eq(personalRecords.exerciseId, exId)))
        .orderBy(desc(personalRecords.kg), desc(personalRecords.reps)).limit(1);
      let prev: { kg: number; reps: number } | null = prevRec ? { kg: prevRec.kg, reps: prevRec.reps } : null;
      if (!prev) {
        const older = await db.select({ kg: sessionSets.kg, reps: sessionSets.reps }).from(sessionSets).innerJoin(sessions, eq(sessions.id, sessionSets.sessionId))
          .where(and(eq(sessions.profileId, profile.id), eq(sessionSets.exerciseId, exId), ne(sessions.id, sid)));
        prev = bestSet(older);
      }
      if (isBetter(best, prev)) {
        await db.insert(personalRecords).values({
          profileId: profile.id, exerciseId: exId, kg: best.kg, reps: best.reps, est1rm: est1rm(best.kg, best.reps),
          previousKg: prev?.kg ?? null, previousReps: prev?.reps ?? null, sessionId: sid, achievedAt: end,
        });
        // primeira vez no exercício vira referência, não "recorde novo"
        if (prev) records.push({ exercise_id: exId, name: ex.namePt, kg: best.kg, reps: best.reps, delta_kg: +(best.kg - prev.kg).toFixed(1), previous: prev.kg > 0 ? `${prev.kg} kg × ${prev.reps}` : `${prev.reps} reps` });
      }

      // progressão para o próximo treino
      if (item) {
        const recentSessions = await db.select({ id: sessions.id, feel: sessions.feel }).from(sessions)
          .innerJoin(sessionSets, eq(sessionSets.sessionId, sessions.id))
          .where(and(eq(sessions.profileId, profile.id), eq(sessionSets.exerciseId, exId), eq(sessions.status, 'done')))
          .groupBy(sessions.id, sessions.feel, sessions.startedAt).orderBy(desc(sessions.startedAt)).limit(2);
        const perfs: SessionPerf[] = [];
        for (const rs of recentSessions) {
          const ss = rs.id === sid ? mine : await db.select({ kg: sessionSets.kg, reps: sessionSets.reps }).from(sessionSets).where(and(eq(sessionSets.sessionId, rs.id), eq(sessionSets.exerciseId, exId)));
          perfs.push({ sets: ss, feel: rs.id === sid ? (feel ?? s.feel) : rs.feel });
        }
        // calistenia: sobe ou desce a variação dentro da cadeia
        if (ex.chain && ex.equipmentKind === 'peso_corporal') {
          const move = variationMove(perfs, item.repMin, item.repMax);
          if (move !== 'stay') {
            eligible ??= await eligibleExercises(profile, localDate(new Date(), profile.tz));
            const chain = eligible.filter((e) => e.chain === ex.chain).sort((a, b) => (a.step ?? 0) - (b.step ?? 0));
            const here = ex.step ?? 0;
            const to = move === 'up' ? chain.find((e) => (e.step ?? 0) > here) : [...chain].reverse().find((e) => (e.step ?? 0) < here);
            if (to) {
              await db.update(planExercises).set({ exerciseId: to.id, targetKg: null }).where(eq(planExercises.id, item.id));
              nextTargets.push({ exercise_id: exId, name: ex.namePt, from_kg: null, to_kg: null, reason: move === 'up' ? 'proxima_variacao' : 'variacao_anterior', to_exercise_id: to.id, to_name: to.namePt });
              continue;
            }
          }
          nextTargets.push({ exercise_id: exId, name: ex.namePt, from_kg: null, to_kg: null, reason: 'manter' });
          continue;
        }
        const current = item.targetKg ?? best.kg;
        const nt = nextTarget(current, perfs, item.repMin, item.repMax, ex.equipmentKind);
        if (item.targetKg !== nt.kg || item.targetKg == null) await db.update(planExercises).set({ targetKg: ex.baseKg == null && !best.kg ? null : nt.kg }).where(eq(planExercises.id, item.id));
        nextTargets.push({ exercise_id: exId, name: ex.namePt, from_kg: item.targetKg, to_kg: ex.baseKg == null && !best.kg ? null : nt.kg, reason: nt.reason });
      }
    }

    const lvl = await levelInfo(profile);
    if (lvl.can_promote) {
      const to = nextLevel(profile.level as Level);
      if (to !== profile.level) {
        await db.update(profiles).set({ level: to, levelSince: new Date(), updatedAt: new Date() }).where(eq(profiles.id, profile.id));
        levelUp = { from: profile.level, to };
      }
    }
  } else {
    const recs = await db.select().from(personalRecords).where(and(eq(personalRecords.sessionId, sid), sql`${personalRecords.previousKg} is not null or ${personalRecords.previousReps} is not null`));
    for (const r of recs) records.push({ exercise_id: r.exerciseId, name: exById.get(r.exerciseId)?.namePt ?? r.exerciseId, kg: r.kg, reps: r.reps, delta_kg: r.previousKg != null ? +(r.kg - r.previousKg).toFixed(1) : null, previous: r.previousKg != null ? `${r.previousKg} kg × ${r.previousReps}` : null });
  }

  const [fresh] = await db.select().from(sessions).where(eq(sessions.id, sid));
  const [freshProfile] = await db.select().from(profiles).where(eq(profiles.id, s.profileId));
  return {
    session_id: sid, volume_kg: Math.round(fresh.volumeKg), duration_seconds: fresh.durationS, sets_done: fresh.setsDone, sets_planned: fresh.setsPlanned,
    records, streak_days: await streakFor(freshProfile), level_up: levelUp, next_targets: nextTargets,
    energy: (await energyFor([fresh], freshProfile)).get(sid) ?? null,
  };
}

export async function sessionDetail(sid: string) {
  const [s] = await db.select().from(sessions).where(eq(sessions.id, sid));
  const sets = await db.select().from(sessionSets).where(eq(sessionSets.sessionId, sid)).orderBy(asc(sessionSets.position), asc(sessionSets.setIndex));
  const swaps = await db.select().from(sessionSwaps).where(eq(sessionSwaps.sessionId, sid));
  const recs = await db.select().from(personalRecords).where(eq(personalRecords.sessionId, sid));
  const ids = [...new Set([...sets.map((x) => x.exerciseId), ...swaps.map((x) => x.fromExerciseId)])];
  const exRows = ids.length ? await db.select({ id: exercises.id, name: exercises.namePt, timed: exercises.timed }).from(exercises).where(inArray(exercises.id, ids)) : [];
  const nameOf = (id: string) => exRows.find((e) => e.id === id)?.name ?? id;
  const groups = new Map<string, { position: number; exercise_id: string; name: string; timed: boolean; swapped_from: string | null; record: boolean; sets: { id: string; set_index: number; kg: number; reps: number; done_at: Date }[] }>();
  for (const x of sets) {
    const key = `${x.position}:${x.exerciseId}`;
    if (!groups.has(key)) {
      const sw = swaps.find((w) => w.position === x.position && w.toExerciseId === x.exerciseId);
      groups.set(key, { position: x.position, exercise_id: x.exerciseId, name: nameOf(x.exerciseId), timed: !!exRows.find((e) => e.id === x.exerciseId)?.timed, swapped_from: sw ? nameOf(sw.fromExerciseId) : null, record: recs.some((r) => r.exerciseId === x.exerciseId && r.previousKg != null), sets: [] });
    }
    groups.get(key)!.sets.push({ id: x.id, set_index: x.setIndex, kg: x.kg, reps: x.reps, done_at: x.doneAt });
  }
  return {
    id: s.id, status: s.status, workout_code: s.workoutCode, workout_name: s.workoutName, plan_workout_id: s.planWorkoutId,
    started_at: s.startedAt, finished_at: s.finishedAt, duration_seconds: s.durationS, volume_kg: Math.round(s.volumeKg),
    sets_done: s.setsDone, sets_planned: s.setsPlanned, feel: s.feel, records: recs.filter((r) => r.previousKg != null || r.previousReps != null).length,
    exercises: [...groups.values()].sort((a, b) => a.position - b.position),
    energy: (await energyFor([s], (await db.select().from(profiles).where(eq(profiles.id, s.profileId)))[0])).get(s.id) ?? null,
  };
}

const sessionBody = z.object({ plan_workout_id: uuid.nullable().optional(), started_at: z.string().datetime({ offset: true }) });

export async function sessionRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  r.addHook('preHandler', authenticate);

  // Forma preferida: o aparelho gera o id e faz PUT (funciona offline).
  r.put('/profiles/:id/sessions/:sid', { schema: { tags: ['treino'], params: z.object({ id: uuid, sid: uuid }), body: sessionBody } }, async (req, reply) => {
    const { session, created } = await upsertSession(req, req.params.id, req.params.sid, req.body);
    return reply.status(created ? 201 : 200).send({ session_id: session.id, status: session.status });
  });
  // Compatível com a especificação original: POST com client_id.
  r.post('/profiles/:id/sessions', { schema: { tags: ['treino'], params: z.object({ id: uuid }), body: sessionBody.extend({ client_id: uuid }) } }, async (req, reply) => {
    const { session, created } = await upsertSession(req, req.params.id, req.body.client_id, req.body);
    return reply.status(created ? 201 : 200).send({ session_id: session.id, status: session.status });
  });

  // Série: PUT idempotente pelo id do aparelho. Último valor vence, desempate por done_at.
  r.put('/sessions/:sid/sets/:setId', {
    schema: {
      tags: ['treino'], params: z.object({ sid: uuid, setId: uuid }),
      body: z.object({ exercise_id: z.string().max(120), order: z.number().int().min(0).max(50), set_index: z.number().int().min(0).max(30), kg: z.number().min(0).max(1000), reps: z.number().int().min(0).max(7200), done_at: z.string().datetime({ offset: true }) }),
    },
  }, async (req) => {
    const { s } = await sessionAccess(req, req.params.sid);
    const doneAt = new Date(req.body.done_at);
    checkTime(doneAt, 'done_at');
    const [ex] = await db.select({ id: exercises.id }).from(exercises).where(eq(exercises.id, req.body.exercise_id));
    if (!ex) throw badRequest('exercise_not_found');
    const [existing] = await db.select().from(sessionSets).where(eq(sessionSets.id, req.params.setId));
    if (existing && existing.sessionId !== s.id) throw conflict('set_id_taken');
    if (existing && existing.doneAt > doneAt) return { id: existing.id, applied: false };
    const values = { sessionId: s.id, exerciseId: req.body.exercise_id, position: req.body.order, setIndex: req.body.set_index, kg: req.body.kg, reps: req.body.reps, doneAt, updatedAt: new Date() };
    await db.insert(sessionSets).values({ id: req.params.setId, ...values }).onConflictDoUpdate({ target: sessionSets.id, set: values });
    await recomputeTotals(s.id);
    return { id: req.params.setId, applied: true };
  });

  // Cancelar treino em andamento: apaga a sessão aberta e tudo dela. Sessão já concluída não é apagada aqui.
  r.delete('/sessions/:sid', { schema: { tags: ['treino'], params: z.object({ sid: uuid }) } }, async (req, reply) => {
    const [s] = await db.select().from(sessions).where(eq(sessions.id, req.params.sid));
    if (!s) return reply.status(204).send();
    await sessionAccess(req, s.id);
    if (s.status !== 'open') throw conflict('session_finished');
    await db.delete(sessions).where(eq(sessions.id, s.id));
    return reply.status(204).send();
  });

  r.delete('/sessions/:sid/sets/:setId', { schema: { tags: ['treino'], params: z.object({ sid: uuid, setId: uuid }) } }, async (req, reply) => {
    const { s } = await sessionAccess(req, req.params.sid);
    await db.delete(sessionSets).where(and(eq(sessionSets.id, req.params.setId), eq(sessionSets.sessionId, s.id)));
    await recomputeTotals(s.id);
    return reply.status(204).send();
  });

  r.post('/sessions/:sid/swaps', {
    schema: { tags: ['treino'], params: z.object({ sid: uuid }), body: z.object({ order: z.number().int().min(0).max(50), from_exercise_id: z.string().max(120), to_exercise_id: z.string().max(120) }) },
  }, async (req, reply) => {
    const { s } = await sessionAccess(req, req.params.sid);
    const found = await db.select({ id: exercises.id }).from(exercises).where(inArray(exercises.id, [req.body.from_exercise_id, req.body.to_exercise_id]));
    if (found.length < (req.body.from_exercise_id === req.body.to_exercise_id ? 1 : 2)) throw badRequest('exercise_not_found');
    await db.insert(sessionSwaps).values({ sessionId: s.id, position: req.body.order, fromExerciseId: req.body.from_exercise_id, toExerciseId: req.body.to_exercise_id });
    return reply.status(201).send({ ok: true });
  });

  r.post('/sessions/:sid/pain-reports', {
    schema: {
      tags: ['treino'], params: z.object({ sid: uuid }),
      body: z.object({ exercise_id: z.string().max(120).optional(), region: z.enum(['ombro', 'cotovelo', 'punho', 'lombar', 'joelho', 'quadril', 'outro']), intensity: z.enum(['leve', 'moderada', 'forte']), action: z.enum(['swap', 'reduce', 'drop_set', 'skip']) }),
    },
  }, async (req, reply) => {
    const { s, access } = await sessionAccess(req, req.params.sid);
    const p = access.profile;
    const b = req.body;
    await db.insert(painReports).values({ profileId: p.id, sessionId: s.id, exerciseId: b.exercise_id, region: b.region, intensity: b.intensity, action: b.intensity === 'forte' ? 'skip' : b.action });
    const today = localDate(new Date(), p.tz);
    let blockedUntil: string | null = null;
    if (b.intensity === 'forte' && b.region !== 'outro') {
      // região bloqueada por 14 dias no gerador e nos substitutos
      blockedUntil = addDays(today, 14);
      const temp = [...p.tempLimitations.filter((t) => t.region !== b.region && t.until >= today), { region: b.region, until: blockedUntil }];
      await db.update(profiles).set({ tempLimitations: temp, updatedAt: new Date() }).where(eq(profiles.id, p.id));
    }
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(painReports)
      .where(and(eq(painReports.profileId, p.id), eq(painReports.region, b.region), gte(painReports.createdAt, new Date(Date.now() - 30 * 86400_000))));
    return reply.status(201).send({
      action: b.intensity === 'forte' ? 'skip' : b.action,
      blocked_until: blockedUntil,
      recommend_professional: n >= 2 || b.intensity === 'forte',
    });
  });

  r.post('/sessions/:sid/finish', {
    schema: { tags: ['treino'], params: z.object({ sid: uuid }), body: z.object({ finished_at: z.string().datetime({ offset: true }), feel: z.enum(['facil', 'ok', 'pesado']).optional() }) },
  }, async (req) => {
    const { s } = await sessionAccess(req, req.params.sid);
    const at = new Date(req.body.finished_at);
    checkTime(at, 'finished_at');
    return finishSession(s.id, at, req.body.feel);
  });

  r.patch('/sessions/:sid', { schema: { tags: ['treino'], params: z.object({ sid: uuid }), body: z.object({ feel: z.enum(['facil', 'ok', 'pesado']) }) } }, async (req) => {
    const { s } = await sessionAccess(req, req.params.sid);
    await db.update(sessions).set({ feel: req.body.feel, updatedAt: new Date() }).where(eq(sessions.id, s.id));
    // "pesado" desfaz uma subida automática feita neste fechamento
    if (req.body.feel === 'pesado' && s.planWorkoutId) {
      const recs = await db.select().from(sessionSets).where(eq(sessionSets.sessionId, s.id));
      const items = await db.select().from(planExercises).where(eq(planExercises.planWorkoutId, s.planWorkoutId));
      for (const it of items) {
        const best = bestSet(recs.filter((x) => x.exerciseId === it.exerciseId));
        if (best && it.targetKg != null && it.targetKg > best.kg) await db.update(planExercises).set({ targetKg: best.kg }).where(eq(planExercises.id, it.id));
      }
    }
    return { id: s.id, feel: req.body.feel };
  });

  r.get('/sessions/:sid', { schema: { tags: ['treino'], params: z.object({ sid: uuid }) } }, async (req) => {
    const { s } = await sessionAccess(req, req.params.sid);
    return sessionDetail(s.id);
  });

  r.get('/profiles/:id/sessions', {
    schema: { tags: ['progresso'], params: z.object({ id: uuid }), querystring: z.object({ limit: z.coerce.number().int().min(1).max(50).default(20), before: z.string().datetime({ offset: true }).optional() }) },
  }, async (req) => {
    const { profile } = await profileAccess(req, req.params.id);
    const where = [eq(sessions.profileId, profile.id), inArray(sessions.status, ['done', 'incomplete'])];
    if (req.query.before) where.push(lt(sessions.startedAt, new Date(req.query.before)));
    const rows = await db.select().from(sessions).where(and(...where)).orderBy(desc(sessions.startedAt)).limit(req.query.limit);
    const recs = rows.length ? await db.select({ sid: personalRecords.sessionId, n: sql<number>`count(*)::int` }).from(personalRecords)
      .where(and(inArray(personalRecords.sessionId, rows.map((x) => x.id)), sql`${personalRecords.previousKg} is not null or ${personalRecords.previousReps} is not null`)).groupBy(personalRecords.sessionId) : [];
    const energy = await energyFor(rows, profile);
    return {
      items: rows.map((x) => ({
        id: x.id, status: x.status, workout_code: x.workoutCode, workout_name: x.workoutName, started_at: x.startedAt, date: localDate(x.startedAt, profile.tz),
        duration_seconds: x.durationS, volume_kg: Math.round(x.volumeKg), sets_done: x.setsDone, sets_planned: x.setsPlanned, feel: x.feel,
        records: recs.find((r) => r.sid === x.id)?.n ?? 0, kcal_estimate: energy.get(x.id)?.kcal ?? null,
      })),
      next_before: rows.length === req.query.limit ? rows.at(-1)!.startedAt : null,
    };
  });

  r.get('/profiles/:id/sessions/calendar', {
    schema: { tags: ['progresso'], params: z.object({ id: uuid }), querystring: z.object({ month: z.string().regex(/^\d{4}-\d{2}$/) }) },
  }, async (req) => {
    const { profile } = await profileAccess(req, req.params.id);
    const [y, m] = req.query.month.split('-').map(Number);
    const from = new Date(Date.UTC(y, m - 1, 1) - 86400_000), to = new Date(Date.UTC(y, m, 1) + 86400_000);
    const rows = await db.select({ id: sessions.id, at: sessions.startedAt, code: sessions.workoutCode }).from(sessions)
      .where(and(eq(sessions.profileId, profile.id), eq(sessions.status, 'done'), gte(sessions.startedAt, from), lt(sessions.startedAt, to))).orderBy(asc(sessions.startedAt));
    const items = rows.map((x) => ({ date: localDate(x.at, profile.tz), plan_code: x.code, session_id: x.id })).filter((x) => x.date.startsWith(req.query.month));
    return { month: req.query.month, items, count: items.length };
  });
}
