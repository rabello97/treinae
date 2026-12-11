import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { anamneses, consents, notificationSettings, nutritionGoals, profileMembers, profiles, tombstones } from '../db/schema.js';
import { authenticate, profileAccess, type Access } from '../plugins/auth.js';
import { entitlementsOf } from '../domain/entitlements.js';
import { activePlan, healthConsentGranted, levelInfo, streakFor } from '../domain/stats.js';
import { defaultWeekdays, kcalGoal, levelFromExperience, mergeLevel } from '../domain/rules.js';
import { HEALTH_CONSENT_VERSION } from '../seed/data/legal.js';
import { decryptJson, encryptJson } from '../lib/crypto.js';
import { ageFrom, localDate } from '../lib/time.js';
import { badRequest, forbidden, notFound, paymentRequired, unprocessable } from '../lib/errors.js';

export const PALETTES = ['lima', 'brasa', 'oceano', 'menta', 'orquidea', 'ametista', 'sol'] as const;
const EQUIPMENT = ['halteres', 'elastico', 'barra_fixa', 'banco', 'kettlebell', 'colchonete', 'paralelas', 'argolas', 'bola_suica', 'rolo', 'trx', 'step'] as const;
const REGIONS = ['ombro', 'joelho', 'lombar', 'punho', 'quadril', 'outra'] as const;

const id = z.object({ id: z.string().uuid() });
const name = z.string().trim().min(2).max(20);

export async function serializeProfile(a: Access) {
  const p = a.profile;
  const [plan, streakDays, level, health] = await Promise.all([activePlan(p.id), streakFor(p), levelInfo(p), healthConsentGranted(p.id)]);
  return {
    id: p.id, name: p.name, palette: p.palette, role: a.role, is_owner: a.role === 'owner',
    level: level.name, level_key: p.level, level_progress: level,
    goal: p.goal, experience: p.experience, sex: p.sex, birth_date: p.birthDate, height_cm: p.heightCm, weight_kg: p.weightKg,
    days_per_week: p.daysPerWeek, training_weekdays: p.trainingWeekdays, minutes_per_session: p.minutesPerSession,
    place: p.place, home_equipment: p.homeEquipment, limitations: p.limitations, temp_limitations: p.tempLimitations.filter((t) => t.until >= localDate(new Date(), p.tz)),
    units: p.units, default_rest_seconds: p.defaultRestSeconds, tz: p.tz,
    medical_clearance_recommended: p.medicalClearanceRecommended,
    health_consent: health, onboarded: !!p.onboardedAt, has_plan: !!plan, streak_days: streakDays,
    updated_at: p.updatedAt,
  };
}

export async function listAccess(accountId: string): Promise<Access[]> {
  const rows = await db.select({ profile: profiles, role: profileMembers.role }).from(profileMembers)
    .innerJoin(profiles, eq(profiles.id, profileMembers.profileId))
    .where(and(eq(profileMembers.accountId, accountId), isNull(profiles.deletedAt)))
    .orderBy(profiles.createdAt);
  return rows.map((r) => ({ profile: r.profile, role: r.role as Access['role'] }));
}

async function recordHealthConsent(accountId: string, profileId: string, declaredName: string, granted: boolean, ip: string, ua?: string) {
  await db.insert(consents).values({ accountId, profileId, kind: 'health_data', documentVersion: HEALTH_CONSENT_VERSION, granted, declaredName, ip, userAgent: ua?.slice(0, 300) });
}

export async function refreshAutoGoal(profileId: string) {
  const [p] = await db.select().from(profiles).where(eq(profiles.id, profileId));
  const [g] = await db.select().from(nutritionGoals).where(eq(nutritionGoals.profileId, profileId));
  if (g?.source === 'manual') return;
  const goal = kcalGoal(p, localDate(new Date(), p.tz));
  await db.insert(nutritionGoals).values({ profileId, ...goal, source: 'auto' })
    .onConflictDoUpdate({ target: nutritionGoals.profileId, set: { ...goal, updatedAt: new Date() } });
}

