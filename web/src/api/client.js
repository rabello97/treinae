// Cliente da API do Treinaê. Sem VITE_API_URL (ou em link de revisão ?tela=) o app roda em modo demonstração.
const params = new URLSearchParams(location.search);
const review = !!(params.get('tela') || (location.hash.slice(1) && !location.hash.startsWith('#convite-') && !location.hash.startsWith('#redefinir-senha') && !['#hoje', '#alimentacao', '#data-export', '#assinatura-ok', '#progresso'].includes(location.hash)));
export const API_URL = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
export const REVIEW = review;
export const LIVE = !!API_URL && !review;

const KEY = 'treinae-auth';
let auth = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } })();
const listeners = new Set();

export const session = {
  get: () => auth,
  set(v) { auth = v; try { v ? localStorage.setItem(KEY, JSON.stringify(v)) : localStorage.removeItem(KEY); } catch { /* sem storage */ } listeners.forEach((f) => f(v)); },
  onChange(f) { listeners.add(f); return () => listeners.delete(f); },
};

export class ApiError extends Error {
  constructor(status, code, message, details) { super(message || code); this.status = status; this.code = code; this.details = details; }
}
export const isNetworkError = (e) => e instanceof ApiError && e.status === 0;

let refreshing = null;
async function refresh() {
  if (!auth?.refresh_token) throw new ApiError(401, 'no_session');
  refreshing ??= fetch(`${API_URL}/auth/refresh`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: auth.refresh_token }) })
    .then(async (r) => {
      const b = await r.json().catch(() => ({}));
      if (!r.ok) { if (r.status === 401) session.set(null); throw new ApiError(r.status, b.error || 'refresh_failed'); }
      session.set({ ...auth, access_token: b.access_token, refresh_token: b.refresh_token });
    })
    .finally(() => { refreshing = null; });
  return refreshing;
}

export async function api(method, path, body, { auth: needsAuth = true, retry = true, headers = {} } = {}) {
  let r;
  try {
    r = await fetch(`${API_URL}${path}`, {
      method,
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(needsAuth && auth ? { Authorization: `Bearer ${auth.access_token}` } : {}), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'network', 'Sem conexão');
  }
  if (r.status === 401 && needsAuth && retry && auth?.refresh_token) {
    await refresh();
    return api(method, path, body, { auth: needsAuth, retry: false, headers });
  }
  if (r.status === 204) return null;
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new ApiError(r.status, data?.error || 'error', data?.message, data?.details);
  return data;
}

export const get = (p, o) => api('GET', p, undefined, o);
export const post = (p, b, o) => api('POST', p, b ?? {}, o);
export const put = (p, b, o) => api('PUT', p, b ?? {}, o);
export const patch = (p, b, o) => api('PATCH', p, b ?? {}, o);
export const del = (p, b, o) => api('DELETE', p, b, o);

export const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16); }));
