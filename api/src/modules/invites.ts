import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { invites, notificationSettings, profileMembers, profiles } from '../db/schema.js';
import { authenticate } from '../plugins/auth.js';
import { entitlementsOf } from '../domain/entitlements.js';
import { shortCode } from '../lib/crypto.js';
import { config } from '../config.js';
import { badRequest, conflict, forbidden, notFound, paymentRequired } from '../lib/errors.js';
import { listAccess, serializeProfile, PALETTES } from './profiles.js';

const view = (i: typeof invites.$inferSelect) => ({ id: i.id, code: i.code, name: i.name, url: `${config.APP_URL}/#convite-${i.code}`, expires_at: i.expiresAt, status: i.status });

async function profileCount(accountId: string) {
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(profiles).where(and(eq(profiles.accountId, accountId), isNull(profiles.deletedAt)));
  return n;
}

export async function inviteRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  r.addHook('preHandler', authenticate);

  r.post('/invites', { config: { rateLimit: { max: 20, timeWindow: '1 hour' } }, schema: { tags: ['família'], body: z.object({ name: z.string().trim().min(2).max(20).optional() }).default({}) } }, async (req, reply) => {
    const own = (await listAccess(req.auth.accountId)).filter((a) => a.role === 'owner');
    if (!own.length) throw forbidden('owner_only', 'Só o titular da conta convida');
    const ent = await entitlementsOf(req.auth.accountId);
    if ((await profileCount(req.auth.accountId)) >= ent.maxProfiles) throw paymentRequired('plan_limit', `Seu plano permite até ${ent.maxProfiles} perfis`, { reason: 'familia' });
    for (let i = 0; i < 5; i++) {
      const code = `TREINO-${shortCode(4)}`;
      const [inv] = await db.insert(invites).values({ accountId: req.auth.accountId, code, name: req.body.name, expiresAt: new Date(Date.now() + 7 * 86400_000) }).onConflictDoNothing().returning();
      if (inv) return reply.status(201).send(view(inv));
    }
    throw conflict('code_collision');
  });

  r.get('/invites', { schema: { tags: ['família'], querystring: z.object({ status: z.enum(['pending', 'accepted', 'canceled']).optional() }) } }, async (req) => {
    const where = [eq(invites.accountId, req.auth.accountId)];
    if (req.query.status) where.push(eq(invites.status, req.query.status));
    if (req.query.status === 'pending') where.push(gt(invites.expiresAt, new Date()));
    return { items: (await db.select().from(invites).where(and(...where))).map(view) };
  });

  r.delete('/invites/:id', { schema: { tags: ['família'], params: z.object({ id: z.string().uuid() }) } }, async (req, reply) => {
    const res = await db.update(invites).set({ status: 'canceled' }).where(and(eq(invites.id, req.params.id), eq(invites.accountId, req.auth.accountId), eq(invites.status, 'pending'))).returning();
    if (!res.length) throw notFound('invite_not_found');
    return reply.status(204).send();
  });

  // Aceitar: cria o perfil na conta do titular, com acesso só para quem aceitou.
  r.post('/invites/:code/accept', {
    config: { rateLimit: { max: 10, timeWindow: '15 minutes' } },
    schema: { tags: ['família'], params: z.object({ code: z.string().max(20) }), body: z.object({ name: z.string().trim().min(2).max(20), palette: z.enum(PALETTES).default('oceano') }) },
  }, async (req, reply) => {
    const code = req.params.code.toUpperCase();
    const [inv] = await db.select().from(invites).where(eq(invites.code, code));
    if (!inv || inv.status !== 'pending' || inv.expiresAt.getTime() < Date.now()) throw notFound('invite_invalid', 'Convite inválido ou expirado');
    if (inv.accountId === req.auth.accountId) throw badRequest('own_invite', 'Esse convite é da sua própria conta');
    const ent = await entitlementsOf(inv.accountId);
    if ((await profileCount(inv.accountId)) >= ent.maxProfiles) throw paymentRequired('plan_limit', 'A conta de quem convidou atingiu o limite de perfis', { reason: 'familia' });
    const p = await db.transaction(async (tx) => {
      const claimed = await tx.update(invites).set({ status: 'accepted', acceptedByAccountId: req.auth.accountId }).where(and(eq(invites.id, inv.id), eq(invites.status, 'pending'))).returning();
      if (!claimed.length) throw conflict('invite_used');
      const [p] = await tx.insert(profiles).values({ accountId: inv.accountId, name: req.body.name, palette: req.body.palette }).returning();
      // o titular paga e pode remover o perfil, mas não lê os dados de saúde de quem foi convidado
      await tx.insert(profileMembers).values({ profileId: p.id, accountId: req.auth.accountId, role: 'self' });
      await tx.insert(notificationSettings).values({ profileId: p.id, weekdays: p.trainingWeekdays });
      await tx.update(invites).set({ profileId: p.id }).where(eq(invites.id, inv.id));
      return p;
    });
    return reply.status(201).send(await serializeProfile({ profile: p, role: 'self' }));
  });
}
