import { get, post, del, LIVE } from './client';

// Web Push: assinatura do aparelho e timer de fim de descanso no servidor.
const b64ToUint8 = (b64) => { const pad = '='.repeat((4 - (b64.length % 4)) % 4); const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(raw, (c) => c.charCodeAt(0)); };

export async function subscribePush(profileId) {
  if (!LIVE || !('serviceWorker' in navigator) || !('PushManager' in window) || Notification.permission !== 'granted') return false;
  try {
    const { public_key } = await get('/push/vapid-key', { auth: false });
    if (!public_key) return false;
    const reg = await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToUint8(public_key) }));
    const j = sub.toJSON();
    await post('/push/subscriptions', { profile_id: profileId, endpoint: j.endpoint, keys: j.keys });
    return true;
  } catch { return false; }
}

async function hasSubscription() {
  try { const reg = await navigator.serviceWorker?.ready; return !!(await reg?.pushManager?.getSubscription()); } catch { return false; }
}

export async function scheduleRestPush(profileId, fireAt, body) {
  if (!LIVE || !(await hasSubscription())) return null;
  try { return (await post('/push/rest-timer', { profile_id: profileId, fire_at: new Date(fireAt).toISOString(), title: 'Descanso concluído', body })).id; } catch { return null; }
}
export const cancelRestPush = (id) => { if (id) del(`/push/rest-timer/${id}`).catch(() => {}); };
