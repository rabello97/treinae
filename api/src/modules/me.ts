import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  accountIdentities, accounts, consents, dataExports, deletionLog, invites, jobs, legalDocuments, pushSubscriptions,
  subscriptions, supportTickets, profiles,
} from '../db/schema.js';
import { authenticate } from '../plugins/auth.js';
import { entitlementsOf } from '../domain/entitlements.js';
import { verifyPassword } from '../lib/password.js';
import { revokeAllRefresh } from '../lib/tokens.js';
import { sha256, decryptJson, safeEqual, randomToken } from '../lib/crypto.js';
import { forbidden, notFound, unauthorized } from '../lib/errors.js';
import { PRIVACY_VERSION, TERMS_VERSION } from '../seed/data/legal.js';
import { listAccess } from './profiles.js';
import { cancelGatewaySubscription } from './billing.js';
import { config } from '../config.js';

async function accountConsents(accountId: string) {
  const rows = await db.select().from(consents).where(and(eq(consents.accountId, accountId), isNull(consents.profileId))).orderBy(desc(consents.createdAt));
  const latest = (kind: string) => rows.find((r) => r.kind === kind);
  const terms = latest('terms'), privacy = latest('privacy'), mkt = latest('marketing_email');
  return {
    terms_version: terms?.granted ? terms.documentVersion : null,
    privacy_version: privacy?.granted ? privacy.documentVersion : null,
    marketing_email: !!mkt?.granted,
    // true quando há documento novo que precisa ser aceito
    needs_acceptance: terms?.documentVersion !== TERMS_VERSION || privacy?.documentVersion !== PRIVACY_VERSION || !terms?.granted || !privacy?.granted,
  };
}

