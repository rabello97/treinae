import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { and, eq, isNull } from 'drizzle-orm';
import { db } from '../db/client.js';
import { pushSubscriptions, scheduledPushes } from '../db/schema.js';
import { authenticate, profileAccess } from '../plugins/auth.js';
import { config } from '../config.js';
import { badRequest, notFound } from '../lib/errors.js';

export async function pushRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get('/push/vapid-key', { schema: { tags: ['notificações'], security: [] } }, async () => ({ public_key: config.VAPID_PUBLIC_KEY || null }));

  r.post('/push/subscriptions', {
    preHandler: authenticate,
    schema: { tags: ['notificações'], body: z.object({ profile_id: z.string().uuid(), endpoint: z.string().url().max(1000), keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }) }) },
  }, async (req, reply) => {
    const { profile } = await profileAccess(req, req.body.profile_id);
    if (!/^https:\/\//.test(req.body.endpoint)) throw badRequest('invalid_endpoint');
    const v = { accountId: req.auth.accountId, profileId: profile.id, p256dh: req.body.keys.p256dh, auth: req.body.keys.auth, userAgent: req.headers['user-agent']?.slice(0, 300) };
    // mesmo aparelho trocando de perfil: a assinatura passa para o perfil atual
    await db.insert(pushSubscriptions).values({ endpoint: req.body.endpoint, ...v }).onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: v });
    return reply.status(201).send({ ok: true });
  });

  r.delete('/push/subscriptions', { preHandler: authenticate, schema: { tags: ['notificações'], body: z.object({ endpoint: z.string().max(1000) }) } }, async (req, reply) => {
    await db.delete(pushSubscriptions).where(and(eq(pushSubscriptions.endpoint, req.body.endpoint), eq(pushSubscriptions.accountId, req.auth.accountId)));
    return reply.status(204).send();
  });

  // Fim do descanso quando o app vai para segundo plano.
  r.post('/push/rest-timer', {
    preHandler: authenticate,
    schema: { tags: ['notificações'], body: z.object({ profile_id: z.string().uuid(), fire_at: z.string().datetime({ offset: true }), title: z.string().max(80).default('Descanso terminou'), body: z.string().max(160).default('Bora para a próxima série') }) },
  }, async (req, reply) => {
    const { profile } = await profileAccess(req, req.body.profile_id);
    const fire = new Date(req.body.fire_at);
    if (fire.getTime() < Date.now() - 5000 || fire.getTime() > Date.now() + 15 * 60_000) throw badRequest('invalid_fire_at', 'O descanso precisa terminar nos próximos 15 minutos');
    // só um timer ativo por perfil
    await db.update(scheduledPushes).set({ canceledAt: new Date() }).where(and(eq(scheduledPushes.profileId, profile.id), isNull(scheduledPushes.sentAt), isNull(scheduledPushes.canceledAt)));
    const [s] = await db.insert(scheduledPushes).values({ accountId: req.auth.accountId, profileId: profile.id, fireAt: fire, title: req.body.title, body: req.body.body }).returning();
    return reply.status(201).send({ id: s.id, fire_at: s.fireAt });
  });

  r.delete('/push/rest-timer/:id', { preHandler: authenticate, schema: { tags: ['notificações'], params: z.object({ id: z.string().uuid() }) } }, async (req, reply) => {
    const res = await db.update(scheduledPushes).set({ canceledAt: new Date() })
      .where(and(eq(scheduledPushes.id, req.params.id), eq(scheduledPushes.accountId, req.auth.accountId), isNull(scheduledPushes.sentAt))).returning();
    if (!res.length) throw notFound();
    return reply.status(204).send();
  });
}
