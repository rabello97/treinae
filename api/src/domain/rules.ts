// Regras de negócio determinísticas. Nada aqui chama IA nem banco: são funções puras e testadas.
import { addDays, ageFrom, weekday } from '../lib/time.js';

export type Level = 'iniciante' | 'intermediario' | 'avancado';
export const LEVEL_LABEL: Record<Level, string> = { iniciante: 'Iniciante', intermediario: 'Intermediário', avancado: 'Avançado' };

// ---------------- Nível ----------------

export function levelFromExperience(exp: string | null | undefined): Level {
  if (exp === '6m_2a') return 'intermediario';
  if (exp === 'gt_2a') return 'avancado';
  return 'iniciante';
}

const LEVEL_ORDER: Level[] = ['iniciante', 'intermediario', 'avancado'];
export const levelRank = (l: string) => Math.max(0, LEVEL_ORDER.indexOf(l as Level));

// Anamnese só sobe o nível, nunca rebaixa quem já evoluiu treinando.
export function mergeLevel(current: string, fromAnamnesis: Level, isFirstAnamnesis: boolean): Level {
  if (isFirstAnamnesis) return fromAnamnesis;
  return levelRank(fromAnamnesis) > levelRank(current) ? fromAnamnesis : (current as Level);
}

export const LEVEL_THRESHOLD: Record<Level, number | null> = { iniciante: 24, intermediario: 48, avancado: null };

// Progresso para o próximo nível. adherence = treinos feitos / treinos planejados no período.
export function levelProgress(level: Level, workoutsInLevel: number, adherence: number) {
  const need = LEVEL_THRESHOLD[level];
  if (need == null) return { progress: 1, workoutsToNext: 0, canPromote: false };
  const progress = Math.min(1, workoutsInLevel / need);
  return {
    progress: +progress.toFixed(2),
    workoutsToNext: Math.max(0, need - workoutsInLevel),
    canPromote: workoutsInLevel >= need && adherence >= 0.75,
  };
}

export function nextLevel(l: Level): Level {
  return LEVEL_ORDER[Math.min(LEVEL_ORDER.length - 1, levelRank(l) + 1)];
}

// ---------------- Dias de treino ----------------

// Distribui N dias na semana com descanso entre eles (0 = domingo).
export function defaultWeekdays(days: number): number[] {
  const map: Record<number, number[]> = {
    1: [3], 2: [2, 5], 3: [1, 3, 5], 4: [1, 2, 4, 6], 5: [1, 2, 3, 5, 6], 6: [1, 2, 3, 4, 5, 6], 7: [0, 1, 2, 3, 4, 5, 6],
  };
  return map[Math.min(7, Math.max(1, days))];
}

// ---------------- Sequência (streak) ----------------

// Conta os dias com treino numa sequência que não foi quebrada.
// Quebra: um dia planejado (no passado) sem treino. Dia de descanso não quebra.
// Treino feito fora do dia planejado conta. Hoje sem treino ainda não quebra.
export function streak(trainedDates: Set<string>, plannedWeekdays: number[], today: string, maxDays = 400): number {
  let count = 0;
  for (let i = 0; i < maxDays; i++) {
    const d = addDays(today, -i);
    if (trainedDates.has(d)) { count++; continue; }
    if (i === 0) continue;
    if (plannedWeekdays.includes(weekday(d))) break;
  }
  return count;
}

// ---------------- Carga, recorde e progressão ----------------

export const est1rm = (kg: number, reps: number) => (kg > 0 ? +(kg * (1 + reps / 30)).toFixed(1) : 0);

// incremento por tipo de equipamento
export function increment(equipmentKind: string) {
  if (equipmentKind === 'halter' || equipmentKind === 'kettlebell') return 2;
  if (equipmentKind === 'peso_corporal' || equipmentKind === 'elastico') return 0;
  return 2.5;
}

