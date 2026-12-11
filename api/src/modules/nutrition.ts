import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { dietName } from '../seed/data/diet.js';
import { and, asc, desc, eq, gte, ilike, lte, sql, type SQL } from 'drizzle-orm';
import { ai } from '../ai/index.js';
import { normalize } from '../lib/text.js';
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
  // meta automática é recalculada sempre (peso novo, regra nova); a manual fica como a pessoa pôs
  await refreshAutoGoal(profileId);
  const [g] = await db.select().from(nutritionGoals).where(eq(nutritionGoals.profileId, profileId));
  return { kcal: g.kcal, protein_g: g.proteinG, carbs_g: g.carbsG, fat_g: g.fatG, source: g.source };
}

const entryBody = z.object({
  date, meal: z.enum(MEALS), food_id: z.string().max(40), qty: z.number().min(0.1).max(20),
  // porção escolhida em gramas; sem isso usa a porção padrão do alimento
  portion_g: z.number().min(1).max(3000).optional(),
});

// Foto do prato: o que a IA viu vira alimento da base (TACO + extras) pelo nome; as calorias vêm da base,
// não da IA. Se não achar, devolve a estimativa da IA para a pessoa procurar o alimento.
const STOP = new Set(['de', 'da', 'do', 'com', 'em', 'e', 'a', 'o', 'ao', 'na', 'no', 'tipo', 'porcao', 'pedaco', 'fatia']);
export async function matchFood(name: string) {
  const toks = normalize(name).split(' ').filter((t) => t.length > 1 && !STOP.has(t));
  // tira palavras do fim até sobrar o essencial; com 3+ palavras, pelo menos 2 precisam bater (evita "molho" virar qualquer molho)
  for (let n = toks.length; n >= (toks.length >= 3 ? 2 : 1); n--) {
    const where: SQL[] = toks.slice(0, n).map((t) => ilike(foods.search, `%${t}%`));
    const [f] = await db.select().from(foods).where(and(...where)).orderBy(desc(foods.popular), asc(sql`length(${foods.name})`)).limit(1);
    if (f) return f;
  }
  return null;
}

export async function nutritionRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  r.addHook('preHandler', authenticate);

  r.post('/profiles/:id/nutrition/photo', {
    bodyLimit: 8 * 1024 * 1024,
    config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    schema: {
      tags: ['alimentação'], params: z.object({ id: uuid }),
      body: z.object({ image: z.string().min(100).max(7_500_000), media_type: z.enum(['image/jpeg', 'image/png', 'image/webp']).default('image/jpeg'), hint: z.string().max(200).optional() }),
    },
  }, async (req) => {
    await profileAccess(req, req.params.id);
    const provider = ai();
    if (provider.name === 'none') throw badRequest('ai_disabled', 'A análise de foto precisa da IA ligada');
    let raw: any;
    try { raw = await provider.mealPhoto({ base64: req.body.image.replace(/^data:[^,]+,/, ''), mediaType: req.body.media_type, hint: req.body.hint }); }
    catch (e) { req.log.warn({ err: e }, 'foto do prato falhou'); throw badRequest('photo_failed', 'Não consegui analisar a foto. Tente de novo com mais luz.'); }
    const list = Array.isArray(raw?.items) ? raw.items.slice(0, 12) : [];
    const items = [];
    for (const it of list) {
      const grams = Math.max(1, Math.min(1500, Math.round(Number(it?.grams) || 0)));
      const name = String(it?.name ?? '').slice(0, 80);
      if (!name || !grams) continue;
      const f = await matchFood(name);
      const k = grams / 100;
      items.push(f
        ? { seen: name, food_id: f.id, name: dietName(f.id, f.name), grams, kcal: Math.round(f.kcal100 * k), protein_g: +(f.protein100 * k).toFixed(1), carbs_g: +(f.carbs100 * k).toFixed(1), fat_g: +(f.fat100 * k).toFixed(1), matched: true }
        : { seen: name, food_id: null, name, grams, kcal: Math.round(Number(it?.kcal) || 0), protein_g: Number(it?.protein_g) || 0, carbs_g: Number(it?.carbs_g) || 0, fat_g: Number(it?.fat_g) || 0, matched: false });
    }
    return { items, confidence: ['alta', 'media', 'baixa'].includes(raw?.confidence) ? raw.confidence : 'media', note: typeof raw?.note === 'string' ? raw.note.slice(0, 160) : null };
  });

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
