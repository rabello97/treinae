import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/client.js';
import { exercises, exerciseMedia, jobs, planExercises, planWorkouts, plans, sessionSets, sessions } from '../db/schema.js';
import { authenticate, profileAccess } from '../plugins/auth.js';
import { activePlan, healthConsentGranted, planWithWorkouts } from '../domain/stats.js';
import { estMinutes, formatTarget, bestSet } from '../domain/rules.js';
import { writeWorkouts, type PlanOutput } from '../domain/planner.js';
import { badRequest, forbidden, notFound, conflict } from '../lib/errors.js';

const uuid = z.string().uuid();

// Melhor série da sessão mais recente de cada exercício.
export async function lastPerformance(profileId: string, exerciseIds: string[]) {
  const out = new Map<string, { kg: number; reps: number; at: Date }>();
  if (!exerciseIds.length) return out;
  const rows = await db.select({ ex: sessionSets.exerciseId, kg: sessionSets.kg, reps: sessionSets.reps, sid: sessions.id, at: sessions.startedAt })
    .from(sessionSets).innerJoin(sessions, eq(sessions.id, sessionSets.sessionId))
    .where(and(eq(sessions.profileId, profileId), inArray(sessionSets.exerciseId, exerciseIds), inArray(sessions.status, ['done', 'incomplete'])))
    .orderBy(desc(sessions.startedAt)).limit(2000);
  const lastSid = new Map<string, string>();
  for (const r of rows) if (!lastSid.has(r.ex)) lastSid.set(r.ex, r.sid);
  for (const [ex, sid] of lastSid) {
    const b = bestSet(rows.filter((r) => r.ex === ex && r.sid === sid));
    const at = rows.find((r) => r.sid === sid)!.at;
    if (b) out.set(ex, { kg: b.kg, reps: b.reps, at });
  }
  return out;
}

const fmtKg = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

export async function planView(profileId: string, planId: string) {
  const [plan] = await db.select().from(plans).where(eq(plans.id, planId));
  const ws = await planWithWorkouts(planId);
  const exIds = [...new Set(ws.flatMap((w) => w.exercises.map((e) => e.exerciseId)))];
  const exRows = exIds.length ? await db.select().from(exercises).where(inArray(exercises.id, exIds)) : [];
  const media = exIds.length ? await db.select().from(exerciseMedia).where(and(inArray(exerciseMedia.exerciseId, exIds), eq(exerciseMedia.kind, 'start'))) : [];
  const byId = new Map(exRows.map((e) => [e.id, e]));
  const last = await lastPerformance(profileId, exIds);
  return {
    id: plan.id, generated_by: plan.generatedBy, llm_model: plan.llmModel, edited_by_user: plan.editedByUser, coach_note: plan.coachNote, created_at: plan.createdAt,
    workouts: ws.map((w) => ({
      id: w.id, code: w.code, name: w.name, focus: w.focus,
      est_minutes: estMinutes(w.exercises.map((e) => ({ sets: e.sets, restSeconds: e.restSeconds, workSeconds: byId.get(e.exerciseId)?.timed ? e.repMax : null }))),
      sets_total: w.exercises.reduce((a, e) => a + e.sets, 0),
      exercises: w.exercises.map((e) => {
        const ex = byId.get(e.exerciseId);
        const l = last.get(e.exerciseId);
        return {
          id: e.id, exercise_id: e.exerciseId, name: ex?.namePt ?? e.exerciseId, muscle: ex?.muscle, equipment_kind: ex?.equipmentKind, timed: !!ex?.timed,
          sets: e.sets, rep_min: e.repMin, rep_max: e.repMax, target_kg: e.targetKg, rest_seconds: e.restSeconds,
          superset_next: e.supersetNext, role: e.role,
          target: formatTarget(e.sets, e.repMin, e.repMax, ex?.timed),
          thumb_url: media.find((m) => m.exerciseId === e.exerciseId)?.url ?? null,
          last: l ? (ex?.timed ? `${l.reps} s` : l.kg > 0 ? `${fmtKg(l.kg)} kg × ${l.reps}` : `${l.reps} reps`) : null,
          last_kg: l?.kg ?? null, last_reps: l?.reps ?? null,
        };
      }),
    })),
  };
}

