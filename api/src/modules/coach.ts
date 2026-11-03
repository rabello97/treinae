import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { and, desc, eq, gte, lt, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { coachMessages, exercises } from '../db/schema.js';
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
      body: z.object({ text: z.string().trim().min(1).max(1000), context: z.object({ screen: z.enum(['exec', 'hoje', 'outro']).default('outro'), session_id: uuid.optional(), exercise_id: z.string().max(120).optional(), current_kg: z.number().min(0).max(1000).optional() }).default({ screen: 'outro' }) }),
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
