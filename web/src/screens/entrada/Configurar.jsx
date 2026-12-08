import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useNav, useScreen } from '../../nav/nav';
import { useStore, QS, LIVE } from '../../store';
import * as live from '../../api/live';
import { subscribePush } from '../../api/push';
import { Screen, Btn, Tap, Avatar, Chip, Stepper, NumberInput, DateInput, Seg, Bar, Empty, ExArt, WeekdayPicker, weekdayNames } from '../../ui/kit';
import PalettePicker from '../../ui/PalettePicker';
import Icon from '../../ui/Icon';
import { applyTheme, paletteById } from '../../lib/palettes';
import { haptics } from '../../lib/haptics';
import { SPRING, springOr } from '../../lib/physics';
import { exById, placeLabel, goalShort } from '../../data/exercises';
import { isStandalone, platform, canPromptInstall, onInstallChange, promptInstall, askNotifications, notifPermission } from '../../lib/pwa';
import { AppIcon } from './Inicio';

// ---------------- Novo perfil (nome + paleta) ----------------
export function NewProfile({ first, from }) {
  const nav = useNav();
  const { s, act } = useStore();
  const [name, setName] = useState('');
  const free = ['lima', 'brasa', 'oceano', 'menta', 'orquidea', 'ametista', 'sol'].find((id) => !s.profiles.some((p) => p.palette === id)) || 'lima';
  const [palette, setPalette] = useState(first ? 'lima' : free);
  // prévia ao vivo: o app inteiro assume a paleta escolhida enquanto a pessoa decide
  useEffect(() => { applyTheme({ paletteId: palette, mode: s.settings.mode }); }, [palette]);
  useEffect(() => () => {
    const active = s.profiles.find((p) => p.id === s.activeId);
    applyTheme({ paletteId: active?.palette, mode: s.settings.mode });
  }, []);
  const ok = name.trim().length >= 2;
  const [busy, setBusy] = useState(false);
  const { showToast } = useStore();
  const create = async () => {
    if (LIVE) {
      setBusy(true);
      try {
        // no primeiro perfil quem aceitou os termos é a própria pessoa; nos outros, ela aceita na tela seguinte
        const p = live.mapProfile(await live.post('/profiles', { name: name.trim(), palette, health_consent: !!(first && s.consent?.health), tz: Intl.DateTimeFormat().resolvedOptions().timeZone }));
        act.upsertProfile(p); act.switchProfile(p.id); haptics.success();
        nav.push(p.healthConsent ? 'anamnese' : 'health-consent', { step: 0, from, id: p.id });
      } catch (e) {
        if (e?.code === 'plan_limit') nav.openCover('paywall', { reason: 'familia' });
        else showToast(e?.status === 0 ? 'Sem conexão. Tente de novo.' : 'Não deu para criar o perfil.', { icon: 'alert' });
      } finally { setBusy(false); }
      return;
    }
    const id = act.addProfile({ name: name.trim(), palette, owner: !!first });
    act.switchProfile(id);
    haptics.success();
    nav.push('anamnese', { step: 0, from });
  };
  return (
    <Screen title={first ? 'Seu perfil' : 'Novo perfil'} footer={<Btn full disabled={!ok || busy} onClick={create}>{busy ? 'Aguarde…' : 'Continuar'}</Btn>}>
      <div className="col center gap-m" style={{ paddingTop: '1rem' }}>
        <motion.div layout transition={springOr(SPRING.default)}><Avatar profile={{ name: name || '?', palette }} size={96} /></motion.div>
        <div className="pad" style={{ width: '100%' }}>
          <h1 className="t-title" style={{ margin: '0 0 .25rem', textAlign: 'center' }}>{first ? 'Como podemos te chamar?' : 'Quem vai treinar?'}</h1>
          <p className="t-sub" style={{ margin: 0, textAlign: 'center' }}>{first ? 'Você pode adicionar a família depois.' : 'Cada perfil tem plano e histórico próprios.'}</p>
        </div>
      </div>
      <div className="section" style={{ marginTop: '1.25rem' }}>
        <div className="field"><label htmlFor="pn">Nome</label><input id="pn" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Ana" autoComplete="given-name" maxLength={20} /></div>
      </div>
      <div className="section">
        <div className="section-h"><span className="t-h2">Escolha sua cor</span><span className="t-cap">muda o app todo</span></div>
        <PalettePicker value={palette} onChange={setPalette} taken={s.profiles} />
        <p className="t-cap" style={{ margin: '.75rem .25rem 0' }}>Cada pessoa da família pode ter a sua: quando você troca de perfil, o app troca de cor junto.</p>
      </div>
    </Screen>
  );
}