const anamnesisBody = z.object({
  goal: z.enum(['hipertrofia', 'forca', 'emagrecimento', 'condicionamento']).optional(),
  experience: z.enum(['nunca', 'lt_6m', '6m_2a', 'gt_2a']).optional(),
  sex: z.enum(['F', 'M', 'nao_informado']).optional(),
  birth_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  age: z.number().int().min(1).max(110).optional(), // aceito por compatibilidade; o certo é birth_date
  height_cm: z.number().int().min(120).max(230).optional(),
  weight_kg: z.number().min(30).max(300).optional(),
  days_per_week: z.number().int().min(1).max(7).optional(),
  training_weekdays: z.array(z.number().int().min(0).max(6)).max(7).optional(),
  minutes_per_session: z.number().int().min(15).max(150).optional(),
  place: z.enum(['academia', 'casa', 'ambos', 'calistenia']).optional(),
  home_equipment: z.array(z.enum(EQUIPMENT)).optional(),
  limitations: z.array(z.enum(REGIONS)).optional(),
  limitations_notes: z.string().max(500).optional(),
  parq: z.array(z.boolean()).length(7).or(z.array(z.boolean()).length(5)).optional(),
  complete: z.boolean().optional(),
});
type AnamnesisData = z.infer<typeof anamnesisBody>;
const REQUIRED: (keyof AnamnesisData)[] = ['goal', 'experience', 'sex', 'birth_date', 'height_cm', 'weight_kg', 'days_per_week', 'minutes_per_session', 'place', 'parq'];

