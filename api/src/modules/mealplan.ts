import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { and, asc, desc, eq, inArray, ne } from 'drizzle-orm';
import { db } from '../db/client.js';
import { foods, mealPlanItems, mealPlans, nutritionEntries, nutritionGoals, nutritionPreferences, profiles } from '../db/schema.js';
import { authenticate, profileAccess } from '../plugins/auth.js';
import { healthConsentGranted } from '../domain/stats.js';
import { DIET_FOODS, FIBER100, ROLE_LABEL, dietName } from '../seed/data/diet.js';
import { alternatives, balanceDay, buyLabel, buyName, buyNote, DIARY_MEAL, dietFood, generateWeek, itemFor, MEAL_LABEL, shoppingSkip, weekFromPicks, WEEKDAYS, type Nutrients, type PlanItem, type Prefs } from '../domain/mealplan.js';
import { refreshAutoGoal } from './profiles.js';
import { badRequest, forbidden, notFound } from '../lib/errors.js';
import { localDate } from '../lib/time.js';

const uuid = z.string().uuid();
const dietIds = DIET_FOODS.map((f) => f.id) as [string, ...string[]];
export const prefsSchema = z.object({
  meals_per_day: z.number().int().min(3).max(6),
  restrictions: z.array(z.enum(['vegetariano', 'vegano', 'sem_lactose', 'sem_gluten'])).max(4).default([]),
  likes: z.array(z.enum(dietIds)).max(80).default([]),
  dislikes: z.array(z.enum(dietIds)).max(80).default([]),
  budget: z.enum(['economico', 'moderado', 'livre']).default('moderado'),
  routine: z.enum(['cozinho', 'marmita', 'pratico']).default('cozinho'),
});

async function nutrientMap(ids?: string[]) {
  const rows = await db.select().from(foods).where(inArray(foods.id, ids ?? [...new Set(DIET_FOODS.map((f) => f.id))]));
  return { map: new Map<string, Nutrients>(rows.map((r) => [r.id, { id: r.id, name: r.name, kcal100: r.kcal100, protein100: r.protein100, carbs100: r.carbs100, fat100: r.fat100 }])), rows };
}

const fmtQty = (q: number) => {
  const whole = Math.floor(q + 1e-6), frac = q - whole;
  const f = frac > 0.7 ? '¾' : frac > 0.4 ? '½' : frac > 0.15 ? '¼' : '';
  return whole === 0 && f ? f : `${whole}${f}`;
};
// "1 pão francês (50 g)" · "1½ × pão francês (75 g)"
const measure = (foodId: string, role: string, grams: number) => {
  const f = dietFood(foodId, role);
  if (!f) return `${Math.round(grams)} g`;
  const q = Math.round((grams / f.unit.g) * 4) / 4;
  return q === 1 ? `1 ${f.unit.label} (${Math.round(grams)} g)` : `${fmtQty(q)} × ${f.unit.label} (${Math.round(grams)} g)`;
};

const weekday = (dateStr: string) => (new Date(`${dateStr}T12:00:00Z`).getUTCDay() + 6) % 7; // seg = 0
const todayIdx = (tz: string) => weekday(localDate(new Date(), tz));
const clampDay = (plan: { days: number }, day: number) => (plan.days > 1 ? Math.min(plan.days - 1, Math.max(0, day)) : 0);

// perfis que comem do mesmo cardápio (cardápio da casa)
async function groupPlans(plan: { id: string; groupId: string | null }) {
  if (!plan.groupId) return [];
  return db.select({ plan: mealPlans, name: profiles.name, profileId: profiles.id }).from(mealPlans).innerJoin(profiles, eq(profiles.id, mealPlans.profileId))
    .where(and(eq(mealPlans.groupId, plan.groupId), eq(mealPlans.status, 'active'), ne(mealPlans.id, plan.id)));
}

