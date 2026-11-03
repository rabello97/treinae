import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');

// Código curto legível para convites (sem 0/O/1/I).
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function shortCode(len = 4) {
  const b = randomBytes(len);
  return Array.from(b, (x) => ALPHA[x % ALPHA.length]).join('');
}

export function safeEqual(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

// AES-256-GCM para dados sensíveis (anamnese, exportações).
// Sem DATA_KEY (só em dev/test) usa uma chave derivada do JWT_SECRET.
function key(): Buffer {
  if (config.DATA_KEY) {
    const k = Buffer.from(config.DATA_KEY, 'base64');
    if (k.length !== 32) throw new Error('DATA_KEY precisa ter 32 bytes em base64');
    return k;
  }
  return createHash('sha256').update('dev-data-key:' + config.JWT_SECRET).digest();
}

export function encryptJson(value: unknown): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([c.update(JSON.stringify(value), 'utf8'), c.final()]);
  return ['v1', iv.toString('base64'), c.getAuthTag().toString('base64'), enc.toString('base64')].join('.');
}

export function decryptJson<T = unknown>(payload: string): T {
  const [v, iv, tag, enc] = payload.split('.');
  if (v !== 'v1') throw new Error('formato de criptografia desconhecido');
  const d = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64'));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return JSON.parse(Buffer.concat([d.update(Buffer.from(enc, 'base64')), d.final()]).toString('utf8'));
}
