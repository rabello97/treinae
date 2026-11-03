import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { db } from '../db/client.js';
import { accountIdentities, accounts, passwordResets, profileMembers, refreshTokens } from '../db/schema.js';
import { config } from '../config.js';
import { hashPassword, verifyPassword } from '../lib/password.js';
import { issueRefresh, revokeAllRefresh, rotateRefresh, signAccess, ACCESS_TTL_S } from '../lib/tokens.js';
import { randomToken, sha256 } from '../lib/crypto.js';
import { sendEmail } from '../lib/email.js';
import { conflict, notImplemented, unauthorized, badRequest } from '../lib/errors.js';
import { authenticate } from '../plugins/auth.js';

const email = z.string().trim().toLowerCase().email().max(254);
const password = z.string().min(8).max(200);

const google = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const apple = createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys'));

// permite que os testes troquem a verificação do token do provedor
export const providerVerifier = {
  async google(idToken: string) {
    if (!config.GOOGLE_CLIENT_ID) throw notImplemented('provider_not_configured', 'Login com Google não configurado');
    const { payload } = await jwtVerify(idToken, google, { audience: config.GOOGLE_CLIENT_ID, issuer: ['https://accounts.google.com', 'accounts.google.com'] });
    if (payload.email_verified === false) throw unauthorized('email_not_verified');
    return { sub: String(payload.sub), email: String(payload.email ?? '') };
  },
  async apple(idToken: string, nonce?: string) {
    if (!config.APPLE_CLIENT_ID) throw notImplemented('provider_not_configured', 'Login com Apple não configurado');
    const { payload } = await jwtVerify(idToken, apple, { audience: config.APPLE_CLIENT_ID, issuer: 'https://appleid.apple.com' });
    if (nonce && payload.nonce !== sha256(nonce) && payload.nonce !== nonce) throw unauthorized('nonce_mismatch');
    return { sub: String(payload.sub), email: String(payload.email ?? '') };
  },
};

async function sessionFor(req: FastifyRequest, accountId: string, isNew: boolean) {
  const [acc] = await db.select().from(accounts).where(eq(accounts.id, accountId));
  const [hasProfile] = await db.select({ p: profileMembers.profileId }).from(profileMembers).where(eq(profileMembers.accountId, accountId)).limit(1);
  return {
    access_token: await signAccess(acc.id, acc.tokenVersion),
    refresh_token: await issueRefresh(acc.id, req.headers['user-agent']),
    expires_in: ACCESS_TTL_S,
    account: { id: acc.id, email: acc.email },
    is_new: isNew,
    has_profiles: !!hasProfile,
  };
}

// Login social: identidade conhecida → entra; e-mail já existente → vincula; senão cria conta.
async function socialLogin(req: FastifyRequest, provider: 'google' | 'apple', sub: string, mail: string) {
  const [ident] = await db.select().from(accountIdentities).where(and(eq(accountIdentities.provider, provider), eq(accountIdentities.subject, sub)));
  if (ident) {
    const [acc] = await db.select().from(accounts).where(eq(accounts.id, ident.accountId));
    if (!acc || acc.deletedAt) throw unauthorized('account_deleted');
    return sessionFor(req, acc.id, false);
  }
  const normalized = mail.toLowerCase();
  if (!normalized) throw badRequest('email_required', 'O provedor não informou o e-mail');
  const [existing] = await db.select().from(accounts).where(eq(accounts.email, normalized));
  if (existing && existing.deletedAt) throw unauthorized('account_deleted');
  const accountId = existing?.id ?? (await db.insert(accounts).values({ email: normalized }).returning())[0].id;
  await db.insert(accountIdentities).values({ provider, subject: sub, accountId }).onConflictDoNothing();
  return sessionFor(req, accountId, !existing);
}

