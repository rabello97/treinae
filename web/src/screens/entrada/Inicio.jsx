import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion, useMotionValue, animate } from 'motion/react';
import { useNav, useWidth } from '../../nav/nav';
import { useStore, LIVE } from '../../store';
import * as live from '../../api/live';
import { socialIdToken, socialAvailable, renderGoogleButton } from '../../api/social';
import { Screen, Btn, Tap, Avatar, ExArt } from '../../ui/kit';
import Icon from '../../ui/Icon';
import Logo, { AppIcon } from '../../ui/Logo';
import { project, rubberband, velocityTracker, SPRING, springOr } from '../../lib/physics';
import { haptics } from '../../lib/haptics';

// Ícone e logo do app: ui/Logo.jsx
export { AppIcon };

// ---------------- Splash ----------------
// Para onde ir depois de entrar (modo real): convite → termos → primeiro perfil → escolher perfil → app.
export function routeAfterLogin(nav, s, act) {
  const invite = (() => { try { return sessionStorage.getItem('treinae-invite'); } catch { return null; } })();
  if (!s.account) return nav.replace('welcome');
  if (invite) return nav.replace('invite-accept', { code: invite });
  if (!s.consent) return nav.replace('consent');
  if (!s.profiles.length) return nav.replace('new-profile', { first: true });
  if (s.profiles.length > 1) return nav.replace('who');
  const p = s.profiles[0];
  if (!p.healthConsent) return nav.replace('health-consent', { id: p.id });
  if (!p.hasPlan) return nav.replace(p.goal ? 'generating' : 'anamnese', { step: 0 });
  act.switchProfile(p.id); act.finishOnboarding(); nav.goApp();
}

