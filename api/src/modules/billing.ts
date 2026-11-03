import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { createHmac } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { billingEvents, subscriptions } from '../db/schema.js';
import { authenticate } from '../plugins/auth.js';
import { BILLING_PLANS, entitlementsOf } from '../domain/entitlements.js';
import { config } from '../config.js';
import { safeEqual } from '../lib/crypto.js';
import { badRequest, notImplemented, unauthorized } from '../lib/errors.js';

const priceFor = (planId: string) => ({ mensal: config.STRIPE_PRICE_MENSAL, anual: config.STRIPE_PRICE_ANUAL, familia: config.STRIPE_PRICE_FAMILIA } as Record<string, string>)[planId];

async function stripe(path: string, params: Record<string, string>, method = 'POST') {
  const r = await fetch(`https://api.stripe.com/v1/${path}`, {
    method, headers: { Authorization: `Bearer ${config.STRIPE_SECRET_KEY}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: method === 'GET' ? undefined : new URLSearchParams(params),
  });
  const body = await r.json() as any;
  if (!r.ok) throw new Error(`stripe ${r.status}: ${body?.error?.message}`);
  return body;
}

// Assinatura do webhook do Stripe: "t=...,v1=..." sobre `${t}.${corpo}`.
export function verifyStripeSignature(raw: string, header: string | undefined, secret: string, toleranceS = 300) {
  if (!header) return false;
  const parts = Object.fromEntries(header.split(',').map((kv) => kv.split('=') as [string, string]));
  const t = Number(parts.t);
  if (!t || Math.abs(Date.now() / 1000 - t) > toleranceS) return false;
  const expected = createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex');
  return header.split(',').filter((kv) => kv.startsWith('v1=')).some((kv) => safeEqual(kv.slice(3), expected));
}

async function upsertSub(accountId: string, v: Partial<typeof subscriptions.$inferInsert> & { planId: string; status: string; gateway: string }) {
  await db.insert(subscriptions).values({ accountId, ...v }).onConflictDoUpdate({ target: subscriptions.accountId, set: { ...v, updatedAt: new Date() } });
}

export async function cancelGatewaySubscription(accountId: string) {
  const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.accountId, accountId));
  if (!sub || sub.status === 'canceled') return;
  if (sub.gateway === 'stripe' && sub.gatewaySubscriptionId && config.STRIPE_SECRET_KEY) {
    await stripe(`subscriptions/${sub.gatewaySubscriptionId}`, {}, 'DELETE').catch(() => {});
  }
  await db.update(subscriptions).set({ status: 'canceled', updatedAt: new Date() }).where(eq(subscriptions.accountId, accountId));
}

export async function billingRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get('/billing/plans', { schema: { tags: ['assinatura'], security: [] } }, async () => ({
    plans: BILLING_PLANS.map((p) => ({ id: p.id, name: p.name, price_cents: p.priceCents, interval: p.interval, trial_days: p.trialDays, max_profiles: p.maxProfiles, kind: p.kind })),
    free: { max_profiles: 2, coach_messages_per_day: 10 },
  }));

  r.post('/billing/checkout', { preHandler: authenticate, schema: { tags: ['assinatura'], body: z.object({ plan_id: z.enum(['mensal', 'anual', 'familia']) }) } }, async (req) => {
    const plan = BILLING_PLANS.find((p) => p.id === req.body.plan_id)!;
    const { accountId } = req.auth;
    if (config.BILLING_GATEWAY === 'dev') {
      // gateway de desenvolvimento: ativa o teste grátis na hora
      if (config.NODE_ENV === 'production') throw notImplemented('billing_not_configured', 'Pagamento não configurado');
      await upsertSub(accountId, { planId: plan.id, status: 'trialing', gateway: 'dev', trialEnd: new Date(Date.now() + plan.trialDays * 86400_000), currentPeriodEnd: new Date(Date.now() + plan.trialDays * 86400_000) });
      return { gateway: 'dev', activated: true, entitlements: await entitlementsOf(accountId) };
    }
    const price = priceFor(plan.id);
    if (!config.STRIPE_SECRET_KEY || !price) throw notImplemented('billing_not_configured', 'Pagamento não configurado');
    const session = await stripe('checkout/sessions', {
      mode: 'subscription', 'line_items[0][price]': price, 'line_items[0][quantity]': '1', client_reference_id: accountId,
      'subscription_data[trial_period_days]': String(plan.trialDays), 'subscription_data[metadata][account_id]': accountId, 'subscription_data[metadata][plan_id]': plan.id,
      success_url: `${config.APP_URL}/#assinatura-ok`, cancel_url: `${config.APP_URL}/#paywall`, customer_email: req.auth.email, locale: 'pt-BR',
      'payment_method_types[0]': 'card',
    });
    return { gateway: 'stripe', url: session.url, activated: false };
  });

  r.post('/billing/cancel', { preHandler: authenticate, schema: { tags: ['assinatura'] } }, async (req) => {
    await cancelGatewaySubscription(req.auth.accountId);
    return { entitlements: await entitlementsOf(req.auth.accountId) };
  });

  // Webhook assinado. Idempotente pelo id do evento.
  r.post('/billing/webhook', { schema: { tags: ['assinatura'], security: [], hide: true } }, async (req, reply) => {
    if (!config.STRIPE_WEBHOOK_SECRET) throw notImplemented('billing_not_configured');
    const raw = (req as any).rawBody as string;
    if (!verifyStripeSignature(raw, req.headers['stripe-signature'] as string, config.STRIPE_WEBHOOK_SECRET)) throw unauthorized('invalid_signature');
    const evt = JSON.parse(raw);
    const first = await db.insert(billingEvents).values({ id: evt.id, type: evt.type }).onConflictDoNothing().returning();
    if (!first.length) return reply.send({ received: true, duplicate: true });
    const obj = evt.data?.object ?? {};
    if (evt.type.startsWith('customer.subscription.')) {
      const accountId = obj.metadata?.account_id, planId = obj.metadata?.plan_id;
      if (!accountId || !planId) throw badRequest('missing_metadata');
      const status = evt.type === 'customer.subscription.deleted' ? 'canceled' : ({ trialing: 'trialing', active: 'active', past_due: 'past_due', unpaid: 'past_due' } as Record<string, string>)[obj.status] ?? 'canceled';
      await upsertSub(accountId, {
        planId, status, gateway: 'stripe', gatewayCustomerId: obj.customer, gatewaySubscriptionId: obj.id,
        currentPeriodEnd: obj.current_period_end ? new Date(obj.current_period_end * 1000) : null, trialEnd: obj.trial_end ? new Date(obj.trial_end * 1000) : null,
      });
    }
    return reply.send({ received: true });
  });
}
