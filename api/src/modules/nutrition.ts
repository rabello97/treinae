import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { dietName } from '../seed/data/diet.js';
import { and, asc, eq, gte, lte, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { coachNotes, foods, nutritionEntries, nutritionGoals } from '../db/schema.js';
import { authenticate, profileAccess } from '../plugins/auth.js';
import { refreshAutoGoal } from './profiles.js';
import { addDays, isoWeekToMonday, localDate, weekStart } from '../lib/time.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const MEALS = ['cafe', 'almoco', 'lanche', 'jantar'] as const;

async function goalOf(profileId: string) {
  let [g] = await db.select().from(nutritionGoals).where(eq(nutritionGoals.profileId, profileId));
  if (!g) { await refreshAutoGoal(profileId); [g] = await db.select().from(nutritionGoals).where(eq(nutritionGoals.profileId, profileId)); }
  return { kcal: g.kcal, protein_g: g.proteinG, carbs_g: g.carbsG, fat_g: g.fatG, source: g.source };
}

const entryBody = z.object({
  date, meal: z.enum(MEALS), food_id: z.string().max(40), qty: z.number().min(0.1).max(20),
  // porção escolhida em gramas; sem isso usa a porção padrão do alimento
  portion_g: z.number().min(1).max(3000).optional(),
});

export async function nutritionRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  r.addHook('preHandler', authenticate);

  r.get('/profiles/:id/nutrition/days/:date', { schema: { tags: ['alimentação'], params: z.object({ id: uuid, date }) } }, async (req) => {
    const { profile } = await profileAccess(req, req.params.id);
    const rows = await db.select({ e: nutritionEntries, name: foods.name, portionLabel: foods.portionLabel, portionG: foods.portionG }).from(nutritionEntries)
      .innerJoin(foods, eq(foods.id, nutritionEntries.foodId))
      .where(and(eq(nutritionEntries.profileId, profile.id), eq(nutritionEntries.date, req.params.date), sql`${nutritionEntries.deletedAt} is null`))
      .orderBy(asc(nutritionEntries.createdAt));
    const meals = Object.fromEntries(MEALS.map((m) => [m, [] as unknown[]]));
    const totals = { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };
    for (const { e, name, portionLabel, portionG } of rows) {
      // totais sempre recalculados aqui, a partir das entradas
      totals.kcal += e.kcal; totals.protein_g += e.proteinG; totals.carbs_g += e.carbsG; totals.fat_g += e.fatG;
      meals[e.meal].push({ entry_id: e.id, food_id: e.foodId, name: dietName(e.foodId, name), portion_label: e.grams / e.qty === portionG ? portionLabel : `${Math.round(e.grams / e.qty)} g`, qty: e.qty, grams: e.grams, kcal: Math.round(e.kcal), protein_g: +e.proteinG.toFixed(1), carbs_g: +e.carbsG.toFixed(1), fat_g: +e.fatG.toFixed(1) });
    }
    return {
      date: req.params.date, goal: await goalOf(profile.id),
      totals: { kcal: Math.round(totals.kcal), protein_g: Math.round(totals.protein_g), carbs_g: Math.round(totals.carbs_g), fat_g: Math.round(totals.fat_g) },
      meals,
    };
  });

  // Idempotente pelo id gerado no aparelho. Repetir depois de apagar = "desfazer".
  const saveEntry = async (req: any, profileId: string, entryId: string, b: z.infer<typeof entryBody>) => {
    const { profile } = await profileAccess(req, profileId);
    const [f] = await db.select().from(foods).where(eq(foods.id, b.food_id));
    if (!f) throw badRequest('food_not_found');
    const grams = (b.portion_g ?? f.portionG) * b.qty;
    const values = {
      profileId: profile.id, date: b.date, meal: b.meal, foodId: f.id, qty: b.qty, grams,
      kcal: (f.kcal100 * grams) / 100, proteinG: (f.protein100 * grams) / 100, carbsG: (f.carbs100 * grams) / 100, fatG: (f.fat100 * grams) / 100,
      deletedAt: null, updatedAt: new Date(),
    };
    const [existing] = await db.select({ profileId: nutritionEntries.profileId }).from(nutritionEntries).where(eq(nutritionEntries.id, entryId));
    if (existing && existing.profileId !== profile.id) throw conflict('entry_id_taken');
    await db.insert(nutritionEntries).values({ id: entryId, ...values }).onConflictDoUpdate({ target: nutritionEntries.id, set: values });
    return { entry_id: entryId, kcal: Math.round(values.kcal) };
  };

  r.put('/profiles/:id/nutrition/entries/:eid', { schema: { tags: ['alimentação'], params: z.object({ id: uuid, eid: uuid }), body: entryBody } }, async (req) => saveEntry(req, req.params.id, req.params.eid, req.body));
  r.post('/profiles/:id/nutrition/entries', { schema: { tags: ['alimentação'], params: z.object({ id: uuid }), body: entryBody.extend({ client_id: uuid }) } }, async (req, reply) => {
    return reply.status(201).send(await saveEntry(req, req.params.id, req.body.client_id, req.body));
  });

  r.delete('/nutrition/entries/:eid', { schema: { tags: ['alimentação'], params: z.object({ eid: uuid }) } }, async (req, reply) => {
    const [e] = await db.select().from(nutritionEntries).where(eq(nutritionEntries.id, req.params.eid));
    if (!e) throw notFound('entry_not_found');
    await profileAccess(req, e.profileId);
    await db.update(nutritionEntries).set({ deletedAt: new Date(), updatedAt: new Date() }).where(eq(nutritionEntries.id, e.id));
    return reply.status(204).send();
  });

  r.get('/profiles/:id/nutrition/goal', { schema: { tags: ['alimentação'], params: z.object({ id: uuid }) } }, async (req) => {
    const { profile } = await profileAccess(req, req.params.id);
    return goalOf(profile.id);
  });

  r.put('/profiles/:id/nutrition/goal', {
    schema: { tags: ['alimentação'], params: z.object({ id: uuid }), body: z.object({ kcal: z.number().int().min(800).max(6000), protein_g: z.number().int().min(0).max(500).optional(), carbs_g: z.number().int().min(0).max(900).optional(), fat_g: z.number().int().min(0).max(300).optional(), auto: z.boolean().optional() }) },
  }, async (req) => {
    const { profile } = await profileAccess(req, req.params.id);
    if (req.body.auto) {
      await db.update(nutritionGoals).set({ source: 'auto' }).where(eq(nutritionGoals.profileId, profile.id));
      await refreshAutoGoal(profile.id);
      return goalOf(profile.id);
    }
    const cur = await goalOf(profile.id);
    const v = { kcal: req.body.kcal, proteinG: req.body.protein_g ?? cur.protein_g, carbsG: req.body.carbs_g ?? cur.carbs_g, fatG: req.body.fat_g ?? cur.fat_g, source: 'manual', updatedAt: new Date() };
    await db.update(nutritionGoals).set(v).where(eq(nutritionGoals.profileId, profile.id));
    return goalOf(profile.id);
  });

  // Semana ISO (2026-W45) ou "current".
  r.get('/profiles/:id/nutrition/weeks/:week', { schema: { tags: ['alimentação'], params: z.object({ id: uuid, week: z.string().max(10) }) } }, async (req) => {
    const { profile } = await profileAccess(req, req.params.id);
    const today = localDate(new Date(), profile.tz);
    const monday = req.params.week === 'current' ? weekStart(today) : isoWeekToMonday(req.params.week);
    if (!monday) throw badRequest('invalid_week', 'Use o formato 2026-W45');
    const sunday = addDays(monday, 6);
    const rows = await db.select({ date: nutritionEntries.date, kcal: sql<number>`sum(${nutritionEntries.kcal})` }).from(nutritionEntries)
      .where(and(eq(nutritionEntries.profileId, profile.id), gte(nutritionEntries.date, monday), lte(nutritionEntries.date, sunday), sql`${nutritionEntries.deletedAt} is null`))
      .groupBy(nutritionEntries.date);
    const goal = await goalOf(profile.id);
    const days = Array.from({ length: 7 }, (_, i) => { const d = addDays(monday, i); return { date: d, kcal: Math.round(rows.find((r) => r.date === d)?.kcal ?? 0), future: d > today }; });
    const logged = days.filter((d) => d.kcal > 0);
    const avg = logged.length ? Math.round(logged.reduce((a, d) => a + d.kcal, 0) / logged.length) : 0;
    const near = logged.filter((d) => Math.abs(d.kcal - goal.kcal) <= 200).length;
    const max = logged.reduce<{ date: string; kcal: number } | null>((m, d) => (!m || d.kcal > m.kcal ? d : m), null);
    // nota semanal guardada (1×/semana)
    const [note] = await db.select().from(coachNotes).where(and(eq(coachNotes.profileId, profile.id), eq(coachNotes.kind, 'weekly_nutrition'), eq(coachNotes.forDate, monday)));
    let text = note?.text;
    if (!text && logged.length >= 3) {
      text = near >= logged.length / 2 ? `Você ficou perto da meta em ${near} de ${logged.length} dias. Constância é o que dá resultado.` : `A média foi ${avg} kcal para uma meta de ${goal.kcal}. Tente montar o prato antes de ficar com fome.`;
      await db.insert(coachNotes).values({ profileId: profile.id, kind: 'weekly_nutrition', forDate: monday, text }).onConflictDoNothing();
    }
    return { week_start: monday, goal_kcal: goal.kcal, days, avg_kcal: avg, days_logged: logged.length, days_near_goal: near, max_day: max, coach_note: text ?? null };
  });
}
