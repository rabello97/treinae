import { forwardRef, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion, animate, useMotionValue } from 'motion/react';
import Icon from './Icon';
import { useNav, useScreen } from '../nav/nav';
import { useStore } from '../store';
import { haptics } from '../lib/haptics';
import { SPRING, springOr } from '../lib/physics';
import { paletteById } from '../lib/palettes';
import { exById } from '../data/exercises';

// ---------- Tap: feedback no pointer-down, cancela se arrastar para longe ----------
export const Tap = forwardRef(function Tap({ as: As = 'button', className = '', soft, onClick, haptic, children, onPointerDown, ...rest }, ref) {
  const [pressed, setPressed] = useState(false);
  const start = useRef(null);
  return (
    <As
      {...rest}
      ref={ref}
      type={As === 'button' ? 'button' : undefined}
      className={`pressable ${soft ? 'soft' : ''} ${pressed ? 'is-pressed' : ''} ${className}`}
      onPointerDown={(e) => { start.current = { x: e.clientX, y: e.clientY }; setPressed(true); onPointerDown?.(e); }}
      onPointerMove={(e) => {
        if (!start.current) return;
        const far = Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 12;
        if (far && pressed) setPressed(false);
      }}
      onPointerUp={() => { setPressed(false); start.current = null; }}
      onPointerCancel={() => { setPressed(false); start.current = null; }}
      onPointerLeave={() => setPressed(false)}
      onClick={(e) => { if (haptic) haptics[haptic]?.(); onClick?.(e); }}
    >
      {children}
    </As>
  );
});

export const Btn = ({ kind = 'primary', size, full, className = '', icon, children, sub, ...rest }) => (
  <Tap className={`btn btn-${kind} ${size || ''} ${full ? 'full' : ''} ${className}`} {...rest}>
    {icon && <Icon name={icon} size={20} />}
    {sub ? <span className="btn-label">{children}<small>{sub}</small></span> : children}
  </Tap>
);

// ---------- Tela com barra superior translúcida e título grande que encolhe ----------
export function Screen({
  title, large = false, eyebrow, left, right, backLabel = 'Voltar', onBack, children, footer, footerTwo,
  tabs = false, tabRoot, className = '', titleAlways = false, scrollRef: extRef, noPadTop,
}) {
  const nav = useNav();
  const { canBack } = useScreen();
  const { s } = useStore();
  const rootRef = useRef(null);
  const scRef = useRef(null);
  const ref = extRef || scRef;

  const update = () => {
    const el = ref.current, root = rootRef.current; if (!el || !root) return;
    const y = el.scrollTop;
    root.style.setProperty('--nb', Math.min(1, Math.max(0, y / 24)).toFixed(3));
    root.style.setProperty('--nt', large ? Math.min(1, Math.max(0, (y - 28) / 18)).toFixed(3) : '1');
    // título grande cresce levemente quando puxa para baixo (overscroll do iOS)
    root.style.setProperty('--lts', y < 0 ? (1 + Math.min(0.12, -y / 900)).toFixed(4) : '1');
  };
  useLayoutEffect(update, []);
  useEffect(() => {
    if (!tabRoot) return;
    return nav.register('scrolltop:' + tabRoot, () => ref.current?.scrollTo({ top: 0, behavior: 'smooth' }));
  }, [tabRoot]);

  const showBack = onBack || canBack;
  const hasMini = tabs && s.workout?.minimized;
  return (
    <div ref={rootRef} className={`screen ${tabs ? 'has-tabs' : ''} ${hasMini ? 'has-mini' : ''} ${className}`}>
      <header className={`navbar ${!large || titleAlways ? 'title-on' : ''}`}>
        <div className="navbar-bg" />
        <div className="navbar-in">
          {left !== undefined ? left : showBack && (
            <Tap className="nav-btn" onClick={() => (onBack ? onBack() : nav.pop())} aria-label={backLabel}>
              <Icon name="back" size={24} stroke={2.2} /><span className="back-txt" style={{ marginLeft: -2 }}>{backLabel}</span>
            </Tap>
          )}
          <div className={`navbar-title ell ${!large || titleAlways ? 'always' : ''}`} aria-hidden={large || undefined}>{title}</div>
          <div className="navbar-spacer" />
          {right}
        </div>
      </header>
      <div className="scroll" ref={ref} onScroll={update}>
        {!noPadTop && <div className="scroll-pad-top" />}
        {large && (
          <div className="large-title" style={{ transform: 'scale(var(--lts, 1))' }}>
            {eyebrow && <div className="t-cap eyebrow">{eyebrow}</div>}
            <h1 className="t-large" style={{ margin: 0 }}>{title}</h1>
          </div>
        )}
        {children}
        {footer ? <div className={`footer-space ${footerTwo ? 'two' : ''}`} /> : <div className="scroll-pad-bottom" />}
      </div>
      {footer && <div className="footer-bar">{footer}</div>}
    </div>
  );
}