export function Splash() {
  const nav = useNav();
  const { s, act } = useStore();
  const sRef = useRef(s); sRef.current = s;
  const [minDone, setMinDone] = useState(false);
  useEffect(() => { const t = setTimeout(() => setMinDone(true), LIVE ? 700 : 1300); return () => clearTimeout(t); }, []);
  useEffect(() => {
    if (!minDone) return;
    if (LIVE) { if (!s.booting) routeAfterLogin(nav, sRef.current, act); return; }
    if (s.onboarded && s.account) nav.goApp();
    else nav.replace(s.account ? 'who' : 'welcome');
  }, [minDone, s.booting]);
  return (
    <div className="splash">
      <div className="glow-bg" style={{ top: '15%' }} />
      <motion.div className="col center gap-l" initial={{ scale: 0.86, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={springOr(SPRING.default)}>
        <Logo height={72} style={{ color: 'var(--tx)' }} />
      </motion.div>
    </div>
  );
}

// ---------------- Boas-vindas (carrossel) ----------------
const PAGES = [
  { title: 'Um personal no seu bolso', text: 'A IA monta seu treino pelo seu objetivo, sua rotina e o que você tem à mão — em casa ou na academia.', art: 'plan' },
  { title: 'Máquina ocupada? Sem problema', text: 'Troque por um exercício equivalente em um toque. O plano se ajusta sozinho.', art: 'swap' },
  { title: 'A família toda, cada um no seu ritmo', text: 'Até 6 perfis numa conta, cada um com plano, histórico e cor própria.', art: 'family' },
];

export function Welcome() {
  const nav = useNav();
  const ref = useRef(null);
  const W = useWidth(ref);
  const x = useMotionValue(0);
  const [i, setI] = useState(0);
  const g = useRef(null);
  const anim = useRef(null);
  const go = (k, v = 0) => {
    const idx = Math.max(0, Math.min(PAGES.length - 1, k));
    if (idx !== i) haptics.tap();
    setI(idx);
    anim.current?.stop();
    anim.current = animate(x, -idx * W, { ...(Math.abs(v) > 600 ? SPRING.flick : SPRING.default), velocity: v });
  };
  useLayoutEffect(() => { x.set(-i * W); }, [W]);

  const down = (e) => { anim.current?.stop(); g.current = { px: e.clientX, py: e.clientY, x0: x.get(), t: velocityTracker(), dir: null, id: e.pointerId }; };
  const move = (e) => {
    const d = g.current; if (!d) return;
    const dx = e.clientX - d.px, dy = e.clientY - d.py;
    if (!d.dir) { if (Math.hypot(dx, dy) < 8) return; d.dir = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'; if (d.dir === 'x') e.currentTarget.setPointerCapture(d.id); }
    if (d.dir !== 'x') return;
    let nx = d.x0 + dx; const min = -(PAGES.length - 1) * W;
    if (nx > 0) nx = rubberband(nx, W); if (nx < min) nx = min + rubberband(nx - min, W);
    x.set(nx); d.t.add(nx);
  };
  const up = () => {
    const d = g.current; g.current = null; if (!d || d.dir !== 'x') return;
    const v = d.t.get();
    const target = Math.round(-(x.get() + project(v, 0.99)) / W);
    go(Math.max(i - 1, Math.min(i + 1, target)), v);
  };

  const last = i === PAGES.length - 1;
  return (
    <div className="screen">
      <div className="glow-bg" />
      <div className="navbar"><div className="navbar-in">
        <Logo height={26} style={{ color: 'var(--tx)', marginLeft: 'var(--gut)' }} />
        <div className="navbar-spacer" />
        {!last && <Tap className="nav-btn plain" style={{ color: 'var(--tx2)' }} onClick={() => go(PAGES.length - 1)}>Pular</Tap>}
      </div></div>
      <div className="pager" ref={ref} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} aria-roledescription="carrossel">
        <motion.div className="pager-track" style={{ x }}>
          {PAGES.map((p, k) => (
            <div key={k} className="pager-page" style={{ width: W }} aria-hidden={k !== i}>
              <div className="welcome-art"><WelcomeArt kind={p.art} active={k === i} /></div>
              <h1 className="t-hero" style={{ margin: 0 }}>{p.title}</h1>
              <p className="t-sub" style={{ margin: 0, fontSize: '1.0625rem' }}>{p.text}</p>
            </div>
          ))}
        </motion.div>
      </div>
      <div className="col gap-l" style={{ padding: '1rem 1.5rem calc(var(--sab) + 1rem)' }}>
        <div className="dots" aria-label={`Página ${i + 1} de ${PAGES.length}`}>{PAGES.map((_, k) => <i key={k} className={k === i ? 'on' : ''} />)}</div>
        <Btn full onClick={() => (last ? nav.push('auth') : go(i + 1))}>{last ? 'Começar' : 'Continuar'}</Btn>
        <Tap className="btn btn-ghost sm" style={{ alignSelf: 'center' }} onClick={() => nav.push('auth', { mode: 'login' })}>Já tenho conta</Tap>
      </div>
    </div>
  );
}

function WelcomeArt({ kind, active }) {
  const t = springOr(SPRING.default);
  if (kind === 'plan') return (
    <div style={{ position: 'relative', width: 260, height: 260 }}>
      {['A · Peito e Tríceps', 'B · Costas e Bíceps', 'C · Pernas e Glúteos'].map((l, k) => (
        <motion.div key={l} className="card row" style={{ position: 'absolute', left: 10 + k * 8, right: 10 - k * 8, top: 40 + k * 66, background: k === 0 ? 'var(--s2)' : 'var(--s1)' }}
          initial={false} animate={{ opacity: active ? 1 : 0.3, y: active ? 0 : 20 }} transition={{ ...t, delay: active ? k * 0.08 : 0 }}>
          <span className="ai-badge" style={{ background: k === 0 ? 'var(--acc)' : 'var(--s3)', color: k === 0 ? 'var(--acc-ink)' : 'var(--tx)' }}>{l[0]}</span>
          <span className="t-h3">{l.slice(4)}</span>
        </motion.div>
      ))}
      <motion.div className="ai-badge" style={{ position: 'absolute', right: 0, top: 10, width: 44, height: 44, borderRadius: 14 }} initial={false} animate={{ scale: active ? 1 : 0.5, rotate: active ? 0 : -30 }} transition={springOr({ type: 'spring', bounce: 0.4, duration: 0.6 })}><Icon name="sparkle" size={24} /></motion.div>
    </div>
  );
  if (kind === 'swap') return (
    <div className="col gap-m" style={{ width: 270 }}>
      <motion.div className="card row" initial={false} animate={{ opacity: active ? 0.5 : 1, scale: active ? 0.96 : 1 }} transition={t}>
        <ExArt id="supino-reto" size={48} radius={12} /><span className="grow t-h3" style={{ textDecoration: active ? 'line-through' : 'none' }}>Supino reto com barra</span>
      </motion.div>
      <motion.div style={{ alignSelf: 'center' }} initial={false} animate={{ rotate: active ? 180 : 0 }} transition={springOr({ type: 'spring', bounce: 0.3, duration: 0.7, delay: 0.15 })}><Icon name="swap" size={28} className="acc-t" /></motion.div>
      <motion.div className="card row" style={{ boxShadow: 'inset 0 0 0 2px var(--acc)' }} initial={false} animate={{ opacity: active ? 1 : 0.3, y: active ? 0 : 16 }} transition={{ ...t, delay: 0.25 }}>
        <ExArt id="supino-halter" size={48} radius={12} /><span className="grow col" style={{ gap: 2 }}><span className="t-h3">Supino com halteres</span><span className="t-cap acc-t">94% parecido</span></span>
      </motion.div>
    </div>
  );
  return (
    <div className="row" style={{ gap: 18 }}>
      {[{ name: 'Rodrigo', palette: 'lima' }, { name: 'Bruna', palette: 'orquidea' }].map((p, k) => (
        <motion.div key={p.name} className="col center gap-s" initial={false} animate={{ y: active ? 0 : 24, opacity: active ? 1 : 0.3 }} transition={{ ...t, delay: active ? k * 0.08 : 0 }}>
          <Avatar profile={p} size={80} />
          <span className="t-cap" style={{ color: 'var(--tx)' }}>{p.name}</span>
        </motion.div>
      ))}
    </div>
  );
}

// Google: o visual é o nosso botão (igual aos outros); o botão oficial do Google fica
// por cima, invisível e esticado no mesmo tamanho, e é ele que recebe o toque.
function GoogleOfficial({ busy, onToken, onFallback }) {
  const wrap = useRef(null), slot = useRef(null);
  const cb = useRef(onToken); cb.current = onToken;
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const w = wrap.current, el = slot.current;
    if (!w || !el) return;
    let ro;
    const fit = () => {
      const r = w.getBoundingClientRect(), inner = el.firstElementChild;
      if (!inner) return;
      const iw = inner.offsetWidth, ih = inner.offsetHeight;
      if (iw && ih) el.style.transform = `scale(${r.width / iw}, ${r.height / ih})`;
    };
    renderGoogleButton(el, (t) => cb.current(t), w.getBoundingClientRect().width || 320)
      .then(() => { ro = new ResizeObserver(fit); ro.observe(w); if (el.firstElementChild) ro.observe(el.firstElementChild); [100, 500, 1500].forEach((ms) => setTimeout(fit, ms)); })
      .catch(() => setFailed(true));
    return () => ro?.disconnect();
  }, []);
  if (failed) return <p className="t-cap center">Não deu para carregar o login do Google. Use o e-mail.</p>;
  return (
    <div ref={wrap} style={{ position: 'relative', opacity: busy ? 0.6 : 1, pointerEvents: busy ? 'none' : 'auto' }}>
      <Btn kind="social" full icon="google" onClick={onFallback} tabIndex={-1} aria-hidden>{busy ? 'Conectando…' : 'Continuar com Google'}</Btn>
      <div ref={slot} aria-label="Continuar com Google"
        style={{ position: 'absolute', left: 0, top: 0, transformOrigin: '0 0', opacity: 0.001, colorScheme: 'light', overflow: 'hidden' }} />
    </div>
  );
}

