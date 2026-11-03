// Notificações Web Push (lembrete de treino, fim do descanso, resumo semanal).
// Importado pelo service worker gerado pelo Workbox.
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { title: 'Treinaê', body: event.data?.text() }; }
  event.waitUntil(self.registration.showNotification(data.title || 'Treinaê', {
    body: data.body || '',
    tag: data.tag || 'treinae',
    renotify: true,
    icon: 'icon-192.png',
    badge: 'icon-192.png',
    data: { url: data.url || './' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || './', self.registration.scope).href;
  event.waitUntil((async () => {
    const all = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = all.find((c) => c.url.startsWith(self.registration.scope));
    if (open) { await open.focus(); return open.navigate?.(url); }
    return clients.openWindow(url);
  })());
});