export const NavIcon = ({ icon, label, onClick, plain }) => (
  <Tap className={`nav-btn icon-only ${plain ? 'plain' : ''}`} onClick={onClick} aria-label={label}><Icon name={icon} size={20} /></Tap>
);

// ---------- Avatar com a cor da paleta do perfil ----------
export function Avatar({ profile, size = 40, onClick, ring }) {
  const p = paletteById(profile?.palette);
  const style = { width: size, height: size, fontSize: size * 0.42, '--av': p.accent, '--av-ink': p.ink, boxShadow: ring ? `0 0 0 2px var(--bg), 0 0 0 4px ${p.accent}` : undefined };
  const inner = profile?.name?.[0]?.toUpperCase() || '?';
  if (onClick) return <Tap className="avatar" style={style} onClick={onClick} aria-label={`Perfil de ${profile.name}`}>{inner}</Tap>;
  return <div className="avatar" style={style} aria-hidden>{inner}</div>;
}

// ---------- Linha de lista ----------
export function Row({ icon, iconKind, title, sub, value, chevron = true, onClick, right, danger, className = '' }) {
  const content = (
    <>
      {icon && <span className={`ri ${iconKind || ''}`}><Icon name={icon} size={18} /></span>}
      <span className="grow col" style={{ gap: 2 }}>
        <span className={`t-body ${danger ? 'danger-t' : ''}`} style={{ fontWeight: 500 }}>{title}</span>
        {sub && <span className="t-cap">{sub}</span>}
      </span>
      {value !== undefined && <span className="rv">{value}</span>}
      {right}
      {chevron && onClick && <Icon name="fwd" size={18} className="chev" />}
    </>
  );
  return onClick
    ? <Tap className={`list-row ${!icon ? 'no-icon' : ''} ${className}`} onClick={onClick}>{content}</Tap>
    : <div className={`list-row ${!icon ? 'no-icon' : ''} ${className}`}>{content}</div>;
}

// ---------- Toggle com spring (o botão acompanha o dedo quando arrastado) ----------
export function Toggle({ on, onChange, label }) {
  return (
    <Tap className={`toggle ${on ? 'on' : ''}`} role="switch" aria-checked={on} aria-label={label} onClick={() => { haptics.tap(); onChange(!on); }}>
      <motion.i animate={{ x: on ? 20 : 0 }} transition={springOr(SPRING.snappy)} />
    </Tap>
  );
}

// ---------- Segmentado com indicador que desliza ----------
export function Seg({ options, value, onChange, label }) {
  const found = options.findIndex((o) => (o.value ?? o) === value);
  const idx = Math.max(0, found);
  const w = 100 / options.length;
  return (
    <div className="seg" role="tablist" aria-label={label}>
      <motion.div className="seg-thumb" initial={false} animate={{ left: `calc(${idx * w}% + 3px)`, width: `calc(${w}% - 6px)`, opacity: found < 0 ? 0 : 1 }} transition={springOr(SPRING.snappy)} />
      {options.map((o) => {
        const v = o.value ?? o, l = o.label ?? o;
        return (
          <button key={v} role="tab" aria-selected={v === value} className={v === value ? 'on' : ''} onClick={() => { if (v !== value) { haptics.tap(); onChange(v); } }}>{l}</button>
        );
      })}
    </div>
  );
}

