import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { useNav } from '../../nav/nav';
import { useStore, workoutStats, exName, LIVE } from '../../store';
import * as live from '../../api/live';
import { Cover } from '../../ui/Overlay';
import { Btn, Seg, CountUp } from '../../ui/kit';
import Icon from '../../ui/Icon';
import { haptics } from '../../lib/haptics';
import { estimateWorkout } from '../../lib/energy';
import { exById } from '../../data/exercises';
import { EnergyCard } from '../../ui/Energy';
import { SPRING, springOr, prefersReducedMotion } from '../../lib/physics';

// Confete curto e contido, disparado junto com o haptic de conquista.
function Confetti() {
  if (prefersReducedMotion()) return null;
  const parts = Array.from({ length: 34 }, (_, i) => {
    const a = (i / 34) * Math.PI * 2 + Math.random() * 0.4;
    const r = 90 + Math.random() * 120;
    return { i, x: Math.cos(a) * r, y: Math.sin(a) * r * 0.7 - 40, rot: Math.random() * 540 - 270, w: 5 + Math.random() * 5, round: i % 3 === 0, color: ['var(--acc)', 'var(--tx)', 'var(--acc-line)'][i % 3], d: Math.random() * 0.12 };
  });
  return (
    <div aria-hidden style={{ position: 'absolute', left: '50%', top: 'calc(var(--sat) + 5rem)', width: 0, height: 0, pointerEvents: 'none', zIndex: 2 }}>
      {parts.map((p) => (
        <motion.span key={p.i} style={{ position: 'absolute', width: p.w, height: p.round ? p.w : p.w * 2.2, borderRadius: p.round ? '50%' : 2, background: p.color }}
          initial={{ x: 0, y: 0, opacity: 0, rotate: 0, scale: 0.4 }}
          animate={{ x: [0, p.x, p.x * 1.08], y: [0, p.y, p.y + 260], opacity: [0, 1, 0], rotate: p.rot, scale: 1 }}
          transition={{ duration: 1.6, delay: 0.2 + p.d, times: [0, 0.3, 1], ease: [0.15, 0.8, 0.3, 1] }} />
      ))}
    </div>
  );
}