// ---------------- Entrar / criar conta ----------------
export function Auth({ mode = 'signup' }) {
  const nav = useNav();
  const { act } = useStore();
  const [busy, setBusy] = useState(null);
  const login = mode === 'login';
  // Integração real: Sign in with Apple JS e Google Identity Services (ambos funcionam em PWA).
  const { s, showToast } = useStore();
  const finish = async (provider, { idToken, nonce }) => {
    setBusy(provider);
    try {
      live.session.set(await live.post(`/auth/${provider}`, { id_token: idToken, ...(nonce ? { nonce } : {}) }, { auth: false }));
      const b = await act.reloadAll();
      setBusy(null);
      if (b) routeAfterLogin(nav, { ...s, account: { email: b.me.email }, consent: b.me.consents.needs_acceptance ? null : {}, profiles: b.profiles }, act);
    } catch (e) {
      setBusy(null);
      showToast(e?.status === 0 ? 'Sem conexão. Tente de novo.' : 'Não deu para entrar agora.', { icon: 'alert' });
    }
  };
  const social = async (provider) => {
    setBusy(provider); haptics.tap();
    if (LIVE) {
      if (!socialAvailable(provider)) { setBusy(null); showToast(`Entrar com ${provider === 'apple' ? 'Apple' : 'Google'} ainda não está disponível. Use o e-mail.`, { icon: 'alert' }); return; }
      try { await finish(provider, await socialIdToken(provider)); }
      catch (e) { setBusy(null); if (e?.code !== 'canceled') showToast('Não deu para entrar agora.', { icon: 'alert' }); }
      return;
    }
    setTimeout(() => {
      act.signIn({ provider, email: provider === 'apple' ? 'privado@icloud.com' : 'rodrigo@gmail.com' });
      setBusy(null);
      nav.push(login ? 'who' : 'consent');
    }, 900);
  };
  // Apple só aparece quando estiver configurada (exige Apple Developer). Google real usa o botão oficial.
  const showApple = socialAvailable('apple');
  const googleOfficial = LIVE && socialAvailable('google');
  return (
    <Screen backLabel="Voltar">
      <div className="pad col gap-s" style={{ paddingTop: '1.5rem' }}>
        <h1 className="t-large" style={{ margin: 0 }}>{login ? 'Bem-vindo de volta' : 'Crie sua conta'}</h1>
        <p className="t-sub" style={{ margin: 0 }}>{login ? 'Entre para continuar seus treinos.' : 'Leva menos de um minuto. Seus dados ficam protegidos e você pode apagar tudo quando quiser.'}</p>
      </div>
      <div className="pad col gap-s" style={{ marginTop: '2rem' }}>
        {showApple && <Btn kind="apple" full icon="apple" onClick={() => social('apple')} disabled={!!busy}>{busy === 'apple' ? 'Conectando…' : 'Continuar com Apple'}</Btn>}
        {googleOfficial
          ? <GoogleOfficial busy={busy === 'google'} onToken={(t) => finish('google', t)} onFallback={() => social('google')} />
          : <Btn kind="social" full icon="google" onClick={() => social('google')} disabled={!!busy}>{busy === 'google' ? 'Conectando…' : 'Continuar com Google'}</Btn>}
        <Btn kind="social" full icon="mail" onClick={() => nav.push('auth-email', { mode })} disabled={!!busy}>Continuar com e-mail</Btn>
      </div>
      <div className="pad mt-xl">
        <p className="legal">Ao continuar, você concorda com os <button onClick={() => nav.push('legal', { doc: 'termos' })}>Termos de uso</button> e a <button onClick={() => nav.push('legal', { doc: 'privacidade' })}>Política de privacidade</button>.</p>
        <Tap className="btn btn-ghost sm" style={{ display: 'flex', margin: '1rem auto 0' }} onClick={() => nav.replace('auth', { mode: login ? 'signup' : 'login' })}>
          {login ? 'Não tem conta? Criar conta' : 'Já tem conta? Entrar'}
        </Tap>
      </div>
    </Screen>
  );
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export function AuthEmail({ mode = 'signup' }) {
  const nav = useNav();
  const { s, act } = useStore();
  const login = mode === 'login';
  const [err, setErr] = useState(null);
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [touched, setTouched] = useState({});
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const emailErr = touched.email && !EMAIL_RE.test(email) ? 'Confira o e-mail — parece incompleto.' : null;
  const passOk = pass.length >= 8;
  const valid = EMAIL_RE.test(email) && (login ? pass.length > 0 : passOk);
  const submit = (e) => {
    e?.preventDefault(); if (!valid) { setTouched({ email: true, pass: true }); return; }
    setBusy(true); setErr(null);
    if (LIVE) {
      (login ? live.login(email.trim(), pass) : live.signup(email.trim(), pass))
        .then(async () => {
          const b = await act.reloadAll();
          setBusy(false); haptics.success();
          if (b) routeAfterLogin(nav, { ...s, account: { email: b.me.email }, consent: b.me.consents.needs_acceptance ? null : {}, profiles: b.profiles }, act);
        })
        .catch((e) => {
          setBusy(false); haptics.warning();
          setErr({
            email_in_use: 'Já existe uma conta com este e-mail. Toque em "Já tem conta? Entrar".',
            invalid_credentials: 'E-mail ou senha incorretos.',
            too_many_attempts: 'Muitas tentativas. Espere um minuto e tente de novo.',
            network: 'Sem conexão. Confira a internet e tente de novo.',
          }[e?.code] || 'Não deu certo agora. Tente de novo.');
        });
      return;
    }
    setTimeout(() => { act.signIn({ provider: 'email', email }); setBusy(false); nav.push(login ? 'who' : 'consent'); }, 800);
  };
  return (
    <Screen title={login ? 'Entrar' : 'Criar conta'} footer={<Btn full onClick={submit} disabled={!valid || busy}>{busy ? 'Aguarde…' : login ? 'Entrar' : 'Criar conta'}</Btn>}>
      <form className="pad col gap-l" style={{ paddingTop: '1rem' }} onSubmit={submit}>
        <div className="field">
          <label htmlFor="em">E-mail</label>
          <input id="em" className={`input ${emailErr ? 'err' : ''}`} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" value={email}
            onChange={(e) => setEmail(e.target.value)} onBlur={() => setTouched((t) => ({ ...t, email: true }))} placeholder="voce@email.com" aria-invalid={!!emailErr} aria-describedby="em-h" />
          {emailErr && <span className="hint err" id="em-h">{emailErr}</span>}
        </div>
        <div className="field">
          <label htmlFor="pw">Senha</label>
          <div style={{ position: 'relative' }}>
            <input id="pw" className="input" type={show ? 'text' : 'password'} autoComplete={login ? 'current-password' : 'new-password'} value={pass} onChange={(e) => setPass(e.target.value)} style={{ paddingRight: '4.5rem' }} aria-describedby="pw-h" />
            <Tap className="nav-btn" style={{ position: 'absolute', right: '.375rem', top: '.5rem', fontSize: '.9375rem' }} onClick={() => setShow((v) => !v)}>{show ? 'Ocultar' : 'Mostrar'}</Tap>
          </div>
          {!login && <span className={`hint ${pass && !passOk ? 'err' : ''}`} id="pw-h">{passOk ? '✓ Senha com 8 ou mais caracteres' : 'Mínimo de 8 caracteres'}</span>}
        </div>
        {err && <div className="card row" role="alert" style={{ background: 'rgba(255,90,90,.1)', alignItems: 'flex-start' }}><Icon name="alert" size={20} className="warn-t" /><span className="t-sub">{err}</span></div>}
        {login && <Tap className="btn btn-ghost sm" style={{ alignSelf: 'flex-start', padding: 0 }} onClick={() => nav.push('forgot', { email })}>Esqueci minha senha</Tap>}
      </form>
    </Screen>
  );
}

export function Forgot({ email: initial = '' }) {
  const nav = useNav();
  const [email, setEmail] = useState(initial);
  const [sent, setSent] = useState(false);
  return (
    <Screen title="Recuperar senha" footer={sent ? <Btn full kind="secondary" onClick={() => nav.pop()}>Voltar para entrar</Btn> : <Btn full disabled={!EMAIL_RE.test(email)} onClick={() => { if (LIVE) live.forgot(email.trim()).catch(() => {}); setSent(true); haptics.success(); }}>Enviar link</Btn>}>
      <div className="pad col gap-l" style={{ paddingTop: '1rem' }}>
        {sent ? (
          <motion.div className="empty" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
            <div className="em-ico"><Icon name="mail" size={28} /></div>
            <div className="t-h2">Confira seu e-mail</div>
            <p className="t-sub" style={{ margin: 0 }}>Se existir uma conta com <b style={{ color: 'var(--tx)' }}>{email}</b>, você vai receber um link para criar uma nova senha. Ele vale por 1 hora.</p>
          </motion.div>
        ) : (
          <>
            <p className="t-sub" style={{ margin: 0 }}>Digite o e-mail da sua conta. Enviamos um link para você criar uma nova senha.</p>
            <div className="field"><label htmlFor="fe">E-mail</label><input id="fe" className="input" type="email" inputMode="email" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@email.com" /></div>
          </>
        )}
      </div>
    </Screen>
  );
}

// ---------------- Consentimento (termos, LGPD, aviso médico) ----------------
export function Consent() {
  const nav = useNav();
  const { act } = useStore();
  const { s, showToast } = useStore();
  const [c, setC] = useState({ terms: false, health: false, tips: false });
  const [busy, setBusy] = useState(false);
  const ok = c.terms && c.health;
  const accept = async () => {
    if (LIVE) {
      setBusy(true);
      try {
        const me = await live.get('/me');
        await live.post('/me/consents', { terms_version: me.current_versions.terms, privacy_version: me.current_versions.privacy, marketing_email: c.tips });
      } catch { setBusy(false); showToast('Sem conexão. Tente de novo.', { icon: 'alert' }); return; }
      setBusy(false);
    }
    act.acceptConsent(c);
    if (LIVE && s.profiles.length) { nav.replace(s.profiles.length > 1 ? 'who' : 'health-consent', { id: s.profiles[0].id }); return; }
    nav.push('new-profile', { first: true });
  };
  const Check = ({ k, children, required }) => (
    <Tap className="opt" style={{ alignItems: 'flex-start' }} onClick={() => { haptics.tap(); setC((v) => ({ ...v, [k]: !v[k] })); }} role="checkbox" aria-checked={c[k]}>
      <span className={`check sq ${c[k] ? 'on' : ''}`} style={{ marginTop: 2 }}>{c[k] && <Icon name="check" size={14} stroke={3} />}</span>
      <span className="grow t-body" style={{ fontSize: '.9375rem' }}>{children}{required && <span className="dim"> (obrigatório)</span>}</span>
    </Tap>
  );
  return (
    <Screen footer={<Btn full disabled={!ok || busy} onClick={accept}>{busy ? 'Aguarde…' : 'Concordo e continuar'}</Btn>}>
      <div className="pad col gap-s" style={{ paddingTop: '1rem' }}>
        <h1 className="t-large" style={{ margin: 0 }}>Antes de começar</h1>
        <p className="t-sub" style={{ margin: 0 }}>Três pontos importantes, sem letra miúda.</p>
      </div>
      <div className="section col gap-s" style={{ marginTop: '1.5rem' }}>
        <div className="card row" style={{ alignItems: 'flex-start', background: 'rgba(255,176,32,.1)' }}>
          <Icon name="heart" size={22} className="warn-t" />
          <div className="col gap-xs"><span className="t-h3">O personal é uma IA</span><span className="t-sub">Ele monta e ajusta treinos, mas não substitui médico, fisioterapeuta ou educador físico. Se tiver alguma condição de saúde, consulte um profissional antes.</span></div>
        </div>
        <div className="card row" style={{ alignItems: 'flex-start' }}>
          <Icon name="shield" size={22} className="acc-t" />
          <div className="col gap-xs"><span className="t-h3">Seus dados são seus</span><span className="t-sub">Peso, medidas e lesões são dados sensíveis (LGPD). Usamos só para montar seu treino, nunca vendemos, e você pode exportar ou apagar tudo no Perfil.</span></div>
        </div>
      </div>
      <div className="section col gap-s">
        <Check k="terms" required>Li e aceito os <span role="link" tabIndex={0} style={{ color: 'var(--acc-text)', fontWeight: 600 }} onClick={(e) => { e.stopPropagation(); nav.push('legal', { doc: 'termos' }); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); nav.push('legal', { doc: 'termos' }); } }}>Termos de uso</span> e a <span role="link" tabIndex={0} style={{ color: 'var(--acc-text)', fontWeight: 600 }} onClick={(e) => { e.stopPropagation(); nav.push('legal', { doc: 'privacidade' }); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); nav.push('legal', { doc: 'privacidade' }); } }}>Política de privacidade</span></Check>
        <Check k="health" required>Autorizo o uso dos meus dados de saúde para montar e ajustar meus treinos. Posso revogar quando quiser.</Check>
        <Check k="tips">Quero receber dicas e novidades por e-mail</Check>
      </div>
    </Screen>
  );
}

