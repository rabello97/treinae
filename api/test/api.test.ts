import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHmac } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { getApp, client, onboarded, ANAMNESIS, iso, randomUUID } from './helpers.js';
import { processQueue, sendDuePushes, closeStaleSessions } from '../src/jobs/worker.js';
import { outbox } from '../src/lib/email.js';
import { sentPushes } from '../src/lib/push.js';
import { setAIProvider } from '../src/ai/index.js';
import { noneProvider } from '../src/ai/none.js';
import { db, sqlClient } from '../src/db/client.js';
import { sessions } from '../src/db/schema.js';
import { TERMS_VERSION, PRIVACY_VERSION } from '../src/seed/data/legal.js';

beforeAll(async () => { await getApp(); });
afterAll(async () => { const a = await getApp(); await a.close(); await sqlClient.end(); });

// registra um treino completo com todas as séries no topo da faixa
async function doWorkout(c: any, profileId: string, workout: any, opts: { reps?: (e: any) => number; kg?: (e: any) => number; feel?: string; startedMsAgo?: number } = {}) {
  const sid = randomUUID();
  const started = iso(opts.startedMsAgo ?? 3600_000);
  expect((await c.put(`/profiles/${profileId}/sessions/${sid}`, { plan_workout_id: workout.id, started_at: started })).status).toBe(201);
  for (const [i, e] of workout.exercises.entries()) {
    for (let k = 0; k < e.sets; k++) {
      const r = await c.put(`/sessions/${sid}/sets/${randomUUID()}`, { exercise_id: e.exercise_id, order: i, set_index: k, kg: opts.kg ? opts.kg(e) : e.target_kg ?? 0, reps: opts.reps ? opts.reps(e) : e.rep_max, done_at: iso((opts.startedMsAgo ?? 3600_000) - 60_000 * (i * 4 + k + 1)) });
      expect(r.status).toBe(200);
    }
  }
  const f = await c.post(`/sessions/${sid}/finish`, { finished_at: iso((opts.startedMsAgo ?? 3600_000) - 3000_000), feel: opts.feel });
  expect(f.status).toBe(200);
  return { sid, summary: f.body };
}

describe('auth', () => {
  it('cadastro, e-mail duplicado, login e senha errada', async () => {
    const c = await client('rodrigo@teste.com');
    const a = await getApp();
    expect((await a.inject({ method: 'POST', url: '/auth/signup', payload: { email: 'RODRIGO@teste.com', password: 'outra-senha-1' } })).json().error).toBe('email_in_use');
    expect((await a.inject({ method: 'POST', url: '/auth/login', payload: { email: 'rodrigo@teste.com', password: 'errada-123' } })).json().error).toBe('invalid_credentials');
    const ok = await a.inject({ method: 'POST', url: '/auth/login', payload: { email: 'rodrigo@teste.com', password: c.password } });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().has_profiles).toBe(false);
    expect((await a.inject({ method: 'GET', url: '/me' })).json().error).toBe('token_missing');
  });

  it('refresh rotaciona e reuso derruba a cadeia', async () => {
    const c = await client();
    const a = await getApp();
    const r1 = await a.inject({ method: 'POST', url: '/auth/refresh', payload: { refresh_token: c.refresh } });
    expect(r1.statusCode).toBe(200);
    const next = r1.json().refresh_token;
    const reuse = await a.inject({ method: 'POST', url: '/auth/refresh', payload: { refresh_token: c.refresh } });
    expect(reuse.json().error).toBe('refresh_reused');
    // o token novo também caiu junto com a cadeia
    expect((await a.inject({ method: 'POST', url: '/auth/refresh', payload: { refresh_token: next } })).statusCode).toBe(401);
  });

  it('esqueci a senha: 202 sempre, link de uso único e sessões derrubadas', async () => {
    const c = await client();
    const a = await getApp();
    expect((await a.inject({ method: 'POST', url: '/auth/password/forgot', payload: { email: 'naoexiste@teste.com' } })).statusCode).toBe(202);
    expect((await a.inject({ method: 'POST', url: '/auth/password/forgot', payload: { email: c.email } })).statusCode).toBe(202);
    const mail = outbox.findLast((m) => m.to === c.email)!;
    const token = /token=([\w-]+)/.exec(mail.text)![1];
    expect((await a.inject({ method: 'POST', url: '/auth/password/reset', payload: { token, new_password: 'nova-senha-456' } })).statusCode).toBe(200);
    expect((await a.inject({ method: 'POST', url: '/auth/password/reset', payload: { token, new_password: 'outra-789xx' } })).json().error).toBe('reset_invalid');
    expect((await c.get('/me')).status).toBe(401); // token antigo não vale mais
    expect((await a.inject({ method: 'POST', url: '/auth/login', payload: { email: c.email, password: 'nova-senha-456' } })).statusCode).toBe(200);
  });

  it('login social sem configuração responde 501', async () => {
    const a = await getApp();
    expect((await a.inject({ method: 'POST', url: '/auth/google', payload: { id_token: 'x'.repeat(20) } })).json().error).toBe('provider_not_configured');
  });

  it('rate limit no login', async () => {
    const a = await getApp();
    let last = 0;
    for (let i = 0; i < 12; i++) last = (await a.inject({ method: 'POST', url: '/auth/login', headers: { 'x-test-rate-limit': '1' }, payload: { email: 'alvo@teste.com', password: 'x' } })).statusCode;
    expect(last).toBe(429);
  });
});

