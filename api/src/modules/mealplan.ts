import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/client.js';
import { foods, mealPlanItems, mealPlans, nutritionEntries, nutritionGoals, nutritionPreferences } from '../db/schema.js';
import { authenticate, profileAccess } from '../plugins/auth.js';
import { healthConsentGranted } from '../domain/stats.js';
import { DIET_FOODS, ROLE_LABEL, dietName } from '../seed/data/diet.js';
import { alternatives, DIARY_MEAL, dietFood, generateMealPlan, itemFor, MEAL_LABEL, type Nutrients, type PlanItem, type Prefs } from '../domain/mealplan.js';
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

async function planView(planId: string) {
  const [plan] = await db.select().from(mealPlans).where(eq(mealPlans.id, planId));
  const items = await db.select().from(mealPlanItems).where(eq(mealPlanItems.mealPlanId, planId)).orderBy(asc(mealPlanItems.mealPosition), asc(mealPlanItems.position));
  const { map } = await nutrientMap([...new Set(items.map((i) => i.foodId))]);
  const meals: { key: string; label: string; diary_meal: string; kcal: number; protein_g: number; items: unknown[] }[] = [];
  const totals = { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };
  for (const it of items) {
    let m = meals.find((x) => x.key === it.meal);
    if (!m) { m = { key: it.meal, label: MEAL_LABEL[it.meal] ?? it.meal, diary_meal: DIARY_MEAL[it.meal] ?? 'lanche', kcal: 0, protein_g: 0, items: [] }; meals.push(m); }
    const n = map.get(it.foodId)!;
    const k = it.grams / 100;
    const v = { id: it.id, food_id: it.foodId, name: dietName(it.foodId, n.name), role: it.role, role_label: ROLE_LABEL[it.role as keyof typeof ROLE_LABEL], grams: it.grams, measure: measure(it.foodId, it.role, it.grams), kcal: Math.round(n.kcal100 * k), protein_g: +(n.protein100 * k).toFixed(1), carbs_g: +(n.carbs100 * k).toFixed(1), fat_g: +(n.fat100 * k).toFixed(1) };
    m.items.push(v); m.kcal += v.kcal; m.protein_g += v.protein_g;
    totals.kcal += v.kcal; totals.protein_g += v.protein_g; totals.carbs_g += v.carbs_g; totals.fat_g += v.fat_g;
  }
  meals.forEach((m) => { m.protein_g = Math.round(m.protein_g); });
  return {
    id: plan.id, created_at: plan.createdAt,
    goal: { kcal: plan.kcal, protein_g: plan.proteinG, carbs_g: plan.carbsG, fat_g: plan.fatG },
    totals: { kcal: Math.round(totals.kcal), protein_g: Math.round(totals.protein_g), carbs_g: Math.round(totals.carbs_g), fat_g: Math.round(totals.fat_g) },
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
    a.post('/profiles/:id/meal-plan/generate', { schema: { tags: ['cardápio'], params: z.object({ id: uuid }), body: z.object({ vary: z.boolean().default(false) }).default({ vary: false }) } }, async (req, reply) => {
      const { profile } = await profileAccess(req, req.params.id);
      const [pref] = await db.select().from(nutritionPreferences).where(eq(nutritionPreferences.profileId, profile.id));
      if (!pref) throw badRequest('preferences_required', 'Responda a entrevista alimentar antes');
      let [goal] = await db.select().from(nutritionGoals).where(eq(nutritionGoals.profileId, profile.id));
      if (!goal) { await refreshAutoGoal(profile.id); [goal] = await db.select().from(nutritionGoals).where(eq(nutritionGoals.profileId, profile.id)); }
      const prev = await currentPlan(profile.id);
      const seed = req.body.vary && prev ? prev.seed + 1 : 0;
      const { map } = await nutrientMap();
      const out = generateMealPlan({ kcal: goal.kcal, proteinG: goal.proteinG, carbsG: goal.carbsG, fatG: goal.fatG }, pref.data as Prefs, map, seed);
      const plan = await db.transaction(async (tx) => {
        await tx.update(mealPlans).set({ status: 'archived' }).where(and(eq(mealPlans.profileId, profile.id), eq(mealPlans.status, 'active')));
        const [p] = await tx.insert(mealPlans).values({ profileId: profile.id, kcal: goal.kcal, proteinG: goal.proteinG, carbsG: goal.carbsG, fatG: goal.fatG, seed }).returning();
        const rows = out.meals.flatMap((m, mi) => m.items.map((it, i) => ({ mealPlanId: p.id, meal: m.key, mealPosition: mi, position: i, role: it.role, foodId: it.food_id, grams: it.grams })));
        if (rows.length) await tx.insert(mealPlanItems).values(rows);
        return p;
      });
      return reply.status(201).send(await planView(plan.id));
    });

    a.get('/profiles/:id/meal-plan', { schema: { tags: ['cardápio'], params: z.object({ id: uuid }) } }, async (req) => {
      const { profile } = await profileAccess(req, req.params.id);
      const p = await currentPlan(profile.id);
      if (!p) throw notFound('no_meal_plan', 'Ainda não há cardápio');
      return planView(p.id);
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
      return planView(plan.id);
    });

    // "Comi isso": joga a refeição no diário do dia (ids do aparelho → idempotente)
    a.post('/profiles/:id/meal-plan/meals/:meal/log', {
      schema: { tags: ['cardápio'], params: z.object({ id: uuid, meal: z.string().max(20) }), body: z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), entry_ids: z.array(uuid).max(12) }) },
    }, async (req, reply) => {
      const { profile } = await profileAccess(req, req.params.id);
      const p = await currentPlan(profile.id);
      if (!p) throw notFound('no_meal_plan');
      const items = await db.select().from(mealPlanItems).where(and(eq(mealPlanItems.mealPlanId, p.id), eq(mealPlanItems.meal, req.params.meal))).orderBy(asc(mealPlanItems.position));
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