// Número digitado (peso, altura): teclado numérico, aceita vírgula, unidade dentro do campo.
// Guarda o texto enquanto a pessoa digita e só devolve número válido dentro da faixa.
export function NumberInput({ value, onChange, min = 0, max = 999, decimals = 0, unit, label, id, placeholder }) {
  const fmt = (v) => (v == null || Number.isNaN(v) ? '' : decimals ? String(v).replace('.', ',') : String(Math.round(v)));
  const [text, setText] = useState(fmt(value));
  const [touched, setTouched] = useState(false);
  useEffect(() => { const n = parse(text); if (n !== value) setText(fmt(value)); }, [value]); // eslint-disable-line
  function parse(t) {
    const n = parseFloat(String(t).replace(',', '.'));
    return Number.isFinite(n) ? +n.toFixed(decimals) : null;
  }
  const n = parse(text);
  const bad = touched && text !== '' && (n == null || n < min || n > max);
  return (
    <div className="field">
      {label && <label htmlFor={id}>{label}</label>}
      <div className={`input num-input ${bad ? 'err' : ''}`}>
        <input id={id} type="text" inputMode={decimals ? 'decimal' : 'numeric'} enterKeyHint="next" autoComplete="off" placeholder={placeholder}
          value={text} aria-invalid={bad || undefined}
          onChange={(e) => {
            const t = e.target.value.replace(/[^0-9.,]/g, '').replace(/([.,].*)[.,]/, '$1');
            setText(t);
            const v = parse(t);
            onChange(v != null && v >= min && v <= max ? v : null);
          }}
          onBlur={() => setTouched(true)} />
        {unit && <span className="unit">{unit}</span>}
      </div>
      {bad && <span className="hint err">Entre {min} e {max} {unit}</span>}
    </div>
  );
}

// Data com o seletor nativo (rodinha no iPhone), mas com o visual dos outros campos:
// o input nativo fica invisível por cima, então não estoura a largura no iOS.
export function DateInput({ id, value, onChange, max, err, placeholder = 'Toque para escolher' }) {
  return (
    <div className={`input date-input ${err ? 'err' : ''}`}>
      <input id={id} type="date" value={value || ''} max={max} onChange={(e) => onChange(e.target.value)} />
      {value
        ? <span className="val" aria-hidden>{new Date(value + 'T12:00:00').toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })}</span>
        : <span className="ph" aria-hidden>{placeholder}</span>}
      <Icon name="calendar" size={18} />
    </div>
  );
}

export function Stepper({ value, onChange, step = 1, min = 0, max = 999, format = (v) => v, label }) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <Tap onClick={() => { haptics.tap(); onChange(Math.max(min, +(value - step).toFixed(2))); }} aria-label="Diminuir"><Icon name="minus" size={18} /></Tap>
      <span className="sv" aria-live="polite">{format(value)}</span>
      <Tap onClick={() => { haptics.tap(); onChange(Math.min(max, +(value + step).toFixed(2))); }} aria-label="Aumentar"><Icon name="plus" size={18} /></Tap>
    </div>
  );
}

export const Chip = ({ on, tint, sm, children, onClick, icon }) => (
  onClick
    ? <Tap className={`chip ${on ? 'on' : ''} ${tint ? 'tint' : ''} ${sm ? 'sm' : ''}`} onClick={() => { haptics.tap(); onClick(); }} aria-pressed={on}>{icon && <Icon name={icon} size={14} />}{children}</Tap>
    : <span className={`chip ${on ? 'on' : ''} ${tint ? 'tint' : ''} ${sm ? 'sm' : ''}`}>{icon && <Icon name={icon} size={14} />}{children}</span>
);

// ---------- Anel de progresso ----------
export function Ring({ size = 64, stroke = 7, value = 0, children }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return (
    <div style={{ position: 'relative', width: size, height: size, flex: 'none' }}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <circle className="ring-track" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} />
        <motion.circle className="ring-val" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke}
          strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - Math.min(1, value)) }}
          transition={springOr({ type: 'spring', bounce: 0, duration: 0.9 })} />
      </svg>
      {children && <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>{children}</div>}
    </div>
  );
}