describe('perfis, consentimento e anamnese', () => {
  it('consentimento de saúde é por perfil e obrigatório para a anamnese', async () => {
    const c = await client();
    await c.post('/me/consents', { terms_version: TERMS_VERSION, privacy_version: PRIVACY_VERSION });
    expect((await c.get('/me')).body.consents.needs_acceptance).toBe(false);
    const p = (await c.post('/profiles', { name: 'Bruna', palette: 'orquidea' })).body;
    expect(p.health_consent).toBe(false);
    expect((await c.put(`/profiles/${p.id}/anamnesis`, ANAMNESIS)).body.error).toBe('consent_required');
    await c.post(`/profiles/${p.id}/consents/health`, { granted: true, declared_name: 'Bruna' });
    const an = await c.put(`/profiles/${p.id}/anamnesis`, { ...ANAMNESIS, sex: 'F', experience: 'nunca', parq: [false, true, false, false, false, false, false] });
    expect(an.status).toBe(200);
    expect(an.body.profile.level).toBe('Iniciante');
    expect(an.body.profile.medical_clearance_recommended).toBe(true);
    expect(an.body.profile.training_weekdays).toHaveLength(4);
    // anamnese criptografada mas devolvida para o dono
    expect((await c.get(`/profiles/${p.id}/anamnesis`)).body.data.sex).toBe('F');
  });

  it('menor de 18 é recusado', async () => {
    const c = await client();
    const p = (await c.post('/profiles', { name: 'Teen', health_consent: true })).body;
    expect((await c.put(`/profiles/${p.id}/anamnesis`, { ...ANAMNESIS, birth_date: '2010-01-01' })).body.error).toBe('min_age');
  });

  it('anamnese parcial vira rascunho e completa depois', async () => {
    const c = await client();
    const p = (await c.post('/profiles', { name: 'Ana', health_consent: true })).body;
    expect((await c.put(`/profiles/${p.id}/anamnesis`, { goal: 'forca' })).body.complete).toBe(false);
    const rest = { ...ANAMNESIS } as any; delete rest.goal;
    const done = await c.put(`/profiles/${p.id}/anamnesis`, rest);
    expect(done.body.complete).toBe(true);
    expect(done.body.profile.goal).toBe('forca');
    expect((await c.get(`/profiles/${p.id}/anamnesis`)).body.version).toBe(1);
  });

  it('limite de 2 perfis no gratuito e 6 no Família', async () => {
    const c = await client();
    await c.post('/profiles', { name: 'Um' });
    await c.post('/profiles', { name: 'Dois' });
    const third = await c.post('/profiles', { name: 'Três' });
    expect(third.status).toBe(402);
    expect(third.body.details.reason).toBe('familia');
    const co = await c.post('/billing/checkout', { plan_id: 'familia' });
    expect(co.body.entitlements.maxProfiles).toBe(6);
    expect((await c.post('/profiles', { name: 'Três' })).status).toBe(201);
  });

  it('uma conta não enxerga perfil de outra', async () => {
    const a = await onboarded({ plan: false });
    const intruso = await client();
    expect((await intruso.get(`/profiles/${a.profileId}`)).status).toBe(404);
    expect((await intruso.get(`/profiles/${a.profileId}/today`)).status).toBe(404);
    expect((await intruso.put(`/profiles/${a.profileId}/anamnesis`, ANAMNESIS)).status).toBe(404);
  });
});

describe('plano', () => {
  it('template respeita dias, tempo e local', async () => {
    const { plan } = await onboarded();
    expect(plan.generated_by).toBe('template');
    expect(plan.workouts.map((w: any) => w.code)).toEqual(['A', 'B', 'C', 'D']);
    for (const w of plan.workouts) expect(w.est_minutes).toBeLessThanOrEqual(66);
    const supino = plan.workouts[0].exercises.find((e: any) => e.exercise_id === 'supino-reto');
    expect(supino.target_kg).toBeGreaterThan(0);
    expect(supino.target).toMatch(/× 8–10/);
  });

  it('em casa só usa o que a pessoa tem, e limitação bloqueia exercícios', async () => {
    const { plan } = await onboarded({ anamnesis: { place: 'casa', home_equipment: ['halteres'], limitations: ['joelho'], days_per_week: 3, minutes_per_session: 40 } });
    const ids = plan.workouts.flatMap((w: any) => w.exercises.map((e: any) => e.exercise_id));
    for (const bad of ['supino-reto', 'leg-press', 'agachamento', 'puxada', 'afundo', 'agachamento-goblet', 'cadeira-extensora']) expect(ids).not.toContain(bad);
    expect(plan.workouts).toHaveLength(3);
  });

  it('IA: saída válida é usada; inválida cai no template', async () => {
    const valid = {
      workouts: ['A', 'B', 'C', 'D'].map((code) => ({ code, name: `Treino ${code}`, focus: [], exercises: [
        { exercise_id: 'supino-halter', sets: 3, rep_min: 8, rep_max: 12, rest_seconds: 90 },
        { exercise_id: 'remada-halter', sets: 3, rep_min: 8, rep_max: 12, rest_seconds: 90 },
      ] })),
      coach_note: 'Plano da IA',
    };
    setAIProvider({ ...noneProvider, name: 'fake', model: 'fake-1', generatePlan: async () => valid });
    const a = await onboarded();
    expect(a.plan.generated_by).toBe('llm');
    expect(a.plan.coach_note).toBe('Plano da IA');
    // inventou exercício → template
    setAIProvider({ ...noneProvider, name: 'fake', model: 'fake-1', generatePlan: async () => ({ ...valid, workouts: valid.workouts.map((w) => ({ ...w, exercises: [{ exercise_id: 'exercicio-inventado', sets: 3, rep_min: 8, rep_max: 12, rest_seconds: 90 }, ...w.exercises] })) }) });
    const b = await onboarded();
    expect(b.plan.generated_by).toBe('template');
    setAIProvider(null);
  });

  it('job tem dono e edição manual pede confirmação', async () => {
    const { c, profileId, plan } = await onboarded();
    const g = await c.post(`/profiles/${profileId}/plans/generate`);
    const outro = await client();
    expect((await outro.get(`/jobs/${g.body.job_id}`)).status).toBe(404);
    await processQueue();
    expect((await c.get(`/jobs/${g.body.job_id}`)).body.status).toBe('done');
    const cur = (await c.get(`/profiles/${profileId}/plans/current`)).body;
    const w = cur.workouts[0];
    const edited = await c.put(`/plan-workouts/${w.id}/exercises`, { exercises: w.exercises.slice(0, 2).map((e: any) => ({ exercise_id: e.exercise_id, sets: 2, rep_min: 10, rep_max: 12, rest_seconds: 60 })) });
    expect(edited.body.exercises).toHaveLength(2);
    expect((await c.post(`/profiles/${profileId}/plans/generate`)).body.error).toBe('plan_edited');
    const restored = await c.post(`/plans/${cur.id}/restore`);
    expect(restored.body.workouts[0].exercises.length).toBe(w.exercises.length);
    expect(restored.body.edited_by_user).toBe(false);
    expect(plan).toBeTruthy();
  });
});

