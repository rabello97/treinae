// Login social no navegador (funciona em PWA): Google Identity Services e Sign in with Apple JS.
// Só aparece ativo quando o client id está configurado no build (VITE_GOOGLE_CLIENT_ID / VITE_APPLE_CLIENT_ID).
const GOOGLE = import.meta.env.VITE_GOOGLE_CLIENT_ID;
const APPLE = import.meta.env.VITE_APPLE_CLIENT_ID;

export const socialAvailable = (p) => (p === 'google' ? !!GOOGLE : !!APPLE);

const loadScript = (src) => new Promise((res, rej) => {
  if (document.querySelector(`script[src="${src}"]`)) return res();
  const s = document.createElement('script'); s.src = src; s.async = true; s.onload = () => res(); s.onerror = rej;
  document.head.appendChild(s);
});

// Botão oficial do Google (mais confiável que o One Tap: não some depois de fechado
// e funciona no Safari). Desenha o botão dentro de `el` e chama onToken com o id_token.
export async function renderGoogleButton(el, onToken, width) {
  await loadScript('https://accounts.google.com/gsi/client');
  window.google.accounts.id.initialize({ client_id: GOOGLE, callback: (r) => r.credential && onToken({ idToken: r.credential }), ux_mode: 'popup' });
  el.innerHTML = '';
  window.google.accounts.id.renderButton(el, { type: 'standard', theme: 'filled_black', size: 'large', shape: 'pill', text: 'continue_with', logo_alignment: 'center', locale: 'pt-BR', width: Math.min(400, Math.round(width)) });
}

export async function socialIdToken(provider) {
  if (provider === 'google') {
    await loadScript('https://accounts.google.com/gsi/client');
    return new Promise((resolve, reject) => {
      window.google.accounts.id.initialize({ client_id: GOOGLE, callback: (r) => (r.credential ? resolve({ idToken: r.credential }) : reject({ code: 'canceled' })), ux_mode: 'popup' });
      window.google.accounts.id.prompt((n) => { if (n.isNotDisplayed?.() || n.isSkippedMoment?.()) reject({ code: 'canceled' }); });
    });
  }
  await loadScript('https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/pt_BR/appleid.auth.js');
  const nonce = crypto.randomUUID();
  window.AppleID.auth.init({ clientId: APPLE, scope: 'email', redirectURI: location.origin + location.pathname, usePopup: true, nonce });
  try {
    const r = await window.AppleID.auth.signIn();
    return { idToken: r.authorization.id_token, nonce };
  } catch { throw { code: 'canceled' }; }
}
