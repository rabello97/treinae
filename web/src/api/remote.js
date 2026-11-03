import { useCallback, useEffect, useState } from 'react';
import { get, LIVE } from './client';

// Leitura com cache: mostra o último valor na hora (inclusive offline) e atualiza em segundo plano.
const mem = new Map();
const CK = 'treinae-cache:';
const read = (k) => { if (mem.has(k)) return mem.get(k); try { const v = JSON.parse(localStorage.getItem(CK + k)); if (v) mem.set(k, v); return v; } catch { return null; } };
const write = (k, v) => { mem.set(k, v); try { localStorage.setItem(CK + k, JSON.stringify(v)); } catch { /* cheio */ } };
const bus = new Set();

export function invalidate(prefix) { bus.forEach((f) => f(prefix)); }
// grava um valor já conhecido (resposta de um POST/PUT) sem buscar de novo
export function prime(path, value) { write(path, value); bus.forEach((f) => f(path, value)); }
export function clearCache() {
  mem.clear();
  try { Object.keys(localStorage).filter((k) => k.startsWith(CK)).forEach((k) => localStorage.removeItem(k)); } catch { /* ok */ }
}

// path = rota da API (ou null para não buscar). demo = valor usado no modo demonstração.
export function useRemote(path, demo) {
  const [data, setData] = useState(() => (LIVE && path ? read(path) : demo));
  const [loading, setLoading] = useState(LIVE && !!path && !read(path));
  const [error, setError] = useState(null);
  const load = useCallback(async () => {
    if (!LIVE || !path) return;
    setLoading(true);
    try { const v = await get(path); write(path, v); setData(v); setError(null); } catch (e) { setError(e); } finally { setLoading(false); }
  }, [path]);
  useEffect(() => {
    if (!LIVE) { setData(demo); return; }
    setData(path ? read(path) : null);
    load();
  }, [path]);
  useEffect(() => {
    const f = (prefix, value) => { if (!path) return; if (value !== undefined && path === prefix) { setData(value); setError(null); } else if (value === undefined && path.startsWith(prefix)) load(); };
    bus.add(f); return () => bus.delete(f);
  }, [path, load]);
  return { data, loading: loading && !data, error, reload: load, live: LIVE };
}

export async function fetchCached(path) {
  const v = await get(path); write(path, v); return v;
}
export const cached = read;
