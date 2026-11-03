// Persistência local (localStorage). Com backend, sincronize perfis e treinos na API;
// para histórico grande, troque por IndexedDB.
const KEY = 'treinae';

export function load() {
  try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; }
}
export function save(data) {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* storage indisponível */ }
}
export function clear() {
  try { localStorage.removeItem(KEY); } catch { /* noop */ }
}
