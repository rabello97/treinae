import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { and, eq, isNull } from 'drizzle-orm';
import { db } from '../db/client.js';
import { accounts, profiles } from '../db/schema.js';
import { authenticate, profileAccess } from '../plugins/auth.js';
import { listAccess } from './profiles.js';
import { habitInfo, weightInfo } from '../domain/habits.js';

// A casa: perfis da mesma conta. Cada um aparece com sequência, treino e proteína do dia e quilos perdidos
// se a pessoa logada tem acesso ao perfil ou se o dono do perfil escolheu compartilhar com a casa.
export async function householdRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  r.addHook('preHandler', authenticate);
  const uuid = z.string().uuid();

  const build = async (accountId: string, viewer: string, meId: string) => {
    const mine = new Set((await listAccess(viewer)).map((a) => a.profile.id));
    const all = await db.select().from(profiles).where(and(eq(profiles.accountId, accountId), isNull(profiles.deletedAt)));
    const [acc] = await db.select({ goal: accounts.householdGoalKg }).from(accounts).where(eq(accounts.id, accountId));
    const members = [];
    for (const p of all) {
      const visible = mine.has(p.id) || p.shareHousehold;
      if (!visible) { members.push({ profile_id: p.id, name: p.name, palette: p.palette, me: p.id === meId, shared: false }); continue; }
      const [h, w] = await Promise.all([habitInfo(p), weightInfo(p)]);
      members.push({ profile_id: p.id, name: p.name, palette: p.palette, me: p.id === meId, shared: true, share_household: p.shareHousehold, streak: h.streak, today: h.today, weight: { start: w.start, current: w.current, lost: w.lost } });
    }
    const lost = members.reduce((a, m) => a + Math.max(0, (m as { weight?: { lost: number } }).weight?.lost ?? 0), 0);
    return { goal_kg: acc?.goal ?? null, lost_kg: +lost.toFixed(1), members };
  };

  r.get('/profiles/:id/household', { schema: { tags: ['casa'], params: z.object({ id: uuid }) } }, async (req) => {
    const { profile } = await profileAccess(req, req.params.id);
    return build(profile.accountId, req.auth.accountId, profile.id);
  });

  // meta da casa (titular) e "compartilhar meu progresso" (cada perfil decide o seu)
  r.put('/profiles/:id/household', {
    schema: { tags: ['casa'], params: z.object({ id: uuid }), body: z.object({ goal_kg: z.number().min(1).max(200).nullable().optional(), share: z.boolean().optional() }) },
  }, async (req) => {
    const a = await profileAccess(req, req.params.id);
    if (req.body.share !== undefined) await db.update(profiles).set({ shareHousehold: req.body.share }).where(eq(profiles.id, a.profile.id));
    if (req.body.goal_kg !== undefined && a.profile.accountId === req.auth.accountId) await db.update(accounts).set({ householdGoalKg: req.body.goal_kg }).where(eq(accounts.id, a.profile.accountId));
    return build(a.profile.accountId, req.auth.accountId, a.profile.id);
  });
}
