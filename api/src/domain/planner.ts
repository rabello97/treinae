import { z } from 'zod';
import { and, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { db, type Tx } from '../db/client.js';
import { exercises, planExercises, planWorkouts, plans, sessionSets, sessions, type profiles } from '../db/schema.js';
import { ai, type PlanInput } from '../ai/index.js';
import { localDate } from '../lib/time.js';
import { availableAt, blockedRegions, estMinutes, startingLoad, bestSet, type ExLike } from './rules.js';

type Profile = typeof profiles.$inferSelect;
type Exercise = typeof exercises.$inferSelect;

export const planOutputSchema = z.object({
  workouts: z.array(z.object({
    code: z.enum(['A', 'B', 'C', 'D']),
    name: z.string().min(2).max(40),
    focus: z.array(z.string()).max(4).default([]),
    exercises: z.array(z.object({
      exercise_id: z.string(),
      sets: z.number().int().min(1).max(6),
      rep_min: z.number().int().min(1).max(60),
      rep_max: z.number().int().min(1).max(60),
      rest_seconds: z.number().int().min(30).max(240),
      role: z.enum(['main', 'warmup', 'cooldown', 'cardio']).optional(),
    })).min(2).max(10),
  })).min(1).max(4),
  coach_note: z.string().max(400).optional(),
});
export type PlanOutput = z.infer<typeof planOutputSchema>;

export const workoutsFor = (days: number) => Math.min(4, Math.max(2, days));

// Exercícios que o perfil pode fazer, disponíveis no local e sem forçar limitação: os curados
// (passo a passo, carga de referência) e os de força do catálogo ampliado com padrão conhecido e imagem.
// Os curados têm preferência no template; os extras dão variedade (principalmente em casa).
const hasMedia = sql`exists (select 1 from exercise_media m where m.exercise_id = ${exercises.id})`;
export async function eligibleExercises(p: Profile, today: string) {
  const all = await db.select().from(exercises).where(or(
    eq(exercises.curated, true),
    and(eq(exercises.category, 'forca'), sql`${exercises.pattern} <> 'outro'`, hasMedia),
  ));
  const blocked = blockedRegions(p.limitations, p.tempLimitations, today);
  const place = p.place === 'casa' ? 'casa' : p.place === 'calistenia' ? 'calistenia' : 'academia';
  return all.filter((e) => availableAt(e as ExLike, place, p.homeEquipment) && !e.stresses.some((s) => blocked.has(s)));
}

// ---------------- Aquecimento e alongamento ----------------
// Cada treino começa com um movimento de mobilidade/aquecimento e termina com um alongamento
// dos músculos trabalhados. Por tempo (30 s), 1 série, sem carga.
const WARMUP_RX = /din[aâ]mic|c[ií]rculos|balan[cç]o|lagarta|melhor alongamento do mundo|rota[cç][aã]o de tronco|gato|perdigueiro|escalador|polichinelo|corrida estacion|caminhada do urso|anjo de neve/i;
export async function warmCoolPool(p: Profile) {
  const place = p.place === 'casa' ? 'casa' : p.place === 'calistenia' ? 'calistenia' : 'academia';
  const rows = await db.select().from(exercises).where(and(inArray(exercises.category, ['alongamento', 'mobilidade', 'cardio', 'forca']), hasMedia));
  const ok = (e: Exercise) => availableAt(e as ExLike, place === 'calistenia' ? 'casa' : place, p.homeEquipment) && e.equipmentKind === 'peso_corporal';
  return {
    warm: rows.filter((e) => ok(e) && WARMUP_RX.test(e.namePt) && e.requiresHome.length === 0),
    cool: rows.filter((e) => ok(e) && e.category === 'alongamento' && !WARMUP_RX.test(e.namePt) && e.requiresHome.length === 0),
  };
}

// ---------------- Aeróbico ----------------
// Objetivo emagrecimento: aeróbico contínuo no fim de cada treino (antes do alongamento).
// Condicionamento: um bloco mais curto. Na academia alterna esteira, bike, elíptico e escada;
// em casa (ou calistenia), caminhada rápida e corrida leve conforme o nível.
const GYM_CARDIO = ['wg-treadmill-incline-walk', 'fx-bicycling-stationary', 'fx-elliptical-trainer', 'wg-stair-climber', 'fx-jogging-treadmill'];
const HOME_CARDIO = { iniciante: ['wg-walking'], intermediario: ['wg-walking', 'wg-running'], avancado: ['wg-running', 'wg-walking'] } as Record<string, string[]>;
export function cardioMinutes(goal: string | null, minutesPerSession: number) {
  if (goal === 'emagrecimento') return Math.max(10, Math.min(25, Math.round((minutesPerSession * 0.3) / 5) * 5));
  if (goal === 'condicionamento') return Math.max(10, Math.min(15, Math.round((minutesPerSession * 0.2) / 5) * 5));
  return 0;
}
export function addCardio(out: PlanOutput, p: Pick<Profile, 'goal' | 'place' | 'level' | 'minutesPerSession'>, available: Set<string>): PlanOutput {
  const mins = cardioMinutes(p.goal, p.minutesPerSession);
  if (!mins) return out;
  const list = (p.place === 'academia' ? GYM_CARDIO : HOME_CARDIO[p.level] ?? HOME_CARDIO.iniciante).filter((id) => available.has(id));
  if (!list.length) return out;
  return {
    ...out,
    workouts: out.workouts.map((w, i) => {
      // o aeróbico ocupa parte do tempo: tira exercícios de força do fim até caber (mínimo 2)
      const main = [...w.exercises.filter((e) => (e.role ?? 'main') === 'main')];
      while (main.length > 2 && estMinutes(main.map((e) => ({ sets: e.sets, restSeconds: e.rest_seconds }))) + mins > p.minutesPerSession * 1.1) main.pop();
      const keep = new Set(main);
      const rest = w.exercises.filter((e) => (e.role ?? 'main') !== 'main' || keep.has(e));
      const cool = rest.findIndex((e) => e.role === 'cooldown');
      const cardio = { exercise_id: list[i % list.length], sets: 1, rep_min: mins * 60, rep_max: mins * 60, rest_seconds: 30, role: 'cardio' as const };
      const exercises = cool >= 0 ? [...rest.slice(0, cool), cardio, ...rest.slice(cool)] : [...rest, cardio];
      return { ...w, exercises };
    }),
  };
}

export function addWarmupCooldown(out: PlanOutput, pool: { warm: Exercise[]; cool: Exercise[] }, muscleOf: Map<string, string>): PlanOutput {
  if (!pool.warm.length && !pool.cool.length) return out;
  const usedW = new Set<string>(), usedC = new Set<string>();
  const pick = (list: Exercise[], used: Set<string>, muscles: string[]) =>
    list.find((e) => !used.has(e.id) && muscles.includes(e.muscle)) ?? list.find((e) => !used.has(e.id)) ?? list[0];
  return {
    ...out,
    workouts: out.workouts.map((w) => {
      const main = w.exercises.filter((e) => (e.role ?? 'main') === 'main');
      const muscles = [...new Set(main.map((e) => muscleOf.get(e.exercise_id)).filter((m): m is string => !!m))];
      const warm = pick(pool.warm, usedW, muscles), cool = pick(pool.cool, usedC, muscles);
      if (warm) usedW.add(warm.id);
      if (cool) usedC.add(cool.id);
      const timed = (id: string, role: 'warmup' | 'cooldown') => ({ exercise_id: id, sets: 1, rep_min: 30, rep_max: 30, rest_seconds: 30, role });
      return { ...w, exercises: [...(warm ? [timed(warm.id, 'warmup')] : []), ...main, ...(cool ? [timed(cool.id, 'cooldown')] : [])] };
    }),
  };
}

// ---------------- Template (sem IA) ----------------

type Slot = { muscle: string; patterns?: string[] };
const SPLITS: Record<number, { code: string; name: string; focus: string[]; slots: Slot[] }[]> = {
  2: [
    { code: 'A', name: 'Corpo inteiro A', focus: ['pernas', 'peito', 'costas'], slots: [
      { muscle: 'Pernas', patterns: ['agachar'] }, { muscle: 'Peito', patterns: ['empurrar_horizontal'] }, { muscle: 'Costas', patterns: ['puxar_vertical'] },
      { muscle: 'Ombros', patterns: ['empurrar_vertical'] }, { muscle: 'Bíceps' }, { muscle: 'Core' }] },
    { code: 'B', name: 'Corpo inteiro B', focus: ['posterior', 'costas', 'peito'], slots: [
      { muscle: 'Posterior', patterns: ['dobradica'] }, { muscle: 'Costas', patterns: ['puxar_horizontal'] }, { muscle: 'Peito', patterns: ['empurrar_inclinado', 'empurrar_horizontal'] },
      { muscle: 'Pernas', patterns: ['afundo', 'extensao_joelho'] }, { muscle: 'Tríceps' }, { muscle: 'Core' }] },
  ],
  3: [
    { code: 'A', name: 'Empurrar', focus: ['peito', 'ombros', 'triceps'], slots: [
      { muscle: 'Peito', patterns: ['empurrar_horizontal'] }, { muscle: 'Peito', patterns: ['empurrar_inclinado'] }, { muscle: 'Ombros', patterns: ['empurrar_vertical'] },
      { muscle: 'Ombros', patterns: ['elevacao_lateral'] }, { muscle: 'Tríceps' }, { muscle: 'Tríceps' }] },
    { code: 'B', name: 'Puxar', focus: ['costas', 'biceps'], slots: [
      { muscle: 'Costas', patterns: ['puxar_vertical'] }, { muscle: 'Costas', patterns: ['puxar_horizontal'] }, { muscle: 'Costas', patterns: ['puxar_horizontal'] },
      { muscle: 'Bíceps' }, { muscle: 'Bíceps' }, { muscle: 'Core' }] },
    { code: 'C', name: 'Pernas e Glúteos', focus: ['pernas', 'gluteos'], slots: [
      { muscle: 'Pernas', patterns: ['agachar'] }, { muscle: 'Pernas', patterns: ['agachar', 'afundo'] }, { muscle: 'Posterior', patterns: ['dobradica'] },
      { muscle: 'Glúteos', patterns: ['ponte'] }, { muscle: 'Pernas', patterns: ['extensao_joelho', 'afundo'] }, { muscle: 'Core' }] },
  ],
  4: [
    { code: 'A', name: 'Peito e Tríceps', focus: ['peito', 'triceps'], slots: [
      { muscle: 'Peito', patterns: ['empurrar_horizontal'] }, { muscle: 'Peito', patterns: ['empurrar_inclinado'] }, { muscle: 'Peito', patterns: ['aducao_horizontal'] },
      { muscle: 'Tríceps' }, { muscle: 'Tríceps' }, { muscle: 'Peito' }] },
    { code: 'B', name: 'Costas e Bíceps', focus: ['costas', 'biceps'], slots: [
      { muscle: 'Costas', patterns: ['puxar_vertical'] }, { muscle: 'Costas', patterns: ['puxar_horizontal'] }, { muscle: 'Costas', patterns: ['puxar_horizontal'] },
      { muscle: 'Bíceps' }, { muscle: 'Bíceps' }] },
    { code: 'C', name: 'Pernas e Glúteos', focus: ['pernas', 'gluteos'], slots: [
      { muscle: 'Pernas', patterns: ['agachar'] }, { muscle: 'Pernas', patterns: ['agachar'] }, { muscle: 'Posterior', patterns: ['dobradica'] },
      { muscle: 'Glúteos', patterns: ['ponte'] }, { muscle: 'Pernas', patterns: ['extensao_joelho'] }, { muscle: 'Pernas', patterns: ['afundo'] }, { muscle: 'Core' }] },
    { code: 'D', name: 'Ombros e Core', focus: ['ombros', 'core'], slots: [
      { muscle: 'Ombros', patterns: ['empurrar_vertical'] }, { muscle: 'Ombros', patterns: ['elevacao_lateral'] }, { muscle: 'Core', patterns: ['estabilizacao'] },
      { muscle: 'Core', patterns: ['flexao_tronco'] }] },
  ],
};

function scheme(goal: string | null, level: string, compound: boolean, conservative: boolean) {
  let sets = level === 'iniciante' ? 3 : compound ? 4 : 3;
  let [rmin, rmax, rest] = goal === 'forca' ? (compound ? [5, 6, 150] : [8, 10, 90])
    : goal === 'emagrecimento' || goal === 'condicionamento' ? [12, 15, compound ? 75 : 45]
    : compound ? [8, 10, 120] : [10, 12, 75];
  if (conservative) { sets = Math.min(sets, 3); rmin = Math.max(rmin, 10); rmax = Math.max(rmax, 12); }
  return { sets, rmin, rmax, rest };
}

const COMPOUND = new Set(['empurrar_horizontal', 'empurrar_inclinado', 'empurrar_vertical', 'puxar_vertical', 'puxar_horizontal', 'agachar', 'dobradica', 'ponte', 'afundo']);

// ---------------- Calistenia ----------------
// Cada vaga aceita alternativas (ex.: barra fixa; se não tiver barra, remada invertida).
type CalSlot = ({ chain: string } | { id: string } | { muscle: string })[];
const CAL_SPLITS: Record<number, { code: string; name: string; focus: string[]; slots: CalSlot[] }[]> = {
  2: [
    { code: 'A', name: 'Corpo inteiro A', focus: ['peito', 'costas', 'pernas'], slots: [[{ chain: 'flexao' }], [{ chain: 'barra' }, { chain: 'remada' }], [{ chain: 'pernas' }], [{ chain: 'ponte' }], [{ chain: 'core' }]] },
    { code: 'B', name: 'Corpo inteiro B', focus: ['triceps', 'costas', 'pernas'], slots: [[{ chain: 'mergulho' }], [{ chain: 'remada' }, { chain: 'barra' }], [{ chain: 'pernas' }], [{ chain: 'parada' }, { chain: 'flexao' }], [{ id: 'dead-bug' }, { muscle: 'Core' }]] },
  ],
  3: [
    { code: 'A', name: 'Empurrar', focus: ['peito', 'ombros', 'triceps'], slots: [[{ chain: 'flexao' }], [{ chain: 'mergulho' }], [{ chain: 'parada' }], [{ chain: 'flexao' }], [{ chain: 'core' }]] },
    { code: 'B', name: 'Puxar', focus: ['costas', 'biceps', 'core'], slots: [[{ chain: 'barra' }, { chain: 'remada' }], [{ chain: 'remada' }], [{ chain: 'barra' }], [{ chain: 'core' }], [{ id: 'superman' }]] },
    { code: 'C', name: 'Pernas e Core', focus: ['pernas', 'gluteos', 'core'], slots: [[{ chain: 'pernas' }], [{ chain: 'pernas' }], [{ chain: 'ponte' }], [{ id: 'agachamento-salto' }], [{ id: 'escalador' }, { muscle: 'Core' }]] },
  ],
  4: [
    { code: 'A', name: 'Empurrar', focus: ['peito', 'triceps'], slots: [[{ chain: 'flexao' }], [{ chain: 'mergulho' }], [{ chain: 'flexao' }], [{ chain: 'mergulho' }]] },
    { code: 'B', name: 'Puxar', focus: ['costas', 'biceps'], slots: [[{ chain: 'barra' }, { chain: 'remada' }], [{ chain: 'remada' }], [{ chain: 'barra' }], [{ id: 'superman' }]] },
    { code: 'C', name: 'Pernas', focus: ['pernas', 'gluteos'], slots: [[{ chain: 'pernas' }], [{ chain: 'pernas' }], [{ chain: 'ponte' }], [{ id: 'agachamento-salto' }], [{ chain: 'ponte' }]] },
    { code: 'D', name: 'Core e Habilidades', focus: ['core', 'ombros'], slots: [[{ chain: 'parada' }], [{ chain: 'core' }], [{ chain: 'core' }], [{ id: 'dead-bug' }], [{ id: 'escalador' }]] },
  ],
};
const TARGET_STEP: Record<string, number> = { iniciante: 0, intermediario: 1, avancado: 2 };

// Variação certa para o nível: a mais difícil que não passa do alvo (ou a mais fácil disponível).
export function pickInChain(pool: Exercise[], chain: string, level: string) {
  const members = pool.filter((e) => e.chain === chain).sort((a, b) => (a.step ?? 0) - (b.step ?? 0));
  if (!members.length) return null;
  const target = TARGET_STEP[level] ?? 0;
  return [...members].reverse().find((e) => (e.step ?? 0) <= target) ?? members[0];
}

export function calisthenicsPlan(p: Profile, eligible: Exercise[]): PlanOutput {
  const split = CAL_SPLITS[workoutsFor(p.daysPerWeek)];
  const used = new Set<string>();
  const workouts = split.map((w) => {
    const items: PlanOutput['workouts'][number]['exercises'] = [];
    for (const slot of w.slots) {
      const pool = eligible.filter((e) => !used.has(e.id));
      let pick: Exercise | null | undefined = null;
      for (const alt of slot) {
        if ('chain' in alt) pick = pickInChain(pool, alt.chain, p.level);
        else if ('id' in alt) pick = pool.find((e) => e.id === alt.id);
        else pick = pool.find((e) => e.muscle === alt.muscle);
        if (pick) break;
      }
      if (!pick) continue;
      used.add(pick.id);
      const beginner = p.level === 'iniciante';
      const sets = p.medicalClearanceRecommended || beginner ? 3 : 4;
      if (pick.timed) items.push({ exercise_id: pick.id, sets: 3, rep_min: pick.id === 'l-sit' ? 10 : 20, rep_max: pick.id === 'l-sit' ? 20 : 40, rest_seconds: 60 });
      else if (pick.pattern === 'agachar' && pick.id === 'agachamento-salto') items.push({ exercise_id: pick.id, sets: 3, rep_min: 8, rep_max: 12, rest_seconds: 60 });
      else items.push({ exercise_id: pick.id, sets, rep_min: beginner ? 8 : 6, rep_max: 12, rest_seconds: pick.chain ? 90 : 60 });
    }
    while (items.length > 2 && estMinutes(items.map((i) => ({ sets: i.sets, restSeconds: i.rest_seconds }))) > p.minutesPerSession * 1.1) items.pop();
    return { code: w.code as 'A', name: w.name, focus: w.focus, exercises: items };
  });
  return {
    workouts: workouts.filter((w) => w.exercises.length >= 2),
    coach_note: 'Na calistenia você evolui trocando a variação: quando fechar as repetições em dois treinos seguidos, eu passo para a próxima.',
  };
}

export function templatePlan(p: Profile, eligible: Exercise[]): PlanOutput {
  if (p.place === 'calistenia') return calisthenicsPlan(p, eligible);
  const split = SPLITS[workoutsFor(p.daysPerWeek)];
  const conservative = p.medicalClearanceRecommended;
  const used = new Set<string>();
  const rank = (e: Exercise) => (p.level === 'iniciante' && e.level === 'Iniciante' ? 0 : 1) + (e.equipmentKind === 'peso_corporal' && p.place !== 'casa' ? 2 : 0) + (e.curated ? 0 : 4);
  const workouts = split.map((w) => {
    const items: PlanOutput['workouts'][number]['exercises'] = [];
    for (const slot of w.slots) {
      const pool = eligible.filter((e) => e.muscle === slot.muscle && !used.has(e.id)).sort((a, b) => rank(a) - rank(b));
      const pick = (slot.patterns && pool.find((e) => slot.patterns!.includes(e.pattern))) || pool[0];
      if (!pick) continue;
      used.add(pick.id);
      const timed = pick.timed;
      const s = scheme(p.goal, p.level, COMPOUND.has(pick.pattern), conservative);
      items.push({ exercise_id: pick.id, sets: s.sets, rep_min: timed ? 30 : s.rmin, rep_max: timed ? 45 : s.rmax, rest_seconds: timed ? 45 : s.rest });
    }
    // respeita o tempo disponível: tira exercícios do fim até caber
    while (items.length > 2 && estMinutes(items.map((i) => ({ sets: i.sets, restSeconds: i.rest_seconds }))) > p.minutesPerSession * 1.1) items.pop();
    return { code: w.code as 'A', name: w.name, focus: w.focus, exercises: items };
  });
  const note = conservative
    ? 'Como você marcou algum item no questionário de prontidão, começamos leve: nada até a falha. Vale conversar com um médico antes de subir a intensidade.'
    : 'Começamos com cargas conservadoras para você pegar a técnica. Conforme fechar as repetições, eu subo a carga.';
  return { workouts: workouts.filter((w) => w.exercises.length >= 2), coach_note: note };
}

// ---------------- Validação da saída da IA ----------------

export function validatePlan(raw: unknown, p: Profile, eligible: Exercise[]): { ok: true; plan: PlanOutput } | { ok: false; errors: string[] } {
  const parsed = planOutputSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, errors: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) };
  const plan = parsed.data;
  const ids = new Set(eligible.map((e) => e.id));
  const errors: string[] = [];
  const expected = workoutsFor(p.daysPerWeek);
  if (plan.workouts.length !== expected) errors.push(`esperado ${expected} treinos, veio ${plan.workouts.length}`);
  plan.workouts.forEach((w, i) => {
    if (w.code !== 'ABCD'[i]) errors.push(`treino ${i} com código ${w.code}`);
    for (const e of w.exercises) {
      if (!ids.has(e.exercise_id)) errors.push(`exercício fora da lista: ${e.exercise_id}`);
      if (e.rep_min > e.rep_max) errors.push(`faixa de repetições inválida em ${e.exercise_id}`);
      if (p.medicalClearanceRecommended && e.sets > 3) errors.push(`plano conservador com ${e.sets} séries`);
    }
    const mins = estMinutes(w.exercises.map((e) => ({ sets: e.sets, restSeconds: e.rest_seconds })));
    if (mins > p.minutesPerSession * 1.1) errors.push(`treino ${w.code} leva ${mins} min (limite ${p.minutesPerSession})`);
  });
  return errors.length ? { ok: false, errors } : { ok: true, plan };
}