async function workoutAccess(req: FastifyRequest, planWorkoutId: string) {
  const [row] = await db.select({ pw: planWorkouts, plan: plans }).from(planWorkouts).innerJoin(plans, eq(plans.id, planWorkouts.planId)).where(eq(planWorkouts.id, planWorkoutId));
  if (!row) throw notFound('plan_workout_not_found');
  const access = await profileAccess(req, row.plan.profileId);
  return { ...row, access };
}

export async function jobView(j: typeof jobs.$inferSelect) {
  return { id: j.id, kind: j.kind, status: j.status, step: j.step, plan_id: (j.result as any)?.plan_id ?? null, export_id: (j.payload as any)?.export_id ?? null, error: j.status === 'failed' ? j.error : null };
}

export async function planRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  r.addHook('preHandler', authenticate);

  r.post('/profiles/:id/plans/generate', {
    config: { rateLimit: { max: 10, timeWindow: '1 hour' } },
    schema: { tags: ['plano'], params: z.object({ id: uuid }), querystring: z.object({ fallback: z.enum(['template']).optional(), force: z.coerce.boolean().optional() }) },
  }, async (req, reply) => {
    const a = await profileAccess(req, req.params.id);
    if (!(await healthConsentGranted(a.profile.id))) throw forbidden('consent_required', 'É preciso aceitar o uso dos dados de saúde');
    if (!a.profile.goal || !a.profile.experience) throw badRequest('anamnesis_required', 'Complete a anamnese antes de gerar o plano');
    const current = await activePlan(a.profile.id);
    // plano editado à mão: só sobrescreve se o app confirmar (force=true)
    if (current?.editedByUser && !req.query.force) throw conflict('plan_edited', 'Seu plano tem edições. Confirme para gerar um novo.');
    const [job] = await db.insert(jobs).values({ accountId: req.auth.accountId, profileId: a.profile.id, kind: 'plan_generate', payload: { fallback: req.query.fallback === 'template' } }).returning();
    return reply.status(202).send({ job_id: job.id });
  });

  r.get('/jobs/:id', { schema: { tags: ['plano'], params: z.object({ id: uuid }) } }, async (req) => {
    const [j] = await db.select().from(jobs).where(and(eq(jobs.id, req.params.id), eq(jobs.accountId, req.auth.accountId)));
    if (!j) throw notFound('job_not_found');
    if (j.profileId) await profileAccess(req, j.profileId);
    return jobView(j);
  });

  // SSE: manda o status a cada mudança até terminar
  r.get('/jobs/:id/events', { schema: { tags: ['plano'], params: z.object({ id: uuid }) } }, async (req, reply) => {
    const [first] = await db.select().from(jobs).where(and(eq(jobs.id, req.params.id), eq(jobs.accountId, req.auth.accountId)));
    if (!first) throw notFound('job_not_found');
    reply.hijack();
    reply.raw.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'Access-Control-Allow-Origin': req.headers.origin ?? '*' });
    let last = '';
    for (let i = 0; i < 180; i++) {
      const [j] = await db.select().from(jobs).where(eq(jobs.id, req.params.id));
      const v = JSON.stringify(await jobView(j));
      if (v !== last) { reply.raw.write(`data: ${v}\n\n`); last = v; }
      if (j.status === 'done' || j.status === 'failed') break;
      await new Promise((res) => setTimeout(res, 500));
    }
    reply.raw.end();
  });

  r.get('/profiles/:id/plans/current', { schema: { tags: ['plano'], params: z.object({ id: uuid }) } }, async (req) => {
    const a = await profileAccess(req, req.params.id);
    const plan = await activePlan(a.profile.id);
    if (!plan) throw notFound('no_plan', 'Ainda não há plano para este perfil');
    return { ...(await planView(a.profile.id, plan.id)), days_per_week: a.profile.daysPerWeek, minutes_per_session: a.profile.minutesPerSession, training_weekdays: a.profile.trainingWeekdays, place: a.profile.place };
  });

  // Volta à versão gerada originalmente (antes das edições manuais).
  r.post('/plans/:id/restore', { schema: { tags: ['plano'], params: z.object({ id: uuid }) } }, async (req) => {
    const [plan] = await db.select().from(plans).where(eq(plans.id, req.params.id));
    if (!plan) throw notFound('plan_not_found');
    const a = await profileAccess(req, plan.profileId);
    const snapshot = plan.originalSnapshot as PlanOutput;
    const prevLoads = new Map<string, number | null>();
    for (const w of await planWithWorkouts(plan.id)) for (const e of w.exercises) prevLoads.set(e.exerciseId, e.targetKg);
    await db.transaction(async (tx) => {
      await tx.delete(planWorkouts).where(eq(planWorkouts.planId, plan.id));
      await writeWorkouts(tx, plan.id, snapshot, prevLoads);
      await tx.update(plans).set({ editedByUser: false, updatedAt: new Date() }).where(eq(plans.id, plan.id));
    });
    return planView(a.profile.id, plan.id);
  });

  r.get('/plan-workouts/:id', { schema: { tags: ['plano'], params: z.object({ id: uuid }) } }, async (req) => {
    const { plan, access } = await workoutAccess(req, req.params.id);
    const v = await planView(access.profile.id, plan.id);
    const w = v.workouts.find((x) => x.id === req.params.id)!;
    return { ...w, plan_id: plan.id };
  });

  // Substitui a lista inteira (simples e atômico).
  r.put('/plan-workouts/:id/exercises', {
    schema: {
      tags: ['plano'], params: z.object({ id: uuid }),
      body: z.object({ exercises: z.array(z.object({
        exercise_id: z.string().max(120), sets: z.number().int().min(1).max(10), rep_min: z.number().int().min(1).max(7200),
        rep_max: z.number().int().min(1).max(7200), rest_seconds: z.number().int().min(15).max(600), target_kg: z.number().min(0).max(1000).nullable().optional(),
        superset_next: z.boolean().optional(), role: z.enum(['main', 'warmup', 'cooldown', 'cardio']).optional(),
      })).min(1).max(20) }),
    },
  }, async (req) => {
    const { pw, plan, access } = await workoutAccess(req, req.params.id);
    const items = req.body.exercises;
    const found = await db.select({ id: exercises.id }).from(exercises).where(inArray(exercises.id, items.map((i) => i.exercise_id)));
    const missing = items.filter((i) => !found.some((f) => f.id === i.exercise_id));
    if (missing.length) throw badRequest('exercise_not_found', 'Exercício inexistente', { ids: missing.map((m) => m.exercise_id) });
    const prev = await db.select().from(planExercises).where(eq(planExercises.planWorkoutId, pw.id));
    await db.transaction(async (tx) => {
      await tx.delete(planExercises).where(eq(planExercises.planWorkoutId, pw.id));
      await tx.insert(planExercises).values(items.map((e, i) => ({
        planWorkoutId: pw.id, exerciseId: e.exercise_id, position: i, sets: e.sets, repMin: Math.min(e.rep_min, e.rep_max), repMax: Math.max(e.rep_min, e.rep_max),
        restSeconds: e.rest_seconds, targetKg: e.target_kg !== undefined ? e.target_kg : prev.find((p) => p.exerciseId === e.exercise_id)?.targetKg ?? null,
        // o último da lista não tem "próximo" para juntar
        supersetNext: !!e.superset_next && i < items.length - 1, role: e.role ?? prev.find((p) => p.exerciseId === e.exercise_id)?.role ?? 'main',
      })));
      await tx.update(plans).set({ editedByUser: true, updatedAt: new Date() }).where(eq(plans.id, plan.id));
    });
    const v = await planView(access.profile.id, plan.id);
    return { ...v.workouts.find((x) => x.id === pw.id)!, plan_id: plan.id };
  });
}