export async function meRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get('/me', { preHandler: authenticate, schema: { tags: ['conta'] } }, async (req) => {
    const { accountId } = req.auth;
    const [acc] = await db.select().from(accounts).where(eq(accounts.id, accountId));
    const providers = (await db.select({ p: accountIdentities.provider }).from(accountIdentities).where(eq(accountIdentities.accountId, accountId))).map((x) => x.p);
    if (acc.passwordHash) providers.unshift('email');
    const ent = await entitlementsOf(accountId);
    const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.accountId, accountId));
    const access = await listAccess(accountId);
    return {
      id: acc.id, email: acc.email, providers, created_at: acc.createdAt,
      consents: await accountConsents(accountId),
      entitlements: ent,
      subscription: sub ? { plan_id: sub.planId, status: sub.status, current_period_end: sub.currentPeriodEnd, trial_end: sub.trialEnd } : null,
      profile_count: access.length,
      is_guest: access.length > 0 && access.every((a) => a.role === 'self'),
      current_versions: { terms: TERMS_VERSION, privacy: PRIVACY_VERSION },
    };
  });

  // Termos, privacidade e marketing (da conta). Dados de saúde vão por perfil: /profiles/:id/consents/health
  r.post('/me/consents', {
    preHandler: authenticate,
    schema: { tags: ['conta'], body: z.object({ terms_version: z.string(), privacy_version: z.string(), marketing_email: z.boolean().default(false) }) },
  }, async (req) => {
    const base = { accountId: req.auth.accountId, ip: req.ip, userAgent: req.headers['user-agent']?.slice(0, 300) };
    await db.insert(consents).values([
      { ...base, kind: 'terms', documentVersion: req.body.terms_version, granted: true },
      { ...base, kind: 'privacy', documentVersion: req.body.privacy_version, granted: true },
      { ...base, kind: 'marketing_email', documentVersion: req.body.privacy_version, granted: req.body.marketing_email },
    ]);
    return accountConsents(req.auth.accountId);
  });

  // Exclusão: exige login recente (token emitido há < 5 min) ou a senha.
  r.delete('/me', {
    preHandler: authenticate,
    schema: { tags: ['conta'], body: z.object({ password: z.string().optional() }).optional() },
  }, async (req, reply) => {
    const { accountId } = req.auth;
    const [acc] = await db.select().from(accounts).where(eq(accounts.id, accountId));
    const recent = Date.now() / 1000 - req.auth.issuedAt < 300;
    const pwOk = !!(req.body?.password && acc.passwordHash && (await verifyPassword(acc.passwordHash, req.body.password)));
    if (!recent && !pwOk) throw forbidden('reauth_required', 'Entre de novo ou confirme a senha para excluir a conta');
    await cancelGatewaySubscription(accountId);
    await db.delete(pushSubscriptions).where(eq(pushSubscriptions.accountId, accountId));
    await db.update(invites).set({ status: 'canceled' }).where(and(eq(invites.accountId, accountId), eq(invites.status, 'pending')));
    await revokeAllRefresh(accountId);
    await db.update(accounts).set({
      deletedAt: new Date(), purgeAfter: new Date(Date.now() + 30 * 86400_000), tokenVersion: acc.tokenVersion + 1,
      // libera o e-mail e tira o dado pessoal da linha já agora
      email: `excluida+${sha256(acc.id).slice(0, 16)}@treinae.invalid`, passwordHash: null,
    }).where(eq(accounts.id, accountId));
    await db.delete(accountIdentities).where(eq(accountIdentities.accountId, accountId));
    // dados dos perfis saem já; a linha da conta é apagada pelo job em até 30 dias
    await db.delete(profiles).where(eq(profiles.accountId, accountId));
    await db.insert(deletionLog).values({ anonId: sha256(accountId).slice(0, 24) });
    return reply.status(204).send();
  });

  // ---------- Exportação (LGPD) ----------
  r.post('/me/exports', { preHandler: authenticate, config: { rateLimit: { max: 3, timeWindow: '1 hour' } }, schema: { tags: ['conta'] } }, async (req, reply) => {
    const [exp] = await db.insert(dataExports).values({ accountId: req.auth.accountId }).returning();
    const [job] = await db.insert(jobs).values({ accountId: req.auth.accountId, kind: 'export', payload: { export_id: exp.id } }).returning();
    return reply.status(202).send({ export_id: exp.id, job_id: job.id });
  });

  r.get('/me/exports/:id', { preHandler: authenticate, schema: { tags: ['conta'], params: z.object({ id: z.string().uuid() }) } }, async (req) => {
    const [exp] = await db.select().from(dataExports).where(and(eq(dataExports.id, req.params.id), eq(dataExports.accountId, req.auth.accountId)));
    if (!exp) throw notFound();
    let downloadUrl: string | null = null;
    if (exp.status === 'done' && exp.expiresAt && exp.expiresAt.getTime() > Date.now()) {
      // cada consulta gera um link novo; o anterior deixa de valer
      const token = randomToken(24);
      await db.update(dataExports).set({ tokenHash: sha256(token) }).where(eq(dataExports.id, exp.id));
      downloadUrl = `${config.API_URL}/me/exports/${exp.id}/download?token=${token}`;
    }
    return { id: exp.id, status: exp.status, expires_at: exp.expiresAt, download_url: downloadUrl };
  });

  // Link assinado (o token só sai na consulta autenticada acima). Vale até 24 h após a geração.
  r.get('/me/exports/:id/download', { schema: { tags: ['conta'], security: [], params: z.object({ id: z.string().uuid() }), querystring: z.object({ token: z.string().min(10) }) } }, async (req, reply) => {
    const [exp] = await db.select().from(dataExports).where(eq(dataExports.id, req.params.id));
    if (!exp || exp.status !== 'done' || !exp.tokenHash || !exp.contentEnc) throw notFound();
    if (!safeEqual(exp.tokenHash, sha256(req.query.token))) throw unauthorized('token_invalid');
    if (!exp.expiresAt || exp.expiresAt.getTime() < Date.now()) throw notFound('export_expired');
    reply.header('Content-Disposition', 'attachment; filename="treinae-meus-dados.json"');
    return reply.type('application/json').send(JSON.stringify(decryptJson(exp.contentEnc), null, 2));
  });

  // ---------- Documentos legais e suporte ----------
  r.get('/legal/:doc', { schema: { tags: ['conta'], security: [], params: z.object({ doc: z.enum(['termos', 'privacidade']) }) } }, async (req, reply) => {
    const [d] = await db.select().from(legalDocuments).where(eq(legalDocuments.slug, req.params.doc)).orderBy(desc(legalDocuments.version)).limit(1);
    if (!d) throw notFound();
    reply.header('Cache-Control', 'public, max-age=3600');
    return { slug: d.slug, version: d.version, title: d.title, updated_at: d.publishedAt, sections: d.sections };
  });

  r.post('/support/tickets', {
    preHandler: authenticate, config: { rateLimit: { max: 5, timeWindow: '1 hour' } },
    schema: { tags: ['conta'], body: z.object({ subject: z.string().min(3).max(120), message: z.string().min(5).max(4000), app_version: z.string().max(30).optional(), device: z.string().max(200).optional() }) },
  }, async (req, reply) => {
    const [t] = await db.insert(supportTickets).values({ accountId: req.auth.accountId, subject: req.body.subject, message: req.body.message, appVersion: req.body.app_version, device: req.body.device }).returning();
    return reply.status(201).send({ id: t.id });
  });
}