// ---------------- Gravação ----------------

// Carga inicial: última melhor série do exercício (se houver) ou estimativa conservadora.
async function lastBestKg(profileId: string, exerciseId: string) {
  const rows = await db.select({ kg: sessionSets.kg, reps: sessionSets.reps, started: sessions.startedAt })
    .from(sessionSets).innerJoin(sessions, eq(sessions.id, sessionSets.sessionId))
    .where(and(eq(sessions.profileId, profileId), eq(sessionSets.exerciseId, exerciseId)))
    .orderBy(desc(sessions.startedAt)).limit(12);
  if (!rows.length) return null;
  const lastStart = rows[0].started.getTime();
  return bestSet(rows.filter((r) => r.started.getTime() === lastStart))?.kg ?? null;
}

export async function savePlan(p: Profile, planOut: PlanOutput, generatedBy: 'template' | 'llm', llmModel: string | null) {
  const ids0 = [...new Set(planOut.workouts.flatMap((w) => w.exercises.map((e) => e.exercise_id)))];
  const rows0 = ids0.length ? await db.select().from(exercises).where(inArray(exercises.id, ids0)) : [];
  const withWarm = addWarmupCooldown(planOut, await warmCoolPool(p), new Map(rows0.map((e) => [e.id, e.muscle])));
  const cardioIds = new Set((await db.select({ id: exercises.id }).from(exercises).where(inArray(exercises.id, [...GYM_CARDIO, ...Object.values(HOME_CARDIO).flat()]))).map((r) => r.id));
  const out = addCardio(withWarm, p, cardioIds);
  const exIds = [...new Set(out.workouts.flatMap((w) => w.exercises.map((e) => e.exercise_id)))];
  const exRows = exIds.length ? await db.select().from(exercises).where(inArray(exercises.id, exIds)) : [];
  const byId = new Map(exRows.map((e) => [e.id, e]));
  // carga de referência para exercícios do catálogo ampliado: 80% da média dos curados do mesmo padrão e equipamento
  const curated = await db.select({ pattern: exercises.pattern, kind: exercises.equipmentKind, base: exercises.baseKg }).from(exercises).where(eq(exercises.curated, true));
  const refBase = (e: Exercise) => {
    if (e.baseKg != null || e.equipmentKind === 'peso_corporal' || e.timed) return e.baseKg;
    const same = curated.filter((c) => c.base != null && c.pattern === e.pattern && c.kind === e.equipmentKind);
    return same.length ? Math.round((same.reduce((a, c) => a + c.base!, 0) / same.length) * 0.8) : null;
  };
  const loads = new Map<string, number | null>();
  for (const id of exIds) {
    const e = byId.get(id)!;
    const last = await lastBestKg(p.id, id);
    const base = refBase(e);
    loads.set(id, base == null ? last : last ?? startingLoad(base, { level: p.level, sex: p.sex, weightKg: p.weightKg, equipmentKind: e.equipmentKind, conservative: p.medicalClearanceRecommended }));
  }
  return db.transaction(async (tx) => {
    await tx.update(plans).set({ status: 'archived', updatedAt: new Date() }).where(and(eq(plans.profileId, p.id), eq(plans.status, 'active')));
    const [plan] = await tx.insert(plans).values({
      profileId: p.id, generatedBy, llmModel, originalSnapshot: out, coachNote: out.coach_note ?? null,
    }).returning();
    await writeWorkouts(tx, plan.id, out, loads);
    return plan;
  });
}