describe('treino offline, recordes e progressão', () => {
  it('rotação: treinar outro treino no lugar do previsto reorganiza a fila', async () => {
    const { c, profileId, plan } = await onboarded();
    const byCode = Object.fromEntries(plan.workouts.map((w: any) => [w.code, w]));
    const codes = plan.workouts.map((w: any) => w.code);
    expect(codes.length).toBeGreaterThanOrEqual(3);
    await doWorkout(c, profileId, byCode[codes[0]], { startedMsAgo: 3 * 86400_000 });
    await doWorkout(c, profileId, byCode[codes[1]], { startedMsAgo: 2 * 86400_000 });
    // o previsto agora era o 3º; a pessoa repetiu o 2º
    await doWorkout(c, profileId, byCode[codes[1]], { startedMsAgo: 1 * 86400_000 });
    const t = (await c.get(`/profiles/${profileId}/today`)).body;
    expect((t.today_workout ?? t.next_workout).code).toBe(codes[2]);
  });

  it('cancelar treino em andamento apaga a sessão; concluído não', async () => {
    const { c, profileId, plan } = await onboarded();
    const w = plan.workouts[0];
    const sid = randomUUID();
    await c.put(`/profiles/${profileId}/sessions/${sid}`, { plan_workout_id: w.id, started_at: iso(600_000) });
    await c.put(`/sessions/${sid}/sets/${randomUUID()}`, { exercise_id: w.exercises[0].exercise_id, order: 0, set_index: 0, kg: 20, reps: 10, done_at: iso(300_000) });
    const outro = await client();
    expect((await outro.del(`/sessions/${sid}`)).status).toBe(404);
    expect((await c.del(`/sessions/${sid}`)).status).toBe(204);
    expect((await c.get(`/sessions/${sid}`)).status).toBe(404);
    expect((await c.del(`/sessions/${sid}`)).status).toBe(204); // reenvio da fila
    const { sid: done } = await doWorkout(c, profileId, w);
    expect((await c.del(`/sessions/${done}`)).body.error).toBe('session_finished');
  });

  it('sessão e séries idempotentes, último valor vence por done_at', async () => {
    const { c, profileId, plan } = await onboarded();
    const w = plan.workouts[0];
    const sid = randomUUID();
    expect((await c.put(`/profiles/${profileId}/sessions/${sid}`, { plan_workout_id: w.id, started_at: iso(600_000) })).status).toBe(201);
    expect((await c.put(`/profiles/${profileId}/sessions/${sid}`, { plan_workout_id: w.id, started_at: iso(600_000) })).status).toBe(200);
    const setId = randomUUID();
    const body = { exercise_id: 'supino-reto', order: 0, set_index: 0, kg: 40, reps: 10, done_at: iso(300_000) };
    await c.put(`/sessions/${sid}/sets/${setId}`, body);
    await c.put(`/sessions/${sid}/sets/${setId}`, body); // reenvio da fila
    // chega atrasado um valor mais antigo: ignorado
    expect((await c.put(`/sessions/${sid}/sets/${setId}`, { ...body, kg: 20, done_at: iso(500_000) })).body.applied).toBe(false);
    await c.put(`/sessions/${sid}/sets/${setId}`, { ...body, kg: 42.5, done_at: iso(200_000) });
    const d = (await c.get(`/sessions/${sid}`)).body;
    expect(d.sets_done).toBe(1);
    expect(d.exercises[0].sets[0].kg).toBe(42.5);
    expect((await c.put(`/sessions/${sid}/sets/${randomUUID()}`, { ...body, done_at: iso(8 * 86400_000) })).body.error).toBe('time_too_old');
    // outra conta não escreve na sessão
    const outro = await client();
    expect((await outro.put(`/sessions/${sid}/sets/${randomUUID()}`, body)).status).toBe(404);
  });

  it('fechamento: volume, recordes, progressão e sequência', async () => {
    const { c, profileId, plan } = await onboarded();
    const A = plan.workouts[0];
    const first = await doWorkout(c, profileId, A, { startedMsAgo: 3 * 86400_000 });
    expect(first.summary.records).toHaveLength(0); // primeira vez = referência
    expect(first.summary.volume_kg).toBeGreaterThan(0);
    expect(first.summary.sets_done).toBe(first.summary.sets_planned);
    // repetir o fechamento devolve o mesmo resumo
    expect((await c.post(`/sessions/${first.sid}/finish`, { finished_at: iso() })).body.volume_kg).toBe(first.summary.volume_kg);
    const A2 = (await c.get(`/plan-workouts/${A.id}`)).body;
    const second = await doWorkout(c, profileId, A2, { startedMsAgo: 2 * 3600_000 });
    // fechou o topo 2× seguidas → sobe a carga do supino
    const sup = second.summary.next_targets.find((t: any) => t.exercise_id === 'supino-reto');
    expect(sup.reason).toBe('subir');
    expect(sup.to_kg).toBe(sup.from_kg + 2.5);
    // terceira com mais carga = recorde novo
    const A3 = (await c.get(`/plan-workouts/${A.id}`)).body;
    const third = await doWorkout(c, profileId, A3, { startedMsAgo: 3600_000 });
    expect(third.summary.records.some((r: any) => r.exercise_id === 'supino-reto' && r.delta_kg === 2.5)).toBe(true);
    const recs = (await c.get(`/profiles/${profileId}/records`)).body.items;
    expect(recs.find((r: any) => r.exercise_id === 'supino-reto').kg).toBe(sup.to_kg);
    const hist = (await c.get(`/profiles/${profileId}/sessions`)).body.items;
    expect(hist).toHaveLength(3);
    // gasto médio estimado: faixa coerente, igual no resumo, no detalhe e no histórico
    const en = first.summary.energy;
    expect(en.kcal).toBeGreaterThan(50);
    expect(en.low).toBeLessThan(en.kcal);
    expect(en.high).toBeGreaterThan(en.kcal);
    expect((await c.get(`/sessions/${first.sid}`)).body.energy.kcal).toBe(en.kcal);
    expect(hist.find((h: any) => h.id === first.sid).kcal_estimate).toBe(en.kcal);
  });

  it('"pesado" mantém a carga', async () => {
    const { c, profileId, plan } = await onboarded();
    const A = plan.workouts[0];
    await doWorkout(c, profileId, A, { startedMsAgo: 2 * 86400_000 });
    const s = await doWorkout(c, profileId, (await c.get(`/plan-workouts/${A.id}`)).body, { feel: 'pesado', startedMsAgo: 3600_000 });
    expect(s.summary.next_targets.find((t: any) => t.exercise_id === 'supino-reto').reason).toBe('manter');
  });

  it('plano: aquecimento e alongamento, bi-set salvo e extras em casa com bola suíça', async () => {
    const { c, profileId, plan } = await onboarded({ anamnesis: { place: 'casa', home_equipment: ['elastico', 'bola_suica'] } });
    for (const w of plan.workouts) {
      expect(w.exercises[0].role).toBe('warmup');
      expect(w.exercises.at(-1).role).toBe('cooldown');
      expect(w.exercises[0].target_kg).toBeNull();
    }
    // em casa com elástico e bola, os principais incluem exercícios do catálogo ampliado
    const mainIds = plan.workouts.flatMap((w: any) => w.exercises.filter((e: any) => e.role === 'main').map((e: any) => e.exercise_id));
    expect(mainIds.some((id: string) => /^(wg|hx|fx)-/.test(id))).toBe(true);
    // bi-set: liga o 2º principal ao 3º e confere que volta do servidor
    const w = plan.workouts[0];
    const items = w.exercises.map((e: any, i: number) => ({ exercise_id: e.exercise_id, sets: e.sets, rep_min: e.rep_min, rep_max: e.rep_max, rest_seconds: e.rest_seconds, role: e.role, superset_next: i === 1 }));
    const r = await c.put(`/plan-workouts/${w.id}/exercises`, { exercises: items });
    expect(r.status).toBe(200);
    expect(r.body.exercises[1].superset_next).toBe(true);
    expect(r.body.exercises[0].superset_next).toBe(false);
    expect(r.body.exercises[0].role).toBe('warmup');
    // sem bola suíça, nenhum exercício que exige bola entra
    const { plan: p2 } = await onboarded({ anamnesis: { place: 'casa', home_equipment: ['elastico'] } });
    const all2 = p2.workouts.flatMap((x: any) => x.exercises.map((e: any) => e.exercise_id));
    for (const id of all2) expect((await c.get(`/exercises/${id}`)).body.equipment).not.toBe('Bola suíça');
    expect(profileId).toBeTruthy();
  });

  it('passo a passo pela IA: gera uma vez, guarda e não refaz', async () => {
    let calls = 0;
    setAIProvider({ ...noneProvider, name: 'fake', model: 'fake-1', exerciseGuide: async () => { calls++; return { cues: ['Fique em pé com os pés na largura do quadril', 'Suba controlando', 'Desça devagar'], mistakes: ['Usar embalo'] }; } });
    try {
      const c = await client();
      const g1 = (await c.post('/exercises/fx-zottman-curl/guide')).body;
      expect(g1.source).toBe('ia');
      expect(g1.cues).toHaveLength(3);
      const g2 = (await c.post('/exercises/fx-zottman-curl/guide')).body;
      expect(g2.cues).toEqual(g1.cues);
      expect(calls).toBe(1);
      const ex = (await c.get('/exercises/fx-zottman-curl')).body;
      expect(ex.cues_source).toBe('ia');
      // curado devolve o texto original sem chamar a IA
      expect((await c.post('/exercises/supino-reto/guide')).body.source).toBe('curado');
      expect(calls).toBe(1);
    } finally { setAIProvider(null); }
  });

  it('foto do prato: itens da IA viram alimentos da base, com calorias da tabela', async () => {
    const { c, profileId } = await onboarded({ plan: false });
    const img = 'A'.repeat(400);
    expect((await c.post(`/profiles/${profileId}/nutrition/photo`, { image: img })).body.error).toBe('ai_disabled');
    setAIProvider({ ...noneProvider, name: 'fake', model: 'fake-1', mealPhoto: async () => ({ items: [
      { name: 'arroz branco cozido', grams: 150, kcal: 999 }, { name: 'tilápia grelhada', grams: 120 }, { name: 'feijão carioca', grams: 100 }, { name: 'molho misterioso de marte', grams: 30, kcal: 50, protein_g: 1 },
    ], confidence: 'media', note: 'ok' }) });
    try {
      const r = (await c.post(`/profiles/${profileId}/nutrition/photo`, { image: img })).body;
      expect(r.items).toHaveLength(4);
      const arroz = r.items[0];
      expect(arroz.food_id).toBe('arroz');
      expect(arroz.kcal).toBe(Math.round(128.26 * 1.5)); // da TACO, não da IA
      expect(r.items[1].food_id).toBe('tilapia-grelhada');
      expect(r.items[2].matched).toBe(true);
      expect(r.items[3].matched).toBe(false);
      // registra com o peso estimado
      const today = new Date().toISOString().slice(0, 10);
      await c.put(`/profiles/${profileId}/nutrition/entries/${randomUUID()}`, { date: today, meal: 'almoco', food_id: 'tilapia-grelhada', qty: 1, portion_g: 120 });
      const day = (await c.get(`/profiles/${profileId}/nutrition/days/${today}`)).body;
      expect(day.meals.almoco[0].grams).toBe(120);
    } finally { setAIProvider(null); }
  });

  it('assistente (botão flutuante) recebe o contexto de alimentação do dia', async () => {
    const { c, profileId } = await onboarded({ plan: false });
    const today = new Date().toISOString().slice(0, 10);
    await c.put(`/profiles/${profileId}/nutrition/entries/${randomUUID()}`, { date: today, meal: 'almoco', food_id: 'frango', qty: 1, portion_g: 120 });
    let seen: any = null;
    setAIProvider({ ...noneProvider, name: 'fake', model: 'fake-1', chat: async (input) => { seen = input; return { text: 'Faltam uns 100 g de proteína.', actions: [] }; } });
    try {
      const r = await c.post(`/profiles/${profileId}/coach/messages`, { text: 'quanto falta de proteína hoje?', context: { screen: 'geral' } });
      expect(r.status).toBe(200);
      expect(seen.context.screen).toBe('geral');
      expect(seen.context.nutrition.meta.kcal).toBeGreaterThan(1000);
      expect(seen.context.nutrition.comido_hoje.proteina_g).toBeGreaterThan(30);
      expect(seen.context.nutrition.falta_hoje.proteina_g).toBe(seen.context.nutrition.meta.proteina_g - seen.context.nutrition.comido_hoje.proteina_g);
    } finally { setAIProvider(null); }
    // sem IA também responde com os números
    const r2 = (await c.post(`/profiles/${profileId}/coach/messages`, { text: 'quanto falta de proteína?', context: { screen: 'alimentacao' } })).body;
    expect(r2.text).toMatch(/proteína/);
  });

  it('busca de alimentos acha peixes e pratos comuns', async () => {
    const c = await client();
    const names = async (q: string) => (await c.get(`/foods?q=${encodeURIComponent(q)}`)).body.items.map((f: any) => f.name);
    expect((await names('tilapia')).some((n: string) => /Tilápia/.test(n))).toBe(true);
    expect((await names('peixe')).length).toBeGreaterThan(5);
    expect(await names('pão de queijo')).toContain('Pão de queijo');
    expect((await names('pizza')).length).toBeGreaterThanOrEqual(3);
    expect((await names('strogonof')).length).toBeGreaterThanOrEqual(1);
  });

  it('emagrecimento: aeróbico no fim de cada treino, antes do alongamento, e cabe no tempo', async () => {
    const { plan } = await onboarded({ anamnesis: { goal: 'emagrecimento', minutes_per_session: 60 } });
    for (const w of plan.workouts) {
      const roles = w.exercises.map((e: any) => e.role);
      const ci = roles.indexOf('cardio');
      expect(ci).toBeGreaterThan(0);
      expect(roles[ci + 1]).toBe('cooldown');
      const c = w.exercises[ci];
      expect(c.rep_max).toBe(20 * 60);
      expect(c.target).toBe('20 min');
      expect(w.est_minutes).toBeLessThanOrEqual(70);
    }
    // academia alterna os aparelhos
    expect(new Set(plan.workouts.map((w: any) => w.exercises.find((e: any) => e.role === 'cardio').exercise_id)).size).toBeGreaterThan(1);
    // em casa, iniciante: caminhada
    const { plan: casa } = await onboarded({ anamnesis: { goal: 'emagrecimento', place: 'casa', home_equipment: ['elastico'], experience: 'nunca', minutes_per_session: 45 } });
    expect(casa.workouts[0].exercises.find((e: any) => e.role === 'cardio').exercise_id).toBe('wg-walking');
    // hipertrofia: sem aeróbico
    const { plan: hip } = await onboarded();
    expect(hip.workouts.every((w: any) => !w.exercises.some((e: any) => e.role === 'cardio'))).toBe(true);
  });

  it('troca de exercício respeita limitação e local', async () => {
    const { c, profileId } = await onboarded({ plan: false, anamnesis: { limitations: ['ombro'] } });
    const subs = (await c.get(`/exercises/supino-reto/substitutes?place=academia&profile_id=${profileId}&current_kg=60`)).body.items;
    // todos os supinos forçam ombro → nenhum aparece
    expect(subs.every((s: any) => !['supino-halter', 'supino-maquina', 'supino-smith', 'supino-inclinado'].includes(s.exercise_id))).toBe(true);
    const free = await client();
    const all = (await free.get('/exercises/supino-reto/substitutes?place=academia&current_kg=60')).body.items;
    expect(all[0].similarity).toBeGreaterThanOrEqual(92);
    expect(all.find((s: any) => s.exercise_id === 'supino-halter').suggested_kg).toBe(24);
    const casa = (await free.get('/exercises/supino-reto/substitutes?place=casa')).body.items;
    expect(casa.every((s: any) => s.home_ok)).toBe(true);
  });

  it('variações incluem o catálogo ampliado, curados primeiro, e respeitam limitação', async () => {
    const free = await client();
    const subs = (await free.get('/exercises/rosca-direta/substitutes?place=academia')).body.items;
    expect(subs.length).toBe(12);
    expect(subs.some((s: any) => !s.curated)).toBe(true);
    // mesmo padrão (rosca) no topo; curados antes dos extras com a mesma nota
    expect(subs.slice(0, 5).every((s: any) => s.tag === 'mesmo padrão')).toBe(true);
    const firstExtra = subs.findIndex((s: any) => !s.curated);
    expect(subs.slice(0, firstExtra).every((s: any) => s.curated)).toBe(true);
    // com limitação no ombro, nenhum extra de empurrar entra como variação do supino
    const { c, profileId } = await onboarded({ plan: false, anamnesis: { limitations: ['ombro'] } });
    const lim = (await c.get(`/exercises/supino-reto/substitutes?place=academia&profile_id=${profileId}`)).body.items;
    for (const s of lim.filter((x: any) => !x.curated)) {
      const ex = (await c.get(`/exercises/${s.exercise_id}`)).body;
      expect(ex.pattern).not.toMatch(/^empurrar/);
    }
  });

  it('dor forte bloqueia a região por 14 dias', async () => {
    const { c, profileId, plan } = await onboarded();
    const sid = randomUUID();
    await c.put(`/profiles/${profileId}/sessions/${sid}`, { plan_workout_id: plan.workouts[2].id, started_at: iso(60_000) });
    const r = await c.post(`/sessions/${sid}/pain-reports`, { exercise_id: 'agachamento', region: 'joelho', intensity: 'forte', action: 'swap' });
    expect(r.body.action).toBe('skip');
    expect(r.body.recommend_professional).toBe(true);
    const p = (await c.get(`/profiles/${profileId}`)).body;
    expect(p.temp_limitations[0].region).toBe('joelho');
    // o gerador passa a evitar o joelho
    await c.post(`/profiles/${profileId}/plans/generate`);
    await processQueue();
    const ids = (await c.get(`/profiles/${profileId}/plans/current`)).body.workouts.flatMap((w: any) => w.exercises.map((e: any) => e.exercise_id));
    expect(ids).not.toContain('agachamento');
    expect(ids).not.toContain('leg-press');
  });

  it('sessão abandonada fecha sozinha', async () => {
    const { c, profileId, plan } = await onboarded();
    const sid = randomUUID();
    await c.put(`/profiles/${profileId}/sessions/${sid}`, { plan_workout_id: plan.workouts[0].id, started_at: iso(6.5 * 3600_000) });
    await c.put(`/sessions/${sid}/sets/${randomUUID()}`, { exercise_id: 'supino-reto', order: 0, set_index: 0, kg: 40, reps: 10, done_at: iso(6.4 * 3600_000) });
    await closeStaleSessions();
    const [s] = await db.select().from(sessions).where(eq(sessions.id, sid));
    expect(s.status).toBe('incomplete');
  });
});