export function roundLoad(kg: number, equipmentKind: string) {
  const step = increment(equipmentKind) || 1;
  return Math.max(0, Math.round(kg / step) * step);
}

export type SetLike = { kg: number; reps: number };

// Melhor série: maior carga com reps ≥ mínimo da meta; empate de carga → mais reps.
// Para peso corporal (kg = 0) compara só repetições.
export function bestSet(sets: SetLike[], repMin = 1): SetLike | null {
  const valid = sets.filter((s) => s.reps >= repMin);
  const pool = valid.length ? valid : [];
  let best: SetLike | null = null;
  for (const s of pool) {
    if (!best || s.kg > best.kg || (s.kg === best.kg && s.reps > best.reps)) best = s;
  }
  return best;
}

export function isBetter(a: SetLike, b: SetLike | null) {
  if (!b) return true;
  if (a.kg !== b.kg) return a.kg > b.kg;
  return a.reps > b.reps;
}

export type SessionPerf = { sets: SetLike[]; feel?: string | null };

// Próxima carga alvo de um exercício a partir das últimas sessões (mais recente primeiro).
// - fechou o topo da faixa em todas as séries 2× seguidas → sobe
// - feel = fácil e fechou o topo na última → antecipa a subida
// - ficou abaixo do mínimo 2× seguidas → −5 %
// - feel = pesado → mantém
export function nextTarget(current: number, recent: SessionPerf[], repMin: number, repMax: number, equipmentKind: string) {
  const inc = increment(equipmentKind);
  if (!inc || !recent.length) return { kg: current, reason: 'manter' as const };
  const hitTop = (p: SessionPerf) => p.sets.length > 0 && p.sets.every((s) => s.reps >= repMax);
  const belowMin = (p: SessionPerf) => p.sets.length > 0 && p.sets.some((s) => s.reps < repMin);
  const [last, prev] = recent;
  if (last.feel === 'pesado') return { kg: current, reason: 'manter' as const };
  if (hitTop(last) && (last.feel === 'facil' || (prev && hitTop(prev)))) return { kg: roundLoad(current + inc, equipmentKind), reason: 'subir' as const };
  if (belowMin(last) && prev && belowMin(prev)) return { kg: roundLoad(current * 0.95, equipmentKind), reason: 'reduzir' as const };
  return { kg: current, reason: 'manter' as const };
}

// Calistenia: evolui trocando a variação, não a carga.
// Fechou o topo da faixa em 2 sessões seguidas (ou 1 com "fácil") → próxima; abaixo do mínimo 2× → anterior.
export function variationMove(recent: SessionPerf[], repMin: number, repMax: number): 'up' | 'down' | 'stay' {
  const hitTop = (p: SessionPerf) => p.sets.length > 0 && p.sets.every((s) => s.reps >= repMax);
  const belowMin = (p: SessionPerf) => p.sets.length > 0 && p.sets.some((s) => s.reps < repMin);
  const [last, prev] = recent;
  if (!last || last.feel === 'pesado') return 'stay';
  if (hitTop(last) && (last.feel === 'facil' || (prev && hitTop(prev)))) return 'up';
  if (belowMin(last) && prev && belowMin(prev)) return 'down';
  return 'stay';
}

// Carga inicial sem histórico: referência × nível × sexo × peso corporal. Conservadora de propósito.
export function startingLoad(baseKg: number | null, opts: { level: string; sex?: string | null; weightKg?: number | null; equipmentKind: string; conservative?: boolean }) {
  if (!baseKg) return 0;
  const lv = opts.level === 'avancado' ? 1.1 : opts.level === 'intermediario' ? 0.9 : 0.55;
  const sx = opts.sex === 'F' ? 0.62 : opts.sex === 'M' ? 1 : 0.8;
  const bw = opts.weightKg ? Math.min(1.3, Math.max(0.7, opts.weightKg / 78)) : 1;
  const safety = opts.conservative ? 0.85 : 1;
  return roundLoad(baseKg * lv * sx * bw * safety, opts.equipmentKind);
}