// ---------------- Anamnese (7 passos) ----------------
const GOALS = [
  { v: 'Ganhar massa muscular', s: 'Hipertrofia · 8–12 repetições', i: 'dumbbell' },
  { v: 'Ficar mais forte', s: 'Força · cargas altas, menos reps', i: 'trophy' },
  { v: 'Perder gordura', s: 'Treino + gasto calórico', i: 'flame' },
  { v: 'Condicionamento geral', s: 'Saúde, fôlego e mobilidade', i: 'heart' },
];
const EXP = [
  { v: 'Nunca treinei', s: 'Começamos pela técnica, com cargas leves' },
  { v: 'Menos de 6 meses', s: 'Base em construção' },
  { v: '6 meses a 2 anos', s: 'Já conhece os principais exercícios' },
  { v: 'Mais de 2 anos', s: 'Treino com mais volume e variação' },
];
const EQUIP = ['Halteres', 'Elástico', 'Barra fixa', 'Banco', 'Kettlebell', 'Colchonete', 'Bola suíça', 'Rolo de liberação', 'TRX (fita de suspensão)', 'Step ou degrau', 'Nada'];
const CAL_EQUIP = ['Barra fixa', 'Paralelas', 'Argolas', 'Nada'];
// dias sugeridos com descanso entre eles (0 = domingo)
export const suggestWeekdays = (n) => ({ 1: [3], 2: [2, 5], 3: [1, 3, 5], 4: [1, 2, 4, 6], 5: [1, 2, 3, 5, 6], 6: [1, 2, 3, 4, 5, 6] }[Math.min(6, Math.max(1, n))]);
export const daysSentence = (days) => { const n = weekdayNames(days); return n.length > 1 ? `${n.slice(0, -1).join(', ')} e ${n.at(-1)}` : n[0] || ''; };
const LIMITS = ['Nenhuma', 'Ombro', 'Joelho', 'Lombar', 'Punho', 'Quadril', 'Outra'];
const PARQ = [
  'Algum médico já disse que você tem problema no coração e só deve fazer atividade física com orientação?',
  'Você sente dor no peito quando faz atividade física?',
  'Você perde o equilíbrio por tontura ou já desmaiou?',
  'Você toma remédio para pressão ou para o coração?',
  'Existe outro motivo de saúde para não fazer atividade física?',
];
const STEPS = 7;

