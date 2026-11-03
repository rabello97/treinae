import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { subscriptions } from '../db/schema.js';

export const BILLING_PLANS = [
  { id: 'anual', name: 'Anual', priceCents: 14990, interval: 'year', trialDays: 7, maxProfiles: 2, kind: 'individual' },
  { id: 'familia', name: 'Família anual', priceCents: 22990, interval: 'year', trialDays: 7, maxProfiles: 6, kind: 'familia' },
  { id: 'mensal', name: 'Mensal', priceCents: 1990, interval: 'month', trialDays: 7, maxProfiles: 2, kind: 'individual' },
] as const;

export type Entitlements = {
  tier: 'gratis' | 'individual' | 'familia';
  planId: string | null;
  status: string | null;
  maxProfiles: number;
  coachMessagesPerDay: number | null; // null = sem limite prático
  aiPlan: boolean;
};

export const FREE: Entitlements = { tier: 'gratis', planId: null, status: null, maxProfiles: 2, coachMessagesPerDay: 10, aiPlan: true };

// O direito é sempre decidido aqui, nunca no front.
export async function entitlementsOf(accountId: string): Promise<Entitlements> {
  const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.accountId, accountId));
  if (!sub || !['trialing', 'active', 'past_due'].includes(sub.status)) return { ...FREE, planId: sub?.planId ?? null, status: sub?.status ?? null };
  const plan = BILLING_PLANS.find((p) => p.id === sub.planId);
  return {
    tier: plan?.kind === 'familia' ? 'familia' : 'individual',
    planId: sub.planId, status: sub.status,
    maxProfiles: plan?.maxProfiles ?? 2,
    coachMessagesPerDay: null,
    aiPlan: true,
  };
}
