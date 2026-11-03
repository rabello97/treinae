import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion, useMotionValue, animate } from 'motion/react';
import { useNav, useWidth } from '../../nav/nav';
import { useStore } from '../../store';
import { Screen, Btn, Tap, Avatar, ExArt } from '../../ui/kit';
import Icon from '../../ui/Icon';
import { project, rubberband, velocityTracker, SPRING, springOr } from '../../lib/physics';
import { haptics } from '../../lib/haptics';

// Ícone do app (proposta): halter estilizado + faísca da IA sobre a cor da paleta.
export function AppIcon({ size = 88 }) {
  return (
    <div className="app-icon" style={{ width: size, height: size, borderRadius: size * 0.27 }} aria-hidden>
      <svg viewBox="0 0 64 64" width={size * 0.62} height={size * 0.62} fill="none" stroke="currentColor" strokeWidth="5.5" strokeLinecap="round">
        <path d="M14 32h36M20 22v20M44 22v20M10 27v10M54 27v10" />
        <path d="M46 6l1.8 4.6L52.4 12.4 47.8 14.2 46 18.8 44.2 14.2 39.6 12.4 44.2 10.6z" fill="currentColor" strokeWidth="2" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

// ---------------- Splash ----------------
export function Splash() {
  const nav = useNav();
  const { s } = useStore();
  useEffect(() => {
    const t = setTimeout(() => {
      if (s.onboarded && s.account) nav.goApp();
      else nav.replace(s.account ? 'who' : 'welcome');
    }, 1300);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="splash">
      <div className="glow-bg" style={{ top: '15%' }} />
      <motion.div className="col center gap-l" initial={{ scale: 0.86, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={springOr(SPRING.default)}>
        <AppIcon size={96} />
        <span className="t-title">Treinaê</span>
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
      {[{ name: 'Rodrigo', palette: 'lima' }, { name: 'Bruna', palette: 'orquidea' }, { name: 'Léo', palette: 'oceano' }].map((p, k) => (
        <motion.div key={p.name} className="col center gap-s" initial={false} animate={{ y: active ? 0 : 24, opacity: active ? 1 : 0.3 }} transition={{ ...t, delay: active ? k * 0.08 : 0 }}>
          <Avatar profile={p} size={k === 1 ? 84 : 68} />
          <span className="t-cap" style={{ color: 'var(--tx)' }}>{p.name}</span>
        </motion.div>
      ))}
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
  const social = (provider) => {
    setBusy(provider); haptics.tap();
    setTimeout(() => {
      act.signIn({ provider, email: provider === 'apple' ? 'privado@icloud.com' : 'rodrigo@gmail.com' });
      setBusy(null);
      nav.push(login ? 'who' : 'consent');
    }, 900);
  };
  return (
    <Screen backLabel="Voltar">
      <div className="pad col gap-s" style={{ paddingTop: '1.5rem' }}>
        <h1 className="t-large" style={{ margin: 0 }}>{login ? 'Bem-vindo de volta' : 'Crie sua conta'}</h1>
        <p className="t-sub" style={{ margin: 0 }}>{login ? 'Entre para continuar seus treinos.' : 'Leva menos de um minuto. Seus dados ficam protegidos e você pode apagar tudo quando quiser.'}</p>
      </div>
      <div className="pad col gap-s" style={{ marginTop: '2rem' }}>
        <Btn kind="apple" full icon="apple" onClick={() => social('apple')} disabled={!!busy}>{busy === 'apple' ? 'Conectando…' : 'Continuar com Apple'}</Btn>
        <Btn kind="social" full icon="google" onClick={() => social('google')} disabled={!!busy}>{busy === 'google' ? 'Conectando…' : 'Continuar com Google'}</Btn>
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
  const { act } = useStore();
  const login = mode === 'login';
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
    setBusy(true);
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
    <Screen title="Recuperar senha" footer={sent ? <Btn full kind="secondary" onClick={() => nav.pop()}>Voltar para entrar</Btn> : <Btn full disabled={!EMAIL_RE.test(email)} onClick={() => { setSent(true); haptics.success(); }}>Enviar link</Btn>}>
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
  const [c, setC] = useState({ terms: false, health: false, tips: false });
  const ok = c.terms && c.health;
  const Check = ({ k, children, required }) => (
    <Tap className="opt" style={{ alignItems: 'flex-start' }} onClick={() => { haptics.tap(); setC((v) => ({ ...v, [k]: !v[k] })); }} role="checkbox" aria-checked={c[k]}>
      <span className={`check sq ${c[k] ? 'on' : ''}`} style={{ marginTop: 2 }}>{c[k] && <Icon name="check" size={14} stroke={3} />}</span>
      <span className="grow t-body" style={{ fontSize: '.9375rem' }}>{children}{required && <span className="dim"> (obrigatório)</span>}</span>
    </Tap>
  );
  return (
    <Screen footer={<Btn full disabled={!ok} onClick={() => { act.acceptConsent(c); nav.push('new-profile', { first: true }); }}>Concordo e continuar</Btn>}>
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
        <Check k="terms" required>Li e aceito os <button style={{ color: 'var(--acc-text)', fontWeight: 600 }} onClick={(e) => { e.stopPropagation(); nav.push('legal', { doc: 'termos' }); }}>Termos de uso</button> e a <button style={{ color: 'var(--acc-text)', fontWeight: 600 }} onClick={(e) => { e.stopPropagation(); nav.push('legal', { doc: 'privacidade' }); }}>Política de privacidade</button></Check>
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
              <Tap className="col center gap-s" onClick={() => { act.switchProfile(p.id); act.finishOnboarding(); haptics.snap(); setTimeout(() => nav.goApp(), 120); }}>
                <Avatar profile={p} size={84} />
                <span className="t-h3">{p.name}</span>
                <span className="t-cap">{p.level}</span>
              </Tap>
            </motion.div>
          ))}
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ ...springOr(SPRING.default), delay: s.profiles.length * 0.06 }}>
            <Tap className="col center gap-s" onClick={() => nav.push('new-profile', {})}>
              <span className="avatar" style={{ width: 84, height: 84, background: 'transparent', boxShadow: 'inset 0 0 0 2px var(--s3)', color: 'var(--tx2)' }}><Icon name="plus" size={30} /></span>
              <span className="t-h3">Adicionar</span>
              <span className="t-cap">{s.profiles.length} de 6 perfis</span>
            </Tap>
          </motion.div>
        </div>
        <p className="t-cap" style={{ textAlign: 'center' }}>Cada perfil tem plano, histórico, personal e cor próprios.</p>
      </div>
    </div>
  );
}
