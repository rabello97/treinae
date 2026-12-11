import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getApp, onboarded, randomUUID, ANAMNESIS } from './helpers.js';
import { sqlClient } from '../src/db/client.js';

beforeAll(async () => { await getApp(); });
afterAll(async () => { const a = await getApp(); await a.close(); await sqlClient.end(); });

const PREFS = { meals_per_day: 4, restrictions: [], likes: ['pao', 'ovo', 'arroz', 'feijao', 'frango', 'carne', 'banana', 'salada'], dislikes: ['taco-319'], budget: 'moderado', routine: 'cozinho' };

describe('cardápio', () => {
  it('exige entrevista e consentimento; gera dentro da meta com o que a pessoa come', async () => {
    const { c, profileId } = await onboarded({ plan: false });
    expect((await c.post(`/profiles/${profileId}/meal-plan/generate`, {})).body.error).toBe('preferences_required');
    expect((await c.put(`/profiles/${profileId}/nutrition/preferences`, PREFS)).status).toBe(200);
    const plan = (await c.post(`/profiles/${profileId}/meal-plan/generate`, {})).body;
    expect(plan.meals.map((m: any) => m.key)).toEqual(['cafe', 'almoco', 'lanche', 'jantar']);
    // dentro de ±10% da meta de calorias e ao menos 85% da proteína
    expect(Math.abs(plan.totals.kcal - plan.goal.kcal) / plan.goal.kcal).toBeLessThan(0.1);
    expect(plan.totals.protein_g).toBeGreaterThan(plan.goal.protein_g * 0.85);
    const ids = plan.meals.flatMap((m: any) => m.items.map((i: any) => i.food_id));
    expect(ids).toContain('arroz'); expect(ids).toContain('feijao'); expect(ids).toContain('frango'); expect(ids).toContain('pao');
    expect(ids).not.toContain('taco-319'); // não come sardinha
    expect(plan.meals[0].items[0].measure).toMatch(/pão francês/);
    // com duas proteínas marcadas, almoço e jantar alternam
    const prot = plan.meals.filter((m: any) => ['almoco', 'jantar'].includes(m.key)).map((m: any) => m.items.find((i: any) => i.role === 'proteina')?.food_id);
    expect(new Set(prot).size).toBe(2);
  });

  it('respeita vegano, sem glúten e orçamento', async () => {
    const { c, profileId } = await onboarded({ plan: false });
    await c.put(`/profiles/${profileId}/nutrition/preferences`, { meals_per_day: 5, restrictions: ['vegano', 'sem_gluten'], likes: [], dislikes: [], budget: 'livre', routine: 'pratico' });
    const plan = (await c.post(`/profiles/${profileId}/meal-plan/generate`, {})).body;
    expect(plan.meals).toHaveLength(5);
    const ids = plan.meals.flatMap((m: any) => m.items.map((i: any) => i.food_id));
    for (const bad of ['frango', 'carne', 'ovo', 'queijo', 'iogurte', 'pao', 'macarrao', 'leite', 'cafe', 'whey']) expect(ids).not.toContain(bad);
    expect(ids.some((i: string) => ['taco-584', 'feijao', 'taco-567', 'taco-577'].includes(i))).toBe(true);
    const cheap = await onboarded({ plan: false });
    await cheap.c.put(`/profiles/${cheap.profileId}/nutrition/preferences`, { ...PREFS, likes: [], budget: 'economico' });
    const p2 = (await cheap.c.post(`/profiles/${cheap.profileId}/meal-plan/generate`, {})).body;
    expect(p2.meals.flatMap((m: any) => m.items.map((i: any) => i.food_id))).not.toContain('whey');
  });

  it('troca de alimento equivalente, variar e registrar no diário', async () => {
    const { c, profileId } = await onboarded({ plan: false });
    await c.put(`/profiles/${profileId}/nutrition/preferences`, PREFS);
    const plan = (await c.post(`/profiles/${profileId}/meal-plan/generate`, {})).body;
    const almoco = plan.meals.find((m: any) => m.key === 'almoco');
    const frango = almoco.items.find((i: any) => i.role === 'proteina');
    const alts = (await c.get(`/profiles/${profileId}/meal-plan/items/${frango.id}/alternatives`)).body.items;
    expect(alts.length).toBeGreaterThan(2);
    const carne = alts.find((a: any) => a.food_id === 'carne');
    // troca mantém a proteína parecida
    expect(Math.abs(carne.protein_g - frango.protein_g)).toBeLessThan(8);
    const after = (await c.put(`/profiles/${profileId}/meal-plan/items/${frango.id}`, { food_id: 'carne' })).body;
    expect(after.meals.find((m: any) => m.key === 'almoco').items.find((i: any) => i.role === 'proteina').food_id).toBe('carne');
    expect((await c.put(`/profiles/${profileId}/meal-plan/items/${frango.id}`, { food_id: 'banana' })).body.error).toBe('invalid_swap');
    const varied = (await c.post(`/profiles/${profileId}/meal-plan/generate`, { vary: true })).body;
    expect(varied.id).not.toBe(plan.id);
    const ids = almoco.items.map(() => randomUUID());
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
    const vAlmoco = varied.meals.find((m: any) => m.key === 'almoco');
    const log = await c.post(`/profiles/${profileId}/meal-plan/meals/almoco/log`, { date: today, entry_ids: vAlmoco.items.map(() => randomUUID()).concat(ids).slice(0, vAlmoco.items.length) });
    expect(log.status).toBe(201);
    const day = (await c.get(`/profiles/${profileId}/nutrition/days/${today}`)).body;
    expect(day.meals.almoco).toHaveLength(vAlmoco.items.length);
    expect(Math.abs(day.totals.kcal - vAlmoco.kcal)).toBeLessThanOrEqual(3);
    const cat = (await c.get('/diet/foods')).body.items;
    expect(cat.length).toBeGreaterThan(40);
  });

  it('o que a pessoa marcou entra mesmo fora do orçamento', async () => {
    const { c, profileId } = await onboarded({ plan: false });
    await c.put(`/profiles/${profileId}/nutrition/preferences`, { meals_per_day: 4, restrictions: ['vegetariano'], likes: ['taco-52', 'ovo', 'taco-1', 'taco-567', 'taco-584'], dislikes: [], budget: 'moderado', routine: 'cozinho' });
    const plan = (await c.post(`/profiles/${profileId}/meal-plan/generate`, {})).body;
    const almoco = plan.meals.find((m: any) => m.key === 'almoco');
    expect(almoco.items.find((i: any) => i.role === 'proteina').food_id).toBe('taco-584'); // tofu é caro, mas foi marcado
    expect(almoco.items[0].name).toBe('Arroz integral'); // nome de prato, não de tabela
  });

  it('semana, cardápio da casa com porções por pessoa e lista de compras', async () => {
    const { c, profileId } = await onboarded({ plan: false, anamnesis: { goal: 'emagrecimento' } });
    await c.put(`/profiles/${profileId}/nutrition/preferences`, { ...PREFS, routine: 'marmita' });
    const b = await c.post('/profiles', { name: 'Bruna', palette: 'orquidea', health_consent: true });
    await c.put(`/profiles/${b.body.id}/anamnesis`, { ...ANAMNESIS, goal: 'emagrecimento', sex: 'F', height_cm: 162, weight_kg: 68 });
    const mine = (await c.post(`/profiles/${profileId}/meal-plan/generate?day=0`, { with: [b.body.id] })).body;
    expect(mine.days).toBe(7);
    expect(mine.shared_with.map((x: any) => x.name)).toEqual(['Bruna']);
    // marmita: almoço de segunda = de quarta; dias da semana trazem café diferente em algum momento
    const day = async (pid: string, d: number) => (await c.get(`/profiles/${pid}/meal-plan?day=${d}`)).body;
    const [seg, qua, qui] = [mine, await day(profileId, 2), await day(profileId, 3)];
    const foods = (p: any, k: string) => p.meals.find((m: any) => m.key === k).items.map((i: any) => i.food_id).join();
    expect(foods(seg, 'almoco')).toBe(foods(qua, 'almoco'));
    expect(qui.day_label).toBe('Quinta');
    // Bruna: mesma comida, porções menores, dentro da meta dela
    const hers = await day(b.body.id, 0);
    expect(foods(hers, 'almoco')).toBe(foods(seg, 'almoco'));
    expect(hers.goal.kcal).toBeLessThan(mine.goal.kcal);
    expect(Math.abs(hers.totals.kcal - hers.goal.kcal) / hers.goal.kcal).toBeLessThan(0.12);
    // troca vale para os dois
    const frango = seg.meals.find((m: any) => m.key === 'almoco').items.find((i: any) => i.role === 'proteina');
    const alt = (await c.get(`/profiles/${profileId}/meal-plan/items/${frango.id}/alternatives`)).body.items[0];
    await c.put(`/profiles/${profileId}/meal-plan/items/${frango.id}`, { food_id: alt.food_id });
    const hers2 = await day(b.body.id, 0);
    expect(hers2.meals.find((m: any) => m.key === 'almoco').items.some((i: any) => i.food_id === alt.food_id)).toBe(true);
    // Bruna (sem entrevista) gera outra semana para a casa com as preferências do Rodrigo
    const again = await c.post(`/profiles/${b.body.id}/meal-plan/generate`, { vary: true });
    expect(again.status).toBe(201);
    expect(again.body.shared_with.map((x: any) => x.name)).toEqual(['Rodrigo']);
    // lista de compras soma os dois na semana
    const shop = (await c.get(`/profiles/${profileId}/meal-plan/shopping`)).body;
    expect(shop.people).toEqual(['Rodrigo', 'Bruna']);
    const all = shop.groups.flatMap((g: any) => g.items);
    expect(all.length).toBeGreaterThan(5);
    expect(all.every((i: any) => /\d/.test(i.buy))).toBe(true);
    // registrar refeição usa o dia de hoje
    const today = new Date().toISOString().slice(0, 10);
    const tday = await day(profileId, (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7);
    const cafe = tday.meals.find((m: any) => m.key === 'cafe');
    expect((await c.post(`/profiles/${profileId}/meal-plan/meals/cafe/log`, { date: today, entry_ids: cafe.items.map(() => randomUUID()) })).status).toBe(201);
    // sem acesso ao perfil → não entra no cardápio
    const outro = await onboarded({ plan: false });
    expect((await c.post(`/profiles/${profileId}/meal-plan/generate`, { with: [outro.profileId] })).status).toBe(404);
  });

  it('precisão: todo dia da semana fecha calorias e proteína, para os dois; tirar alimento reajusta o dia', async () => {
    const { c, profileId } = await onboarded({ plan: false, anamnesis: { goal: 'emagrecimento', weight_kg: 94, height_cm: 178 } });
    await c.put(`/profiles/${profileId}/nutrition/preferences`, { ...PREFS, likes: ['pao', 'taco-52', 'ovo', 'taco-490', 'taco-551', 'arroz', 'feijao', 'taco-567', 'frango', 'taco-398', 'carne', 'banana', 'taco-222', 'taco-235', 'salada', 'taco-91', 'batata-doce'], routine: 'marmita' });
    const b = await c.post('/profiles', { name: 'Bruna', palette: 'orquidea', health_consent: true });
    await c.put(`/profiles/${b.body.id}/anamnesis`, { ...ANAMNESIS, goal: 'emagrecimento', sex: 'F', height_cm: 163, weight_kg: 72 });
    await c.post(`/profiles/${profileId}/meal-plan/generate`, { with: [b.body.id] });
    for (const pid of [profileId, b.body.id]) {
      for (let d = 0; d < 7; d++) {
        const p = (await c.get(`/profiles/${pid}/meal-plan?day=${d}`)).body;
        const dk = Math.abs(p.totals.kcal - p.goal.kcal) / p.goal.kcal;
        expect(dk, `kcal dia ${d}`).toBeLessThan(0.05);
        expect(p.totals.protein_g / p.goal.protein_g, `proteína dia ${d}`).toBeGreaterThan(0.93);
        expect(p.totals.fat_g / p.goal.fat_g, `gordura dia ${d}`).toBeLessThan(1.2);
      }
    }
    // meta de emagrecimento: abaixo do gasto e nunca abaixo do mínimo
    const mine = (await c.get(`/profiles/${profileId}/meal-plan?day=0`)).body;
    expect(mine.goal.kcal).toBeLessThan(2400);
    expect(mine.goal.kcal).toBeGreaterThanOrEqual(1500);
    // tirar a fruta do café: sai para os dois e o dia continua na meta
    const cafe = mine.meals.find((m: any) => m.key === 'cafe');
    const fruta = cafe.items.find((i: any) => i.role === 'fruta');
    const after = (await c.del(`/profiles/${profileId}/meal-plan/items/${fruta.id}`)).body;
    expect(after.meals.find((m: any) => m.key === 'cafe').items.some((i: any) => i.id === fruta.id)).toBe(false);
    expect(Math.abs(after.totals.kcal - after.goal.kcal) / after.goal.kcal).toBeLessThan(0.05);
    const hers = (await c.get(`/profiles/${b.body.id}/meal-plan?day=0`)).body;
    expect(hers.meals.find((m: any) => m.key === 'cafe').items.some((i: any) => i.food_id === fruta.food_id && i.role === 'fruta')).toBe(false);
  });
});