export async function profileRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  r.addHook('preHandler', authenticate);

  r.get('/profiles', { schema: { tags: ['perfis'] } }, async (req) => {
    const list = await listAccess(req.auth.accountId);
    const ent = await entitlementsOf(req.auth.accountId);
    // perfis de convidados da conta: o titular vê só nome e cor
    const mine = new Set(list.map((a) => a.profile.id));
    const invited = (await db.select().from(profiles).where(and(eq(profiles.accountId, req.auth.accountId), isNull(profiles.deletedAt))))
      .filter((p) => !mine.has(p.id)).map((p) => ({ id: p.id, name: p.name, palette: p.palette, role: 'invited', is_owner: false, accessible: false }));
    return { profiles: await Promise.all(list.map(serializeProfile)), family: invited, max_profiles: ent.maxProfiles, used_profiles: list.filter((a) => a.profile.accountId === req.auth.accountId).length + invited.length };
  });

  r.post('/profiles', {
    schema: { tags: ['perfis'], body: z.object({ name, palette: z.enum(PALETTES).default('lima'), health_consent: z.boolean().default(false), tz: z.string().max(60).optional() }) },
  }, async (req, reply) => {
    const { accountId } = req.auth;
    const own = (await listAccess(accountId)).filter((a) => a.role === 'owner');
    const isGuest = (await listAccess(accountId)).some((a) => a.role === 'self') && own.length === 0;
    if (isGuest) throw forbidden('guest_cannot_add', 'Quem entrou por convite não cria perfis na conta do titular');
    const ent = await entitlementsOf(accountId);
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(profiles).where(and(eq(profiles.accountId, accountId), isNull(profiles.deletedAt)));
    if (n >= ent.maxProfiles) throw paymentRequired('plan_limit', `Seu plano permite até ${ent.maxProfiles} perfis`, { reason: 'familia', max_profiles: ent.maxProfiles });
    const [p] = await db.insert(profiles).values({ accountId, name: req.body.name, palette: req.body.palette, tz: req.body.tz ?? 'America/Sao_Paulo', shareHousehold: true }).returning();
    await db.insert(profileMembers).values({ profileId: p.id, accountId, role: 'owner' });
    await db.insert(notificationSettings).values({ profileId: p.id, tz: p.tz, weekdays: p.trainingWeekdays });
    if (req.body.health_consent) await recordHealthConsent(accountId, p.id, p.name, true, req.ip, req.headers['user-agent']);
    await refreshAutoGoal(p.id);
    return reply.status(201).send(await serializeProfile({ profile: p, role: 'owner' }));
  });

  r.get('/profiles/:id', { schema: { tags: ['perfis'], params: id } }, async (req) => serializeProfile(await profileAccess(req, req.params.id)));

  r.patch('/profiles/:id', {
    schema: {
      tags: ['perfis'], params: id,
      body: z.object({
        name: name.optional(), palette: z.enum(PALETTES).optional(), units: z.enum(['kg', 'lb']).optional(),
        default_rest_seconds: z.number().int().min(15).max(600).optional(),
        days_per_week: z.number().int().min(1).max(7).optional(),
        training_weekdays: z.array(z.number().int().min(0).max(6)).max(7).optional(),
        minutes_per_session: z.number().int().min(15).max(150).optional(),
        place: z.enum(['academia', 'casa', 'ambos', 'calistenia']).optional(),
        home_equipment: z.array(z.enum(EQUIPMENT)).optional(),
        goal: z.enum(['hipertrofia', 'forca', 'emagrecimento', 'condicionamento']).optional(),
        tz: z.string().max(60).optional(),
        onboarded: z.boolean().optional(),
      }),
    },
  }, async (req) => {
    const a = await profileAccess(req, req.params.id);
    const b = req.body;
    const days = b.days_per_week ?? a.profile.daysPerWeek;
    const weekdays = b.training_weekdays ?? (b.days_per_week ? defaultWeekdays(b.days_per_week) : undefined);
    if (weekdays && weekdays.length !== days) throw badRequest('weekdays_mismatch', 'A quantidade de dias não bate com os dias escolhidos');
    if (b.tz) { try { new Intl.DateTimeFormat('en', { timeZone: b.tz }); } catch { throw badRequest('invalid_tz'); } }
    await db.update(profiles).set({
      name: b.name, palette: b.palette, units: b.units, defaultRestSeconds: b.default_rest_seconds, daysPerWeek: b.days_per_week,
      trainingWeekdays: weekdays, minutesPerSession: b.minutes_per_session, place: b.place, homeEquipment: b.home_equipment, goal: b.goal, tz: b.tz,
      onboardedAt: b.onboarded ? (a.profile.onboardedAt ?? new Date()) : undefined, updatedAt: new Date(),
    }).where(eq(profiles.id, a.profile.id));
    if (b.days_per_week || b.goal) await refreshAutoGoal(a.profile.id);
    return serializeProfile(await profileAccess(req, req.params.id));
  });

  // Apaga em cascata: plano, sessões, refeições, anamnese, consentimentos do perfil.
  // O titular remove qualquer perfil da conta (inclusive de convidado); o convidado pode sair (apaga o próprio).
  r.delete('/profiles/:id', { schema: { tags: ['perfis'], params: id } }, async (req, reply) => {
    const [p] = await db.select().from(profiles).where(and(eq(profiles.id, req.params.id), isNull(profiles.deletedAt)));
    const member = p ? await profileAccess(req, p.id).catch(() => null) : null;
    if (!p || (p.accountId !== req.auth.accountId && member?.role !== 'self')) throw notFound('profile_not_found');
    const members = await db.select({ accountId: profileMembers.accountId }).from(profileMembers).where(eq(profileMembers.profileId, p.id));
    for (const m of new Set([p.accountId, ...members.map((x) => x.accountId)])) {
      await db.insert(tombstones).values({ accountId: m, profileId: p.id, entity: 'profile', entityId: p.id });
    }
    await db.delete(profiles).where(eq(profiles.id, p.id));
    return reply.status(204).send();
  });

  // ---------- Consentimento de dados de saúde (por perfil) ----------
  r.post('/profiles/:id/consents/health', {
    schema: { tags: ['perfis'], params: id, body: z.object({ granted: z.boolean(), declared_name: z.string().trim().min(2).max(40).optional() }) },
  }, async (req) => {
    const a = await profileAccess(req, req.params.id);
    await recordHealthConsent(req.auth.accountId, a.profile.id, req.body.declared_name ?? a.profile.name, req.body.granted, req.ip, req.headers['user-agent']);
    return { health_consent: req.body.granted, version: HEALTH_CONSENT_VERSION };
  });

  // ---------- Anamnese ----------
  r.get('/profiles/:id/anamnesis', { schema: { tags: ['perfis'], params: id } }, async (req) => {
    const a = await profileAccess(req, req.params.id);
    const [last] = await db.select().from(anamneses).where(eq(anamneses.profileId, a.profile.id)).orderBy(desc(anamneses.version)).limit(1);
    return last ? { version: last.version, data: decryptJson(last.dataEnc), updated_at: last.createdAt } : { version: 0, data: {} };
  });

  r.put('/profiles/:id/anamnesis', { schema: { tags: ['perfis'], params: id, body: anamnesisBody } }, async (req) => {
    const a = await profileAccess(req, req.params.id);
    if (!(await healthConsentGranted(a.profile.id))) throw forbidden('consent_required', 'É preciso aceitar o uso dos dados de saúde antes da anamnese');
    const p = a.profile;
    const today = localDate(new Date(), p.tz);
    const input = { ...req.body };
    if (!input.birth_date && input.age) input.birth_date = `${Number(today.slice(0, 4)) - input.age}-01-01`;
    delete input.age;
    if (input.birth_date && ageFrom(input.birth_date, today) < 18) {
      throw unprocessable('min_age', 'Nesta versão o Treinaê é só para maiores de 18 anos');
    }

    const [last] = await db.select().from(anamneses).where(eq(anamneses.profileId, p.id)).orderBy(desc(anamneses.version)).limit(1);
    const prev: AnamnesisData = last ? decryptJson(last.dataEnc) : {};
    const data: AnamnesisData = { ...prev, ...input };
    const complete = REQUIRED.every((k) => data[k] !== undefined);
    data.complete = complete;
    // rascunho atualiza a versão atual; anamnese já concluída gera versão nova
    if (last && !prev.complete) await db.update(anamneses).set({ dataEnc: encryptJson(data), createdAt: new Date() }).where(eq(anamneses.id, last.id));
    else await db.insert(anamneses).values({ profileId: p.id, version: (last?.version ?? 0) + 1, dataEnc: encryptJson(data) });

    const firstComplete = complete && !(last && (prev.complete || (last.version > 1)));
    const patch: Partial<typeof profiles.$inferInsert> = { updatedAt: new Date() };
    if (data.goal) patch.goal = data.goal;
    if (data.experience) {
      patch.experience = data.experience;
      const lv = mergeLevel(p.level, levelFromExperience(data.experience), firstComplete);
      if (lv !== p.level) { patch.level = lv; patch.levelSince = new Date(); }
    }
    if (data.sex) patch.sex = data.sex;
    if (data.birth_date) patch.birthDate = data.birth_date;
    if (data.height_cm) patch.heightCm = data.height_cm;
    if (data.weight_kg) patch.weightKg = data.weight_kg;
    if (data.days_per_week) {
      patch.daysPerWeek = data.days_per_week;
      patch.trainingWeekdays = data.training_weekdays?.length === data.days_per_week ? data.training_weekdays : defaultWeekdays(data.days_per_week);
    }
    if (data.minutes_per_session) patch.minutesPerSession = data.minutes_per_session;
    if (data.place) patch.place = data.place;
    if (data.home_equipment) patch.homeEquipment = data.home_equipment;
    if (data.limitations) patch.limitations = data.limitations.filter((l) => l !== 'outra');
    if (data.parq) patch.medicalClearanceRecommended = data.parq.some(Boolean);
    await db.update(profiles).set(patch).where(eq(profiles.id, p.id));
    if (patch.trainingWeekdays) await db.update(notificationSettings).set({ weekdays: patch.trainingWeekdays }).where(eq(notificationSettings.profileId, p.id));
    await refreshAutoGoal(p.id);
    return { complete, profile: await serializeProfile(await profileAccess(req, p.id)) };
  });

  // ---------- Notificações ----------
  const notif = z.object({
    workout_reminder: z.boolean(), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), weekdays: z.array(z.number().int().min(0).max(6)).max(7),
    rest_end: z.boolean(), weekly_summary: z.boolean(), tz: z.string().max(60),
    protein_reminder: z.boolean().optional(), protein_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
    weigh_reminder: z.boolean().optional(), weigh_weekday: z.number().int().min(0).max(6).optional(), weigh_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
    weekend_reminder: z.boolean().optional(),
  });
  const view = (n: typeof notificationSettings.$inferSelect) => ({ workout_reminder: n.workoutReminder, time: n.time, weekdays: n.weekdays, rest_end: n.restEnd, weekly_summary: n.weeklySummary, tz: n.tz,
    protein_reminder: n.proteinReminder, protein_time: n.proteinTime, weigh_reminder: n.weighReminder, weigh_weekday: n.weighWeekday, weigh_time: n.weighTime, weekend_reminder: n.weekendReminder });

  r.get('/profiles/:id/notification-settings', { schema: { tags: ['notificações'], params: id } }, async (req) => {
    const a = await profileAccess(req, req.params.id);
    const [n] = await db.select().from(notificationSettings).where(eq(notificationSettings.profileId, a.profile.id));
    if (n) return view(n);
    const [created] = await db.insert(notificationSettings).values({ profileId: a.profile.id, tz: a.profile.tz, weekdays: a.profile.trainingWeekdays }).returning();
    return view(created);
  });

  r.put('/profiles/:id/notification-settings', { schema: { tags: ['notificações'], params: id, body: notif } }, async (req) => {
    const a = await profileAccess(req, req.params.id);
    try { new Intl.DateTimeFormat('en', { timeZone: req.body.tz }); } catch { throw badRequest('invalid_tz'); }
    const b = req.body;
    const values = { workoutReminder: b.workout_reminder, time: b.time, weekdays: b.weekdays, restEnd: b.rest_end, weeklySummary: b.weekly_summary, tz: b.tz, updatedAt: new Date(),
      ...(b.protein_reminder !== undefined ? { proteinReminder: b.protein_reminder } : {}), ...(b.protein_time ? { proteinTime: b.protein_time } : {}),
      ...(b.weigh_reminder !== undefined ? { weighReminder: b.weigh_reminder } : {}), ...(b.weigh_weekday !== undefined ? { weighWeekday: b.weigh_weekday } : {}), ...(b.weigh_time ? { weighTime: b.weigh_time } : {}),
      ...(b.weekend_reminder !== undefined ? { weekendReminder: b.weekend_reminder } : {}) };
    const [n] = await db.insert(notificationSettings).values({ profileId: a.profile.id, ...values })
      .onConflictDoUpdate({ target: notificationSettings.profileId, set: values }).returning();
    return view(n);
  });
}
