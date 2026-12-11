import { and, eq, gte, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { bodyMeasurements, nutritionEntries, nutritionGoals, profiles } from '../db/schema.js';
import { addDays, localDate } from '../lib/time.js';
import { trainedDates } from './stats.js';

type Profile = typeof profiles.$inferSelect;

// Sequência de hábito: o dia conta se treinou OU bateu 90% da proteína. Um dia perdido por semana
// é perdoado (não soma, mas não zera); o segundo dentro de 7 dias quebra. Hoje ainda em aberto não quebra.
export function habitStreak(good: Set<string>, today: string, maxDays = 200) {
  let count = 0;
  let lastMiss: string | null = null;
  for (let i = 0; i < maxDays; i++) {
    const d = addDays(today, -i);
    if (good.has(d)) { count++; continue; }
    if (i === 0) continue;
    if (lastMiss && (Date.parse(lastMiss) - Date.parse(d)) / 86400_000 < 7) break;
    if (count === 0 && i > 1) break; // nada antes: não existe sequência
    lastMiss = d;
  }
  return count;
}

export async function proteinDays(p: Profile, sinceDays = 200) {
  const [g] = await db.select().from(nutritionGoals).where(eq(nutritionGoals.profileId, p.id));
  if (!g) return new Map<string, number>();
  const since = localDate(new Date(Date.now() - sinceDays * 86400_000), p.tz);
  const rows = await db.select({ d: nutritionEntries.date, prot: sql<number>`sum(${nutritionEntries.proteinG})::float` }).from(nutritionEntries)
    .where(and(eq(nutritionEntries.profileId, p.id), gte(nutritionEntries.date, since), sql`${nutritionEntries.deletedAt} is null`)).groupBy(nutritionEntries.date);
  return new Map(rows.map((r) => [String(r.d), r.prot / g.proteinG]));
}

export async function habitInfo(p: Profile) {
  const today = localDate(new Date(), p.tz);
  const trained = await trainedDates(p, 200);
  const prot = await proteinDays(p);
  const good = new Set<string>(trained);
  for (const [d, pct] of prot) if (pct >= 0.9) good.add(d);
  return {
    streak: habitStreak(good, today),
    today: { trained: trained.has(today), protein_pct: Math.round((prot.get(today) ?? 0) * 100), done: good.has(today) },
  };
}

// peso: primeiro registro (ou o da avaliação) e o mais recente
export async function weightInfo(p: Profile) {
  const rows = await db.select({ date: bodyMeasurements.date, kg: bodyMeasurements.weightKg }).from(bodyMeasurements)
    .where(and(eq(bodyMeasurements.profileId, p.id), sql`${bodyMeasurements.weightKg} is not null`)).orderBy(bodyMeasurements.date);
  const start = rows[0]?.kg ?? p.weightKg ?? null;
  const current = rows.at(-1)?.kg ?? p.weightKg ?? null;
  return { start, current, lost: start != null && current != null ? +(start - current).toFixed(1) : 0 };
}
