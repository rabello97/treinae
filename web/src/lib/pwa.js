// Tudo que é específico de PWA mora aqui: registro do service worker, instalação,
// tela sempre acesa durante o treino e notificação de fim do descanso.

// ---------- Instalação ----------
// Chrome/Edge/Android disparam `beforeinstallprompt`; guardamos para o botão "Instalar".
let deferred = null;
const listeners = new Set();
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; listeners.forEach((f) => f()); });
addEventListener('appinstalled', () => { deferred = null; listeners.forEach((f) => f()); });

export const isStandalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;

export const platform = () => {
  const ua = navigator.userAgent;
  if (/iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios';
  if (/android/i.test(ua)) return 'android';
  return 'desktop';
};

export const canPromptInstall = () => !!deferred;
export const onInstallChange = (f) => { listeners.add(f); return () => listeners.delete(f); };
export async function promptInstall() {
  if (!deferred) return 'unavailable';
  deferred.prompt();
  const { outcome } = await deferred.userChoice;
  deferred = null; listeners.forEach((f) => f());
  return outcome; // 'accepted' | 'dismissed'
}

// ---------- Service worker ----------
// Em produção registra o SW gerado pelo vite-plugin-pwa. Nova versão → onNeedRefresh.
export async function registerPWA({ onNeedRefresh, onOfflineReady } = {}) {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return () => {};
  try {
    const { registerSW } = await import('virtual:pwa-register');
    return registerSW({ immediate: true, onNeedRefresh, onOfflineReady });
  } catch { return () => {}; }
}

// ---------- Tela acesa durante o treino ----------
let lock = null;
export async function keepAwake(on) {
  try {
    if (on && 'wakeLock' in navigator && !lock) {
      lock = await navigator.wakeLock.request('screen');
      lock.addEventListener?.('release', () => { lock = null; });
    } else if (!on && lock) { await lock.release(); lock = null; }
  } catch { lock = null; /* sem suporte ou bateria fraca */ }
}
// o sistema solta o wake lock quando o app vai para segundo plano; pedimos de novo na volta
let wantAwake = false;
export const setWantAwake = (v) => { wantAwake = v; keepAwake(v); };
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && wantAwake) keepAwake(true); });

// ---------- Notificações ----------
export const notifPermission = () => ('Notification' in window ? Notification.permission : 'unsupported');
export async function askNotifications() {
  if (!('Notification' in window)) return 'unsupported'; // iOS: só existe com o app instalado na Tela de Início (iOS 16.4+)
  try { return await Notification.requestPermission(); } catch { return 'denied'; }
}
// Fim do descanso: se o app estiver em segundo plano, mostra uma notificação do sistema.
// Observação: navegadores pausam timers de páginas escondidas; o aviso chega quando o
// sistema deixa o app rodar. Lembretes agendados (com o app fechado) exigem Web Push no backend.
export async function notifyRestDone(text) {
  if (document.visibilityState === 'visible' || notifPermission() !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const opts = { body: text, icon: './icon-192.png', badge: './icon-192.png', tag: 'descanso', renotify: true, vibrate: [20, 60, 20] };
    if (reg) reg.showNotification('Descanso concluído', opts);
    else new Notification('Descanso concluído', opts);
  } catch { /* noop */ }
}
