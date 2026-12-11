import { and, eq, inArray, isNull, lt, lte, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  accounts, anamneses, coachMessages, consents, dataExports, invites, jobs, notificationSettings, nutritionEntries, nutritionGoals,
  painReports, personalRecords, plans, profileMembers, profiles, pushSubscriptions, scheduledPushes, sessionSets, sessionSwaps, sessions,
  subscriptions, accountIdentities, planWorkouts, planExercises, bodyMeasurements, nutritionPreferences, mealPlans,
} from '../db/schema.js';
import { generatePlan } from '../domain/planner.js';
import { finishSession } from '../modules/sessions.js';
import { decryptJson, encryptJson, randomToken, sha256 } from '../lib/crypto.js';
import { sendEmail } from '../lib/email.js';
import { sendPush } from '../lib/push.js';
import { localDate, localTime, weekday } from '../lib/time.js';
import { config } from '../config.js';

type Log = { info: (o: unknown, m?: string) => void; error: (o: unknown, m?: string) => void };
type Job = typeof jobs.$inferSelect;

// Pega um job da fila sem disputar com outra instância (SKIP LOCKED).
async function claim(): Promise<Job | null> {
  const rows = await db.execute(sql`
    update jobs set status = 'running', attempts = attempts + 1, updated_at = now()
    where id = (select id from jobs where status = 'queued' and run_after <= now() order by created_at limit 1 for update skip locked)
    returning id`);
  const id = (rows as unknown as { id: string }[])[0]?.id;
  if (!id) return null;
  const [j] = await db.select().from(jobs).where(eq(jobs.id, id));
  return j;
}

async function setStep(id: string, step: string) {
  await db.update(jobs).set({ step, updatedAt: new Date() }).where(eq(jobs.id, id));
}

export async function runJob(j: Job) {
  if (j.kind === 'plan_generate') {
    const [p] = await db.select().from(profiles).where(eq(profiles.id, j.profileId!));
    if (!p) throw new Error('perfil não existe');
    const plan = await generatePlan(p, { fallback: !!(j.payload as any)?.fallback, onStep: (s) => setStep(j.id, s) });
    return { plan_id: plan.id };
  }
  if (j.kind === 'export') return runExport(j);
  throw new Error(`job desconhecido: ${j.kind}`);
}

// Exportação LGPD: tudo da conta e de cada perfil acessível.
async function runExport(j: Job) {
  const exportId = (j.payload as any).export_id as string;
  await db.update(dataExports).set({ status: 'running' }).where(eq(dataExports.id, exportId));
  const [acc] = await db.select({ id: accounts.id, email: accounts.email, createdAt: accounts.createdAt }).from(accounts).where(eq(accounts.id, j.accountId));
  const members = await db.select().from(profileMembers).where(eq(profileMembers.accountId, j.accountId));
  const ids = members.map((m) => m.profileId);
  const any = <T>(rows: T[]) => rows;
  const pick = async <T>(q: Promise<T[]>) => (ids.length ? q : Promise.resolve([] as T[]));
  const sessionRows = await pick(db.select().from(sessions).where(inArray(sessions.profileId, ids)));
  const sids = sessionRows.map((s) => s.id);
  const planRows = await pick(db.select().from(plans).where(inArray(plans.profileId, ids)));
  const pwRows = planRows.length ? await db.select().from(planWorkouts).where(inArray(planWorkouts.planId, planRows.map((p) => p.id))) : [];
  const content = {
    generated_at: new Date().toISOString(),
    account: acc,
    identities: (await db.select({ provider: accountIdentities.provider, created_at: accountIdentities.createdAt }).from(accountIdentities).where(eq(accountIdentities.accountId, j.accountId))),
    consents: await db.select().from(consents).where(eq(consents.accountId, j.accountId)),
    subscription: (await db.select().from(subscriptions).where(eq(subscriptions.accountId, j.accountId)))[0] ?? null,
    invites: await db.select().from(invites).where(eq(invites.accountId, j.accountId)),
    profiles: await pick(db.select().from(profiles).where(inArray(profiles.id, ids))),
    anamneses: (await pick(db.select().from(anamneses).where(inArray(anamneses.profileId, ids)))).map((a) => ({ profile_id: a.profileId, version: a.version, created_at: a.createdAt, data: decryptJson(a.dataEnc) })),
    plans: planRows,
    plan_workouts: pwRows,
    plan_exercises: pwRows.length ? await db.select().from(planExercises).where(inArray(planExercises.planWorkoutId, pwRows.map((w) => w.id))) : [],
    sessions: sessionRows,
    session_sets: sids.length ? await db.select().from(sessionSets).where(inArray(sessionSets.sessionId, sids)) : [],
    session_swaps: sids.length ? await db.select().from(sessionSwaps).where(inArray(sessionSwaps.sessionId, sids)) : [],
    pain_reports: await pick(db.select().from(painReports).where(inArray(painReports.profileId, ids))),
    personal_records: await pick(db.select().from(personalRecords).where(inArray(personalRecords.profileId, ids))),
    coach_messages: any(await pick(db.select({ profileId: coachMessages.profileId, role: coachMessages.role, text: coachMessages.text, createdAt: coachMessages.createdAt }).from(coachMessages).where(inArray(coachMessages.profileId, ids)))),
    nutrition_entries: await pick(db.select().from(nutritionEntries).where(inArray(nutritionEntries.profileId, ids))),
    nutrition_preferences: await pick(db.select().from(nutritionPreferences).where(inArray(nutritionPreferences.profileId, ids))),
    meal_plans: await pick(db.select().from(mealPlans).where(inArray(mealPlans.profileId, ids))),
    body_measurements: await pick(db.select().from(bodyMeasurements).where(inArray(bodyMeasurements.profileId, ids))),
    nutrition_goals: await pick(db.select().from(nutritionGoals).where(inArray(nutritionGoals.profileId, ids))),
    notification_settings: await pick(db.select().from(notificationSettings).where(inArray(notificationSettings.profileId, ids))),
    push_subscriptions: (await db.select({ userAgent: pushSubscriptions.userAgent, createdAt: pushSubscriptions.createdAt }).from(pushSubscriptions).where(eq(pushSubscriptions.accountId, j.accountId))),
  };
  await db.update(dataExports).set({
    status: 'done', contentEnc: encryptJson(content), tokenHash: sha256(randomToken()), expiresAt: new Date(Date.now() + 24 * 3600_000),
  }).where(eq(dataExports.id, exportId));
  await sendEmail(acc.email, 'Seus dados do Treinaê estão prontos', `Sua exportação ficou pronta. Abra o app em Perfil › Exportar meus dados para baixar. O arquivo fica disponível por 24 horas.\n\n${config.APP_URL}/#data-export`);
  return { export_id: exportId };
}

