import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { and, asc, desc, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { coachNotes, exercises, nutritionEntries, nutritionGoals, personalRecords, sessionSets, sessions, painReports } from '../db/schema.js';
import { authenticate, profileAccess, type ProfileRow } from '../plugins/auth.js';
import { activePlan, levelInfo, planWithWorkouts, trainedDates, weekStrip } from '../domain/stats.js';
import { muscleMap, estMinutes } from '../domain/rules.js';
import { habitInfo } from '../domain/habits.js';
import { addDays, localDate, weekStart, weekday } from '../lib/time.js';
import { ai } from '../ai/index.js';
import { planView } from './plans.js';

const uuid = z.string().uuid();
const WD = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

// Próximo treino da rotação A→B→C→D depois do último feito.
// Próximo treino = o que está há mais tempo sem ser feito (nunca feito vem primeiro, na ordem do plano).
// Se hoje era C e a pessoa fez B, o C continua sendo o próximo: a rotação se reorganiza sozinha
// e nenhum grupo muscular fica para trás.
export async function workoutQueue(p: ProfileRow, codes: string[]) {
  if (!codes.length) return [];
  const rows = await db.select({ code: sessions.workoutCode, at: sql<Date>`max(${sessions.startedAt})` }).from(sessions)
    .where(and(eq(sessions.profileId, p.id), inArray(sessions.status, ['done', 'incomplete']), sql`${sessions.workoutCode} is not null`))
    .groupBy(sessions.workoutCode);
  const last = new Map(rows.filter((r) => codes.includes(r.code!)).map((r) => [r.code!, new Date(r.at).getTime()]));
  const recent = [...last].sort((a, b) => b[1] - a[1])[0]?.[0];
  const start = recent ? codes.indexOf(recent) : -1;
  // nunca feitos, na ordem do plano a partir do último feito; depois os feitos, do mais antigo ao mais recente
  const never = Array.from({ length: codes.length }, (_, k) => codes[(start + 1 + k) % codes.length]).filter((c) => !last.has(c));
  const done = codes.filter((c) => last.has(c)).sort((a, b) => last.get(a)! - last.get(b)!);
  return [...never, ...done];
}
export async function nextWorkoutCode(p: ProfileRow, codes: string[]) {
  return (await workoutQueue(p, codes))[0] ?? null;
}

// Nota do personal: gerada uma vez por dia e guardada. Sem IA, usa regras.
async function dailyNote(p: ProfileRow, today: string, ctx: { workoutName: string | null; lastIncrease: string | null; painRecent: boolean }) {
  const [cached] = await db.select().from(coachNotes).where(and(eq(coachNotes.profileId, p.id), eq(coachNotes.kind, 'daily'), eq(coachNotes.forDate, today)));
  if (cached) return cached.text;
  let text: string | null = null;
  if (ctx.painRecent) text = 'Você relatou dor mais de uma vez na mesma região. Vale procurar um fisioterapeuta antes de forçar.';
  if (!text) {
    try {
      text = await ai().note(`Escreva uma nota curta (até 160 caracteres) motivando o treino de hoje: ${ctx.workoutName ?? 'descanso'}. ${ctx.lastIncrease ? `Carga subiu em: ${ctx.lastIncrease}.` : ''}`);
    } catch { text = null; }
  }
  if (!text) {
    text = ctx.workoutName
      ? `Hoje o foco é ${ctx.workoutName.toLowerCase()}.${ctx.lastIncrease ? ` Subi a carga em ${ctx.lastIncrease} porque você fechou as repetições.` : ' Capriche na execução antes de pensar em carga.'}`
      : 'Hoje é dia de descanso. Dormir bem e comer proteína também fazem parte do treino.';
  }
  await db.insert(coachNotes).values({ profileId: p.id, kind: 'daily', forDate: today, text }).onConflictDoNothing();
  return text;
}

async function nutritionTotals(profileId: string, date: string) {
  const [t] = await db.select({ kcal: sql<number>`coalesce(sum(${nutritionEntries.kcal}),0)` }).from(nutritionEntries)
    .where(and(eq(nutritionEntries.profileId, profileId), eq(nutritionEntries.date, date), sql`${nutritionEntries.deletedAt} is null`));
  const [g] = await db.select().from(nutritionGoals).where(eq(nutritionGoals.profileId, profileId));
  return { kcal: Math.round(t.kcal), goal: g?.kcal ?? null };
}

export async function progressRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  r.addHook('preHandler', authenticate);

  // Agregador da aba Hoje: um endpoint só para abrir rápido.
  r.get('/profiles/:id/today', { schema: { tags: ['hoje'], params: z.object({ id: uuid }) } }, async (req) => {
    const { profile: p } = await profileAccess(req, req.params.id);
    const today = localDate(new Date(), p.tz);
    const plan = await activePlan(p.id);
    const trained = await trainedDates(p);
    const [open] = await db.select().from(sessions).where(and(eq(sessions.profileId, p.id), eq(sessions.status, 'open'))).orderBy(desc(sessions.startedAt)).limit(1);
    let todayWorkout = null, next = null, lastIncrease: string | null = null;
    if (plan) {
      const view = await planView(p.id, plan.id);
      const codes = view.workouts.map((w) => w.code);
      const queue = await workoutQueue(p, codes);
      const code = queue[0];
      const isTrainingDay = p.trainingWeekdays.includes(weekday(today)) && !trained.has(today);
      const w = view.workouts.find((x) => x.code === code);
      if (w) {
        const up = w.exercises.find((e) => e.target_kg != null && e.last_kg != null && e.target_kg > e.last_kg);
        lastIncrease = up ? up.name.toLowerCase() : null;
        const summary = { plan_workout_id: w.id, code: w.code, name: w.name, exercises: w.exercises.length, sets: w.sets_total, minutes: w.est_minutes, place: p.place, thumbnails: w.exercises.slice(0, 4).map((e) => e.exercise_id) };
        if (isTrainingDay) todayWorkout = summary;
        // próximo dia planejado depois de hoje
        for (let i = 1; i <= 7; i++) {
          const d = addDays(today, i);
          if (p.trainingWeekdays.includes(weekday(d))) {
            const nextCode = isTrainingDay ? (queue[1] ?? w.code) : w.code;
            next = { date: d, weekday: WD[weekday(d)], code: nextCode, name: view.workouts.find((x) => x.code === nextCode)?.name ?? null };
            break;
          }
        }
        if (!isTrainingDay && !todayWorkout) todayWorkout = null;
      }
    }
    const week = weekStrip(today, trained, p.trainingWeekdays);
    const painRecent = (await db.select({ region: painReports.region, n: sql<number>`count(*)::int` }).from(painReports)
      .where(and(eq(painReports.profileId, p.id), gte(painReports.createdAt, new Date(Date.now() - 30 * 86400_000)))).groupBy(painReports.region)).some((x) => x.n >= 2);
    return {
      date: today,
      greeting_name: p.name,
      has_plan: !!plan,
      has_history: trained.size > 0,
      today_workout: todayWorkout,
      in_progress_session: open ? { session_id: open.id, plan_workout_id: open.planWorkoutId, started_at: open.startedAt, sets_done: open.setsDone } : null,
      coach_note: plan ? await dailyNote(p, today, { workoutName: (todayWorkout as any)?.name ?? null, lastIncrease, painRecent }) : null,
      week: { done: week.filter((d) => d.status === 'done').length, target: p.daysPerWeek, days: week },
      streak_days: (await habitInfo(p)).streak,
      next_workout: next,
      level: await levelInfo(p),
      nutrition: await nutritionTotals(p.id, today),
    };
  });

  r.get('/profiles/:id/progress/summary', { schema: { tags: ['progresso'], params: z.object({ id: uuid }) } }, async (req) => {
    const { profile: p } = await profileAccess(req, req.params.id);
    const today = localDate(new Date(), p.tz);
    const trained = await trainedDates(p);
    const month = today.slice(0, 7);
    // exercícios com histórico, para os chips do gráfico de carga
    const top = await db.select({ ex: sessionSets.exerciseId, name: exercises.namePt, n: sql<number>`count(distinct ${sessions.id})::int` }).from(sessionSets)
      .innerJoin(sessions, eq(sessions.id, sessionSets.sessionId)).innerJoin(exercises, eq(exercises.id, sessionSets.exerciseId))
      .where(and(eq(sessions.profileId, p.id), eq(sessions.status, 'done'), sql`${sessionSets.kg} > 0`))
      .groupBy(sessionSets.exerciseId, exercises.namePt).orderBy(desc(sql`count(distinct ${sessions.id})`)).limit(6);
    return {
      workouts_this_month: [...trained].filter((d) => d.startsWith(month)).length,
      streak_days: (await habitInfo(p)).streak,
      total_workouts: trained.size,
      chart_exercises: top.map((t) => ({ exercise_id: t.ex, name: t.name, sessions: t.n })),
    };
  });

  r.get('/profiles/:id/progress/loads', {
    schema: { tags: ['progresso'], params: z.object({ id: uuid }), querystring: z.object({ exercise_id: z.string().max(120), weeks: z.coerce.number().int().min(1).max(52).default(8) }) },
  }, async (req) => {
    const { profile: p } = await profileAccess(req, req.params.id);
    const today = localDate(new Date(), p.tz);
    const firstWeek = addDays(weekStart(today), -7 * (req.query.weeks - 1));
    const rows = await db.select({ kg: sessionSets.kg, at: sessions.startedAt }).from(sessionSets).innerJoin(sessions, eq(sessions.id, sessionSets.sessionId))
      .where(and(eq(sessions.profileId, p.id), eq(sessionSets.exerciseId, req.query.exercise_id), gte(sessions.startedAt, new Date(firstWeek + 'T00:00:00Z'))));
    const weeks = Array.from({ length: req.query.weeks }, (_, i) => addDays(firstWeek, i * 7));
    let carry: number | null = null;
    const points = weeks.map((w) => {
      const inWeek = rows.filter((r) => weekStart(localDate(r.at, p.tz)) === w);
      const best = inWeek.length ? Math.max(...inWeek.map((r) => r.kg)) : null;
      if (best != null) carry = best;
      return { week_start: w, best_kg: best, filled_kg: best ?? carry };
    });
    return { exercise_id: req.query.exercise_id, points };
  });

  r.get('/profiles/:id/progress/muscles', {
    schema: { tags: ['progresso'], params: z.object({ id: uuid }), querystring: z.object({ week: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }) },
  }, async (req) => {
    const { profile: p } = await profileAccess(req, req.params.id);
    const start = req.query.week ? weekStart(req.query.week) : weekStart(localDate(new Date(), p.tz));
    const rows = await db.select({ muscle: exercises.muscle, secondary: exercises.secondary }).from(sessionSets)
      .innerJoin(sessions, eq(sessions.id, sessionSets.sessionId)).innerJoin(exercises, eq(exercises.id, sessionSets.exerciseId))
      .where(and(eq(sessions.profileId, p.id), gte(sessions.startedAt, new Date(addDays(start, -1) + 'T00:00:00Z')), lt(sessions.startedAt, new Date(addDays(start, 8) + 'T00:00:00Z'))));
    const { map, effectiveSets } = muscleMap(rows);
    return { week_start: start, muscles: map, effective_sets: effectiveSets };
  });

  r.get('/profiles/:id/records', {
    schema: { tags: ['progresso'], params: z.object({ id: uuid }), querystring: z.object({ limit: z.coerce.number().int().min(1).max(100).default(50) }) },
  }, async (req) => {
    const { profile: p } = await profileAccess(req, req.params.id);
    // melhor marca atual por exercício, mais recentes primeiro
    const rows = await db.select({ r: personalRecords, name: exercises.namePt, timed: exercises.timed }).from(personalRecords)
      .innerJoin(exercises, eq(exercises.id, personalRecords.exerciseId)).where(eq(personalRecords.profileId, p.id))
      .orderBy(desc(personalRecords.achievedAt));
    const best = new Map<string, (typeof rows)[number]>();
    for (const row of rows) {
      const cur = best.get(row.r.exerciseId);
      if (!cur || row.r.kg > cur.r.kg || (row.r.kg === cur.r.kg && row.r.reps > cur.r.reps)) best.set(row.r.exerciseId, row);
    }
    const items = [...best.values()].sort((a, b) => b.r.achievedAt.getTime() - a.r.achievedAt.getTime()).slice(0, req.query.limit).map(({ r: x, name, timed }) => ({
      exercise_id: x.exerciseId, name, kg: x.kg, reps: x.reps, est_1rm: x.est1rm, achieved_at: x.achievedAt, session_id: x.sessionId,
      value: timed ? `${x.reps} s` : x.kg > 0 ? `${x.kg.toLocaleString('pt-BR')} kg × ${x.reps}` : `${x.reps} reps`,
      delta_kg: x.previousKg != null ? +(x.kg - x.previousKg).toFixed(1) : null,
    }));
    return { items };
  });
}

