import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { buildApp } from '../src/app.js';
import { runMigrations } from '../src/db/migrate.js';
import { seedAll } from '../src/seed/index.js';
import { processQueue } from '../src/jobs/worker.js';
import { TERMS_VERSION, PRIVACY_VERSION } from '../src/seed/data/legal.js';

let app: FastifyInstance | null = null;
let seeded = false;

export async function getApp() {
  if (!seeded) { await runMigrations(); await seedAll(); seeded = true; }
  if (!app) { app = await buildApp({ logger: false }); await app.ready(); }
  return app;
}

export type Client = Awaited<ReturnType<typeof client>>;

export async function client(email = `u${randomUUID().slice(0, 8)}@teste.com`, password = 'senha-forte-123') {
  const a = await getApp();
  const res = await a.inject({ method: 'POST', url: '/auth/signup', payload: { email, password } });
  if (res.statusCode !== 201) throw new Error(`signup falhou: ${res.body}`);
  const body = res.json();
  let token = body.access_token as string;
  const call = async (method: string, url: string, payload?: unknown, headers: Record<string, string> = {}) => {
    const r = await a.inject({ method: method as any, url, payload: payload as any, headers: { authorization: `Bearer ${token}`, ...headers } });
    return { status: r.statusCode, body: r.body ? safeJson(r.body) : null, raw: r };
  };
  return { email, password, account: body.account, refresh: body.refresh_token as string, setToken: (t: string) => { token = t; }, get token() { return token; },
    get: (u: string) => call('GET', u), post: (u: string, p?: unknown, h?: Record<string, string>) => call('POST', u, p ?? {}, h), put: (u: string, p?: unknown) => call('PUT', u, p ?? {}),
    patch: (u: string, p?: unknown) => call('PATCH', u, p ?? {}), del: (u: string, p?: unknown) => call('DELETE', u, p) };
}

function safeJson(s: string) { try { return JSON.parse(s); } catch { return s; } }

export const ANAMNESIS = {
  goal: 'hipertrofia', experience: '6m_2a', sex: 'M', birth_date: '1994-05-10', height_cm: 175, weight_kg: 78,
  days_per_week: 4, minutes_per_session: 60, place: 'academia', home_equipment: [], limitations: [], parq: [false, false, false, false, false, false, false],
};

// conta + consentimentos + perfil + anamnese completa (+ plano opcional)
export async function onboarded(opts: { plan?: boolean; anamnesis?: Partial<typeof ANAMNESIS> } = {}) {
  const c = await client();
  await c.post('/me/consents', { terms_version: TERMS_VERSION, privacy_version: PRIVACY_VERSION });
  const p = await c.post('/profiles', { name: 'Rodrigo', palette: 'lima', health_consent: true });
  const profileId = p.body.id as string;
  const an = await c.put(`/profiles/${profileId}/anamnesis`, { ...ANAMNESIS, ...opts.anamnesis });
  if (an.status !== 200) throw new Error(`anamnese falhou: ${JSON.stringify(an.body)}`);
  let plan: any = null;
  if (opts.plan !== false) {
    const g = await c.post(`/profiles/${profileId}/plans/generate`);
    if (g.status !== 202) throw new Error(`generate falhou: ${JSON.stringify(g.body)}`);
    await processQueue();
    plan = (await c.get(`/profiles/${profileId}/plans/current`)).body;
  }
  return { c, profileId, plan };
}

export const iso = (msAgo = 0) => new Date(Date.now() - msAgo).toISOString();
export { randomUUID };