export function Anamnese({ step: initialStep = 0, redo, from }) {
  const nav = useNav();
  const { canBack } = useScreen();
  const { profile, act } = useStore();
  const [step, setStep] = useState(initialStep);
  const [dir, setDir] = useState(1);
  const [a, setA] = useState({
    goal: redo ? profile.goal : null, exp: null, birth: '', sex: null, height: redo ? profile.heightCm ?? null : null, weight: redo ? profile.weightKg ?? null : null,
    weekdays: profile.weekdays?.length ? profile.weekdays : suggestWeekdays(profile.days || 3), minutes: profile.minutes || 60, place: profile.place || null,
    // refazendo: já vem marcado o que a pessoa tinha em casa
    equip: redo ? (profile.homeEquipment || []).map((k) => Object.keys(live.EQUIP_KEY).find((n) => live.EQUIP_KEY[n] === k)).filter(Boolean) : [],
    limits: [], notes: '', parq: [null, null, null, null, null],
  });
  const set = (k, v) => setA((x) => ({ ...x, [k]: v }));
  const toggleIn = (k, v, exclusive) => setA((x) => {
    let arr = x[k].includes(v) ? x[k].filter((y) => y !== v) : [...x[k], v];
    if (v === exclusive) arr = arr.includes(v) ? [v] : [];
    else arr = arr.filter((y) => y !== exclusive);
    return { ...x, [k]: arr };
  });

  const age = a.birth ? ageOf(a.birth) : null;
  const valid = [
    !!a.goal, !!a.exp, !!a.sex && age != null && age >= 18 && age <= 110 && a.height != null && a.weight != null, true,
    !!a.place && (a.place === 'academia' || a.equip.length > 0),
    a.limits.length > 0, a.parq.every((x) => x !== null),
  ][step];
  const anyYes = a.parq.some((x) => x === true);

  const { showToast } = useStore();
  const [sending, setSending] = useState(false);
  const body = () => ({
    goal: live.GOAL_KEY[a.goal], experience: live.EXP_KEY[a.exp], sex: live.SEX_KEY[a.sex], birth_date: a.birth || undefined,
    height_cm: a.height, weight_kg: a.weight, days_per_week: a.weekdays.length, training_weekdays: a.weekdays, minutes_per_session: a.minutes, place: a.place || undefined,
    home_equipment: a.equip.map((e) => live.EQUIP_KEY[e]).filter(Boolean), limitations: a.limits.map((l) => live.LIMIT_KEY[l]).filter(Boolean),
    limitations_notes: a.notes || undefined, parq: a.parq.every((x) => x !== null) ? a.parq : undefined,
  });
  const next = async () => {
    haptics.tap();
    if (step < STEPS - 1) {
      // rascunho salvo a cada passo para retomar depois (sem travar se estiver offline)
      if (LIVE) { const b = body(); Object.keys(b).forEach((k) => b[k] === undefined && delete b[k]); live.put(`/profiles/${profile.id}/anamnesis`, b).catch(() => {}); }
      setDir(1); setStep(step + 1); return;
    }
    if (LIVE) {
      setSending(true);
      try {
        const r = await live.put(`/profiles/${profile.id}/anamnesis`, body());
        act.upsertProfile(live.mapProfile(r.profile));
      } catch (e) {
        setSending(false);
        showToast(e?.code === 'min_age' ? 'Nesta versão o Treinaê é só para maiores de 18 anos.' : 'Sem conexão. Suas respostas estão aqui; tente de novo.', { icon: 'alert' });
        return;
      }
      setSending(false);
      if (redo || from) nav.push('generating', { redo: true, from });
      else goAfterAnamnese(nav, from);
      return;
    }
    const level = ['Nunca treinei', 'Menos de 6 meses'].includes(a.exp) ? 'Iniciante' : a.exp === 'Mais de 2 anos' ? 'Avançado' : 'Intermediário';
    act.updateProfile(profile.id, { goal: a.goal, days: a.weekdays.length, weekdays: a.weekdays, minutes: a.minutes, place: a.place === 'ambos' ? 'academia' : a.place, level });
    if (redo || from) nav.push('generating', { redo: true, from });
    else goAfterAnamnese(nav, from);
  };
  const back = () => { if (step > 0) { setDir(-1); setStep(step - 1); } else nav.pop(); };

  const titles = ['Qual é o seu objetivo principal?', 'Quanto tempo você já treina?', 'Sobre você', 'Sua rotina', 'Onde você vai treinar?', 'Alguma dor ou limitação?', 'Prontidão para atividade física'];
  const subs = ['O personal usa isso para definir volume, cargas e descanso.', 'Assim a gente acerta o nível desde o primeiro treino.', 'Para estimar cargas iniciais e gasto calórico. Fica só no seu perfil.', 'Toque nos dias que cabem de verdade na sua semana.', 'Os exercícios saem do que você tem à mão.', 'O personal evita exercícios que forçam essas regiões.', 'Questionário padrão (PAR-Q). Responda com sinceridade.'];

  return (
    <Screen
      left={(step > 0 || canBack) ? <Tap className="nav-btn icon-only" onClick={back} aria-label="Voltar"><Icon name="back" size={20} /></Tap> : null}
      right={<span className="t-cap tnum" style={{ padding: '0 .75rem' }}>{step + 1}/{STEPS}</span>}
      footer={<Btn full disabled={!valid || sending} onClick={next}>{sending ? 'Aguarde…' : step === STEPS - 1 ? (redo ? 'Gerar novo plano' : 'Continuar') : 'Continuar'}</Btn>}
    >
      <div className="pad" style={{ position: 'absolute', top: 'calc(var(--sat) + 1.1rem)', left: '3.5rem', right: '3.5rem', zIndex: 31 }}>
        <div className="progress-steps" aria-label={`Passo ${step + 1} de ${STEPS}`}>
          {Array.from({ length: STEPS }, (_, k) => <i key={k}><motion.b initial={false} animate={{ scaleX: k <= step ? 1 : 0 }} transition={springOr(SPRING.default)} /></i>)}
        </div>
      </div>
      <AnimatePresence mode="popLayout" initial={false} custom={dir}>
        <motion.div key={step} custom={dir}
          initial={{ x: dir * 60, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: -dir * 60, opacity: 0 }}
          transition={springOr(SPRING.default)}>
          <div className="pad col gap-s" style={{ paddingTop: '1rem' }}>
            <h1 className="t-title" style={{ margin: 0 }}>{titles[step]}</h1>
            <p className="t-sub" style={{ margin: 0 }}>{subs[step]}</p>
          </div>
          <div className="section" style={{ marginTop: '1.25rem' }}>
            {step === 0 && <div className="col gap-s">{GOALS.map((g) => <Opt key={g.v} on={a.goal === g.v} icon={g.i} title={g.v} sub={g.s} onClick={() => set('goal', g.v)} />)}</div>}
            {step === 1 && <div className="col gap-s">{EXP.map((g) => <Opt key={g.v} on={a.exp === g.v} title={g.v} sub={g.s} onClick={() => set('exp', g.v)} radio />)}</div>}
            {step === 2 && (
              <div className="col gap-l">
                <div className="field"><label>Sexo</label><Seg options={['Feminino', 'Masculino', { value: 'Prefiro não dizer', label: 'Não dizer' }]} value={a.sex} onChange={(v) => set('sex', v)} label="Sexo" /></div>
                <div className="field"><label htmlFor="bd">Data de nascimento</label>
                  <DateInput id="bd" value={a.birth} max={new Date().toISOString().slice(0, 10)} onChange={(v) => set('birth', v)} err={age != null && age < 18} />
                  {age != null && age < 18 && <span className="hint err">Nesta versão o app é só para maiores de 18 anos.</span>}
                </div>
                <div className="two-col">
                  <NumberInput id="alt" label="Altura" unit="cm" value={a.height} min={120} max={230} onChange={(v) => set('height', v)} placeholder="175" />
                  <NumberInput id="peso" label="Peso" unit="kg" decimals={1} value={a.weight} min={30} max={250} onChange={(v) => set('weight', v)} placeholder="78,5" />
                </div>
                <p className="t-cap" style={{ margin: 0 }}>Usamos a data, e não a idade, para a meta de calorias não ficar desatualizada.</p>
              </div>
            )}
            {step === 3 && (
              <div className="col gap-l">
                <div className="card col gap-m">
                  <div className="row between"><span className="t-h3">Em quais dias você treina?</span><span className="num-md tnum acc-t">{a.weekdays.length}x</span></div>
                  <WeekdayPicker value={a.weekdays} onChange={(v) => set('weekdays', v)} min={2} max={6} />
                  <p className="t-cap" style={{ margin: 0 }}>Treinos: {daysSentence(a.weekdays)}. Nos outros dias é descanso, e treinar fora do dia também conta.</p>
                </div>
                <div className="field"><label>Tempo por treino</label>
                  <div className="chips wrap" style={{ padding: 0, margin: 0 }}>{[30, 45, 60, 75, 90].map((m) => <Chip key={m} on={a.minutes === m} onClick={() => set('minutes', m)}>{m} min</Chip>)}</div>
                </div>
              </div>
            )}
            {step === 4 && (
              <div className="col gap-l">
                <div className="tile-grid">
                  {[{ v: 'academia', l: 'Academia', s: 'Máquinas e pesos livres', i: 'gym' }, { v: 'casa', l: 'Em casa', s: 'Com o que você tiver', i: 'home' }, { v: 'calistenia', l: 'Calistenia', s: 'Peso do corpo, barra e paralelas', i: 'dumbbell' }, { v: 'ambos', l: 'Os dois', s: 'Casa e academia', i: 'swap' }].map((t) => (
                    <Tap key={t.v} className={`tile ${a.place === t.v ? 'on' : ''}`} onClick={() => { haptics.tap(); setA((x) => ({ ...x, place: t.v, equip: x.place === t.v ? x.equip : [] })); }} aria-pressed={a.place === t.v}>
                      <Icon name={t.i} size={26} className={a.place === t.v ? 'acc-t' : ''} />
                      <span className="col" style={{ gap: 2 }}><span className="t-h3">{t.l}</span><span className="t-cap">{t.s}</span></span>
                    </Tap>
                  ))}
                </div>
                {a.place && a.place !== 'academia' && (
                  <motion.div className="field" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
                    <label>{a.place === 'calistenia' ? 'Onde você treina tem…' : 'O que você tem em casa?'}</label>
                    <div className="chips wrap" style={{ padding: 0, margin: 0 }}>{(a.place === 'calistenia' ? CAL_EQUIP : EQUIP).map((e) => <Chip key={e} on={a.equip.includes(e)} onClick={() => toggleIn('equip', e, 'Nada')}>{e}</Chip>)}</div>
                    {a.place === 'calistenia' && <span className="hint">Sem barra, o plano usa remada invertida numa mesa firme. Praças com barras resolvem.</span>}
                  </motion.div>
                )}
              </div>
            )}
            {step === 5 && (
              <div className="col gap-l">
                <div className="chips wrap" style={{ padding: 0, margin: 0 }}>{LIMITS.map((l) => <Chip key={l} on={a.limits.includes(l)} onClick={() => toggleIn('limits', l, 'Nenhuma')}>{l}</Chip>)}</div>
                {a.limits.length > 0 && !a.limits.includes('Nenhuma') && (
                  <motion.div className="field" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
                    <label htmlFor="nt">Conte mais (opcional)</label>
                    <textarea id="nt" className="input" value={a.notes} onChange={(e) => set('notes', e.target.value)} placeholder="Ex.: dor no ombro direito quando levanto o braço acima da cabeça" />
                  </motion.div>
                )}
              </div>
            )}
            {step === 6 && (
              <div className="col gap-s">
                {PARQ.map((q, k) => (
                  <div key={k} className="card col gap-s">
                    <span className="t-body" style={{ fontSize: '.9375rem' }}>{q}</span>
                    <Seg options={[{ value: false, label: 'Não' }, { value: true, label: 'Sim' }]} value={a.parq[k]} onChange={(v) => set('parq', a.parq.map((x, j) => (j === k ? v : x)))} label={q} />
                  </div>
                ))}
                {anyYes && (
                  <motion.div className="card row" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} style={{ alignItems: 'flex-start', background: 'rgba(255,176,32,.12)' }}>
                    <Icon name="alert" size={22} className="warn-t" />
                    <span className="t-sub">Recomendamos uma liberação médica antes de começar. Você pode seguir: o personal vai começar com cargas leves e evitar esforço máximo.</span>
                  </motion.div>
                )}
              </div>
            )}
          </div>
        </motion.div>
      </AnimatePresence>
    </Screen>
  );
}