// ---------------- Quem está treinando? ----------------
export function Who() {
  const nav = useNav();
  const { s, act } = useStore();
  return (
    <div className="screen">
      <div className="glow-bg" />
      <div className="col center" style={{ flex: 1, padding: '0 1.5rem', gap: '2rem' }}>
        <div className="col center gap-s">
          <span className="t-over">Conta Família</span>
          <h1 className="t-large" style={{ margin: 0 }}>Quem está treinando?</h1>
        </div>
        <div className="row wrap" style={{ justifyContent: 'center', gap: '1.5rem' }}>
          {s.profiles.map((p, k) => (
            <motion.div key={p.id} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ ...springOr(SPRING.default), delay: k * 0.06 }}>
              <Tap className="col center gap-s" onClick={() => {
                act.switchProfile(p.id); haptics.snap();
                if (LIVE && !p.healthConsent) return nav.push('health-consent', { id: p.id });
                if (LIVE && !p.hasPlan) return nav.push(p.goal ? 'generating' : 'anamnese', { step: 0 });
                act.finishOnboarding(); setTimeout(() => nav.goApp(), 120);
              }}>
                <Avatar profile={p} size={84} />
                <span className="t-h3">{p.name}</span>
                <span className="t-cap">{p.level}</span>
              </Tap>
            </motion.div>
          ))}
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ ...springOr(SPRING.default), delay: s.profiles.length * 0.06 }}>
            <Tap className="col center gap-s" onClick={() => (s.profiles.length + s.family.length >= (LIVE ? s.maxProfiles : 6) ? nav.openCover('paywall', { reason: 'familia' }) : nav.push('new-profile', {}))}>
              <span className="avatar" style={{ width: 84, height: 84, background: 'transparent', boxShadow: 'inset 0 0 0 2px var(--s3)', color: 'var(--tx2)' }}><Icon name="plus" size={30} /></span>
              <span className="t-h3">Adicionar</span>
              <span className="t-cap">{s.profiles.length + s.family.length} de {LIVE ? s.maxProfiles : 6} perfis</span>
            </Tap>
          </motion.div>
        </div>
        <p className="t-cap" style={{ textAlign: 'center' }}>Cada perfil tem plano, histórico, personal e cor próprios.</p>
      </div>
    </div>
  );
}


