import { useEffect, useRef, useState } from 'react';
import { motion, animate, useMotionValue } from 'motion/react';
import { useNav, TABS } from './nav/nav';
import Stack from './nav/Stack';
import { useStore, workoutStats, exName, QS } from './store';
import { ToastHost, DialogHost, Tap, ExArt } from './ui/kit';
import Icon from './ui/Icon';
import { SCREENS, COVERS, SHEETS } from './screens/registry';
import { SPRING, springOr, velocityTracker } from './lib/physics';
import { exById } from './data/exercises';
import { haptics } from './lib/haptics';
import { registerPWA } from './lib/pwa';

const renderScreen = (e) => {
  const C = SCREENS[e.name];
  return C ? <C {...e.params} /> : <div style={{ padding: 80 }}>Tela não encontrada: {e.name}</div>;
};

export default function App() {
  const nav = useNav();
  const { s, act, showToast } = useStore();
  const { st } = nav;

  // Service worker: avisa quando o app está pronto offline e quando há versão nova.
  // A atualização espera a pessoa tocar em "Atualizar" — nunca recarrega no meio de um treino.
  useEffect(() => {
    let update = () => {};
    registerPWA({
      onOfflineReady: () => showToast('Pronto para usar sem internet', { icon: 'check' }),
      onNeedRefresh: () => showToast('Nova versão disponível', { icon: 'refresh', duration: 600000, action: { label: 'Atualizar', run: () => update(true) } }),
    }).then((fn) => { update = fn; });
  }, []);

  const execOpen = st.covers.some((c) => c.name === 'exec');
  return (
    <div className="device">
      {st.root === 'entrada' ? (
        <Stack id="entrada" entries={st.stacks.entrada} render={renderScreen} />
      ) : (
        <>
          {/* troca de aba com crossfade curto; as abas ficam montadas e guardam rolagem e estado */}
          {TABS.map((t) => {
            const on = st.tab === t;
            return (
              <motion.div key={t} className="tab-layer" initial={false}
                animate={on ? { opacity: 1, scale: 1, visibility: 'visible' } : { opacity: 0, scale: 0.988, transitionEnd: { visibility: 'hidden' } }}
                transition={on ? { duration: 0.32, ease: [0.16, 1, 0.3, 1] } : { duration: 0.14, ease: 'easeOut' }}
                style={{ zIndex: on ? 1 : 0, pointerEvents: on ? 'auto' : 'none' }} aria-hidden={!on || undefined}>
                <Stack id={t} entries={st.stacks[t]} render={renderScreen} />
              </motion.div>
            );
          })}
          {s.workout?.minimized && !execOpen && <MiniPlayer />}
          <AssistantFab mini={!!(s.workout?.minimized && !execOpen)} />
          <TabBar />
        </>
      )}

      {st.covers.map((c) => {
        const C = COVERS[c.name];
        return C ? <C key={c.key} entryKey={c.key} {...c.params} /> : null;
      })}
      {st.sheets.map((c) => {
        const C = SHEETS[c.name];
        return C ? <C key={c.key} entryKey={c.key} {...c.params} /> : null;
      })}
      <DialogHost />
      <ToastHost />
    </div>
  );
}

const TAB_META = {
  hoje: { label: 'Hoje', icon: 'today' },
  treinos: { label: 'Treinos', icon: 'dumbbell' },
  alimentacao: { label: 'Alimentação', icon: 'food' },
  progresso: { label: 'Progresso', icon: 'chart' },
};

// A tab bar sai de cena em telas empilhadas (como hidesBottomBarWhenPushed no iOS),
// para a ação principal da tela ter espaço; volta junto com o pop.
function TabBar() {
  const nav = useNav();
  const idx = TABS.indexOf(nav.st.tab);
  const pushed = nav.st.stacks[nav.st.tab].length > 1;
  return (
    <motion.nav className="tabbar" aria-label="Navegação principal" initial={false}
      animate={{ y: pushed ? 110 : 0, opacity: pushed ? 0 : 1 }} transition={springOr(SPRING.default)}
      aria-hidden={pushed || undefined} style={{ pointerEvents: pushed ? 'none' : undefined }}>
      <div className="tabbar-in">
        <motion.div className="tab-pill" initial={false}
          animate={{ left: `calc(${idx * 25}% + ${0.3125 - idx * 0.15625}rem)`, width: `calc(25% - 0.15625rem)` }}
          transition={springOr(SPRING.snappy)} />
        {TABS.map((t) => (
          <button key={t} className={`tab ${nav.st.tab === t ? 'on' : ''}`} aria-current={nav.st.tab === t ? 'page' : undefined}
            onPointerDown={() => { if (nav.st.tab !== t) { haptics.tap(); nav.setTab(t); } }}
            onClick={() => { if (nav.st.tab === t) nav.setTab(t); }}>
            <Icon name={TAB_META[t].icon} size={22} />
            <span>{TAB_META[t].label}</span>
          </button>
        ))}
      </div>
    </motion.nav>
  );
}