function ageOf(iso) {
  const [y, m, d] = iso.split('-').map(Number), t = new Date();
  let a = t.getFullYear() - y;
  if (t.getMonth() + 1 < m || (t.getMonth() + 1 === m && t.getDate() < d)) a--;
  return a;
}

function Opt({ on, icon, title, sub, onClick, radio }) {
  return (
    <Tap className={`opt ${on ? 'on' : ''}`} onClick={() => { haptics.tap(); onClick(); }} role="radio" aria-checked={on}>
      {icon && <span className="oico"><Icon name={icon} size={20} /></span>}
      <span className="grow col" style={{ gap: 2 }}><span className="t-h3">{title}</span>{sub && <span className="t-cap">{sub}</span>}</span>
      <span className={`check ${on ? 'on' : ''}`}>{on && <Icon name="check" size={14} stroke={3} />}</span>
    </Tap>
  );
}

// ---------------- Depois da anamnese: instalar → notificações → gerar ----------------
// Pula o que não se aplica: já instalado, ou notificações indisponíveis (iOS fora da Tela de Início).
export function goAfterAnamnese(nav, from, current) {
  const order = ['install', 'perm-notif', 'generating'];
  const skip = {
    install: isStandalone(),
    'perm-notif': notifPermission() === 'unsupported' || notifPermission() !== 'default',
  };
  const startAt = current ? order.indexOf(current) + 1 : 0;
  const next = order.slice(startAt).find((n) => !skip[n]) || 'generating';
  nav.push(next, { from });
}

