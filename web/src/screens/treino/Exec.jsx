import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion, useMotionValue, animate, AnimatePresence } from 'motion/react';
import { useNav, useWidth } from '../../nav/nav';
import { useStore, workoutStats, exName } from '../../store';
import { Cover } from '../../ui/Overlay';
import { Btn, Tap, ExArt, Chip, Bar } from '../../ui/kit';
import Icon from '../../ui/Icon';
import { exById, compactLast, fmtRest } from '../../data/exercises';
import { project, rubberband, velocityTracker, SPRING, springOr, prefersReducedMotion } from '../../lib/physics';
import { haptics } from '../../lib/haptics';
import { setWantAwake } from '../../lib/pwa';

const fmtKg = (kg) => (kg ? kg.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : 'PC');
const mmss = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

// Anilhas por lado para a carga total na barra (barra olímpica 20 kg, W 10 kg, hexagonal 25 kg).
const PLATES = [25, 20, 15, 10, 5, 2.5, 1.25];
export function barWeight(equip = '') {
  const e = equip.toLowerCase();
  if (/barra fixa|smith/.test(e) || !/barra/.test(e)) return null;
  if (/barra w/.test(e)) return 10;
  if (/hexagonal/.test(e)) return 25;
  return 20;
}
export function platesPerSide(totalKg, bar) {
  let side = (totalKg - bar) / 2;
  if (!(side > 0)) return [];
  const out = [];
  for (const p of PLATES) while (side >= p - 1e-9) { out.push(p); side = +(side - p).toFixed(3); }
  return side > 0.01 ? null : out; // null = não fecha com as anilhas comuns
}
const ROLE_LABEL = { warmup: 'Aquecimento', cooldown: 'Alongamento final', cardio: 'Aeróbico' };
const dur = (sec) => (sec >= 120 && sec % 60 === 0 ? `${sec / 60} min` : `${sec} s`);

// Execução do treino. Arraste para baixo pela barra superior para minimizar.
export default function ExecCover({ entryKey }) {
  const nav = useNav();
  const { s, act } = useStore();
  const finishing = useRef(false);
  const wRef = useRef(s.workout); wRef.current = s.workout;

  return (
    <Cover entryKey={entryKey}
      onClosed={() => { if (!finishing.current && wRef.current) act.minimize(true); }}
      extraHandles={(close) => ({ minimize: () => close(0) })}>
      {({ close, grab }) => s.workout
        ? <ExecBody close={close} grab={grab} onFinish={() => {
            finishing.current = true;
            nav.openCover('finish');
            setTimeout(() => nav._removeCover(entryKey), 650);
          }} />
        : null}
    </Cover>
  );
}