// Mini player: o treino minimizado mora acima da tab bar. Toque ou arraste para cima reabre.
function MiniPlayer() {
  const nav = useNav();
  const { s, act } = useStore();
  const w = s.workout;
  const st = workoutStats(w);
  const cur = w.exercises[w.cur];
  const next = cur.sets.findIndex((x) => !x.done);
  const pushed = nav.st.stacks[nav.st.tab].length > 1;
  const y = useMotionValue(80);
  const g = useRef(null);
  useEffect(() => { animate(y, 0, springOr(SPRING.default)); }, []);
  const open = () => { act.minimize(false); nav.openCover('exec'); };
  return (
    <motion.div className="mini" style={{ y, bottom: pushed ? 'calc(var(--sab) + .75rem)' : undefined, display: pushed ? 'none' : undefined }}
      onPointerDown={(e) => { g.current = { py: e.clientY, t: velocityTracker() }; e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => { const d = g.current; if (!d) return; const dy = Math.min(0, e.clientY - d.py) * 0.5; y.set(dy); d.t.add(dy); }}
      onPointerUp={() => { const d = g.current; g.current = null; if (!d) return; const v = d.t.get(); if (y.get() < -18 || v < -300) open(); else if (Math.abs(y.get()) < 4) open(); else animate(y, 0, { ...SPRING.default, velocity: v }); }}
      role="button" aria-label="Expandir treino em andamento">
      <ExArt id={cur.ex} size={40} radius={10} />
      <div className="grow col" style={{ gap: 3 }}>
        <span className="t-h3 ell" style={{ fontSize: '.9375rem' }}>{exName(cur.ex)}</span>
        <span className="t-cap tnum">{next >= 0 ? `Série ${next + 1} de ${cur.sets.length}` : 'Exercício concluído'} · {st.done}/{st.total} séries</span>
      </div>
      <Tap className="btn btn-primary sm" style={{ height: '2.5rem', width: '2.5rem', padding: 0, borderRadius: '1.25rem' }} onClick={(e) => { e.stopPropagation(); open(); }} aria-label="Abrir execução"><Icon name="play" size={18} /></Tap>
      <div className="mini-prog"><motion.i animate={{ scaleX: st.total ? st.done / st.total : 0 }} /></div>
    </motion.div>
  );
}

// Botão flutuante do assistente (personal + nutricionista), sempre à mão nas abas.
function AssistantFab({ mini }) {
  const nav = useNav();
  const [away, setAway] = useState(false);
  useEffect(() => {
    const last = new WeakMap();
    const on = (e) => {
      const el = e.target;
      if (!(el instanceof Element) || !el.classList.contains('scroll')) return;
      const y = el.scrollTop, prev = last.get(el) ?? 0;
      last.set(el, y);
      if (y < 80 || y - prev < -6) setAway(false);
      else if (y - prev > 6) setAway(true);
    };
    document.addEventListener('scroll', on, { capture: true, passive: true });
    return () => document.removeEventListener('scroll', on, { capture: true });
  }, []);
  useEffect(() => setAway(false), [nav.st.tab]);
  const pushed = nav.st.stacks[nav.st.tab].length > 1 || away;
  const screen = nav.st.tab === 'alimentacao' ? 'alimentacao' : 'geral';
  return (
    <motion.button type="button" className={`fab ${mini ? 'over-mini' : ''}`} aria-label="Abrir assistente: personal e nutricionista"
      initial={false} animate={{ scale: pushed ? 0.6 : 1, opacity: pushed ? 0 : 1 }} transition={springOr(SPRING.default)}
      style={{ pointerEvents: pushed ? 'none' : 'auto' }} aria-hidden={pushed || undefined}
      onClick={() => { haptics.tap(); nav.openSheet('coach', { context: screen }); }}>
      <Icon name="sparkle" size={24} />
    </motion.button>
  );
}