export function Install({ from, inSettings }) {
  const nav = useNav();
  const { act } = useStore();
  const os = platform();
  const [canPrompt, setCanPrompt] = useState(canPromptInstall());
  useEffect(() => onInstallChange(() => setCanPrompt(canPromptInstall())), []);
  const next = () => (inSettings ? nav.pop() : goAfterAnamnese(nav, from, 'install'));
  const install = async () => {
    const r = await promptInstall();
    act.settings({ installed: r === 'accepted' });
    if (r === 'accepted') haptics.success();
    next();
  };
  const ios = os === 'ios';
  return (
    <PermLayout
      art={<HomeScreenArt />}
      title="Instale na tela inicial"
      text={ios
        ? 'Assim o Treinaê abre em tela cheia, funciona sem internet na academia e pode te mandar notificações.'
        : 'Abre em tela cheia como um app, funciona sem internet na academia e fica a um toque na tela inicial.'}
      list={ios ? [
        ['1', <span key="a">Toque em <b>Compartilhar</b> <span className="inline-ic acc-t"><Icon name="share" size={17} /></span> na barra do Safari</span>],
        ['2', <span key="b">Escolha <b>Adicionar à Tela de Início</b></span>],
        ['3', <span key="c">Abra o <b>Treinaê</b> pelo ícone novo</span>],
      ] : !canPrompt ? [
        ['1', <span key="a">Abra o menu do navegador <b>⋮</b></span>],
        ['2', <span key="b">Toque em <b>Instalar app</b> ou <b>Adicionar à tela inicial</b></span>],
      ] : null}
      note="Sem loja e sem download pesado: ocupa menos de 1 MB."
      primary={ios || !canPrompt
        ? <Btn full onClick={next}>Já instalei</Btn>
        : <Btn full icon="download" onClick={install}>Instalar o app</Btn>}
      secondary={<Btn kind="ghost" full onClick={next}>{inSettings ? 'Agora não' : 'Continuar no navegador'}</Btn>}
    />
  );
}
export const InstallApp = (props) => <Install {...props} inSettings />;

