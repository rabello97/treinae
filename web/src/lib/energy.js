// Gasto calórico MÉDIO ESTIMADO do treino (margem normal de ±25%).
// Só exibição: não entra na meta de calorias, que já considera os dias de treino.
// Mesma regra de api/src/domain/energy.ts — usada offline e na demonstração.
const MET_REST = 1.8, SEC_PER_REP = 3, MAX_REST_S = 300, EPOC = 1.08, MARGIN = 0.25;
const round5 = (n) => Math.max(0, Math.round(n / 5) * 5);
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const ms = (d) => (typeof d === 'number' ? d : new Date(d).getTime());

export const defaultBodyKg = (sex) => (sex === 'F' ? 62 : sex === 'M' ? 78 : 70);

// sets: [{ exerciseId, kg, reps, doneAt, timed }]
export function estimateEnergy({ sets, bodyKg, sex, startedAt, finishedAt }) {
  const list = sets.filter((s) => s.reps > 0).sort((a, b) => ms(a.doneAt) - ms(b.doneAt));
  if (!list.length) return null;
  const body = bodyKg || defaultBodyKg(sex);
  const top = new Map();
  for (const s of list) if (s.kg > 0) top.set(s.exerciseId, Math.max(top.get(s.exerciseId) ?? 0, s.kg * (1 + s.reps / 30)));
  let workS = 0, restS = 0, metS = 0;
  let prevEnd = startedAt != null ? ms(startedAt) : null;
  for (const s of list) {
    const w = s.timed ? clamp(s.reps, 5, 600) : clamp(s.reps * SEC_PER_REP, 6, 120);
    const rel = s.timed ? 0 : s.kg > 0 ? clamp(s.kg / (top.get(s.exerciseId) || s.kg), 0.3, 1) : 0.6;
    const met = s.timed ? 4 : clamp(3 + 4 * rel, 4, 7);
    const end = ms(s.doneAt);
    const rest = clamp(prevEnd == null ? 60 : (end - prevEnd) / 1000 - w, 0, MAX_REST_S);
    workS += w; restS += rest; metS += met * w + MET_REST * rest;
    prevEnd = end;
  }
  if (finishedAt != null && prevEnd != null) { const tail = clamp((ms(finishedAt) - prevEnd) / 1000, 0, 120); restS += tail; metS += MET_REST * tail; }
  const kcal = (metS / 3600) * body * EPOC;
  return { kcal: round5(kcal), low: round5(kcal * (1 - MARGIN)), high: round5(kcal * (1 + MARGIN)), work_minutes: Math.round(workS / 60), rest_minutes: Math.round(restS / 60), body_kg: body, body_kg_assumed: !bodyKg };
}

// Treino em andamento no aparelho. Séries sem horário (demonstração) são espalhadas
// de forma uniforme entre o início e agora.
export function estimateWorkout(w, profile, exById, now = Date.now()) {
  const done = [];
  w.exercises.forEach((e) => e.sets.forEach((x) => { if (x.done) done.push({ exerciseId: e.ex, kg: x.kg || 0, reps: x.reps || 0, doneAt: x.doneAt, timed: !!exById(e.ex)?.timed }); }));
  if (!done.length) return null;
  const span = Math.max(60_000, now - w.startedAt);
  done.forEach((s, i) => { if (!s.doneAt) s.doneAt = w.startedAt + (span * (i + 1)) / (done.length + 1); });
  return estimateEnergy({ sets: done, bodyKg: profile?.weightKg, sex: profile?.sex, startedAt: w.startedAt, finishedAt: now });
}