// ---------------- Consentimento de saúde de um perfil (modo real) ----------------
// Cada pessoa aceita o uso dos próprios dados de saúde (LGPD, art. 11).
export function HealthConsent({ id }) {
  const nav = useNav();
  const { s, act, showToast } = useStore();
  const p = s.profiles.find((x) => x.id === id) || s.profiles[0];
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try { await live.post(`/profiles/${p.id}/consents/health`, { granted: true, declared_name: p.name }); }
    catch { setBusy(false); showToast('Sem conexão. Tente de novo.', { icon: 'alert' }); return; }
    act.updateProfile(p.id, { healthConsent: true }); act.switchProfile(p.id); haptics.success();
    nav.replace(p.goal ? 'generating' : 'anamnese', { step: 0 });
  };
  return (
    <Screen footer={<Btn full disabled={!on || busy} onClick={go}>{busy ? 'Aguarde…' : 'Continuar'}</Btn>}>
      <div className="pad col gap-s" style={{ paddingTop: '1rem' }}>
        <h1 className="t-large" style={{ margin: 0 }}>Oi, {p?.name}</h1>
        <p className="t-sub" style={{ margin: 0 }}>Antes da anamnese, só você pode autorizar o uso dos seus dados de saúde.</p>
      </div>
      <div className="section">
        <Tap className="opt" style={{ alignItems: 'flex-start' }} onClick={() => { haptics.tap(); setOn((v) => !v); }} role="checkbox" aria-checked={on}>
          <span className={`check sq ${on ? 'on' : ''}`} style={{ marginTop: 2 }}>{on && <Icon name="check" size={14} stroke={3} />}</span>
          <span className="grow t-body" style={{ fontSize: '.9375rem' }}>Sou {p?.name} e autorizo o uso dos meus dados de saúde para montar e ajustar meus treinos. Posso revogar quando quiser.</span>
        </Tap>
      </div>
    </Screen>
  );
}

