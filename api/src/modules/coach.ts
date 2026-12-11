import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { and, desc, eq, gte, lt, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { coachMessages, exercises, foods, mealPlanItems, mealPlans, nutritionEntries, nutritionGoals, nutritionPreferences, bodyMeasurements as measurements } from '../db/schema.js';
import { dietName } from '../seed/data/diet.js';
import { MEAL_LABEL } from '../domain/mealplan.js';
import { refreshAutoGoal } from './profiles.js';
import { authenticate, profileAccess } from '../plugins/auth.js';
import { entitlementsOf } from '../domain/entitlements.js';
import { blockedRegions, LEVEL_LABEL, type Level } from '../domain/rules.js';
import { trainedDates } from '../domain/stats.js';
import { ai, type CoachAction } from '../ai/index.js';
import { AI_DISCLAIMER, EMERGENCY_REPLY, isEmergency } from '../ai/safety.js';
import { substitutesFor } from './catalog.js';
import { lastPerformance } from './plans.js';
import { localDate, weekStart } from '../lib/time.js';
import { paymentRequired, unavailable } from '../lib/errors.js';

const uuid = z.string().uuid();

// Ações da IA só passam se forem uma das ferramentas permitidas com argumentos dentro do limite.
export function sanitizeActions(actions: CoachAction[], allowedSwapIds: string[]): CoachAction[] {
  const out: CoachAction[] = [];
  for (const a of actions ?? []) {
    if (a.name === 'bump_remaining_sets' && typeof a.args?.kg_delta === 'number') out.push({ name: a.name, args: { kg_delta: Math.max(1, Math.min(5, Math.round(a.args.kg_delta * 2) / 2)) } });
    else if (a.name === 'reduce_remaining_sets' && typeof a.args?.percent === 'number') out.push({ name: a.name, args: { percent: Math.max(5, Math.min(30, Math.round(a.args.percent))) } });
    else if (a.name === 'drop_set') out.push({ name: 'drop_set', args: {} });
    else if (a.name === 'suggest_swap' && allowedSwapIds.includes(a.args?.exercise_id)) out.push(a);
  }
  return out.slice(0, 2);
}

// Contexto de alimentação para o assistente responder como nutricionista: meta, o que já comeu hoje,
// o que falta e o cardápio do dia. Só números e nomes; nada de dado de saúde além do que a pessoa registrou.
async function nutritionContext(profileId: string, tz: string, today: string) {
  await refreshAutoGoal(profileId);
  const [g] = await db.select().from(nutritionGoals).where(eq(nutritionGoals.profileId, profileId));
  const eaten = await db.select({ e: nutritionEntries, name: foods.name }).from(nutritionEntries).innerJoin(foods, eq(foods.id, nutritionEntries.foodId))
    .where(and(eq(nutritionEntries.profileId, profileId), eq(nutritionEntries.date, today), sql`${nutritionEntries.deletedAt} is null`));
  const t = eaten.reduce((a, { e }) => ({ kcal: a.kcal + e.kcal, p: a.p + e.proteinG, c: a.c + e.carbsG, f: a.f + e.fatG }), { kcal: 0, p: 0, c: 0, f: 0 });
  const [plan] = await db.select().from(mealPlans).where(and(eq(mealPlans.profileId, profileId), eq(mealPlans.status, 'active'))).orderBy(desc(mealPlans.createdAt)).limit(1);
  const day = plan && plan.days > 1 ? (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7 : 0;
  const items = plan ? await db.select({ i: mealPlanItems, name: foods.name }).from(mealPlanItems).innerJoin(foods, eq(foods.id, mealPlanItems.foodId))
    .where(and(eq(mealPlanItems.mealPlanId, plan.id), eq(mealPlanItems.day, day))) : [];
  const byMeal: Record<string, string[]> = {};
  for (const { i, name } of items) (byMeal[MEAL_LABEL[i.meal] ?? i.meal] ??= []).push(`${dietName(i.foodId, name)} ${Math.round(i.grams)} g`);
  const [pref] = await db.select().from(nutritionPreferences).where(eq(nutritionPreferences.profileId, profileId));
  const [w] = await db.select().from(measurements).where(and(eq(measurements.profileId, profileId), sql`${measurements.weightKg} is not null`)).orderBy(desc(measurements.date)).limit(1);
  const r = (n: number) => Math.round(n);
  return {
    meta: g ? { kcal: g.kcal, proteina_g: g.proteinG, carbo_g: g.carbsG, gordura_g: g.fatG } : null,
    comido_hoje: { kcal: r(t.kcal), proteina_g: r(t.p), carbo_g: r(t.c), gordura_g: r(t.f), itens: eaten.slice(0, 25).map(({ e, name }) => `${dietName(e.foodId, name)} ${r(e.grams)} g`) },
    falta_hoje: g ? { kcal: r(g.kcal - t.kcal), proteina_g: r(g.proteinG - t.p) } : null,
    cardapio_de_hoje: byMeal,
    restricoes: (pref?.data as { restrictions?: string[] } | undefined)?.restrictions ?? [],
    peso_kg: w?.weightKg ?? null,
  };
}

export async function coachRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  r.addHook('preHandler', authenticate);

  r.get('/profiles/:id/coach/messages', {
    schema: { tags: ['personal'], params: z.object({ id: uuid }), querystring: z.object({ before: z.string().datetime({ offset: true }).optional(), limit: z.coerce.number().int().min(1).max(100).default(30) }) },
  }, async (req) => {
    const { profile } = await profileAccess(req, req.params.id);
    const where = [eq(coachMessages.profileId, profile.id)];
    if (req.query.before) where.push(lt(coachMessages.createdAt, new Date(req.query.before)));
    const rows = await db.select().from(coachMessages).where(and(...where)).orderBy(desc(coachMessages.createdAt)).limit(req.query.limit);
    return { items: rows.reverse().map((m) => ({ id: m.id, role: m.role, text: m.text, actions: m.actions ?? [], created_at: m.createdAt })), disclaimer: AI_DISCLAIMER };
  });

  // Resposta em SSE quando o cliente pede (Accept: text/event-stream), senão JSON.
  r.post('/profiles/:id/coach/messages', {
    config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    schema: {
      tags: ['personal'], params: z.object({ id: uuid }),
      body: z.object({ text: z.string().trim().min(1).max(1000), context: z.object({ screen: z.enum(['exec', 'hoje', 'alimentacao', 'geral', 'outro']).default('outro'), session_id: uuid.optional(), exercise_id: z.string().max(120).optional(), current_kg: z.number().min(0).max(1000).optional() }).default({ screen: 'outro' }) }),
    },
  }, async (req, reply) => {
    const { profile: p } = await profileAccess(req, req.params.id);
    const ent = await entitlementsOf(req.auth.accountId);
    const today = localDate(new Date(), p.tz);
    if (ent.coachMessagesPerDay != null) {
      const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(coachMessages)
        .where(and(eq(coachMessages.profileId, p.id), eq(coachMessages.role, 'user'), gte(coachMessages.createdAt, new Date(Date.now() - 86400_000))));
      if (n >= ent.coachMessagesPerDay) throw paymentRequired('coach_limit', `O plano gratuito tem ${ent.coachMessagesPerDay} mensagens por dia`, { reason: 'coach' });
    }
    const ctx = req.body.context;
    await db.insert(coachMessages).values({ profileId: p.id, role: 'user', text: req.body.text, context: ctx });

    let text: string, actions: CoachAction[] = [], tokensIn: number | undefined, tokensOut: number | undefined, safety = false;
    if (isEmergency(req.body.text)) {
      // emergência não passa pela IA
      text = EMERGENCY_REPLY; safety = true;
    } else {
      const [ex] = ctx.exercise_id ? await db.select().from(exercises).where(eq(exercises.id, ctx.exercise_id)) : [];
      const blocked = blockedRegions(p.limitations, p.tempLimitations, today);
      const subs = ex ? await substitutesFor(ex, { place: p.place === 'casa' || p.place === 'calistenia' ? p.place : 'academia', homeEquipment: p.homeEquipment, blocked }) : [];
      const last = ex ? await lastPerformance(p.id, [ex.id]) : new Map();
      const trained = await trainedDates(p, 14);
      const ws = weekStart(today);
      const history = (await db.select().from(coachMessages).where(eq(coachMessages.profileId, p.id)).orderBy(desc(coachMessages.createdAt)).limit(9))
        .reverse().slice(0, -1).map((m) => ({ role: m.role as 'user' | 'assistant', text: m.text }));
      try {
        const out = await ai().chat({
          context: {
            goal: p.goal, level: LEVEL_LABEL[p.level as Level] ?? p.level, limitations: [...blocked], screen: ctx.screen,
            exercise: ex ? { id: ex.id, name: ex.namePt, cues: ex.cues, muscle: ex.muscle } : null,
            recent: ex && last.get(ex.id) ? [{ date: localDate(last.get(ex.id).at, p.tz), best: `${last.get(ex.id).kg} kg × ${last.get(ex.id).reps}` }] : [],
            week: { done: [...trained].filter((d) => d >= ws).length, target: p.daysPerWeek },
            nutrition: await nutritionContext(p.id, p.tz, today),
          },
          history, text: req.body.text, allowedSwapIds: subs.map((s) => s.exercise_id),
        });
        text = out.text; tokensIn = out.tokensIn; tokensOut = out.tokensOut;
        actions = sanitizeActions(out.actions, subs.map((s) => s.exercise_id));
      } catch (e) {
        req.log.warn({ err: e }, 'coach indisponível');
        throw unavailable('coach_unavailable', 'O personal não respondeu. Tente de novo.');
      }
    }
    const [saved] = await db.insert(coachMessages).values({ profileId: p.id, role: 'assistant', text, actions, tokensIn, tokensOut }).returning();
    const payload = { id: saved.id, role: 'assistant', text, actions, safety, disclaimer: AI_DISCLAIMER, created_at: saved.createdAt };

    if (!String(req.headers.accept ?? '').includes('text/event-stream')) return payload;
    // streaming: manda a resposta em pedaços para o "digitando…"
    reply.hijack();
    reply.raw.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'Access-Control-Allow-Origin': req.headers.origin ?? '*' });
    const words = text.split(/(\s+)/);
    for (let i = 0; i < words.length; i += 4) {
      reply.raw.write(`event: delta\ndata: ${JSON.stringify({ text: words.slice(i, i + 4).join('') })}\n\n`);
      await new Promise((res) => setTimeout(res, 30));
    }
    reply.raw.write(`event: done\ndata: ${JSON.stringify(payload)}\n\n`);
    reply.raw.end();
  });
}