// Treino concluído. Aqui o bounce é merecido: é o momento de conquista.
export default function FinishCover({ entryKey }) {
  const nav = useNav();
  const { s, act, showToast, profile } = useStore();
  const w = s.workout;
  const plan = s.plan.find((p) => p.id === (w?.planId || 'A'));
  const st = w ? workoutStats(w) : { done: 19, total: 19, vol: 5991 };
  const secs = w ? Math.max(60, Math.floor((Date.now() - w.startedAt) / 1000)) : 2892;
  const [feel, setFeel] = useState('ok');
  // modo real: o servidor fecha a sessão e devolve recordes, sequência e nível (mesma regra para todos os aparelhos)
  const [summary, setSummary] = useState(null);
  const sent = useRef(false);
  useEffect(() => {
    if (!LIVE || !w?.sessionId || sent.current) return;
    sent.current = true;
    live.finishSession(w.sessionId).then(setSummary).catch(() => {});
  }, []);

  // recordes: no modo real vêm do servidor; offline (ou demo) uma estimativa local
  const localRecords = (w?.exercises || plan.exercises).map((e) => {
    const lastKg = parseFloat(String(e.last).replace(',', '.')) || 0;
    const best = Math.max(0, ...e.sets.filter((x) => !w || x.done).map((x) => x.kg || 0));
    return best > lastKg && lastKg > 0 ? { ex: e.ex, best, diff: +(best - lastKg).toFixed(1) } : null;
  }).filter(Boolean);
  // gasto médio estimado: do servidor quando houver; senão a mesma conta feita no aparelho
  const [localEnergy] = useState(() => (w ? estimateWorkout(w, profile, exById) : { kcal: 180, low: 135, high: 225, work_minutes: 10, rest_minutes: 39, body_kg: 78.4, body_kg_assumed: false }));
  const energy = summary?.energy ?? localEnergy;
  const records = summary ? summary.records.map((r) => ({ ex: r.exercise_id, best: r.kg, diff: r.delta_kg ?? 0 })) : localRecords;

  useEffect(() => { const t = setTimeout(() => (records.length ? haptics.record() : haptics.success()), 350); return () => clearTimeout(t); }, [summary]);

  const save = (close) => {
    const sid = w?.sessionId;
    if (LIVE && sid) { if (feel !== 'ok' || summary) live.setFeel(sid, feel); act.loadProfile(profile.id); }
    act.endWorkout();
    close(0, () => { nav.popToRoot('hoje'); });
    const streak = summary?.streak_days ?? profile.streak + 1;
    if (summary?.level_up) showToast(`Você subiu de nível! Agora é ${summary.level_up.to === 'avancado' ? 'Avançado' : 'Intermediário'}`, { icon: 'star' });
    else showToast(`Treino salvo · sequência de ${streak} ${streak === 1 ? 'dia' : 'dias'}`, { icon: 'flame' });
  };

  return (
    <Cover entryKey={entryKey} dismissible={false}>
      {({ close }) => (
        <div className="screen">
          <div className="glow-bg" />
          <div className="scroll">
            <Confetti />
            <div style={{ height: 'calc(var(--sat-in) + 2rem)' }} />
            <motion.div className="finish-check" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={springOr({ type: 'spring', bounce: 0.45, duration: 0.6, delay: 0.15 })}>
              <Icon name="check" size={46} stroke={3} />
            </motion.div>
            <motion.div className="pad center col mt-l" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ ...springOr(SPRING.default), delay: 0.3 }}>
              <span className="t-over acc-t">Treino {plan.id} · {plan.name}</span>
              <h1 className="t-hero" style={{ margin: '.5rem 0 0' }}>Treino concluído!</h1>
            </motion.div>

            <div className="section stat-grid" style={{ marginTop: '1.5rem' }}>
              <Stat label="Volume total" value={<><CountUp value={st.vol} /><small className="t-cap"> kg</small></>} />
              <Stat label="Tempo" value={`${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`} />
              <Stat label="Séries feitas" value={<>{st.done}<small className="t-cap">/{st.total}</small></>} />
              <Stat label="Recordes" value={<span className="acc-t">{records.length}</span>} />
            </div>
            <div className="section"><EnergyCard energy={energy} /></div>

            {records.length > 0 && (
              <div className="section">
                <div className="section-h"><span className="t-h2">Novos recordes</span></div>
                <div className="list">
                  {records.map((r, i) => (
                    <motion.div key={r.ex} className="list-row" initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ ...springOr(SPRING.default), delay: 0.45 + i * 0.07 }}>
                      <span className="ri acc"><Icon name="trophy" size={17} /></span>
                      <span className="grow col" style={{ gap: 2 }}><span className="t-h3">{exName(r.ex)}</span><span className="t-cap tnum">{r.best.toLocaleString('pt-BR')} kg</span></span>
                      <span className="acc-t t-num tnum" style={{ fontWeight: 700 }}>+{r.diff.toLocaleString('pt-BR')} kg</span>
                    </motion.div>
                  ))}
                </div>
              </div>
            )}

            {summary?.next_targets?.some((t) => t.reason === 'proxima_variacao' || t.reason === 'variacao_anterior') && (
              <div className="section">
                <div className="section-h"><span className="t-h2">No próximo treino</span></div>
                <div className="list">
                  {summary.next_targets.filter((t) => t.to_exercise_id).map((t) => (
                    <div key={t.exercise_id} className="list-row">
                      <span className="ri acc"><Icon name={t.reason === 'proxima_variacao' ? 'up' : 'down'} size={16} /></span>
                      <span className="grow col" style={{ gap: 2 }}><span className="t-h3">{t.to_name}</span><span className="t-cap">{t.reason === 'proxima_variacao' ? `Você dominou ${t.name.toLowerCase()}. Subiu de nível.` : `Voltamos um passo para firmar a base.`}</span></span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="section">
              <div className="section-h"><span className="t-h2">Como foi?</span><span className="t-cap">ajuda o personal a calibrar</span></div>
              <Seg options={[{ value: 'facil', label: 'Fácil' }, { value: 'ok', label: 'No ponto' }, { value: 'pesado', label: 'Pesado' }]} value={feel} onChange={setFeel} label="Como foi o treino" />
              <p className="t-cap" style={{ margin: '.625rem .25rem 0' }}>
                {feel === 'facil' ? 'Anotado. Na próxima eu subo 2,5 kg nos exercícios principais.' : feel === 'pesado' ? 'Valeu por avisar. Mantenho as cargas e tiro uma série do último exercício.' : 'Perfeito, esse é o ponto. Mantenho as cargas e busco +1 repetição.'}
              </p>
            </div>
            <div className="footer-space" />
          </div>
          <div className="footer-bar"><Btn full onClick={() => save(close)}>Salvar treino</Btn></div>
        </div>
      )}
    </Cover>
  );
}

const Stat = ({ label, value }) => (
  <div className="stat"><span className="num-lg tnum">{value}</span><span className="t-cap">{label}</span></div>
);