// ---------------- Nova senha (link do e-mail) ----------------
export function ResetPassword({ token }) {
  const nav = useNav();
  const [pass, setPass] = useState('');
  const [state, setState] = useState('idle');
  const ok = pass.length >= 8;
  const send = async () => {
    setState('busy');
    try { await live.resetPassword(token, pass); setState('done'); haptics.success(); history.replaceState(null, '', location.pathname); }
    catch (e) { setState(e?.code === 'reset_invalid' ? 'invalid' : 'error'); haptics.warning(); }
  };
  return (
    <Screen title="Nova senha" left={null} footer={state === 'done' || state === 'invalid'
      ? <Btn full onClick={() => nav.replace('auth', { mode: 'login' })}>{state === 'done' ? 'Entrar' : 'Pedir outro link'}</Btn>
      : <Btn full disabled={!ok || state === 'busy'} onClick={send}>{state === 'busy' ? 'Aguarde…' : 'Salvar nova senha'}</Btn>}>
      <div className="pad col gap-l" style={{ paddingTop: '1rem' }}>
        {state === 'done' ? <p className="t-sub">Senha alterada. Por segurança, saímos de todos os aparelhos.</p>
          : state === 'invalid' ? <p className="t-sub">Este link já foi usado ou expirou. Peça um novo em "Esqueci minha senha".</p>
          : (
            <div className="field"><label htmlFor="np">Nova senha</label>
              <input id="np" className="input" type="password" autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} />
              <span className={`hint ${pass && !ok ? 'err' : ''}`}>{ok ? '✓ Senha com 8 ou mais caracteres' : 'Mínimo de 8 caracteres'}</span>
              {state === 'error' && <span className="hint err">Não deu certo agora. Tente de novo.</span>}
            </div>
          )}
      </div>
    </Screen>
  );
}