export async function processQueue(log?: Log, max = 5) {
  for (let i = 0; i < max; i++) {
    const j = await claim();
    if (!j) return;
    try {
      const result = await runJob(j);
      await db.update(jobs).set({ status: 'done', step: 'Pronto', result, updatedAt: new Date() }).where(eq(jobs.id, j.id));
    } catch (e: any) {
      log?.error({ err: e, job: j.id }, 'job falhou');
      const retry = j.attempts < 3;
      await db.update(jobs).set({ status: retry ? 'queued' : 'failed', error: String(e?.message ?? e).slice(0, 500), runAfter: new Date(Date.now() + 5000 * j.attempts), updatedAt: new Date() }).where(eq(jobs.id, j.id));
      if (!retry && j.kind === 'export') await db.update(dataExports).set({ status: 'failed' }).where(eq(dataExports.id, (j.payload as any).export_id));
    }
  }
}

// Fim do descanso agendado pelo app.
export async function sendDuePushes() {
  const due = await db.select().from(scheduledPushes).where(and(lte(scheduledPushes.fireAt, new Date()), isNull(scheduledPushes.sentAt), isNull(scheduledPushes.canceledAt))).limit(100);
  for (const d of due) {
    await db.update(scheduledPushes).set({ sentAt: new Date() }).where(eq(scheduledPushes.id, d.id));
    const subs = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.profileId, d.profileId));
    await sendPush(subs, { title: d.title, body: d.body, tag: 'descanso', url: './#exec' }); // mesma tag da notificação local: não duplica
  }
  return due.length;
}