// Depois de trocar ou tirar um alimento, o dia é reajustado para continuar dentro da meta.
async function rebalance(planId: string, day: number) {
  const [plan] = await db.select().from(mealPlans).where(eq(mealPlans.id, planId));
  const rows = await db.select().from(mealPlanItems).where(and(eq(mealPlanItems.mealPlanId, planId), eq(mealPlanItems.day, day))).orderBy(asc(mealPlanItems.mealPosition), asc(mealPlanItems.position));
  if (!plan || !rows.length) return;
  const { map } = await nutrientMap([...new Set(rows.map((r) => r.foodId))]);
  const keys = [...new Set(rows.map((r) => r.meal))];
  const meals = keys.map((k) => ({ key: k, items: rows.filter((r) => r.meal === k).map((r) => ({ ...itemFor(r.meal, r.role as PlanItem['role'], dietFood(r.foodId, r.role)!, r.grams, map.get(r.foodId)!), _id: r.id })) }));
  const out = balanceDay(meals, { kcal: plan.kcal, proteinG: plan.proteinG, carbsG: plan.carbsG, fatG: plan.fatG }, map);
  for (const [mi, m] of out.entries()) for (const [ii, it] of m.items.entries()) {
    const orig = meals[mi].items[ii];
    if (it.grams !== orig.grams) await db.update(mealPlanItems).set({ grams: it.grams }).where(eq(mealPlanItems.id, orig._id));
  }
}

async function planView(planId: string, dayReq = 0) {
  const [plan] = await db.select().from(mealPlans).where(eq(mealPlans.id, planId));
  const day = clampDay(plan, dayReq);
  const items = await db.select().from(mealPlanItems).where(and(eq(mealPlanItems.mealPlanId, planId), eq(mealPlanItems.day, day))).orderBy(asc(mealPlanItems.mealPosition), asc(mealPlanItems.position));
  const { map } = await nutrientMap([...new Set(items.map((i) => i.foodId))]);
  const meals: { key: string; label: string; diary_meal: string; kcal: number; protein_g: number; items: unknown[] }[] = [];
  const totals = { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };
  let fiber = 0, fv = 0;
  for (const it of items) {
    fiber += ((FIBER100[it.foodId] ?? 0) * it.grams) / 100;
    if (it.role === 'vegetal' || it.role === 'fruta') fv += it.grams;
    let m = meals.find((x) => x.key === it.meal);
    if (!m) { m = { key: it.meal, label: MEAL_LABEL[it.meal] ?? it.meal, diary_meal: DIARY_MEAL[it.meal] ?? 'lanche', kcal: 0, protein_g: 0, items: [] }; meals.push(m); }
    const n = map.get(it.foodId)!;
    const k = it.grams / 100;
    const v = { id: it.id, food_id: it.foodId, name: dietName(it.foodId, n.name), role: it.role, role_label: ROLE_LABEL[it.role as keyof typeof ROLE_LABEL], grams: it.grams, measure: measure(it.foodId, it.role, it.grams), kcal: Math.round(n.kcal100 * k), protein_g: +(n.protein100 * k).toFixed(1), carbs_g: +(n.carbs100 * k).toFixed(1), fat_g: +(n.fat100 * k).toFixed(1) };
    m.items.push(v); m.kcal += v.kcal; m.protein_g += v.protein_g;
    totals.kcal += v.kcal; totals.protein_g += v.protein_g; totals.carbs_g += v.carbs_g; totals.fat_g += v.fat_g;
  }
  meals.forEach((m) => { m.protein_g = Math.round(m.protein_g); });
  const shared = await groupPlans(plan);
  const [cur] = await db.select().from(nutritionGoals).where(eq(nutritionGoals.profileId, plan.profileId));
  return {
    // meta mudou desde que o cardápio foi montado (peso novo, regra nova): o app oferece refazer
    goal_changed: !!cur && Math.abs(cur.kcal - plan.kcal) / plan.kcal > 0.03, current_goal: cur ? { kcal: cur.kcal, protein_g: cur.proteinG } : null,
    id: plan.id, created_at: plan.createdAt, days: plan.days, day, day_label: plan.days > 1 ? WEEKDAYS[day] : null,
    shared_with: shared.map((x) => ({ profile_id: x.profileId, name: x.name })),
    goal: { kcal: plan.kcal, protein_g: plan.proteinG, carbs_g: plan.carbsG, fat_g: plan.fatG },
    totals: { kcal: Math.round(totals.kcal), protein_g: Math.round(totals.protein_g), carbs_g: Math.round(totals.carbs_g), fat_g: Math.round(totals.fat_g) },
    // qualidade do dia: fibra (meta ≥ 14 g a cada 1.000 kcal, mínimo 25 g) e frutas+verduras (≥ 400 g, OMS)
    quality: { fiber_g: Math.round(fiber), fiber_goal_g: Math.round(Math.max(25, (14 * plan.kcal) / 1000)), fruits_veg_g: Math.round(fv), fruits_veg_goal_g: 400 },
    meals,
  };
}

