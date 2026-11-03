import { SignJWT, jwtVerify } from 'jose';
import { and, eq, isNull } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { config } from '../config.js';
import { db } from '../db/client.js';
import { refreshTokens } from '../db/schema.js';
import { randomToken, sha256 } from './crypto.js';
import { unauthorized } from './errors.js';

const secret = new TextEncoder().encode(config.JWT_SECRET);
export const ACCESS_TTL_S = 15 * 60;
const REFRESH_TTL_MS = 30 * 24 * 3600 * 1000;

export async function signAccess(accountId: string, tokenVersion: number) {
  return new SignJWT({ tv: tokenVersion })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(accountId)
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TTL_S}s`)
    .setIssuer('treinae')
    .sign(secret);
}

export async function verifyAccess(token: string) {
  try {
    const { payload } = await jwtVerify(token, secret, { issuer: 'treinae', algorithms: ['HS256'] });
    return { accountId: String(payload.sub), tokenVersion: Number(payload.tv ?? 0), issuedAt: Number(payload.iat ?? 0) };
  } catch {
    throw unauthorized('token_invalid');
  }
}

export async function issueRefresh(accountId: string, userAgent?: string, familyId: string = randomUUID()) {
  const token = randomToken(32);
  await db.insert(refreshTokens).values({
    accountId, familyId, tokenHash: sha256(token), userAgent: userAgent?.slice(0, 300),
    expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
  });
  return token;
}

// Rotação: cada refresh só vale uma vez. Reuso de um token já trocado = possível roubo,
// então derruba a cadeia inteira.
export async function rotateRefresh(token: string, userAgent?: string) {
  const [row] = await db.select().from(refreshTokens).where(eq(refreshTokens.tokenHash, sha256(token)));
  if (!row) throw unauthorized('refresh_invalid');
  if (row.revokedAt) {
    await db.update(refreshTokens).set({ revokedAt: new Date() })
      .where(and(eq(refreshTokens.familyId, row.familyId), isNull(refreshTokens.revokedAt)));
    throw unauthorized('refresh_reused');
  }
  if (row.expiresAt.getTime() < Date.now()) throw unauthorized('refresh_expired');
  await db.update(refreshTokens).set({ revokedAt: new Date() }).where(eq(refreshTokens.id, row.id));
  const next = await issueRefresh(row.accountId, userAgent, row.familyId);
  return { accountId: row.accountId, refreshToken: next };
}

export async function revokeAllRefresh(accountId: string) {
  await db.update(refreshTokens).set({ revokedAt: new Date() })
    .where(and(eq(refreshTokens.accountId, accountId), isNull(refreshTokens.revokedAt)));
}
