import { api, isNetworkError, LIVE } from './client';

// Fila de escrita: tudo que o treino e a alimentação mandam passa por aqui.
// As chamadas são idempotentes (ids gerados no aparelho), então reenviar é seguro.
const KEY = 'treinae-outbox';
let queue = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } })();
const waiters = new Map();
const subs = new Set();
let running = false;

const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(queue)); } catch { /* cheio */ } subs.forEach((f) => f(queue.length)); };

export function enqueue(method, path, body) {
  const op = { id: Math.random().toString(36).slice(2) + Date.now().toString(36), method, path, body, at: Date.now() };
  queue.push(op);
  persist();
  const p = new Promise((resolve, reject) => waiters.set(op.id, { resolve, reject }));
  p.catch(() => {});
  flush();
  return p;
}

export async function flush() {
  if (!LIVE || running || !queue.length) return;
  if (navigator.onLine === false) return;
  running = true;
  try {
    while (queue.length) {
      const op = queue[0];
      try {
        const res = await api(op.method, op.path, op.body);
        queue.shift(); persist();
        waiters.get(op.id)?.resolve(res); waiters.delete(op.id);
      } catch (e) {
        if (isNetworkError(e) || e.status >= 500 || e.status === 429) break; // tenta de novo depois
        if (e.status === 401) break; // sessão caiu: espera novo login
        // erro de dado: descarta para não travar a fila
        console.warn('[outbox] descartado', op.method, op.path, e.code);
        queue.shift(); persist();
        waiters.get(op.id)?.reject(e); waiters.delete(op.id);
      }
    }
  } finally { running = false; }
}

export const pendingCount = () => queue.length;
export const onPending = (f) => { subs.add(f); return () => subs.delete(f); };
export const clearOutbox = () => { queue = []; persist(); };

if (LIVE) {
  addEventListener('online', () => flush());
  setInterval(() => flush(), 15000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') flush(); });
}
