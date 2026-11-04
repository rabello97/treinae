import { describe, expect, it } from 'vitest';
import { estimateEnergy } from '../src/domain/energy.js';

const t0 = Date.UTC(2026, 10, 3, 18, 0);
// 19 séries de 10 reps com 2 min entre elas, 80 kg
function workout(kg: number, restS = 120) {
  return Array.from({ length: 19 }, (_, i) => ({ exerciseId: `ex${Math.floor(i / 4)}`, kg, reps: 10, doneAt: t0 + 60_000 + i * (restS + 30) * 1000 }));
}

describe('gasto calórico médio estimado', () => {
  it('treino típico de 50 min fica na faixa de 150–250 kcal para 80 kg', () => {
    const e = estimateEnergy({ sets: workout(40), bodyKg: 80, startedAt: t0 })!;
    expect(e.kcal).toBeGreaterThanOrEqual(150);
    expect(e.kcal).toBeLessThanOrEqual(250);
    expect(e.low).toBeLessThan(e.kcal);
    expect(e.high).toBeGreaterThan(e.kcal);
    expect(e.work_minutes).toBe(10);
  });

  it('pessoa mais pesada gasta mais; descanso longo além de 5 min não conta', () => {
    const a = estimateEnergy({ sets: workout(40), bodyKg: 60 })!;
    const b = estimateEnergy({ sets: workout(40), bodyKg: 90 })!;
    expect(b.kcal).toBeGreaterThan(a.kcal);
    const long = estimateEnergy({ sets: workout(40, 1800), bodyKg: 80 })!;
    expect(long.rest_minutes).toBeLessThanOrEqual(19 * 5 + 1);
  });

  it('sem peso no perfil usa uma referência e avisa', () => {
    const e = estimateEnergy({ sets: workout(0), sex: 'F' })!;
    expect(e.body_kg).toBe(62);
    expect(e.body_kg_assumed).toBe(true);
    expect(estimateEnergy({ sets: [] })).toBeNull();
  });
});