describe('hoje e progresso', () => {
  it('agregador da aba Hoje e gráficos', async () => {
    const { c, profileId, plan } = await onboarded();
    const t0 = (await c.get(`/profiles/${profileId}/today`)).body;
    expect(t0.has_plan).toBe(true);
    expect(t0.coach_note).toBeTruthy();
    expect(t0.week.days).toHaveLength(7);
    expect(t0.level.name).toBe('Intermediário');
    expect(t0.nutrition.goal).toBeGreaterThan(1500);
    await doWorkout(c, profileId, plan.workouts[0], { startedMsAgo: 3600_000 });
    const t1 = (await c.get(`/profiles/${profileId}/today`)).body;
    expect(t1.streak_days).toBe(1);
    expect(t1.week.done).toBe(1);
    const loads = (await c.get(`/profiles/${profileId}/progress/loads?exercise_id=supino-reto&weeks=8`)).body.points;
    expect(loads).toHaveLength(8);
    expect(loads.at(-1).best_kg).toBeGreaterThan(0);
    const mus = (await c.get(`/profiles/${profileId}/progress/muscles`)).body.muscles;
    expect(mus.peito).toBe('hi');
    const sum = (await c.get(`/profiles/${profileId}/progress/summary`)).body;
    expect(sum.workouts_this_month).toBeGreaterThanOrEqual(1);
    expect(sum.chart_exercises[0].exercise_id).toBeTruthy();
    const month = new Date().toISOString().slice(0, 7);
    expect((await c.get(`/profiles/${profileId}/sessions/calendar?month=${month}`)).body.count).toBeGreaterThanOrEqual(0);
  });
});

