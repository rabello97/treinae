import { hash, verify } from '@node-rs/argon2';

// Argon2id com parâmetros recomendados pela OWASP (19 MiB, 2 iterações).
const opts = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export const hashPassword = (pw: string) => hash(pw, opts);
export const verifyPassword = async (hashed: string, pw: string) => {
  try { return await verify(hashed, pw); } catch { return false; }
};