export const Bar = ({ value, thin }) => (
  <div className={`bar ${thin ? 'thin' : ''}`} role="progressbar" aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100}>
    <motion.i initial={{ scaleX: 0 }} animate={{ scaleX: Math.min(1, value) }} transition={springOr({ type: 'spring', bounce: 0, duration: 0.8 })} />
  </div>
);

// ---------- Ilustração de exercício (placeholder do GIF) ----------
const FIG = {
  bench: <><path d="M14 58h72M24 58v14M76 58v14" strokeWidth="5" /><path d="M30 50h44" strokeWidth="7" /><circle cx="26" cy="48" r="6" /><path className="acc-part" d="M28 30h46M34 22v16M68 22v16" strokeWidth="5" /></>,
  incline: <><path d="M20 70l40-30M30 70v6M70 58v14M60 40l14 16" strokeWidth="5" /><path className="acc-part" d="M36 24h40M42 16v16M70 16v16" strokeWidth="5" /></>,
  machine: <><path d="M24 76V18h12M24 30h28v14H24M24 62h46l8 14" strokeWidth="5" /><path className="acc-part" d="M60 22v20M54 32h14" strokeWidth="6" /></>,
  pushup: <><circle cx="22" cy="44" r="6" /><path d="M28 48l52 10M36 50l-4 18M80 58v12" strokeWidth="5" /><path className="acc-part" d="M10 72h80" strokeWidth="4" /></>,
  cable: <><path d="M18 14v66M82 14v66M18 18h64" strokeWidth="4" /><path className="acc-part" d="M50 18v28M40 46h20" strokeWidth="5" /><circle cx="50" cy="60" r="5" /><path d="M50 65v12" strokeWidth="5" /></>,
  dumbbell: <><path className="acc-part" d="M30 50h40M30 40v20M70 40v20M24 44v12M76 44v12" strokeWidth="6" /></>,
  dip: <><path d="M20 60h60M28 60v14M72 60v14" strokeWidth="5" /><circle cx="50" cy="26" r="6" /><path className="acc-part" d="M50 32v20M40 60l10-8 10 8" strokeWidth="5" /></>,
  row: <><circle cx="30" cy="30" r="6" /><path d="M34 36l30 12M50 42v26M64 48v20" strokeWidth="5" /><path className="acc-part" d="M36 60h40M42 52v16M70 52v16" strokeWidth="5" /></>,
  curl: <><circle cx="50" cy="20" r="6" /><path d="M50 26v30M50 56l-8 20M50 56l8 20" strokeWidth="5" /><path className="acc-part" d="M34 44h32M36 38v12M64 38v12" strokeWidth="5" /></>,
  squat: <><circle cx="50" cy="20" r="6" /><path d="M50 26l-6 22 14 10-4 18M44 48l-10 12" strokeWidth="5" /><path className="acc-part" d="M24 30h52M26 22v16M74 22v16" strokeWidth="5" /></>,
  hinge: <><circle cx="28" cy="34" r="6" /><path d="M34 38l28 4M62 42v34" strokeWidth="5" /><path className="acc-part" d="M30 62h20M34 56v12M46 56v12" strokeWidth="5" /></>,
  hip: <><path d="M14 64h20M30 50l26 6 14 20" strokeWidth="5" /><circle cx="24" cy="46" r="6" /><path className="acc-part" d="M34 44h40M40 36v16M68 36v16" strokeWidth="5" /></>,
  lunge: <><circle cx="50" cy="18" r="6" /><path d="M50 24v28M50 52l-16 6v18M50 52l18 10v14" strokeWidth="5" /><path className="acc-part" d="M10 78h80" strokeWidth="4" /></>,
  press: <><circle cx="50" cy="40" r="6" /><path d="M50 46v30M38 30l6 16M62 30l-6 16" strokeWidth="5" /><path className="acc-part" d="M28 22h14M72 22H58M30 16v12M70 16v12" strokeWidth="5" /></>,
  raise: <><circle cx="50" cy="22" r="6" /><path d="M50 28v34M50 62l-8 16M50 62l8 16M50 36l-26 6M50 36l26 6" strokeWidth="5" /><path className="acc-part" d="M20 36v12M80 36v12" strokeWidth="6" /></>,
  plank: <><circle cx="20" cy="48" r="6" /><path d="M26 52l56 6M30 56v14M82 58v12" strokeWidth="5" /><path className="acc-part" d="M10 72h80" strokeWidth="4" /></>,
  crunch: <><circle cx="30" cy="40" r="6" /><path d="M34 46l18 18h26M52 64l10-16 12 0" strokeWidth="5" /><path className="acc-part" d="M10 72h80" strokeWidth="4" /></>,
};
// Mídia do exercício: fotos reais (início e fim do movimento) do free-exercise-db,
// domínio público. Em destaque (`live`) as duas fotos se alternam com crossfade,
// mostrando o movimento como um GIF. Sem foto, cai na ilustração.
const PHOTOS = (() => {
  const files = import.meta.glob('../assets/exercicios/*.jpg', { eager: true, import: 'default' });
  const map = {};
  Object.entries(files).forEach(([path, url]) => {
    const m = path.match(/([a-z0-9-]+)-([01])\.jpg$/);
    if (m) (map[m[1]] ||= [])[+m[2]] = url;
  });
  return map;
})();
export const hasPhoto = (id) => !!PHOTOS[id]?.[0];

