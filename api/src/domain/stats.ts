import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { consents, planExercises, planWorkouts, plans, profiles, sessions } from '../db/schema.js';
import { localDate, addDays, weekday } from '../lib/time.js';
import { LEVEL_LABEL, levelProgress, streak, type Level } from './rules.js';

type Profile = typeof profiles.$inferSelect;

export async function trainedDates(p: Profile, sinceDays = 400) {
  const since = new Date(Date.now() - sinceDays * 86400_000);
  const rows = await db.select({ startedAt: sessions.startedAt }).from(sessions)
    .where(and(eq(sessions.profileId, p.id), eq(sessions.status, 'done'), gte(sessions.startedAt, since)));
  return new Set(rows.map((r) => localDate(r.startedAt, p.tz)));
}

export async function streakFor(p: Profile) {
  return streak(await trainedDates(p), p.trainingWeekdays, localDate(new Date(), p.tz));
}

// Treinos feitos no nível atual e aderência (feitos / planejados) desde que entrou no nível.
export async function levelInfo(p: Profile) {
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(sessions)
    .where(and(eq(sessions.profileId, p.id), eq(sessions.status, 'done'), gte(sessions.startedAt, p.levelSince)));
  const days = Math.max(1, Math.ceil((Date.now() - p.levelSince.getTime()) / 86400_000));
  const planned = Math.max(1, Math.round((days / 7) * p.daysPerWeek));
  const adherence = Math.min(1, n / planned);
  const lp = levelProgress(p.level as Level, n, adherence);
  return { name: LEVEL_LABEL[p.level as Level] ?? 'Iniciante', key: p.level, progress: lp.progress, workouts_to_next: lp.workoutsToNext, can_promote: lp.canPromote, workouts_in_level: n, adherence: +adherence.toFixed(2) };
}

export async function healthConsentGranted(profileId: string) {
  const [last] = await db.select({ granted: consents.granted }).from(consents)
    .where(and(eq(consents.profileId, profileId), eq(consents.kind, 'health_data')))
    .orderBy(desc(consents.createdAt)).limit(1);
  return !!last?.granted;
}

export async function activePlan(profileId: string) {
  const [plan] = await db.select().from(plans).where(and(eq(plans.profileId, profileId), eq(plans.status, 'active'))).orderBy(desc(plans.createdAt)).limit(1);
  return plan ?? null;
}

export async function planWithWorkouts(planId: string) {
  const ws = await db.select().from(planWorkouts).where(eq(planWorkouts.planId, planId)).orderBy(planWorkouts.position);
  const items = ws.length ? await db.select().from(planExercises).where(inArray(planExercises.planWorkoutId, ws.map((w) => w.id))).orderBy(planExercises.position) : [];
  return ws.map((w) => ({ ...w, exercises: items.filter((i) => i.planWorkoutId === w.id) }));
}

// Semana (segunda a domingo) com status de cada dia.
export function weekStrip(today: string, trained: Set<string>, plannedWeekdays: number[]) {
  const wd = weekday(today);
  const monday = addDays(today, wd === 0 ? -6 : 1 - wd);
  return Array.from({ length: 7 }, (_, i) => {
    const d = addDays(monday, i);
    const status = trained.has(d) ? 'done' : d === today ? 'today' : plannedWeekdays.includes(weekday(d)) ? (d < today ? 'missed' : 'planned') : 'rest';
    return { date: d, weekday: weekday(d), status };
  });
}