describe('alimentação', () => {
  it('registro idempotente, totais do servidor, desfazer e semana', async () => {
    const { c, profileId } = await onboarded({ plan: false });
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
    const eid = randomUUID();
    const add = { date: today, meal: 'cafe', food_id: 'ovo', qty: 2 };
    await c.put(`/profiles/${profileId}/nutrition/entries/${eid}`, add);
    await c.put(`/profiles/${profileId}/nutrition/entries/${eid}`, add);
    await c.post(`/profiles/${profileId}/nutrition/entries`, { client_id: randomUUID(), date: today, meal: 'almoco', food_id: 'arroz', qty: 1.5 });
    let day = (await c.get(`/profiles/${profileId}/nutrition/days/${today}`)).body;
    expect(day.meals.cafe).toHaveLength(1);
    expect(day.meals.cafe[0].kcal).toBe(146); // 100 g de ovo cozido (TACO)
    expect(day.totals.kcal).toBe(146 + 192);
    await c.del(`/nutrition/entries/${eid}`);
    day = (await c.get(`/profiles/${profileId}/nutrition/days/${today}`)).body;
    expect(day.meals.cafe).toHaveLength(0);
    await c.put(`/profiles/${profileId}/nutrition/entries/${eid}`, add); // desfazer
    expect((await c.get(`/profiles/${profileId}/nutrition/days/${today}`)).body.meals.cafe).toHaveLength(1);
    const week = (await c.get(`/profiles/${profileId}/nutrition/weeks/current`)).body;
    expect(week.days).toHaveLength(7);
    expect(week.days_logged).toBe(1);
    const busca = (await c.get('/foods?q=feijao carioca')).body.items;
    expect(busca[0].id).toBe('feijao');
    expect((await c.get('/foods?q=FRANGO')).body.items.length).toBeGreaterThan(3);
    const freq = (await c.get(`/profiles/${profileId}/foods/frequent`)).body.items;
    expect(freq.map((f: any) => f.id)).toContain('ovo');
    const g = await c.put(`/profiles/${profileId}/nutrition/goal`, { kcal: 2100 });
    expect(g.body.source).toBe('manual');
  });
});