// Tela inicial em miniatura: 4 × 3 ícones, o último é o Treinaê com o nome embaixo (como no iPhone).
function HomeScreenArt() {
  const W = 200, PAD = 18, GAP = 12, cell = (W - PAD * 2 - GAP * 3) / 4;
  return (
    <div style={{ width: W, maxWidth: '100%', padding: PAD, borderRadius: 34, background: 'var(--s1)', boxShadow: 'inset 0 0 0 1px var(--line)' }} aria-hidden>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(4, ${cell}px)`, gap: GAP, justifyContent: 'center' }}>
        {Array.from({ length: 11 }, (_, k) => <span key={k} style={{ width: cell, height: cell, borderRadius: cell * 0.27, background: 'var(--s3)', opacity: 0.6 }} />)}
        <motion.div style={{ width: cell, height: cell, position: 'relative' }} initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ ...springOr({ type: 'spring', bounce: 0.45, duration: 0.6 }), delay: 0.35 }}>
          <AppIcon size={cell} />
          <span className="t-cap" style={{ position: 'absolute', top: cell + 4, left: '50%', transform: 'translateX(-50%)', fontSize: '.5625rem', whiteSpace: 'nowrap' }}>Treinaê</span>
        </motion.div>
      </div>
      <div style={{ height: 14 }} />
    </div>
  );
}

export function PermNotif({ from }) {
  const nav = useNav();
  const { act } = useStore();
  const next = () => goAfterAnamnese(nav, from, 'perm-notif');
  const { profile } = useStore();
  const ask = async () => {
    const res = await askNotifications(); act.settings({ permNotif: res });
    if (res === 'granted') { haptics.success(); if (LIVE && profile) subscribePush(profile.id); }
    next();
  };
  return (
    <PermLayout
      art={
        <div className="col gap-s" style={{ width: 280, textAlign: 'left' }}>
          {[{ t: 'Hora do treino 💪', b: 'Treino C — Pernas e Glúteos te espera. ~60 min.' }, { t: 'Descanso concluído', b: 'Bora para a série 3 do agachamento.' }].map((n, k) => (
            <motion.div key={k} className="card row" style={{ background: 'var(--s2)', alignItems: 'flex-start', padding: '.75rem' }} initial={{ opacity: 0, y: -16, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ ...springOr(SPRING.default), delay: 0.15 + k * 0.12 }}>
              <span className="ai-badge" style={{ width: 28, height: 28, borderRadius: 8 }}><Icon name="dumbbell" size={16} /></span>
              <span className="col grow" style={{ gap: 2 }}><span className="row between"><b style={{ fontSize: '.8125rem' }}>Treinaê</b><span className="t-cap" style={{ fontSize: '.6875rem' }}>agora</span></span><span style={{ fontSize: '.8125rem', fontWeight: 600 }}>{n.t}</span><span className="t-cap">{n.b}</span></span>
            </motion.div>
          ))}
        </div>
      }
      title="Lembretes na hora certa"
      text="Avisamos no horário do seu treino e quando o descanso acabar com o app em segundo plano. Nada de spam."
      primary={<Btn full onClick={ask}>Ativar notificações</Btn>}
      secondary={<Btn kind="ghost" full onClick={() => { act.settings({ permNotif: 'later' }); next(); }}>Agora não</Btn>}
    />
  );
}

// Telas de permissão/instalação. Rola quando não cabe (iPhone SE, letra grande);
// quando sobra espaço, a arte fica centralizada no alto e o texto encosta embaixo.
function PermLayout({ art, title, text, list, note = 'Você pode mudar isso a qualquer momento no Perfil.', primary, secondary }) {
  return (
    <div className="screen">
      <div className="glow-bg" />
      <div className="scroll">
        <div className="col" style={{ minHeight: '100%' }}>
          <div className="col center" style={{ flex: 1, padding: 'calc(var(--sat-in) + 1.5rem) 1.5rem 1.5rem', minHeight: 'min(40vh, 300px)' }}>{art}</div>
          <div className="col gap-m" style={{ padding: '0 1.5rem calc(var(--sab) + 1rem)' }}>
            <h1 className="t-large" style={{ margin: 0 }}>{title}</h1>
            <p className="t-sub" style={{ margin: 0, fontSize: '1.0625rem' }}>{text}</p>
            {list && <div className="list no-icons">{list.map(([k, v]) => <div key={k} className="list-row"><span className="num-md tnum acc-t" style={{ width: '1.25rem', fontSize: '1rem', flex: 'none' }}>{k}</span><span className="t-body grow" style={{ minWidth: 0 }}>{v}</span></div>)}</div>}
            {note && <p className="t-cap" style={{ margin: 0 }}>{note}</p>}
            <div className="col gap-xs mt-s">{primary}{secondary}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------- Gerando o plano ----------------
const GEN_STEPS = ['Lendo seu objetivo e sua rotina', 'Escolhendo exercícios com o que você tem', 'Evitando o que força suas limitações', 'Dividindo em treinos na semana', 'Definindo cargas iniciais'];
const STEP_INDEX = { 'Lendo seu objetivo': 1, 'Escolhendo exercícios': 2, 'Ajustando cargas': 4, Pronto: 5 };
export function Generating({ redo, from }) {
  const nav = useNav();
  const { profile, showToast, act } = useStore();
  const [k, setK] = useState(0);
  const [failed, setFailed] = useState(false);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  const runLive = async (fallback = false, force = false) => {
    setFailed(false); setK(0);
    try {
      const { job_id } = await live.post(`/profiles/${profile.id}/plans/generate${fallback ? '?fallback=template' : force ? '?force=true' : ''}`);
      for (let i = 0; i < 120 && alive.current; i++) {
        const j = await live.get(`/jobs/${job_id}`);
        setK((cur) => Math.max(cur, STEP_INDEX[j.step] ?? cur, Math.min(3, Math.floor(i / 2))));
        if (j.status === 'done') {
          act.updateProfile(profile.id, { hasPlan: true });
          await act.loadProfile(profile.id, true);
          setK(GEN_STEPS.length); haptics.success();
          setTimeout(() => {
            if (redo) { nav.popToRoot(); showToast(from ? `Perfil de ${profile.name} pronto` : 'Plano atualizado pelo personal', { icon: 'sparkle' }); }
            else nav.replace('plan-ready', { basic: fallback });
          }, 500);
          return;
        }
        if (j.status === 'failed') break;
        await new Promise((r) => setTimeout(r, 700));
      }
      if (alive.current) { setFailed(true); haptics.warning(); }
    } catch (e) {
      if (e?.code === 'plan_edited') {
        const ok = await nav.confirm({ title: 'Substituir seu plano editado?', message: 'Você mudou exercícios à mão. O plano novo substitui essas mudanças.', confirm: 'Gerar novo plano', destructive: true });
        if (ok) return runLive(false, true);
        nav.pop(); return;
      }
      setFailed(true); haptics.warning();
    }
  };
  const run = () => {
    if (LIVE) { runLive(); return null; }
    setFailed(false); setK(0);
    let i = 0;
    const t = setInterval(() => {
      i++;
      if (QS.estado === 'erro' && i === 3) { clearInterval(t); setFailed(true); haptics.warning(); return; }
      setK(i);
      if (i >= GEN_STEPS.length) {
        clearInterval(t); haptics.success();
        setTimeout(() => {
          if (redo) { nav.popToRoot(); showToast(from ? `Perfil de ${profile.name} pronto` : 'Plano atualizado pelo personal', { icon: 'sparkle' }); }
          else nav.replace('plan-ready');
        }, 500);
      }
    }, 650);
    return t;
  };
  useEffect(() => { const t = run(); return () => t && clearInterval(t); }, []);
  return (
    <div className="screen">
      <div className="glow-bg" />
      {failed ? (
        <div className="col center" style={{ flex: 1, padding: '0 1rem' }}>
          <Empty warn icon="alert" title="Não deu para montar seu plano agora"
            text="O personal ficou sem resposta. Seus dados estão salvos — é só tentar de novo."
            action={<div className="col gap-s" style={{ width: 260 }}><Btn full onClick={run}>Tentar de novo</Btn><Btn kind="ghost" full onClick={() => (LIVE ? runLive(true) : nav.replace('plan-ready', { basic: true }))}>Usar um plano básico por enquanto</Btn></div>} />
        </div>
      ) : (
        <div className="col" style={{ flex: 1, justifyContent: 'center', padding: '0 1.5rem', gap: '2rem' }}>
          <div className="col center gap-l">
            <motion.div className="app-icon" style={{ width: 84, height: 84, borderRadius: 26 }} animate={{ scale: [1, 1.05, 1] }} transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}><Icon name="sparkle" size={38} /></motion.div>
            <h1 className="t-title" style={{ margin: 0, textAlign: 'center' }}>Seu personal está montando o plano{profile ? `, ${profile.name}` : ''}</h1>
          </div>
          <div className="col gap-m" aria-live="polite">
            {GEN_STEPS.map((t, i) => (
              <motion.div key={t} className="row" initial={{ opacity: 0.3 }} animate={{ opacity: i <= k ? 1 : 0.3 }} transition={{ duration: 0.25 }}>
                <span className={`check ${i < k ? 'on' : ''}`}>{i < k && <Icon name="check" size={14} stroke={3} />}</span>
                <span className="t-body">{t}</span>
              </motion.div>
            ))}
          </div>
          <Bar value={k / GEN_STEPS.length} />
        </div>
      )}
    </div>
  );
}

// ---------------- Plano pronto ----------------
export function PlanReady({ basic }) {
  const nav = useNav();
  const { s, act, profile } = useStore();
  const start = () => { act.finishOnboarding(); haptics.success(); nav.goApp(); };
  return (
    <Screen footer={<Btn full onClick={start}>Começar a treinar</Btn>} left={null}>
      <div className="glow-bg" />
      <div className="pad col gap-s" style={{ paddingTop: '1rem' }}>
        <span className="t-over acc-t">{basic ? 'Plano básico' : 'Plano pronto'}</span>
        <h1 className="t-large" style={{ margin: 0 }}>{profile.days}x por semana, {profile.minutes} min</h1>
        {profile.weekdays?.length > 0 && <p className="t-sub" style={{ margin: 0 }}>{daysSentence(profile.weekdays).replace(/^./, (c) => c.toUpperCase())}</p>}
        <div className="chips wrap mt-s" style={{ padding: 0, margin: 0 }}>
          <Chip tint>{goalShort(profile.goal)}</Chip>
          <Chip>{placeLabel(profile.place)}</Chip>
          <Chip>{s.plan.length} treinos</Chip>
        </div>
      </div>
      <div className="section col gap-s" style={{ marginTop: '1.25rem' }}>
        {s.plan.map((w, k) => (
          <motion.div key={w.id} className="card row" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ ...springOr(SPRING.default), delay: 0.08 * k }}>
            <span className="ai-badge" style={{ width: 44, height: 44, borderRadius: 12, font: '750 1.25rem var(--font-display)', background: k === 0 ? 'var(--acc)' : 'var(--s3)', color: k === 0 ? 'var(--acc-ink)' : 'var(--tx)' }}>{w.id}</span>
            <span className="grow col" style={{ gap: 2 }}><span className="t-h3">{w.name}</span><span className="t-cap">{w.exercises.length} exercícios · ~{w.minutes} min</span></span>
            <div className="row" style={{ gap: 4 }}>{w.exercises.slice(0, 3).map((e) => <ExArt key={e.ex} id={e.ex} size={28} radius={8} />)}</div>
          </motion.div>
        ))}
      </div>
      <div className="section">
        <div className="card note-card">
          <span className="ai-badge"><Icon name="sparkle" size={18} /></span>
          <span className="t-sub">{s.planMeta?.coachNote || 'Começamos com cargas conservadoras. A cada treino eu ajusto pelo que você realmente fez — sem chute.'}</span>
        </div>
      </div>
      <div className="section">
        <Tap className="card row" soft style={{ width: '100%', textAlign: 'left', boxShadow: 'inset 0 0 0 1.5px var(--acc-line)' }} onClick={() => nav.openCover('paywall')}>
          <Icon name="star" size={22} className="acc-t" />
          <span className="grow col" style={{ gap: 2 }}><span className="t-h3">7 dias de Premium grátis</span><span className="t-cap">Personal ilimitado, família e alimentação. Opcional.</span></span>
          <Icon name="fwd" size={18} className="chev dim" />
        </Tap>
      </div>
    </Screen>
  );
}