export function ExArt({ id, fig, size = 56, tag, radius, style, live }) {
  const ex = id ? exById(id) : null;
  // foto local empacotada (curados) > imagem remota do catálogo ampliado > ilustração
  const photos = (id && PHOTOS[id]) || ex?.img;
  const svg = !!ex?.img && ex.source === 'wg';
  const f = fig || ex?.fig || 'dumbbell';
  const dims = { width: size === 'fill' ? '100%' : size, height: size === 'fill' ? '100%' : size, borderRadius: radius, ...style };
  const [broken, setBroken] = useState(false);
  if (photos?.[0] && !broken) {
    // 3 quadros (ilustração): início ↔ fim; 2 fotos: início ↔ fim
    const last = photos[photos.length - 1];
    return (
      <div className={`ex-art ex-photo ${svg ? 'ex-svg' : ''} ${live ? 'live' : ''}`} style={dims} aria-hidden>
        <img src={photos[0]} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setBroken(true)} />
        {live && photos.length > 1 && <img className="f1" src={last} alt="" decoding="async" draggable={false} />}
        {tag && <span className="art-tag">{tag}</span>}
      </div>
    );
  }
  return (
    <div className={`ex-art ${live ? 'live' : ''}`} style={dims} aria-hidden>
      {tag && <span className="art-tag">{tag}</span>}
      <svg viewBox="0 0 100 90" width="72%" height="72%" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">{FIG[f] || FIG.dumbbell}</svg>
    </div>
  );
}

// ---------- Estados ----------
export const Empty = ({ icon = 'sparkle', title, text, action, warn }) => (
  <div className="empty">
    <div className={`em-ico ${warn ? 'warn' : ''}`}><Icon name={icon} size={28} /></div>
    <div className="t-h2">{title}</div>
    {text && <p className="t-sub" style={{ margin: 0, maxWidth: 280 }}>{text}</p>}
    {action && <div className="mt-s">{action}</div>}
  </div>
);

export function OfflineBanner() {
  const { online, pending } = useStore();
  if (online) return null;
  return (
    <div className="offline" role="status">
      <Icon name="wifiOff" size={18} />
      <span>Sem internet. Seus treinos continuam funcionando{pending ? ` (${pending} ${pending === 1 ? 'registro' : 'registros'} para enviar)` : ''}; o personal volta quando a conexão voltar.</span>
    </div>
  );
}

export const Sk = ({ h = 16, w = '100%', r, style }) => <div className="sk" style={{ height: h, width: w, borderRadius: r, ...style }} />;

