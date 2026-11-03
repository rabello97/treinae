import type { FastifyReply, FastifyRequest } from 'fastify';
import { and, eq, isNull } from 'drizzle-orm';
import { db } from '../db/client.js';
import { accounts, profileMembers, profiles } from '../db/schema.js';
import { verifyAccess } from '../lib/tokens.js';
import { forbidden, notFound, unauthorized } from '../lib/errors.js';

declare module 'fastify' {
  interface FastifyRequest {
    auth: { accountId: string; issuedAt: number; email: string };
  }
}

// preHandler: exige Bearer válido e conta ativa com a mesma versão de token.
export async function authenticate(req: FastifyRequest, _reply: FastifyReply) {
  const h = req.headers.authorization;
  if (!h?.startsWith('Bearer ')) throw unauthorized('token_missing');
  const t = await verifyAccess(h.slice(7));
  const [acc] = await db.select({ id: accounts.id, email: accounts.email, tv: accounts.tokenVersion, deletedAt: accounts.deletedAt })
    .from(accounts).where(eq(accounts.id, t.accountId));
  if (!acc || acc.deletedAt || acc.tv !== t.tokenVersion) throw unauthorized('token_revoked');
  req.auth = { accountId: acc.id, issuedAt: t.issuedAt, email: acc.email };
}

export type ProfileRow = typeof profiles.$inferSelect;
export type Access = { profile: ProfileRow; role: 'owner' | 'self' };

// Autorização de toda rota de perfil: a conta do token precisa ser membro do perfil.
export async function profileAccess(req: FastifyRequest, profileId: string): Promise<Access> {
  if (!/^[0-9a-f-]{36}$/i.test(profileId)) throw notFound('profile_not_found');
  const [row] = await db.select({ profile: profiles, role: profileMembers.role })
    .from(profileMembers)
    .innerJoin(profiles, eq(profiles.id, profileMembers.profileId))
    .where(and(eq(profileMembers.profileId, profileId), eq(profileMembers.accountId, req.auth.accountId), isNull(profiles.deletedAt)));
  if (!row) throw notFound('profile_not_found'); // 404 em vez de 403: não revela que o perfil existe
  return { profile: row.profile, role: row.role as Access['role'] };
}

export function requireOwner(a: Access) {
  if (a.role !== 'owner') throw forbidden('owner_only');
}