// Lembretes no horário local de cada perfil e resumo semanal (domingo 20h).
export async function sendReminders(now = new Date()) {
  const rows = await db.select({ n: notificationSettings, name: profiles.name }).from(notificationSettings).innerJoin(profiles, eq(profiles.id, notificationSettings.profileId));
  let sent = 0;
  for (const { n, name } of rows) {
    const today = localDate(now, n.tz), hhmm = localTime(now, n.tz), wd = weekday(today);
    const subs = () => db.select().from(pushSubscriptions).where(eq(pushSubscriptions.profileId, n.profileId));
    if (n.workoutReminder && n.weekdays.includes(wd) && hhmm >= n.time && n.lastReminderOn !== today) {
      const [done] = await db.select({ id: sessions.id }).from(sessions).where(and(eq(sessions.profileId, n.profileId), sql`${sessions.startedAt} > now() - interval '18 hours'`)).limit(1);
      await db.update(notificationSettings).set({ lastReminderOn: today }).where(eq(notificationSettings.profileId, n.profileId));
      if (!done) sent += await sendPush(await subs(), { title: `${name}, ah vá, treina!`, body: 'Seu treino de hoje está te esperando.', tag: 'reminder', url: './#hoje' });
    }
    // proteína à tarde: só avisa se estiver abaixo de 70% da meta
    if (n.proteinReminder && hhmm >= n.proteinTime && hhmm < '22:00' && n.lastProteinOn !== today) {
      await db.update(notificationSettings).set({ lastProteinOn: today }).where(eq(notificationSettings.profileId, n.profileId));
      const [g] = await db.select().from(nutritionGoals).where(eq(nutritionGoals.profileId, n.profileId));
      const [{ p }] = await db.select({ p: sql<number>`coalesce(sum(${nutritionEntries.proteinG}), 0)::float` }).from(nutritionEntries)
        .where(and(eq(nutritionEntries.profileId, n.profileId), eq(nutritionEntries.date, today), sql`${nutritionEntries.deletedAt} is null`));
      if (g && p < g.proteinG * 0.7) {
        const falta = Math.round(g.proteinG - p);
        sent += await sendPush(await subs(), { title: `Faltam ${falta} g de proteína hoje`, body: 'Um filé de frango (~38 g) ou iogurte + whey (~30 g) resolvem. O cardápio já mostra o que comer.', tag: 'protein', url: './#alimentacao' });
      }
    }
    // pesagem semanal no dia escolhido (pula se já pesou hoje)
    if (n.weighReminder && wd === n.weighWeekday && hhmm >= n.weighTime && hhmm < '12:00' && n.lastWeighOn !== today) {
      await db.update(notificationSettings).set({ lastWeighOn: today }).where(eq(notificationSettings.profileId, n.profileId));
      const [w] = await db.select({ id: bodyMeasurements.id }).from(bodyMeasurements).where(and(eq(bodyMeasurements.profileId, n.profileId), eq(bodyMeasurements.date, today))).limit(1);
      if (!w) sent += await sendPush(await subs(), { title: 'Dia de pesar', body: 'Em jejum, depois do banheiro. Leva 10 segundos e mostra a tendência da semana.', tag: 'weigh', url: './#progresso' });
    }
    // sexta 18h: planejar o fim de semana (onde a dieta mais escapa)
    if (n.weekendReminder && wd === 5 && hhmm >= '18:00' && hhmm < '22:00' && n.lastWeekendOn !== today) {
      await db.update(notificationSettings).set({ lastWeekendOn: today }).where(eq(notificationSettings.profileId, n.profileId));
      sent += await sendPush(await subs(), { title: 'Bora planejar o fim de semana?', body: `${name}, escolha a refeição livre e deixe o resto no cardápio. Sábado e domingo já estão lá.`, tag: 'weekend', url: './#alimentacao' });
    }
    if (n.weeklySummary && wd === 0 && hhmm >= '20:00' && n.lastWeeklyOn !== today) {
      await db.update(notificationSettings).set({ lastWeeklyOn: today }).where(eq(notificationSettings.profileId, n.profileId));
      const [{ c }] = await db.select({ c: sql<number>`count(*)::int` }).from(sessions).where(and(eq(sessions.profileId, n.profileId), eq(sessions.status, 'done'), sql`${sessions.startedAt} > now() - interval '7 days'`));
      sent += await sendPush(await subs(), { title: 'Resumo da semana', body: `Você treinou ${c} ${c === 1 ? 'vez' : 'vezes'} nesta semana.`, tag: 'weekly', url: './#progresso' });
    }
  }
  return sent;
}

// Sessão aberta há mais de 6 h sem série nova → fecha como incompleta.
export async function closeStaleSessions() {
  const stale = await db.select().from(sessions).where(and(eq(sessions.status, 'open'), lt(sessions.lastActivityAt, new Date(Date.now() - 6 * 3600_000))));
  for (const s of stale) {
    if (s.setsDone > 0) {
      await finishSession(s.id, s.lastActivityAt);
      await db.update(sessions).set({ status: 'incomplete' }).where(eq(sessions.id, s.id));
    } else {
      await db.update(sessions).set({ status: 'incomplete', finishedAt: s.lastActivityAt, updatedAt: new Date() }).where(eq(sessions.id, s.id));
    }
  }
  return stale.length;
}

// Contas excluídas há 30 dias saem de vez.
export async function purgeDeletedAccounts() {
  const res = await db.delete(accounts).where(and(lt(accounts.purgeAfter, new Date()), sql`${accounts.deletedAt} is not null`)).returning({ id: accounts.id });
  return res.length;
}

export function startWorker(log: Log) {
  let busy = false, lastMinute = 0;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      await processQueue(log);
      await sendDuePushes();
      if (Date.now() - lastMinute > 60_000) {
        lastMinute = Date.now();
        await sendReminders();
        await closeStaleSessions();
        await purgeDeletedAccounts();
      }
    } catch (e) { log.error({ err: e }, 'worker'); } finally { busy = false; }
  };
  const t = setInterval(tick, 1000);
  t.unref();
  return () => clearInterval(t);
}
