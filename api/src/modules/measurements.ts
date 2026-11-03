import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { bodyMeasurements, profiles } from '../db/schema.js';
import { authenticate, profileAccess } from '../plugins/auth.js';
import { healthConsentGranted } from '../domain/stats.js';
import { refreshAutoGoal } from './profiles.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import { localDate } from '../lib/time.js';

const uuid = z.string().uuid();
const cm = z.number().min(10).max(250).nullable().optional();
export const FIELDS = ['weight_kg', 'body_fat_pct', 'neck_cm', 'chest_cm', 'waist_cm', 'hip_cm', 'arm_cm', 'thigh_cm', 'calf_cm'] as const;
type Field = (typeof FIELDS)[number];
const COL: Record<Field, keyof typeof bodyMeasurements.$inferSelect> = {
  weight_kg: 'weightKg', body_fat_pct: 'bodyFatPct', neck_cm: 'neckCm', chest_cm: 'chestCm', waist_cm: 'waistCm', hip_cm: 'hipCm', arm_cm: 'armCm', thigh_cm: 'thighCm', calf_cm: 'calfCm',
};

const body = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  weight_kg: z.number().min(25).max(350).nullable().optional(),
  body_fat_pct: z.number().min(2).max(70).nullable().optional(),
  neck_cm: cm, chest_cm: cm, waist_cm: cm, hip_cm: cm, arm_cm: cm, thigh_cm: cm, calf_cm: cm,
  note: z.string().max(300).nullable().optional(),
});

const view = (m: typeof bodyMeasurements.$inferSelect) => ({
  id: m.id, date: m.date, weight_kg: m.weightKg, body_fat_pct: m.bodyFatPct, neck_cm: m.neckCm, chest_cm: m.chestCm, waist_cm: m.waistCm,
  hip_cm: m.hipCm, arm_cm: m.armCm, thigh_cm: m.thighCm, calf_cm: m.calfCm, note: m.note,
});

// Resumo: último valor de cada medida, variação desde a primeira, IMC e relação cintura/quadril.
export function summarize(rows: ReturnType<typeof view>[], heightCm: number | null) {
  const asc_ = [...rows].sort((a, b) => a.date.localeCompare(b.date));
  const latest: Record<string, { value: number; date: string; delta: number | null; first_date: string }> = {};
  for (const f of FIELDS) {
    const withV = asc_.filter((r) => r[f] != null);
    if (!withV.length) continue;
    const first = withV[0], last = withV.at(-1)!;
    latest[f] = { value: last[f] as number, date: last.date, delta: withV.length > 1 ? +((last[f] as number) - (first[f] as number)).toFixed(1) : null, first_date: first.date };
  }
  const w = latest.weight_kg?.value, h = heightCm ? heightCm / 100 : null;
  const bmi = w && h ? +(w / (h * h)).toFixed(1) : null;
  const whr = latest.waist_cm && latest.hip_cm ? +(latest.waist_cm.value / latest.hip_cm.value).toFixed(2) : null;
  return { latest, bmi, waist_hip_ratio: whr, count: rows.length };
}

export async function measurementRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  r.addHook('preHandler', authenticate);

  r.get('/profiles/:id/measurements', {
    schema: { tags: ['medidas'], params: z.object({ id: uuid }), querystring: z.object({ limit: z.coerce.number().int().min(1).max(500).default(100) }) },
  }, async (req) => {
    const { profile } = await profileAccess(req, req.params.id);
    const rows = (await db.select().from(bodyMeasurements).where(eq(bodyMeasurements.profileId, profile.id)).orderBy(desc(bodyMeasurements.date), desc(bodyMeasurements.createdAt)).limit(req.query.limit)).map(view);
    return { items: rows, summary: summarize(rows, profile.heightCm) };
  });

  // Idempotente pelo id gerado no aparelho (funciona offline pela fila).
  r.put('/profiles/:id/measurements/:mid', { schema: { tags: ['medidas'], params: z.object({ id: uuid, mid: uuid }), body } }, async (req) => {
    const { profile } = await profileAccess(req, req.params.id);
    if (!(await healthConsentGranted(profile.id))) throw forbidden('consent_required', 'É preciso aceitar o uso dos dados de saúde');
    const b = req.body;
    if (FIELDS.every((f) => b[f] == null)) throw badRequest('empty_measurement', 'Preencha pelo menos uma medida');
    if (b.date > localDate(new Date(Date.now() + 86400_000), profile.tz)) throw badRequest('date_in_future');
    const [existing] = await db.select({ profileId: bodyMeasurements.profileId }).from(bodyMeasurements).where(eq(bodyMeasurements.id, req.params.mid));
    if (existing && existing.profileId !== profile.id) throw conflict('measurement_id_taken');
    const v = {
      profileId: profile.id, date: b.date, weightKg: b.weight_kg ?? null, bodyFatPct: b.body_fat_pct ?? null, neckCm: b.neck_cm ?? null, chestCm: b.chest_cm ?? null,
      waistCm: b.waist_cm ?? null, hipCm: b.hip_cm ?? null, armCm: b.arm_cm ?? null, thighCm: b.thigh_cm ?? null, calfCm: b.calf_cm ?? null, note: b.note ?? null, updatedAt: new Date(),
    };
    const [row] = await db.insert(bodyMeasurements).values({ id: req.params.mid, ...v }).onConflictDoUpdate({ target: bodyMeasurements.id, set: v }).returning();
    // o peso mais recente vira o peso do perfil (meta de calorias e cargas iniciais)
    if (b.weight_kg != null) {
      const lw = (await db.select({ w: bodyMeasurements.weightKg }).from(bodyMeasurements).where(eq(bodyMeasurements.profileId, profile.id)).orderBy(desc(bodyMeasurements.date), desc(bodyMeasurements.updatedAt))).find((x) => x.w != null);
      if (lw?.w) { await db.update(profiles).set({ weightKg: lw.w, updatedAt: new Date() }).where(eq(profiles.id, profile.id)); await refreshAutoGoal(profile.id); }
    }
    return view(row);
  });

  r.delete('/profiles/:id/measurements/:mid', { schema: { tags: ['medidas'], params: z.object({ id: uuid, mid: uuid }) } }, async (req, reply) => {
    const { profile } = await profileAccess(req, req.params.id);
    const res = await db.delete(bodyMeasurements).where(and(eq(bodyMeasurements.id, req.params.mid), eq(bodyMeasurements.profileId, profile.id))).returning();
    if (!res.length) throw notFound('measurement_not_found');
    return reply.status(204).send();
  });
}
