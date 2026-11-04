// Gasto calórico MÉDIO ESTIMADO de um treino de força. É uma estimativa: a margem
// normal é de ±25%, a mesma de relógios e outros apps. Só é exibido; NÃO entra na
// meta de calorias (a meta já considera o nível de atividade pelos dias de treino).
//
// Método: MET × peso corporal × tempo, separando tempo em série e tempo de descanso.
// - Tempo em série: ~3 s por repetição (exercício por tempo usa os segundos).
// - Intensidade da série: carga ÷ 1RM estimado do exercício (Epley) na própria sessão.
//   A série mais pesada de 10 reps fica em ~75% do 1RM. Peso do corpo = 60%.
// - MET da série: 3 + 4 × intensidade (≈ 4,2 a 7). Prancha e afins: 4.
// - Descanso: intervalo entre séries (pelo horário de cada uma), até 5 min. MET 1,8.
// - +8% de gasto depois do treino (EPOC).
// Mesma regra em web/src/lib/energy.js (modo offline e demonstração).

export type EnergySet = { exerciseId: string; kg: number; reps: number; doneAt: Date | number; timed?: boolean };
export type EnergyEstimate = {
  kcal: number; low: number; high: number;
  work_minutes: number; rest_minutes: number; body_kg: number; body_kg_assumed: boolean;
};

const MET_REST = 1.8;
const SEC_PER_REP = 3;
const MAX_REST_S = 300;
const EPOC = 1.08;
const MARGIN = 0.25;
const round5 = (n: number) => Math.max(0, Math.round(n / 5) * 5);
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
const ms = (d: Date | number) => (typeof d === 'number' ? d : d.getTime());

export function defaultBodyKg(sex?: string | null) {
  return sex === 'F' ? 62 : sex === 'M' ? 78 : 70;
}

export function estimateEnergy(input: {
  sets: EnergySet[]; bodyKg?: number | null; sex?: string | null; startedAt?: Date | number | null; finishedAt?: Date | number | null;
}): EnergyEstimate | null {
  const sets = [...input.sets].filter((s) => s.reps > 0).sort((a, b) => ms(a.doneAt) - ms(b.doneAt));
  if (!sets.length) return null;
  const assumed = !input.bodyKg;
  const body = input.bodyKg || defaultBodyKg(input.sex);

  // 1RM estimado por exercício dentro da sessão
  const top = new Map<string, number>();
  for (const s of sets) if (s.kg > 0) top.set(s.exerciseId, Math.max(top.get(s.exerciseId) ?? 0, s.kg * (1 + s.reps / 30)));

  let workS = 0, restS = 0, metS = 0;
  let prevEnd: number | null = input.startedAt != null ? ms(input.startedAt) : null;
  for (const s of sets) {
    const w = s.timed ? clamp(s.reps, 5, 600) : clamp(s.reps * SEC_PER_REP, 6, 120);
    const rel = s.timed ? 0 : s.kg > 0 ? clamp(s.kg / (top.get(s.exerciseId) || s.kg), 0.3, 1) : 0.6;
    const met = s.timed ? 4 : clamp(3 + 4 * rel, 4, 7);
    const end = ms(s.doneAt);
    // sem horário de início: considera 1 min antes da primeira série
    const gap = prevEnd == null ? 60 : (end - prevEnd) / 1000 - w;
    const rest = clamp(gap, 0, MAX_REST_S);
    workS += w; restS += rest; metS += met * w + MET_REST * rest;
    prevEnd = end;
  }
  // volta à calma depois da última série (até 2 min)
  if (input.finishedAt != null && prevEnd != null) {
    const tail = clamp((ms(input.finishedAt) - prevEnd) / 1000, 0, 120);
    restS += tail; metS += MET_REST * tail;
  }
  const kcal = (metS / 3600) * body * EPOC;
  return {
    kcal: round5(kcal), low: round5(kcal * (1 - MARGIN)), high: round5(kcal * (1 + MARGIN)),
    work_minutes: Math.round(workS / 60), rest_minutes: Math.round(restS / 60), body_kg: body, body_kg_assumed: assumed,
  };
}