describe('personal (chat)', () => {
  it('emergência não vai para a IA, ações são filtradas e há limite diário', async () => {
    const { c, profileId } = await onboarded({ plan: false });
    const em = await c.post(`/profiles/${profileId}/coach/messages`, { text: 'estou com dor no peito e falta de ar', context: { screen: 'exec' } });
    expect(em.body.safety).toBe(true);
    expect(em.body.text).toMatch(/192/);
    setAIProvider({ ...noneProvider, name: 'fake', model: 'x', chat: async () => ({ text: 'ok', actions: [{ name: 'bump_remaining_sets', args: { kg_delta: 50 } } as any, { name: 'suggest_swap', args: { exercise_id: 'nao-existe' } } as any, { name: 'apagar_conta', args: {} } as any] }) });
    const m = await c.post(`/profiles/${profileId}/coach/messages`, { text: 'quero mais difícil', context: { screen: 'exec', exercise_id: 'supino-reto' } });
    expect(m.body.actions).toEqual([{ name: 'bump_remaining_sets', args: { kg_delta: 5 } }]);
    setAIProvider(null);
    for (let i = 0; i < 8; i++) await c.post(`/profiles/${profileId}/coach/messages`, { text: `oi ${i}` });
    const blocked = await c.post(`/profiles/${profileId}/coach/messages`, { text: 'mais uma' });
    expect(blocked.status).toBe(402);
    expect(blocked.body.error).toBe('coach_limit');
    const hist = (await c.get(`/profiles/${profileId}/coach/messages`)).body.items;
    expect(hist.length).toBeGreaterThanOrEqual(20);
  });

  it('streaming SSE', async () => {
    const { c, profileId } = await onboarded({ plan: false });
    const r = await c.post(`/profiles/${profileId}/coach/messages`, { text: 'como faço?', context: { screen: 'exec', exercise_id: 'agachamento' } }, { accept: 'text/event-stream' });
    expect(r.raw.headers['content-type']).toContain('text/event-stream');
    expect(r.raw.body).toContain('event: done');
  });
});