async function currentPlan(profileId: string) {
  const [p] = await db.select().from(mealPlans).where(and(eq(mealPlans.profileId, profileId), eq(mealPlans.status, 'active'))).orderBy(desc(mealPlans.createdAt)).limit(1);
  return p ?? null;
}

export async function mealPlanRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();

  // Catálogo da entrevista, agrupado (público, quase estático)
  r.get('/diet/foods', { schema: { tags: ['cardápio'], security: [] } }, async (_req, reply) => {
    const { map } = await nutrientMap();
    const seen = new Set<string>();
    const items = DIET_FOODS.filter((f) => { if (seen.has(f.id) || !map.has(f.id)) return false; seen.add(f.id); return true; })
      .map((f) => ({ id: f.id, name: dietName(f.id, map.get(f.id)!.name), group: f.group, role: f.role, veg: f.veg, vegan: f.vegan, lactose: f.lactose, gluten: f.gluten, cost: f.cost }));
    reply.header('Cache-Control', 'public, max-age=86400');
    return { items };
  });

  r.register(async (auth) => {
    const a = auth.withTypeProvider<ZodTypeProvider>();
    a.addHook('preHandler', authenticate);

    a.get('/profiles/:id/nutrition/preferences', { schema: { tags: ['cardápio'], params: z.object({ id: uuid }) } }, async (req) => {
      const { profile } = await profileAccess(req, req.params.id);
      const [row] = await db.select().from(nutritionPreferences).where(eq(nutritionPreferences.profileId, profile.id));
      return row ? row.data : null;
    });

    a.put('/profiles/:id/nutrition/preferences', { schema: { tags: ['cardápio'], params: z.object({ id: uuid }), body: prefsSchema } }, async (req) => {
      const { profile } = await profileAccess(req, req.params.id);
      if (!(await healthConsentGranted(profile.id))) throw forbidden('consent_required', 'É preciso aceitar o uso dos dados de saúde');
      const data = { ...req.body, dislikes: req.body.dislikes.filter((d) => !req.body.likes.includes(d)) };
      await db.insert(nutritionPreferences).values({ profileId: profile.id, data }).onConflictDoUpdate({ target: nutritionPreferences.profileId, set: { data, updatedAt: new Date() } });
      return data;
    });

    // Gera (ou gera de novo, com outra combinação) o cardápio dentro da meta atual
    const goalOf = async (profileId: string) => {
      await refreshAutoGoal(profileId);
      const [goal] = await db.select().from(nutritionGoals).where(eq(nutritionGoals.profileId, profileId));
      return goal;
    };
    const genBody = z.object({ vary: z.boolean().default(false), with: z.array(uuid).max(5).optional() }).default({ vary: false });
    a.post('/profiles/:id/meal-plan/generate', { schema: { tags: ['cardápio'], params: z.object({ id: uuid }), querystring: z.object({ day: z.coerce.number().int().min(0).max(6).optional() }), body: genBody } }, async (req, reply) => {
      const { profile } = await profileAccess(req, req.params.id);
      const prev = await currentPlan(profile.id);
      let [pref] = await db.select().from(nutritionPreferences).where(eq(nutritionPreferences.profileId, profile.id));
      // quem come do cardápio da casa e não fez a entrevista usa as preferências de quem fez
      if (!pref && prev) {
        const ids = (await groupPlans(prev)).map((x) => x.profileId);
        if (ids.length) [pref] = await db.select().from(nutritionPreferences).where(inArray(nutritionPreferences.profileId, ids)).limit(1);
      }
      if (!pref) throw badRequest('preferences_required', 'Responda a entrevista alimentar antes');
      const goal = await goalOf(profile.id);
      const seed = req.body.vary && prev ? prev.seed + 1 : 0;
      const { map } = await nutrientMap();
      const prefs = pref.data as Prefs;
      const week = generateWeek({ kcal: goal.kcal, proteinG: goal.proteinG, carbsG: goal.carbsG, fatG: goal.fatG }, prefs, map, seed);
      // cardápio da casa: sem "with", mantém quem já dividia o cardápio com este perfil
      const memberIds = req.body.with ?? (prev ? (await groupPlans(prev)).map((x) => x.profileId) : []);
      const members: { q: { id: string }; g: typeof goal; week: typeof week }[] = [];
      for (const id of [...new Set(memberIds)].filter((x) => x !== profile.id)) {
        const { profile: q } = await profileAccess(req, id);
        const g = await goalOf(q.id);
        members.push({ q, g, week: weekFromPicks({ kcal: g.kcal, proteinG: g.proteinG, carbsG: g.carbsG, fatG: g.fatG }, prefs, map, week) });
      }
      const plan = await db.transaction(async (tx) => {
        const save = async (profileId: string, g: typeof goal, wk: typeof week, groupId: string | null) => {
          await tx.update(mealPlans).set({ status: 'archived' }).where(and(eq(mealPlans.profileId, profileId), eq(mealPlans.status, 'active')));
          const [p] = await tx.insert(mealPlans).values({ profileId, kcal: g.kcal, proteinG: g.proteinG, carbsG: g.carbsG, fatG: g.fatG, seed, days: 7, groupId }).returning();
          const rows = wk.flatMap((d) => d.meals.flatMap((m, mi) => m.items.map((it, i) => ({ mealPlanId: p.id, day: d.day, meal: m.key, mealPosition: mi, position: i, role: it.role, foodId: it.food_id, grams: it.grams }))));
          if (rows.length) await tx.insert(mealPlanItems).values(rows);
          return p;
        };
        const groupId = members.length ? crypto.randomUUID() : null;
        const p = await save(profile.id, goal, week, groupId);
        for (const m of members) await save(m.q.id, m.g, m.week, groupId);
        return p;
      });
      return reply.status(201).send(await planView(plan.id, req.query.day ?? todayIdx(profile.tz)));
    });

    a.get('/profiles/:id/meal-plan', { schema: { tags: ['cardápio'], params: z.object({ id: uuid }), querystring: z.object({ day: z.coerce.number().int().min(0).max(6).optional() }) } }, async (req) => {
      const { profile } = await profileAccess(req, req.params.id);
      const p = await currentPlan(profile.id);
      if (!p) throw notFound('no_meal_plan', 'Ainda não há cardápio');
      await refreshAutoGoal(profile.id);
      return planView(p.id, req.query.day ?? todayIdx(profile.tz));
    });

    // Lista de compras: soma a semana (ou os dias pedidos) de todos que comem do mesmo cardápio
    a.get('/profiles/:id/meal-plan/shopping', {
      schema: { tags: ['cardápio'], params: z.object({ id: uuid }), querystring: z.object({ from: z.coerce.number().int().min(0).max(6).default(0), to: z.coerce.number().int().min(0).max(6).default(6) }) },
    }, async (req) => {
      const { profile } = await profileAccess(req, req.params.id);
      const p = await currentPlan(profile.id);
      if (!p) throw notFound('no_meal_plan', 'Ainda não há cardápio');
      const others = await groupPlans(p);
      const planIds = [p.id, ...others.map((x) => x.plan.id)];
      const from = Math.min(req.query.from, req.query.to), to = Math.max(req.query.from, req.query.to);
      const rows = await db.select().from(mealPlanItems).where(inArray(mealPlanItems.mealPlanId, planIds));
      const inRange = rows.filter((r) => (p.days > 1 ? r.day >= from && r.day <= to : true));
      const mult = p.days > 1 ? 1 : to - from + 1; // cardápio antigo de 1 dia: repete
      const tot = new Map<string, number>();
      for (const r of inRange) if (!shoppingSkip(r.foodId)) tot.set(r.foodId, (tot.get(r.foodId) ?? 0) + r.grams * mult);
      const { map } = await nutrientMap([...tot.keys()]);
      const groups = new Map<string, { food_id: string; name: string; buy: string; note: string | null; grams: number }[]>();
      for (const [id, g] of tot) {
        const f = dietFood(id, '')!;
        const group = f?.group ?? 'Outros';
        if (!groups.has(group)) groups.set(group, []);
        groups.get(group)!.push({ food_id: id, name: buyName(dietName(id, map.get(id)?.name ?? id)), buy: buyLabel(id, g), note: buyNote(id), grams: Math.round(g) });
      }
      const ORDER = ['Carnes, peixes e ovos', 'Ovos e queijos', 'Leite e iogurte', 'Arroz, massas e raízes', 'Feijão e grãos', 'Pães e cereais', 'Legumes e verduras', 'Frutas', 'Azeite'];
      return {
        from, to, from_label: WEEKDAYS[from], to_label: WEEKDAYS[to],
        people: [profile.name, ...others.map((x) => x.name)],
        extras: ['Salada verde (alface, rúcula…)', 'Café'].filter((_, i) => inRange.some((r) => r.foodId === (i ? 'cafe' : 'salada')) || (i === 1 && inRange.some((r) => r.foodId === 'cafe-preto'))),
        groups: [...groups].sort((a, b) => { const k = (g: string) => (ORDER.includes(g) ? ORDER.indexOf(g) : 99); return k(a[0]) - k(b[0]); })
          .map(([group, items]) => ({ group, items: items.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')) })),
      };
    });

    const itemAccess = async (req: any, profileId: string, itemId: string) => {
      const { profile } = await profileAccess(req, profileId);
      const [row] = await db.select({ it: mealPlanItems, plan: mealPlans }).from(mealPlanItems).innerJoin(mealPlans, eq(mealPlans.id, mealPlanItems.mealPlanId)).where(eq(mealPlanItems.id, itemId));
      if (!row || row.plan.profileId !== profile.id) throw notFound('item_not_found');
      const [pref] = await db.select().from(nutritionPreferences).where(eq(nutritionPreferences.profileId, profile.id));
      return { ...row, profile, prefs: (pref?.data ?? { restrictions: [], budget: 'livre' }) as Prefs };
    };

    a.get('/profiles/:id/meal-plan/items/:itemId/alternatives', { schema: { tags: ['cardápio'], params: z.object({ id: uuid, itemId: uuid }) } }, async (req) => {
      const { it, prefs } = await itemAccess(req, req.params.id, req.params.itemId);
      const { map } = await nutrientMap();
      const cur = itemFor(it.meal, it.role as PlanItem['role'], dietFood(it.foodId, it.role)!, it.grams, map.get(it.foodId)!);
      return { current: cur, items: alternatives(cur, { ...prefs, budget: 'livre' }, map).map((x) => ({ ...x, name: dietName(x.food_id, map.get(x.food_id)!.name), measure: measure(x.food_id, x.role, x.grams) })) };
    });

    a.put('/profiles/:id/meal-plan/items/:itemId', { schema: { tags: ['cardápio'], params: z.object({ id: uuid, itemId: uuid }), body: z.object({ food_id: z.string().max(40) }) } }, async (req) => {
      const { it, plan, prefs } = await itemAccess(req, req.params.id, req.params.itemId);
      const { map } = await nutrientMap();
      const cur = itemFor(it.meal, it.role as PlanItem['role'], dietFood(it.foodId, it.role)!, it.grams, map.get(it.foodId)!);
      const alt = alternatives(cur, { ...prefs, budget: 'livre' }, map).find((x) => x.food_id === req.body.food_id);
      if (!alt) throw badRequest('invalid_swap', 'Esse alimento não substitui este item');
      await db.update(mealPlanItems).set({ foodId: alt.food_id, grams: alt.grams }).where(eq(mealPlanItems.id, it.id));
      // cardápio da casa: a troca vale para todos (cada um com a sua porção)
      for (const o of await groupPlans(plan)) {
        const [oi] = await db.select().from(mealPlanItems).where(and(eq(mealPlanItems.mealPlanId, o.plan.id), eq(mealPlanItems.day, it.day), eq(mealPlanItems.meal, it.meal), eq(mealPlanItems.position, it.position)));
        if (!oi || oi.foodId !== it.foodId) continue;
        const oc = itemFor(oi.meal, oi.role as PlanItem['role'], dietFood(oi.foodId, oi.role)!, oi.grams, map.get(oi.foodId)!);
        const oalt = alternatives(oc, { ...prefs, budget: 'livre' }, map).find((x) => x.food_id === alt.food_id);
        if (oalt) await db.update(mealPlanItems).set({ foodId: oalt.food_id, grams: oalt.grams }).where(eq(mealPlanItems.id, oi.id));
        await rebalance(o.plan.id, it.day);
      }
      await rebalance(plan.id, it.day);
      return planView(plan.id, it.day);
    });

    // Tirar um alimento do cardápio (vale para a casa toda); o resto do dia se ajusta para fechar a meta
    a.delete('/profiles/:id/meal-plan/items/:itemId', { schema: { tags: ['cardápio'], params: z.object({ id: uuid, itemId: uuid }) } }, async (req) => {
      const { it, plan } = await itemAccess(req, req.params.id, req.params.itemId);
      const left = await db.select({ id: mealPlanItems.id }).from(mealPlanItems).where(and(eq(mealPlanItems.mealPlanId, plan.id), eq(mealPlanItems.day, it.day), eq(mealPlanItems.meal, it.meal)));
      if (left.length <= 1) throw badRequest('last_item', 'A refeição precisa de pelo menos um alimento');
      await db.delete(mealPlanItems).where(eq(mealPlanItems.id, it.id));
      for (const o of await groupPlans(plan)) {
        await db.delete(mealPlanItems).where(and(eq(mealPlanItems.mealPlanId, o.plan.id), eq(mealPlanItems.day, it.day), eq(mealPlanItems.meal, it.meal), eq(mealPlanItems.position, it.position), eq(mealPlanItems.foodId, it.foodId)));
        await rebalance(o.plan.id, it.day);
      }
      await rebalance(plan.id, it.day);
      return planView(plan.id, it.day);
    });

    // "Comi isso": joga a refeição no diário do dia (ids do aparelho → idempotente)
    a.post('/profiles/:id/meal-plan/meals/:meal/log', {
      schema: { tags: ['cardápio'], params: z.object({ id: uuid, meal: z.string().max(20) }), body: z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), day: z.number().int().min(0).max(6).optional(), entry_ids: z.array(uuid).max(12) }) },
    }, async (req, reply) => {
      const { profile } = await profileAccess(req, req.params.id);
      const p = await currentPlan(profile.id);
      if (!p) throw notFound('no_meal_plan');
      const date0 = req.body.date ?? localDate(new Date(), profile.tz);
      const day = clampDay(p, req.body.day ?? weekday(date0));
      const items = await db.select().from(mealPlanItems).where(and(eq(mealPlanItems.mealPlanId, p.id), eq(mealPlanItems.day, day), eq(mealPlanItems.meal, req.params.meal))).orderBy(asc(mealPlanItems.position));
      if (!items.length) throw notFound('meal_not_found');
      if (req.body.entry_ids.length < items.length) throw badRequest('entry_ids_required', `Envie ${items.length} ids`);
      const { map } = await nutrientMap(items.map((i) => i.foodId));
      const date = req.body.date ?? localDate(new Date(), profile.tz);
      for (const [i, it] of items.entries()) {
        const n = map.get(it.foodId)!, [food] = await db.select().from(foods).where(eq(foods.id, it.foodId));
        const k = it.grams / 100;
        const v = { profileId: profile.id, date, meal: DIARY_MEAL[it.meal] ?? 'lanche', foodId: it.foodId, qty: +(it.grams / food.portionG).toFixed(2), grams: it.grams,
          kcal: n.kcal100 * k, proteinG: n.protein100 * k, carbsG: n.carbs100 * k, fatG: n.fat100 * k, deletedAt: null, updatedAt: new Date() };
        await db.insert(nutritionEntries).values({ id: req.body.entry_ids[i], ...v }).onConflictDoUpdate({ target: nutritionEntries.id, set: v });
      }
      return reply.status(201).send({ logged: items.length, date, meal: DIARY_MEAL[req.params.meal] ?? 'lanche' });
    });
  });
}
