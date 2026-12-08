import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getApp, onboarded, iso, randomUUID } from './helpers.js';
import { sqlClient } from '../src/db/client.js';
import { variationMove } from '../src/domain/rules.js';

beforeAll(async () => { await getApp(); });
afterAll(async () => { const a = await getApp(); await a.close(); await sqlClient.end(); });

async function workout(c: any, profileId: string, w: any, reps: number, msAgo: number) {
  const sid = randomUUID();
  await c.put(`/profiles/${profileId}/sessions/${sid}`, { plan_workout_id: w.id, started_at: iso(msAgo) });
  for (const [i, e] of w.exercises.entries()) for (let k = 0; k < e.sets; k++) {
    await c.put(`/sessions/${sid}/sets/${randomUUID()}`, { exercise_id: e.exercise_id, order: i, set_index: k, kg: 0, reps, done_at: iso(msAgo - 60_000 * (k + 1)) });
  }
  return (await c.post(`/sessions/${sid}/finish`, { finished_at: iso(msAgo - 2400_000) })).body;
}

describe('calistenia', () => {
  it('regra de troca de variação', () => {
    const top = { sets: [{ kg: 0, reps: 12 }, { kg: 0, reps: 12 }] };
    expect(variationMove([top, top], 6, 12)).toBe('up');
    expect(variationMove([top], 6, 12)).toBe('stay');
    expect(variationMove([{ ...top, feel: 'facil' }], 6, 12)).toBe('up');
    const low = { sets: [{ kg: 0, reps: 3 }] };
    expect(variationMove([low, low], 6, 12)).toBe('down');
  });

  it('plano só com peso do corpo, variação pelo nível e sem barra quando não tem', async () => {
    const semBarra = await onboarded({ anamnesis: { place: 'calistenia', home_equipment: [], experience: 'nunca', days_per_week: 3, minutes_per_session: 45 } });
    const ids = semBarra.plan.workouts.flatMap((w: any) => w.exercises.map((e: any) => e.exercise_id));
    expect(semBarra.plan.workouts.map((w: any) => w.name)).toEqual(['Empurrar', 'Puxar', 'Pernas e Core']);
    for (const bad of ['barra-fixa', 'barra-supinada', 'supino-reto', 'leg-press', 'mergulho-paralelas']) expect(ids).not.toContain(bad);
    expect(ids).toContain('remada-invertida');
    expect(ids).toContain('flexao-inclinada'); // iniciante começa no passo 0
    const comBarra = await onboarded({ anamnesis: { place: 'calistenia', home_equipment: ['barra_fixa', 'paralelas'], experience: '6m_2a', days_per_week: 4, minutes_per_session: 60 } });
    const ids2 = comBarra.plan.workouts.flatMap((w: any) => w.exercises.map((e: any) => e.exercise_id));
    expect(ids2).toContain('barra-supinada'); // intermediário: passo 1 da cadeia da barra
    expect(ids2).toContain('mergulho-paralelas');
    expect(comBarra.plan.workouts.every((w: any) => w.exercises.every((e: any) => e.target_kg == null))).toBe(true);
  });

  it('fechou o topo duas vezes → próxima variação no plano', async () => {
    const { c, profileId, plan } = await onboarded({ anamnesis: { place: 'calistenia', home_equipment: [], experience: 'nunca', days_per_week: 3, minutes_per_session: 45 } });
    const A = plan.workouts[0];
    // o treino abre com aquecimento e fecha com alongamento; o primeiro principal é a flexão
    expect(A.exercises[0].role).toBe('warmup');
    expect(A.exercises.at(-1).role).toBe('cooldown');
    expect(A.exercises.find((e: any) => e.role === 'main').exercise_id).toBe('flexao-inclinada');
    await workout(c, profileId, A, 12, 2 * 86400_000);
    const s2 = await workout(c, profileId, (await c.get(`/plan-workouts/${A.id}`)).body, 12, 3600_000);
    const move = s2.next_targets.find((t: any) => t.exercise_id === 'flexao-inclinada');
    expect(move.reason).toBe('proxima_variacao');
    expect(move.to_exercise_id).toBe('flexao');
    const after = (await c.get(`/plan-workouts/${A.id}`)).body;
    expect(after.exercises.find((e: any) => e.role === 'main').exercise_id).toBe('flexao');
  });

  it('biblioteca filtra calistenia', async () => {
    const a = await getApp();
    const items = (await a.inject({ method: 'GET', url: '/exercises?place=calistenia&per_page=100' })).json().items;
    expect(items.length).toBeGreaterThanOrEqual(25);
    expect(items.every((i: any) => i.equipment)).toBe(true);
    const ex = (await a.inject({ method: 'GET', url: '/exercises/barra-fixa' })).json();
    expect(ex.chain).toBe('barra');
    expect(ex.media.start_url).toMatch(/Pullups/);
  });
});

describe('medidas corporais', () => {
  it('registra, resume, atualiza o peso do perfil e é privado', async () => {
    const { c, profileId } = await onboarded({ plan: false });
    const m1 = randomUUID(), m2 = randomUUID();
    expect((await c.put(`/profiles/${profileId}/measurements/${m1}`, { date: '2026-10-01', weight_kg: 80, waist_cm: 90, hip_cm: 100 })).status).toBe(200);
    await c.put(`/profiles/${profileId}/measurements/${m2}`, { date: '2026-11-01', weight_kg: 78.5, waist_cm: 87, arm_cm: 36 });
    await c.put(`/profiles/${profileId}/measurements/${m2}`, { date: '2026-11-01', weight_kg: 78.5, waist_cm: 87, arm_cm: 36 }); // reenvio
    const r = (await c.get(`/profiles/${profileId}/measurements`)).body;
    expect(r.items).toHaveLength(2);
    expect(r.summary.latest.weight_kg).toMatchObject({ value: 78.5, delta: -1.5 });
    expect(r.summary.latest.waist_cm.delta).toBe(-3);
    expect(r.summary.latest.arm_cm.delta).toBeNull();
    expect(r.summary.bmi).toBe(25.6); // 78,5 / 1,75²
    expect(r.summary.waist_hip_ratio).toBe(0.87);
    expect((await c.get(`/profiles/${profileId}`)).body.weight_kg).toBe(78.5);
    expect((await c.put(`/profiles/${profileId}/measurements/${randomUUID()}`, { date: '2026-11-02' })).body.error).toBe('empty_measurement');
    const { c: outro } = await onboarded({ plan: false });
    expect((await outro.get(`/profiles/${profileId}/measurements`)).status).toBe(404);
    expect((await c.del(`/profiles/${profileId}/measurements/${m1}`)).status).toBe(204);
    expect((await c.get(`/profiles/${profileId}/measurements`)).body.items).toHaveLength(1);
  });
});