// ---------------- Aceitar convite da família ----------------
export function InviteAccept({ code }) {
  const nav = useNav();
  const { s, act, showToast } = useStore();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const done = () => { try { sessionStorage.removeItem('treinae-invite'); } catch { /* ok */ } };
  const accept = async () => {
    setBusy(true);
    try {
      const me = await live.get('/me');
      if (me.consents.needs_acceptance) await live.post('/me/consents', { terms_version: me.current_versions.terms, privacy_version: me.current_versions.privacy });
      const p = await live.post(`/invites/${code}/accept`, { name: name.trim(), palette: 'oceano' });
      done(); act.upsertProfile(live.mapProfile(p)); act.acceptConsent({ terms: true });
      act.switchProfile(p.id); haptics.success();
      nav.replace('health-consent', { id: p.id });
    } catch (e) {
      setBusy(false);
      if (e?.code === 'invite_invalid' || e?.code === 'invite_used') { done(); showToast('Convite inválido ou expirado.', { icon: 'alert' }); nav.replace(s.profiles.length ? 'who' : 'welcome'); }
      else showToast(e?.code === 'plan_limit' ? 'A conta de quem convidou está no limite de perfis.' : 'Não deu certo agora. Tente de novo.', { icon: 'alert' });
    }
  };
  return (
    <Screen footer={<Btn full disabled={name.trim().length < 2 || busy} onClick={accept}>{busy ? 'Aguarde…' : 'Entrar na família'}</Btn>}>
      <div className="pad col gap-s" style={{ paddingTop: '1rem' }}>
        <span className="t-over acc-t">Convite · {code}</span>
        <h1 className="t-large" style={{ margin: 0 }}>Você foi convidado para a Conta Família</h1>
        <p className="t-sub" style={{ margin: 0 }}>Seu perfil fica na conta de quem convidou, mas seus treinos e dados de saúde são só seus: o titular não vê o que você registra.</p>
      </div>
      <div className="section"><div className="field"><label htmlFor="ivn">Como podemos te chamar?</label><input id="ivn" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={20} placeholder="Ex.: Bruna" /></div></div>
    </Screen>
  );
}