describe('família, push, exportação, sync e exclusão', () => {
  it('convite: convidado só vê o próprio perfil; titular não lê os dados dele', async () => {
    const dono = await onboarded({ plan: false });
    const inv = await dono.c.post('/invites', { name: 'Bruna' });
    expect(inv.body.code).toMatch(/^TREINO-[A-Z2-9]{4}$/);
    const bruna = await client();
    const acc = await bruna.post(`/invites/${inv.body.code.toLowerCase()}/accept`, { name: 'Bruna', palette: 'orquidea' });
    expect(acc.status).toBe(201);
    expect((await bruna.post(`/invites/${inv.body.code}/accept`, { name: 'Outra' })).status).toBe(404); // convite já usado
    const list = (await bruna.get('/profiles')).body;
    expect(list.profiles).toHaveLength(1);
    expect((await bruna.get(`/profiles/${dono.profileId}`)).status).toBe(404);
    const ownerList = (await dono.c.get('/profiles')).body;
    expect(ownerList.family.map((f: any) => f.name)).toContain('Bruna');
    expect((await dono.c.get(`/profiles/${acc.body.id}/today`)).status).toBe(404);
    expect((await dono.c.del(`/profiles/${acc.body.id}`)).status).toBe(204); // titular remove
    expect((await bruna.get('/profiles')).body.profiles).toHaveLength(0);
    const sync = (await bruna.get('/sync')).body;
    expect(sync.deleted.some((d: any) => d.entity === 'profile' && d.id === acc.body.id)).toBe(true);
  });

  it('fim do descanso por push', async () => {
    const { c, profileId } = await onboarded({ plan: false });
    await c.post('/push/subscriptions', { profile_id: profileId, endpoint: 'https://push.example.com/abc', keys: { p256dh: 'k', auth: 'a' } });
    const t = await c.post('/push/rest-timer', { profile_id: profileId, fire_at: iso(-1000) });
    expect(t.status).toBe(201);
    const before = sentPushes.length;
    await new Promise((r) => setTimeout(r, 1100));
    expect(await sendDuePushes()).toBe(1);
    expect(sentPushes.length).toBe(before + 1);
  });

  it('exportação completa e link assinado', async () => {
    const { c } = await onboarded();
    const e = await c.post('/me/exports');
    expect(e.status).toBe(202);
    await processQueue();
    const s = (await c.get(`/me/exports/${e.body.export_id}`)).body;
    expect(s.status).toBe('done');
    const url = new URL(s.download_url);
    const a = await getApp();
    const file = await a.inject({ method: 'GET', url: url.pathname + url.search });
    expect(file.statusCode).toBe(200);
    const data = JSON.parse(file.body);
    expect(data.anamneses[0].data.goal).toBe('hipertrofia');
    expect(data.plans.length).toBe(1);
    expect((await a.inject({ method: 'GET', url: url.pathname + '?token=errado-123456' })).statusCode).toBe(401);
  });

  it('exclusão exige login recente ou senha e libera o e-mail', async () => {
    const { c } = await onboarded();
    const a = await getApp();
    expect((await c.del('/me', {})).status).toBe(204); // token recém-emitido
    expect((await c.get('/me')).status).toBe(401);
    expect((await a.inject({ method: 'POST', url: '/auth/login', payload: { email: c.email, password: c.password } })).statusCode).toBe(401);
    expect((await a.inject({ method: 'POST', url: '/auth/signup', payload: { email: c.email, password: 'de-novo-123' } })).statusCode).toBe(201);
  });

  it('webhook do Stripe valida assinatura e é idempotente', async () => {
    const c = await client();
    const a = await getApp();
    const evt = { id: 'evt_1', type: 'customer.subscription.updated', data: { object: { id: 'sub_1', customer: 'cus_1', status: 'active', metadata: { account_id: c.account.id, plan_id: 'anual' }, current_period_end: Math.floor(Date.now() / 1000) + 86400 * 365 } } };
    const raw = JSON.stringify(evt);
    const t = Math.floor(Date.now() / 1000);
    const sig = `t=${t},v1=${createHmac('sha256', 'whsec_test').update(`${t}.${raw}`).digest('hex')}`;
    expect((await a.inject({ method: 'POST', url: '/billing/webhook', payload: raw, headers: { 'content-type': 'application/json', 'stripe-signature': 't=1,v1=00' } })).statusCode).toBe(401);
    expect((await a.inject({ method: 'POST', url: '/billing/webhook', payload: raw, headers: { 'content-type': 'application/json', 'stripe-signature': sig } })).json().received).toBe(true);
    expect((await a.inject({ method: 'POST', url: '/billing/webhook', payload: raw, headers: { 'content-type': 'application/json', 'stripe-signature': sig } })).json().duplicate).toBe(true);
    expect((await c.get('/me')).body.entitlements.tier).toBe('individual');
  });

  it('catálogo público com cache e busca sem acento', async () => {
    const a = await getApp();
    const r = await a.inject({ method: 'GET', url: '/exercises?q=bench' });
    expect(r.json().items.map((i: any) => i.id)).toContain('supino-reto');
    const again = await a.inject({ method: 'GET', url: '/exercises?q=bench', headers: { 'if-none-match': r.headers.etag as string } });
    expect(again.statusCode).toBe(304);
    const ex = (await a.inject({ method: 'GET', url: '/exercises/supino-reto' })).json();
    expect(ex.media.start_url).toMatch(/free-exercise-db/);
    expect((await a.inject({ method: 'GET', url: '/exercises?all=true&per_page=100' })).json().items.length).toBe(100);
    expect((await a.inject({ method: 'GET', url: '/legal/termos' })).json().version).toBe(TERMS_VERSION);
  });

  it('catálogo ampliado: traduzido, com categoria e mídia das três bases', async () => {
    const a = await getApp();
    const get = async (url: string) => (await a.inject({ method: 'GET', url })).json();
    // biblioteca padrão continua só com os curados; com all=true entram os ~1.600 extras
    expect((await get('/exercises?q=rosca%20zottman')).items).toHaveLength(0);
    const zottman = (await get('/exercises?all=true&q=rosca%20zottman')).items;
    expect(zottman.map((i: any) => i.name)).toContain('Rosca Zottman');
    expect(zottman[0].curated).toBe(false);
    // busca pelo nome em inglês também funciona
    expect((await get('/exercises?all=true&q=zottman%20curl')).items.length).toBeGreaterThan(0);
    // categoria e filtro de mídia
    const along = (await get('/exercises?all=true&category=alongamento&per_page=100')).items;
    expect(along.length).toBeGreaterThan(50);
    expect(along.every((i: any) => i.category === 'alongamento')).toBe(true);
    const withMedia = (await get('/exercises?all=true&with_media=true&muscle=Peito&per_page=100')).items;
    expect(withMedia.every((i: any) => i.thumb_url)).toBe(true);
    // free-exercise-db: 2 fotos · workout-guide: 3 quadros PNG
    expect((await get('/exercises/fx-zottman-curl')).media).toMatchObject({ start_url: expect.stringMatching(/free-exercise-db/), end_url: expect.any(String), mid_url: null });
    const wg = await get('/exercises/wg-hip-airplane');
    expect(wg.name).toBe('Avião de quadril');
    expect(wg.media.mid_url).toMatch(/workout-guide@.*frame-2\.png$/);
    expect(wg.media.license).toBe('CC BY-SA 4.0');
    // exercício sem imagem não entra no catálogo
    expect((await a.inject({ method: 'GET', url: '/exercises/hx-0007' })).statusCode).toBe(404);
    const all = (await get('/exercises?all=true&per_page=100&page=5')).items;
    expect(all.every((i: any) => i.thumb_url)).toBe(true);
    // paginação percorre o catálogo inteiro
    const page = (await get('/exercises?all=true&per_page=100&page=3')).items;
    expect(page.length).toBe(100);
  });

  it('extra do catálogo pode entrar no treino do usuário', async () => {
    const { c, plan } = await onboarded();
    const w = plan.workouts[0];
    const items = [...w.exercises.map((e: any) => ({ exercise_id: e.exercise_id, sets: e.sets, rep_min: e.rep_min, rep_max: e.rep_max, rest_seconds: e.rest_seconds })),
      { exercise_id: 'wg-hip-airplane', sets: 2, rep_min: 8, rep_max: 10, rest_seconds: 45 }];
    const r = await c.put(`/plan-workouts/${w.id}/exercises`, { exercises: items });
    expect(r.status).toBe(200);
    expect(r.body.exercises.map((e: any) => e.exercise_id)).toContain('wg-hip-airplane');
  });
});