export function volumeOf(sets: SetLike[]) {
  return Math.round(sets.reduce((a, s) => a + (s.kg > 0 ? s.kg * s.reps : 0), 0));
}

// ---------------- Similaridade (troca de exercício) ----------------

export type ExLike = {
  id: string; muscle: string; secondary: string[]; pattern: string; equipmentKind: string;
  place: string; requiresHome: string[]; stresses: string[];
};

export function blockedRegions(limitations: string[], temp: { region: string; until: string }[], today: string) {
  return new Set([...limitations, ...temp.filter((t) => t.until >= today).map((t) => t.region)]);
}

export function availableAt(ex: ExLike, place: 'academia' | 'casa' | 'calistenia', homeEquipment: string[]) {
  if (place === 'academia') return true;
  // calistenia: só peso do corpo, com a barra/paralelas/argolas que a pessoa tem acesso
  if (place === 'calistenia') return ex.equipmentKind === 'peso_corporal' && (ex.requiresHome.length === 0 || ex.requiresHome.some((r) => homeEquipment.includes(r)));
  if (ex.place === 'academia') return false;
  return ex.requiresHome.length === 0 || ex.requiresHome.some((r) => homeEquipment.includes(r));
}

export function similarity(orig: ExLike, cand: ExLike) {
  let s = 0;
  if (cand.muscle === orig.muscle) s += 70;
  else if (orig.secondary.includes(cand.muscle) || cand.secondary.includes(orig.muscle)) s += 45;
  else return 0;
  if (cand.pattern === orig.pattern) s += 22;
  if (cand.equipmentKind === orig.equipmentKind) s += 4;
  return Math.min(96, s);
}

export function similarityTag(orig: ExLike, cand: ExLike) {
  if (cand.pattern === orig.pattern) return 'mesmo padrão';
  if (cand.muscle === orig.muscle) return 'mesmo músculo';
  return 'músculo próximo';
}

// Fator para converter carga entre equipamentos (ex.: barra → halteres, que é por mão).
export function conversionFactor(fromKind: string, toKind: string) {
  if (fromKind === toKind) return 1;
  const k = `${fromKind}>${toKind}`;
  const table: Record<string, number> = {
    'barra>halter': 0.4, 'halter>barra': 2.2, 'smith>barra': 0.9, 'barra>smith': 1.05,
    'barra>maquina': 1.0, 'maquina>barra': 0.85, 'halter>maquina': 2.0, 'maquina>halter': 0.42,
    'polia>maquina': 1.0, 'maquina>polia': 0.9, 'halter>kettlebell': 1.0, 'kettlebell>halter': 1.0,
  };
  return table[k] ?? 0.85;
}

// ---------------- Meta calórica ----------------