function ExecBody({ close, grab, onFinish }) {
  const nav = useNav();
  const { s, act } = useStore();
  const w = s.workout;
  const cur = w.cur;
  const item = w.exercises[cur];
  const ex = exById(item.ex);
  const st = workoutStats(w);
  const nextSet = item.sets.findIndex((x) => !x.done);
  const allDone = st.done === st.total;
  const swappedFrom = w.swaps[cur];
  const timed = !!(item.timed ?? ex.timed);
  const pairNext = item.supersetNext && w.exercises[cur + 1] ? cur + 1 : null;
  const pairPrev = w.exercises[cur - 1]?.supersetNext ? cur - 1 : null;
  const bar = !timed && nextSet >= 0 ? barWeight(ex.equip) : null;
  const plates = bar && item.sets[nextSet].kg > bar ? platesPerSide(item.sets[nextSet].kg, bar) : null;
  const noteKey = `${s.activeId}:${item.ex}`;
  const note = s.notes?.[noteKey] || '';
  const [editingNote, setEditingNote] = useState(false);
  const [draft, setDraft] = useState('');
  // cronômetro de exercício por tempo (prancha, alongamento, cardio)
  const [timer, setTimer] = useState(null); // { setIdx, total, endsAt, left, paused }
  useEffect(() => { setTimer(null); setEditingNote(false); }, [cur]);
  useEffect(() => {
    if (!timer || timer.paused) return;
    const t = setInterval(() => {
      const left = Math.max(0, Math.ceil((timer.endsAt - Date.now()) / 1000));
      if (left <= 0) { clearInterval(t); setTimer(null); haptics.success(); completeSet(timer.setIdx); return; }
      if (left <= 3 && left !== timer.left) haptics.tap();
      setTimer((x) => (x ? { ...x, left } : x));
    }, 200);
    return () => clearInterval(t);
  }, [timer?.endsAt, timer?.paused]); // eslint-disable-line react-hooks/exhaustive-deps
  const startTimer = (setIdx) => { haptics.tap(); const total = item.sets[setIdx].reps || 30; setTimer({ setIdx, total, left: total, endsAt: Date.now() + total * 1000, paused: false }); };
  const pauseTimer = () => setTimer((x) => (x.paused ? { ...x, paused: false, endsAt: Date.now() + x.left * 1000 } : { ...x, paused: true }));

  // tela sempre acesa enquanto a execução está aberta (Screen Wake Lock)
  useEffect(() => { setWantAwake(true); return () => setWantAwake(false); }, []);

  const since = () => (w.startedAt ? Math.floor((Date.now() - w.startedAt) / 1000) : 0);
  const [elapsed, setElapsed] = useState(since);
  useEffect(() => { setElapsed(since()); if (!w.startedAt) return; const t = setInterval(() => setElapsed(since()), 1000); return () => clearInterval(t); }, [w.startedAt]);

  const completeSet = (setIdx) => {
    const set = item.sets[setIdx];
    if (set.done) { act.editSet(cur, setIdx, { done: false }); haptics.tap(); return; }
    act.editSet(cur, setIdx, { done: true });
    haptics.success();
    const remainingHere = item.sets.filter((x, j) => !x.done && j !== setIdx).length;
    const remainingAll = st.total - st.done - 1;
    if (remainingAll <= 0) return;
    // bi-set: do 1º vai direto para o 2º sem descanso; do 2º, descansa e volta para o 1º
    if (pairNext != null && w.exercises[pairNext].sets.some((x) => !x.done)) {
      setTimeout(() => act.setCur(pairNext), 300);
      return;
    }
    if (pairPrev != null && w.exercises[pairPrev].sets.some((x) => !x.done)) {
      setTimeout(() => act.setCur(pairPrev), 380);
      nav.openSheet('rest', { seconds: item.rest || s.settings.rest, next: 'Bi-set: volta para', nextDetail: exName(w.exercises[pairPrev].ex) });
      return;
    }
    if (remainingHere > 0) {
      const n = item.sets.findIndex((x, j) => !x.done && j !== setIdx);
      nav.openSheet('rest', { seconds: item.rest || s.settings.rest, next: `Série ${n + 1} de ${item.sets.length}`, nextDetail: `${fmtKg(item.sets[n].kg)}${item.sets[n].kg ? ' kg' : ''} × ${item.sets[n].reps}` });
    } else {
      const ni = w.exercises.findIndex((e, k) => k > cur && e.sets.some((x) => !x.done));
      const target = ni >= 0 ? ni : w.exercises.findIndex((e) => e.sets.some((x) => !x.done));
      if (target >= 0) {
        setTimeout(() => act.setCur(target), 380);
        nav.openSheet('rest', { seconds: item.rest || s.settings.rest, next: 'Próximo exercício', nextDetail: exName(w.exercises[target].ex) });
      }
    }
  };

  const askEnd = async () => {
    if (allDone) return onFinish();
    const actions = [
      ...(st.done > 0 ? [{ value: 'end', label: 'Encerrar e salvar o que fiz', bold: true }] : []),
      { value: 'restart', label: 'Recomeçar do zero' },
      { value: 'cancel', label: 'Cancelar treino', destructive: true },
    ];
    const v = await nav.confirm({
      title: 'O que fazer com este treino?',
      message: st.done > 0 ? `${st.done} de ${st.total} séries feitas. Recomeçar ou cancelar apaga essas séries.` : 'Nenhuma série feita ainda.',
      actions,
    });
    if (v === 'end') onFinish();
    else if (v === 'restart') { act.restartWorkout(); haptics.snap(); }
    else if (v === 'cancel') { act.cancelWorkout(); close(0); }
  };

  let primary;
  if (allDone) primary = <Btn full icon="check" onClick={onFinish}>Finalizar treino</Btn>;
  else if (nextSet >= 0 && timed && timer) primary = <Btn full kind="secondary" icon={timer.paused ? 'play' : 'timer'} onClick={pauseTimer}>{timer.paused ? 'Continuar' : 'Pausar'} · {mmss(timer.left)}</Btn>;
  else if (nextSet >= 0 && timed) primary = <Btn full icon="timer" sub={`Série ${nextSet + 1} de ${item.sets.length}`} onClick={() => startTimer(nextSet)}>Iniciar {dur(item.sets[nextSet].reps)}</Btn>;
  else if (nextSet >= 0) primary = <Btn full sub={`${fmtKg(item.sets[nextSet].kg)}${item.sets[nextSet].kg ? ' kg' : ''} × ${item.sets[nextSet].reps}`} onClick={() => completeSet(nextSet)}>Concluir série {nextSet + 1}</Btn>;
  else primary = <Btn full onClick={() => { const ni = w.exercises.findIndex((e) => e.sets.some((x) => !x.done)); if (ni >= 0) act.setCur(ni); }}>Próximo exercício</Btn>;

  return (
    <div className="screen">
      {/* barra superior: arrastar para baixo minimiza */}
      <div className="exec-top" {...grab}>
        <Tap className="nav-btn icon-only" onClick={() => close(0)} aria-label="Minimizar treino"><Icon name="down" size={22} /></Tap>
        <div className="seg-prog" aria-label={`Exercício ${cur + 1} de ${w.exercises.length}`}>
          {w.exercises.map((e, i) => {
            const d = e.sets.filter((x) => x.done).length / e.sets.length;
            return <i key={i} style={{ outline: i === cur ? '1.5px solid var(--acc-line)' : 'none', outlineOffset: 1 }}><motion.b initial={false} animate={{ scaleX: d }} transition={springOr(SPRING.default)} /></i>;
          })}
        </div>
        {w.startedAt
          ? <span className="t-num tnum" style={{ fontSize: '.9375rem', fontWeight: 650, minWidth: '2.75rem', textAlign: 'right' }} aria-label="Tempo de treino">{mmss(elapsed)}</span>
          : <Tap className="nav-btn" onClick={() => { haptics.tap(); act.startClock(); }} style={{ fontSize: '.9375rem', gap: 4 }} aria-label="Iniciar cronômetro do treino"><Icon name="play" size={14} /> Iniciar</Tap>}
        <Tap className="nav-btn icon-only" onClick={askEnd} aria-label="Opções do treino"><Icon name="more" size={22} /></Tap>
      </div>

      <div className="scroll">
        <div style={{ height: 'calc(var(--sat-in) + 3.25rem)' }} />
        <HeroCarousel />

        <div className="pad mt-m">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div key={item.ex + cur} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={springOr(SPRING.snappy)}>
              {swappedFrom && (
                <Tap className="row t-cap" style={{ marginBottom: '.5rem', color: 'var(--acc-text)', fontWeight: 600 }} onClick={() => { act.swapExercise(cur, swappedFrom); haptics.snap(); }}>
                  <Icon name="swap" size={15} /> No lugar de {exName(swappedFrom)} · voltar ao original
                </Tap>
              )}
              {ROLE_LABEL[item.role] && <span className="t-over acc-t" style={{ display: 'block', marginBottom: '.25rem' }}>{ROLE_LABEL[item.role]}</span>}
              <h1 className="t-title" style={{ margin: 0 }}>{ex.name}</h1>
              <div className="row wrap gap-xs mt-s">
                <Chip sm tint>{ex.muscle}</Chip><Chip sm>{ex.equip}</Chip>
                {(pairNext != null || pairPrev != null) && <Chip sm tint>Bi-set com {exName(w.exercises[pairNext ?? pairPrev].ex)}</Chip>}
              </div>
              <p className="t-cap tnum" style={{ margin: '.625rem 0 0' }}>Última vez <b style={{ color: 'var(--tx)' }}>{item.last}</b> · Meta <b style={{ color: 'var(--tx)' }}>{item.target}</b></p>
              {editingNote ? (
                <div className="col gap-s mt-s">
                  <textarea className="input" rows={2} maxLength={300} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Ex.: banco na posição 4, pegada mais fechada" aria-label="Anotação do exercício" style={{ resize: 'none', padding: '.625rem .75rem', height: 'auto' }} autoFocus />
                  <div className="row gap-s"><Btn kind="tinted" size="sm" onClick={() => { act.setNote(item.ex, draft); setEditingNote(false); haptics.tap(); }}>Salvar anotação</Btn><Btn kind="ghost" size="sm" onClick={() => setEditingNote(false)}>Cancelar</Btn></div>
                </div>
              ) : (
                <Tap className="row gap-xs t-cap mt-s" style={{ color: note ? 'var(--tx)' : 'var(--acc-text)', fontWeight: note ? 500 : 600, textAlign: 'left' }} onClick={() => { setDraft(note); setEditingNote(true); }} aria-label={note ? 'Editar anotação' : 'Adicionar anotação'}>
                  <Icon name="edit" size={15} /> {note || 'Adicionar anotação (fica para o próximo treino)'}
                </Tap>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        {timer && (
          <div className="pad mt-m">
            <div className="card col center" style={{ gap: '.5rem', padding: '1.25rem 1rem' }} role="timer" aria-live="polite" aria-label={`Faltam ${timer.left} segundos`}>
              <span className="t-cap">Série {timer.setIdx + 1} · {timer.paused ? 'pausado' : 'valendo'}</span>
              <span className="num-xl tnum" style={{ fontSize: '3.5rem', lineHeight: 1, fontWeight: 700 }}>{mmss(timer.left)}</span>
              <div style={{ width: '100%' }}><Bar value={1 - timer.left / timer.total} /></div>
              <div className="row gap-s"><Btn kind="ghost" size="sm" onClick={() => setTimer(null)}>Cancelar</Btn><Btn kind="tinted" size="sm" onClick={() => { const i = timer.setIdx; setTimer(null); completeSet(i); }}>Já terminei</Btn></div>
            </div>
          </div>
        )}
        <div className="pad mt-m">
          <div className="set-head t-over"><span style={{ textAlign: 'center' }}>Sér</span><span>Anterior</span><span style={{ textAlign: 'center' }}>kg</span><span style={{ textAlign: 'center' }}>{timed ? 'Seg' : 'Reps'}</span><span /></div>
          <div className="col" style={{ gap: '.25rem' }}>
            {item.sets.map((x, j) => (
              <div key={j} className={`set-row ${j === nextSet ? 'cur' : ''} ${x.done ? 'done' : ''}`}>
                <span className="sn">{j + 1}</span>
                <span className="t-cap tnum ell">{compactLast(item.last)}</span>
                <Tap className="val-btn" onClick={() => nav.openSheet('set-edit', { exIdx: cur, setIdx: j })} aria-label={`Carga da série ${j + 1}: ${fmtKg(x.kg)} kg. Editar`}>{fmtKg(x.kg)}</Tap>
                <Tap className="val-btn" onClick={() => nav.openSheet('set-edit', { exIdx: cur, setIdx: j })} aria-label={`Repetições da série ${j + 1}: ${x.reps}. Editar`}>{x.reps}</Tap>
                <Tap className={`done-btn ${x.done ? 'on' : ''}`} onClick={() => completeSet(j)} aria-label={x.done ? `Desmarcar série ${j + 1}` : `Marcar série ${j + 1} como feita`} aria-pressed={x.done}>
                  <motion.span initial={false} animate={{ scale: x.done ? 1 : 0.6, opacity: x.done ? 1 : 0.5 }} transition={springOr(x.done ? SPRING.flick : SPRING.snappy)}><Icon name="check" size={20} stroke={2.6} /></motion.span>
                </Tap>
              </div>
            ))}
          </div>
          {plates && plates.length > 0 && (
            <p className="t-cap tnum" style={{ margin: '.75rem .5rem 0', color: 'var(--tx)' }}>
              <b>Anilhas por lado:</b> {plates.map((p) => p.toLocaleString('pt-BR')).join(' + ')} kg <span className="dim">(barra de {bar} kg)</span>
            </p>
          )}
          <p className="t-cap" style={{ margin: '.75rem .5rem 0' }}>{timed ? 'Toque em Iniciar e o app conta o tempo e marca a série sozinho. ' : 'Toque na carga ou nas repetições para ajustar. '}{pairNext != null ? 'Bi-set: depois desta série você vai direto para o próximo exercício.' : `Descanso de ${fmtRest(item.rest)} entre séries.`}</p>
        </div>
        <div style={{ height: 'calc(var(--sab) + 9.5rem)' }} />
      </div>

      <div className="footer-bar">
        {primary}
        <div className="row gap-s">
          <Btn kind="secondary" size="sm" className="grow" icon="swap" onClick={() => nav.openSheet('swap', { exIdx: cur })} style={{ minWidth: 0 }}><span className="ell">Ocupado? Trocar</span></Btn>
          <Btn kind="secondary" size="sm" icon="chat" onClick={() => nav.openSheet('coach', { context: 'exec' })} aria-label="Perguntar ao personal"><span className="hide-xs">Personal</span></Btn>
          <Btn kind="secondary" size="sm" icon="pain" onClick={() => nav.openSheet('pain', { exIdx: cur })} aria-label="Senti dor" />
        </div>
      </div>
    </div>
  );
}

// Carrossel de exercícios: acompanha o dedo 1:1, projeta o impulso e encaixa no vizinho.
function HeroCarousel() {
  const { s, act } = useStore();
  const w = s.workout;
  const n = w.exercises.length;
  const ref = useRef(null);
  const W = useWidth(ref);
  const x = useMotionValue(0);
  const anim = useRef(null);
  const g = useRef(null);
  const rm = prefersReducedMotion();

  useLayoutEffect(() => {
    if (g.current) return;
    anim.current?.stop();
    if (rm) x.set(-w.cur * W); else anim.current = animate(x, -w.cur * W, SPRING.default);
  }, [w.cur, W]);

  const go = (i) => { if (i < 0 || i >= n || i === w.cur) return; haptics.snap(); act.setCur(i); };

  const down = (e) => {
    anim.current?.stop();
    g.current = { px: e.clientX, py: e.clientY, x0: x.get(), t: velocityTracker(), dir: null, id: e.pointerId };
  };
  const move = (e) => {
    const d = g.current; if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.px, dy = e.clientY - d.py;
    if (!d.dir) {
      if (Math.hypot(dx, dy) < 8) return;
      d.dir = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (d.dir === 'x') e.currentTarget.setPointerCapture(e.pointerId);
    }
    if (d.dir !== 'x') return;
    let nx = d.x0 + dx;
    const min = -(n - 1) * W;
    if (nx > 0) nx = rubberband(nx, W);
    if (nx < min) nx = min + rubberband(nx - min, W);
    x.set(nx); d.t.add(nx);
  };
  const up = () => {
    const d = g.current; g.current = null;
    if (!d || d.dir !== 'x') { if (d && !d.dir) return; anim.current = animate(x, -w.cur * W, SPRING.default); return; }
    const v = d.t.get();
    const projected = x.get() + project(v, 0.99);
    let idx = Math.round(-projected / W);
    idx = Math.max(Math.max(0, w.cur - 1), Math.min(Math.min(n - 1, w.cur + 1), idx));
    anim.current = animate(x, -idx * W, { ...(Math.abs(v) > 600 ? SPRING.flick : SPRING.default), velocity: v });
    if (idx !== w.cur) { haptics.snap(); act.setCur(idx); }
  };

  return (
    <div className="exec-hero" ref={ref} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      role="region" aria-roledescription="carrossel" aria-label="Exercícios do treino">
      <motion.div className="exec-track" style={{ x }}>
        {w.exercises.map((e, i) => (
          <div key={i} className="exec-slide" style={{ width: W }} aria-hidden={i !== w.cur}>
            <div style={{ position: 'relative', aspectRatio: '1.25', borderRadius: 24, overflow: 'hidden' }}>
              <ExArt id={e.ex} size="fill" radius={24} live={i === w.cur} />
              <span className="chip sm" style={{ position: 'absolute', top: 10, right: 10, background: 'rgba(0,0,0,.4)', color: '#fff' }}>{i + 1} de {n}</span>
            </div>
          </div>
        ))}
      </motion.div>
      {w.cur > 0 && <Tap className="hero-nav" style={{ left: 'calc(var(--gut) + .5rem)' }} onClick={() => go(w.cur - 1)} aria-label="Exercício anterior"><Icon name="back" size={18} /></Tap>}
      {w.cur < n - 1 && <Tap className="hero-nav" style={{ right: 'calc(var(--gut) + .5rem)' }} onClick={() => go(w.cur + 1)} aria-label="Próximo exercício"><Icon name="fwd" size={18} /></Tap>}
    </div>
  );
}