export async function authRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const strict = { config: { rateLimit: { max: 10, timeWindow: '1 minute', keyGenerator: (req: FastifyRequest) => `${req.ip}:${(req.body as any)?.email ?? ''}` } } };

  r.post('/auth/signup', { ...strict, schema: { tags: ['auth'], security: [], body: z.object({ email, password }) } }, async (req, reply) => {
    const { email: mail, password: pw } = req.body;
    const [exists] = await db.select({ id: accounts.id }).from(accounts).where(eq(accounts.email, mail));
    if (exists) throw conflict('email_in_use', 'Já existe uma conta com este e-mail');
    const [acc] = await db.insert(accounts).values({ email: mail, passwordHash: await hashPassword(pw) }).returning();
    return reply.status(201).send(await sessionFor(req, acc.id, true));
  });

  r.post('/auth/login', { ...strict, schema: { tags: ['auth'], security: [], body: z.object({ email, password: z.string().min(1).max(200) }) } }, async (req) => {
    const [acc] = await db.select().from(accounts).where(eq(accounts.email, req.body.email));
    // mesma resposta para e-mail inexistente e senha errada
    if (!acc || acc.deletedAt || !acc.passwordHash || !(await verifyPassword(acc.passwordHash, req.body.password))) {
      throw unauthorized('invalid_credentials', 'E-mail ou senha incorretos');
    }
    return sessionFor(req, acc.id, false);
  });

  r.post('/auth/google', { ...strict, schema: { tags: ['auth'], security: [], body: z.object({ id_token: z.string().min(10) }) } }, async (req) => {
    const p = await providerVerifier.google(req.body.id_token);
    return socialLogin(req, 'google', p.sub, p.email);
  });

  r.post('/auth/apple', { ...strict, schema: { tags: ['auth'], security: [], body: z.object({ id_token: z.string().min(10), nonce: z.string().optional() }) } }, async (req) => {
    const p = await providerVerifier.apple(req.body.id_token, req.body.nonce);
    return socialLogin(req, 'apple', p.sub, p.email);
  });

  r.post('/auth/refresh', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } }, schema: { tags: ['auth'], security: [], body: z.object({ refresh_token: z.string().min(10) }) } }, async (req) => {
    const { accountId, refreshToken } = await rotateRefresh(req.body.refresh_token, req.headers['user-agent']);
    const [acc] = await db.select().from(accounts).where(eq(accounts.id, accountId));
    if (!acc || acc.deletedAt) throw unauthorized('account_deleted');
    return { access_token: await signAccess(acc.id, acc.tokenVersion), refresh_token: refreshToken, expires_in: ACCESS_TTL_S };
  });

  r.post('/auth/logout', { preHandler: authenticate, schema: { tags: ['auth'], body: z.object({ refresh_token: z.string().optional(), everywhere: z.boolean().optional() }).optional() } }, async (req, reply) => {
    if (req.body?.everywhere) {
      await revokeAllRefresh(req.auth.accountId);
      await db.update(accounts).set({ tokenVersion: (await currentTv(req.auth.accountId)) + 1 }).where(eq(accounts.id, req.auth.accountId));
    } else if (req.body?.refresh_token) {
      await db.update(refreshTokens).set({ revokedAt: new Date() }).where(eq(refreshTokens.tokenHash, sha256(req.body.refresh_token)));
    }
    return reply.status(204).send();
  });

  // Sempre 202: não revela se o e-mail tem conta.
  r.post('/auth/password/forgot', { config: { rateLimit: { max: 5, timeWindow: '15 minutes' } }, schema: { tags: ['auth'], security: [], body: z.object({ email }) } }, async (req, reply) => {
    const [acc] = await db.select().from(accounts).where(and(eq(accounts.email, req.body.email), isNull(accounts.deletedAt)));
    if (acc) {
      const token = randomToken(32);
      await db.insert(passwordResets).values({ accountId: acc.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 3600_000) });
      const link = `${config.APP_URL}/#redefinir-senha?token=${token}`;
      await sendEmail(acc.email, 'Redefinir sua senha do Treinaê', `Para criar uma nova senha, abra o link abaixo (vale por 1 hora):\n\n${link}\n\nSe não foi você, ignore este e-mail.`);
    }
    return reply.status(202).send({ ok: true });
  });

  r.post('/auth/password/reset', { config: { rateLimit: { max: 10, timeWindow: '15 minutes' } }, schema: { tags: ['auth'], security: [], body: z.object({ token: z.string().min(10), new_password: password }) } }, async (req) => {
    const [row] = await db.select().from(passwordResets).where(and(eq(passwordResets.tokenHash, sha256(req.body.token)), isNull(passwordResets.usedAt), gt(passwordResets.expiresAt, new Date())));
    if (!row) throw badRequest('reset_invalid', 'Link inválido ou expirado');
    await db.update(passwordResets).set({ usedAt: new Date() }).where(eq(passwordResets.id, row.id));
    const tv = await currentTv(row.accountId);
    await db.update(accounts).set({ passwordHash: await hashPassword(req.body.new_password), tokenVersion: tv + 1 }).where(eq(accounts.id, row.accountId));
    await revokeAllRefresh(row.accountId); // derruba todas as sessões
    return { ok: true };
  });
}

async function currentTv(accountId: string) {
  const [a] = await db.select({ tv: accounts.tokenVersion }).from(accounts).where(eq(accounts.id, accountId));
  return a?.tv ?? 0;
}
