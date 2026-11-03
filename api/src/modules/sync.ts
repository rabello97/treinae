import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { and, eq, gt, inArray } from 'drizzle-orm';
import { db } from '../db/client.js';
import { notificationSettings, nutritionEntries, nutritionGoals, plans, profiles, sessions, tombstones } from '../db/schema.js';
import { authenticate } from '../plugins/auth.js';
import { listAccess, serializeProfile } from './profiles.js';

// Mudanças feitas em outro aparelho desde o cursor. O cursor é o horário do servidor na resposta anterior.
export async function syncRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  r.get('/sync', { preHandler: authenticate, schema: { tags: ['sync'], querystring: z.object({ since: z.string().datetime({ offset: true }).optional() }) } }, async (req) => {
    const cursor = new Date();
    const since = req.query.since ? new Date(req.query.since) : new Date(0);
    const access = await listAccess(req.auth.accountId);
    const ids = access.map((a) => a.profile.id);
    const changedProfiles = access.filter((a) => a.profile.updatedAt > since);
    const [planRows, goalRows, notifRows, sessionRows, entryRows, dead] = ids.length ? await Promise.all([
      db.select({ id: plans.id, profileId: plans.profileId, updatedAt: plans.updatedAt, status: plans.status }).from(plans).where(and(inArray(plans.profileId, ids), gt(plans.updatedAt, since))),
      db.select().from(nutritionGoals).where(and(inArray(nutritionGoals.profileId, ids), gt(nutritionGoals.updatedAt, since))),
      db.select().from(notificationSettings).where(and(inArray(notificationSettings.profileId, ids), gt(notificationSettings.updatedAt, since))),
      db.select({ id: sessions.id, profileId: sessions.profileId, status: sessions.status, updatedAt: sessions.updatedAt }).from(sessions).where(and(inArray(sessions.profileId, ids), gt(sessions.updatedAt, since))),
      db.select({ id: nutritionEntries.id, profileId: nutritionEntries.profileId, date: nutritionEntries.date, deletedAt: nutritionEntries.deletedAt }).from(nutritionEntries).where(and(inArray(nutritionEntries.profileId, ids), gt(nutritionEntries.updatedAt, since))),
      db.select().from(tombstones).where(and(eq(tombstones.accountId, req.auth.accountId), gt(tombstones.at, since))),
    ]) : [[], [], [], [], [], await db.select().from(tombstones).where(and(eq(tombstones.accountId, req.auth.accountId), gt(tombstones.at, since)))];
    return {
      cursor: cursor.toISOString(),
      profiles: await Promise.all(changedProfiles.map(serializeProfile)),
      plans_changed: planRows.filter((p) => p.status === 'active').map((p) => ({ profile_id: p.profileId, plan_id: p.id })),
      nutrition_goals: goalRows.map((g) => ({ profile_id: g.profileId, kcal: g.kcal, protein_g: g.proteinG, carbs_g: g.carbsG, fat_g: g.fatG, source: g.source })),
      notification_settings: notifRows.map((n) => ({ profile_id: n.profileId, workout_reminder: n.workoutReminder, time: n.time, weekdays: n.weekdays, rest_end: n.restEnd, weekly_summary: n.weeklySummary, tz: n.tz })),
      sessions_changed: sessionRows.map((s) => ({ profile_id: s.profileId, session_id: s.id, status: s.status })),
      nutrition_days_changed: [...new Map(entryRows.map((e) => [`${e.profileId}:${e.date}`, { profile_id: e.profileId, date: e.date }])).values()],
      deleted: [
        ...dead.map((t) => ({ entity: t.entity, id: t.entityId, profile_id: t.profileId })),
        ...entryRows.filter((e) => e.deletedAt).map((e) => ({ entity: 'nutrition_entry', id: e.id, profile_id: e.profileId })),
      ],
    };
  });
}
