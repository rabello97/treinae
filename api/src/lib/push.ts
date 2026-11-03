import webpush from 'web-push';
import { eq } from 'drizzle-orm';
import { config } from '../config.js';
import { db } from '../db/client.js';
import { pushSubscriptions } from '../db/schema.js';

export const pushEnabled = () => !!(config.VAPID_PUBLIC_KEY && config.VAPID_PRIVATE_KEY);
if (pushEnabled()) webpush.setVapidDetails(config.VAPID_SUBJECT, config.VAPID_PUBLIC_KEY, config.VAPID_PRIVATE_KEY);

export const sentPushes: { endpoint: string; payload: unknown }[] = [];

type Sub = typeof pushSubscriptions.$inferSelect;

// Envia para todas as assinaturas. 404/410 = assinatura morta → apaga.
export async function sendPush(subs: Sub[], payload: { title: string; body: string; url?: string; tag?: string }) {
  let ok = 0;
  for (const s of subs) {
    if (!pushEnabled()) { sentPushes.push({ endpoint: s.endpoint, payload }); ok++; continue; }
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 3600 });
      await db.update(pushSubscriptions).set({ lastOkAt: new Date() }).where(eq(pushSubscriptions.id, s.id));
      ok++;
    } catch (e: any) {
      if (e?.statusCode === 404 || e?.statusCode === 410) await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, s.id));
    }
  }
  return ok;
}