export function kcalGoal(p: { sex?: string | null; weightKg?: number | null; heightCm?: number | null; birthDate?: string | null; daysPerWeek: number; goal?: string | null }, today: string) {
  const weight = p.weightKg ?? 70, height = p.heightCm ?? 170;
  const age = p.birthDate ? ageFrom(p.birthDate, today) : 30;
  // Mifflin-St Jeor. Sem sexo informado, usa a média das duas constantes (+5 e −161).
  const sexConst = p.sex === 'M' ? 5 : p.sex === 'F' ? -161 : -78;
  const bmr = 10 * weight + 6.25 * height - 5 * age + sexConst;
  // Fator de atividade conservador: rotina de escritório + treinos. Os fatores clássicos (1,55 para
  // "moderadamente ativo") superestimam o gasto de quem passa o dia sentado e treina ~1 h.
  const activity = p.daysPerWeek <= 2 ? 1.3 : p.daysPerWeek === 3 ? 1.375 : p.daysPerWeek <= 5 ? 1.42 : 1.5;
  let kcal = bmr * activity;
  // emagrecimento: déficit de 20% (~0,5–0,8 kg/semana), nunca abaixo do metabolismo basal nem do mínimo seguro
  if (p.goal === 'emagrecimento') kcal = Math.max(kcal * 0.8, bmr, p.sex === 'F' ? 1300 : 1500);
  if (p.goal === 'hipertrofia') kcal *= 1.1;
  kcal = Math.round(kcal / 10) * 10;
  // proteína e gordura pelo peso de referência: acima do IMC 25 o excesso de peso não pede mais proteína
  const refWeight = Math.min(weight, 25 * (height / 100) ** 2);
  const proteinPerKg = p.goal === 'hipertrofia' || p.goal === 'forca' || p.goal === 'emagrecimento' ? 2.0 : 1.8;
  const protein = Math.round(refWeight * proteinPerKg);
  const fat = Math.round(refWeight * (p.goal === 'emagrecimento' ? 0.8 : 0.9));
  let carbs = Math.round((kcal - protein * 4 - fat * 9) / 4);
  // metas baixas: carboidrato não fica abaixo de 130 g/dia (mínimo para o cérebro); a proteína cede até 1,6 g/kg
  let prot = protein;
  if (carbs < 130) { prot = Math.max(Math.round(refWeight * 1.6), Math.round((kcal - fat * 9 - 130 * 4) / 4)); carbs = Math.round((kcal - prot * 4 - fat * 9) / 4); }
  return { kcal, proteinG: prot, carbsG: Math.max(0, carbs), fatG: fat };
}

// ---------------- Mapa muscular ----------------

// grupo exibido no mapa do corpo para cada músculo do catálogo
export const MUSCLE_GROUP: Record<string, string> = {
  'Peito': 'peito', 'Costas': 'costas', 'Ombros': 'ombros', 'Ombro anterior': 'ombros', 'Bíceps': 'biceps', 'Antebraço': 'biceps',
  'Tríceps': 'triceps', 'Core': 'core', 'Pernas': 'pernas', 'Panturrilha': 'pernas', 'Glúteos': 'gluteos', 'Posterior': 'posterior', 'Lombar': 'lombar',
};

// séries efetivas: principal = 1, secundário = 0,5. Top 2 = "hi", resto trabalhado = "mid".
export function muscleMap(sets: { muscle: string; secondary: string[] }[]) {
  const score: Record<string, number> = {};
  for (const s of sets) {
    const g = MUSCLE_GROUP[s.muscle];
    if (g) score[g] = (score[g] ?? 0) + 1;
    for (const m of s.secondary) {
      const sg = MUSCLE_GROUP[m];
      if (sg && sg !== g) score[sg] = (score[sg] ?? 0) + 0.5;
    }
  }
  const ranked = Object.entries(score).sort((a, b) => b[1] - a[1]);
  const out: Record<string, 'hi' | 'mid'> = {};
  ranked.forEach(([g], i) => { out[g] = i < 2 ? 'hi' : 'mid'; });
  return { map: out, effectiveSets: score };
}

// ---------------- Tempo estimado ----------------

// workSeconds: duração de cada série quando é por tempo (aeróbico, prancha); senão ~40 s
export function estMinutes(items: { sets: number; restSeconds: number; workSeconds?: number | null }[]) {
  const s = items.reduce((a, e) => a + e.sets * ((e.workSeconds ?? 40) + (e.sets > 1 ? e.restSeconds : 0)), 0);
  return Math.round(s / 60);
}

const fmtDur = (sec: number) => (sec >= 120 && sec % 60 === 0 ? `${sec / 60} min` : `${sec} s`);
export const formatTarget = (sets: number, repMin: number, repMax: number, timed = false) =>
  timed && repMin === repMax && repMin >= 120
    ? (sets === 1 ? fmtDur(repMin) : `${sets} × ${fmtDur(repMin)}`)
    : `${sets} × ${repMin === repMax ? repMin : `${repMin}–${repMax}`}${timed ? ' s' : ''}`;