// ---------- Toast (com desfazer) ----------
export function ToastHost() {
  const { toast } = useStore();
  return (
    <div className="toast-wrap" aria-live="polite">
      {toast && (
        <motion.div key={toast.id} className="toast" initial={{ y: -40, opacity: 0, scale: 0.96 }} animate={{ y: 0, opacity: 1, scale: 1 }} transition={springOr(SPRING.default)}>
          <Icon name={toast.icon || 'check'} size={18} className="tico" />
          <span>{toast.text}</span>
          {toast.action && <button onClick={toast.action.run}>{toast.action.label}</button>}
        </motion.div>
      )}
    </div>
  );
}

// ---------- Alerta de confirmação ----------
export function DialogHost() {
  const nav = useNav();
  const d = nav.st.dialog;
  if (!d) return null;
  return (
    <div className="alert-wrap" role="alertdialog" aria-modal="true" aria-labelledby="alert-t">
      <motion.div className="scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} onClick={() => nav._closeDialog(false)} />
      <motion.div className="alert" initial={{ scale: 1.12, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={springOr(SPRING.snappy)}>
        <div className="alert-body"><h3 id="alert-t">{d.title}</h3>{d.message && <p>{d.message}</p>}</div>
        {d.actions ? (
          <div className="alert-actions col">
            {d.actions.map((a) => (
              <button key={a.value} className={a.destructive ? 'destructive' : a.bold ? 'bold' : ''} onClick={() => { if (a.destructive) haptics.warning(); nav._closeDialog(a.value); }}>{a.label}</button>
            ))}
            <button className="bold" onClick={() => nav._closeDialog(false)}>{d.cancel || 'Voltar'}</button>
          </div>
        ) : <div className="alert-actions">
          <button className={d.destructive ? 'bold' : ''} onClick={() => nav._closeDialog(false)}>{d.cancel || 'Cancelar'}</button>
          <button className={d.destructive ? 'destructive' : 'bold'} onClick={() => { if (d.destructive) haptics.warning(); nav._closeDialog(true); }}>{d.confirm || 'Confirmar'}</button>
        </div>}
      </motion.div>
    </div>
  );
}

// número que anima até o valor (contagem)
export function CountUp({ value, decimals = 0, duration = 0.9 }) {
  const ref = useRef(null);
  const mv = useMotionValue(0);
  useEffect(() => {
    const c = animate(mv, value, { duration, ease: [0.2, 0.8, 0.2, 1] });
    const un = mv.on('change', (v) => { if (ref.current) ref.current.textContent = v.toLocaleString('pt-BR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }); });
    return () => { c.stop(); un(); };
  }, [value]);
  return <span ref={ref}>{(0).toFixed(decimals)}</span>;
}

// ---------- Dias da semana (seleção direta) ----------
// value = dias no padrão JS (0 = domingo). A semana aparece começando na segunda.
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
const WD_SHORT = { 0: 'D', 1: 'S', 2: 'T', 3: 'Q', 4: 'Q', 5: 'S', 6: 'S' };
const WD_NAME = { 0: 'domingo', 1: 'segunda', 2: 'terça', 3: 'quarta', 4: 'quinta', 5: 'sexta', 6: 'sábado' };
export const weekdayNames = (days) => WEEK_ORDER.filter((d) => days.includes(d)).map((d) => WD_NAME[d]);
export function WeekdayPicker({ value, onChange, min = 1, max = 7, label = 'Dias de treino' }) {
  const toggle = (d) => {
    const on = value.includes(d);
    if (on && value.length <= min) { haptics.warning(); return; }
    if (!on && value.length >= max) { haptics.warning(); return; }
    haptics.tap();
    onChange(on ? value.filter((x) => x !== d) : [...value, d].sort((a, b) => WEEK_ORDER.indexOf(a) - WEEK_ORDER.indexOf(b)));
  };
  return (
    <div className="wdp" role="group" aria-label={label}>
      {WEEK_ORDER.map((d) => {
        const on = value.includes(d);
        return (
          <Tap key={d} className={`wdp-day ${on ? 'on' : ''}`} onClick={() => toggle(d)} aria-pressed={on} aria-label={WD_NAME[d]}>
            <motion.span className="wdp-dot" initial={false} animate={{ scale: on ? 1 : 0.92 }} transition={springOr(SPRING.snappy)}>{WD_SHORT[d]}</motion.span>
          </Tap>
        );
      })}
    </div>
  );
}
