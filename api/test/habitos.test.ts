import { describe, expect, it } from 'vitest';
import { habitStreak } from '../src/domain/habits.js';
import { sendReminders } from '../src/jobs/worker.js';
import { sentPushes } from '../src/lib/push.js';
import { getApp, onboarded, randomUUID, ANAMNESIS } from './helpers.js';
import { addDays } from '../src/lib/time.js';

describe('sequência de hábito', () => {
  const T = '2026-12-11';
  const days = (...ago: number[]) => new Set(ago.map((i) => addDays(T, -i)));
  it('conta dias com treino ou proteína; hoje em aberto não quebra', () => {
    expect(habitStreak(days(0, 1, 2), T)).toBe(3);
    expect(habitStreak(days(1, 2, 3), T)).toBe(3);
  });
  it('um dia perdido por semana é perdoado; o segundo quebra', () => {
    expect(habitStreak(days(1, 2, 4, 5, 6), T)).toBe(5); // perdeu o dia 3
    expect(habitStreak(days(1, 3, 5, 6), T)).toBe(2); // perdeu 2 e 4: quebra no 4
    expect(habitStreak(days(1, 3, 4, 5, 6, 7, 8, 9, 11), T)).toBe(9); // perdas 2 e 10 estão a 8 dias
    expect(habitStreak(new Set(), T)).toBe(0);
  });
});

describe('casa e lembretes', () => {
  it('casa: progresso dos perfis da conta, meta somada e quem não compartilha', async () => {
    await getApp();
    const { c, profileId } = await onboarded({ plan: false, anamnesis: { goal: 'emagrecimento', weight_kg: 94 } });
    const b = await c.post('/profiles', { name: 'Bruna', palette: 'orquidea', health_consent: true });
    await c.put(`/profiles/${b.body.id}/anamnesis`, { ...ANAMNESIS, goal: 'emagrecimento', sex: 'F', height_cm: 163, weight_kg: 72 });
    const today = new Date().toISOString().slice(0, 10);
    await c.put(`/profiles/${profileId}/measurements/${randomUUID()}`, { date: addDays(today, -14), weight_kg: 94 });
    await c.put(`/profiles/${profileId}/measurements/${randomUUID()}`, { date: today, weight_kg: 91.5 });
    await c.put(`/profiles/${b.body.id}/nutrition/entries/${randomUUID()}`, { date: today, meal: 'almoco', food_id: 'frango', qty: 1, portion_g: 400 });
    let h = (await c.put(`/profiles/${profileId}/household`, { goal_kg: 20 })).body;
    expect(h.goal_kg).toBe(20);
    expect(h.lost_kg).toBe(2.5);
    const bru = h.members.find((m: any) => m.name === 'Bruna');
    expect(bru.shared).toBe(true);
    expect(bru.today.protein_pct).toBeGreaterThan(90);
    expect(bru.streak).toBe(1);
    // perfil da mesma conta com outro login (convite) só aparece se ele compartilhar
    h = (await c.put(`/profiles/${b.body.id}/household`, { share: false })).body;
    expect(h.members.find((m: any) => m.name === 'Bruna').share_household).toBe(false);
  });

  it('lembrete de proteína só quando está abaixo; pesagem no dia marcado', async () => {
    const { c, profileId } = await onboarded({ plan: false });
    await c.post('/push/subscriptions', { endpoint: `https://push.example/${randomUUID()}`, keys: { p256dh: 'x'.repeat(20), auth: 'y'.repeat(10) }, profile_id: profileId });
    const tz = 'America/Sao_Paulo';
    const now = new Date();
    const local = new Intl.DateTimeFormat('en-CA', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false, weekday: 'short' }).formatToParts(now);
    const hhmm = `${local.find((x) => x.type === 'hour')!.value.replace('24', '00')}:${local.find((x) => x.type === 'minute')!.value}`;
    const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(local.find((x) => x.type === 'weekday')!.value);
    await c.get(`/profiles/${profileId}/notification-settings`);
    await c.put(`/profiles/${profileId}/notification-settings`, { workout_reminder: false, time: '07:00', weekdays: [], rest_end: true, weekly_summary: false, tz,
      protein_reminder: true, protein_time: '00:00', weigh_reminder: true, weigh_weekday: wd, weigh_time: '00:00', weekend_reminder: false });
    const before = sentPushes.length;
    await sendReminders(now);
    const mine = sentPushes.slice(before).map((p: any) => p.payload.tag);
    if (hhmm < '22:00') expect(mine).toContain('protein');
    if (hhmm < '12:00') expect(mine).toContain('weigh');
    // não repete no mesmo dia
    const n = sentPushes.length;
    await sendReminders(now);
    expect(sentPushes.length).toBe(n);
  });
});