export async function writeWorkouts(tx: Tx, planId: string, out: PlanOutput, loads: Map<string, number | null>) {
  for (const [i, w] of out.workouts.entries()) {
    const [pw] = await tx.insert(planWorkouts).values({ planId, code: w.code, name: w.name, focus: w.focus, position: i }).returning();
    if (w.exercises.length) {
      await tx.insert(planExercises).values(w.exercises.map((e, j) => ({
        planWorkoutId: pw.id, exerciseId: e.exercise_id, position: j, sets: e.sets, repMin: e.rep_min, repMax: e.rep_max,
        restSeconds: e.rest_seconds, targetKg: (e.role ?? 'main') === 'main' ? loads.get(e.exercise_id) ?? null : null, role: e.role ?? 'main',
      })));
    }
  }
}

// Fluxo completo usado pelo job: IA (se houver) → valida → 1 nova tentativa → template.
export async function generatePlan(p: Profile, opts: { fallback?: boolean; onStep?: (s: string) => Promise<void> } = {}) {
  const step = opts.onStep ?? (async () => {});
  const today = localDate(new Date(), 'America/Sao_Paulo');
  await step('Lendo seu objetivo');
  const eligible = await eligibleExercises(p, today);
  await step('Escolhendo exercícios');
  const provider = ai();
  if (!opts.fallback && provider.name !== 'none') {
    const input: PlanInput = {
      goal: p.goal ?? 'condicionamento', level: p.level, daysPerWeek: p.daysPerWeek, minutesPerSession: p.minutesPerSession,
      place: p.place, conservative: p.medicalClearanceRecommended, workouts: workoutsFor(p.daysPerWeek),
      // curados primeiro; a lista vai no prompt, então os extras entram com limite
      eligible: [...eligible.filter((e) => e.curated), ...eligible.filter((e) => !e.curated).slice(0, 150)]
        .map((e) => ({ id: e.id, name: e.namePt, muscle: e.muscle, pattern: e.pattern, equipment: e.equipment })),
    };
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const raw = await provider.generatePlan(input);
        if (raw == null) break;
        const v = validatePlan(raw, p, eligible);
        if (v.ok) {
          await step('Ajustando cargas');
          const plan = await savePlan(p, v.plan, 'llm', provider.model);
          await step('Pronto');
          return plan;
        }
      } catch { /* tenta de novo e depois cai no template */ }
    }
  }
  await step('Ajustando cargas');
  const plan = await savePlan(p, templatePlan(p, eligible), 'template', null);
  await step('Pronto');
  return plan;
}
