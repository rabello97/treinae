import { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { SPRING, springOr } from '../lib/physics';
import { haptics } from '../lib/haptics';

// Mapa muscular anatômico: frente e costas lado a lado, músculos reais.
// muscles: { grupo: 'hi' | 'mid' } (vem da API em /progress/muscles) · sets: { grupo: séries efetivas }
// O desenho (~110 KB) carrega sob demanda, só quando a aba Progresso abre.

// grupos da API → músculos do desenho
const GROUPS = {
  peito: ['chest'], ombros: ['deltoids'], biceps: ['biceps', 'forearm'], triceps: ['triceps'],
  core: ['abs', 'obliques'], pernas: ['quadriceps', 'adductors', 'calves', 'tibialis'], gluteos: ['gluteal'],
  posterior: ['hamstring'], costas: ['upper-back', 'trapezius'], lombar: ['lower-back'],
};
const SLUG_GROUP = Object.fromEntries(Object.entries(GROUPS).flatMap(([g, slugs]) => slugs.map((s) => [s, g])));
const LABEL = {
  chest: 'Peito', deltoids: 'Ombros', biceps: 'Bíceps', forearm: 'Antebraço', triceps: 'Tríceps', abs: 'Abdômen', obliques: 'Oblíquos',
  quadriceps: 'Quadríceps', adductors: 'Adutores', calves: 'Panturrilhas', tibialis: 'Tibial', gluteal: 'Glúteos', hamstring: 'Posterior de coxa',
  'upper-back': 'Costas', trapezius: 'Trapézio', 'lower-back': 'Lombar',
};
const SKIN = new Set(['head', 'hair', 'neck', 'hands', 'feet', 'ankles', 'knees']);

let cache = null;
function useAnatomy() {
  const [a, setA] = useState(cache);
  useEffect(() => { if (!cache) import('../data/anatomy.js').then((m) => { cache = m.default; setA(cache); }); }, []);
  return a;
}

function Figure({ parts, outline, view, level, sel, onPick, label, delay }) {
  return (
    <motion.figure className="anat-fig" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ ...springOr(SPRING.default), delay }}>
      <svg viewBox={view} role="img" aria-label={label}>
        <path className="anat-outline" d={outline} />
        {parts.map((p) => {
          if (SKIN.has(p.slug)) return p.d.map((d, i) => <path key={p.slug + i} className="anat-skin" d={d} />);
          const g = SLUG_GROUP[p.slug];
          const lv = level(g);
          const on = sel && sel === p.slug;
          return (
            <g key={p.slug} className={`anat-m ${lv || ''} ${on ? 'sel' : ''}`} onClick={() => onPick(p.slug)} role="button" tabIndex={-1} aria-label={LABEL[p.slug]}>
              {p.d.map((d, i) => <path key={i} d={d} />)}
            </g>
          );
        })}
      </svg>
      <figcaption className="t-cap">{label}</figcaption>
    </motion.figure>
  );
}

export default function BodyMap({ muscles = {}, sets = {}, sex }) {
  const a = useAnatomy();
  const [sel, setSel] = useState(null);
  const female = sex === 'F';
  const level = (g) => (g ? muscles[g] : null);
  const pick = (slug) => { haptics.tap(); setSel((s) => (s === slug ? null : slug)); };
  const info = useMemo(() => {
    if (!sel) return null;
    const g = SLUG_GROUP[sel];
    const n = sets[g];
    return { name: LABEL[sel], text: n ? `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ${n === 1 ? 'série efetiva' : 'séries efetivas'} na semana` : 'Não trabalhado nesta semana', lv: muscles[g] };
  }, [sel, sets, muscles]);
  const worked = Object.values(muscles).length;

  if (!a) return <div className="anat" style={{ height: 300 }} aria-busy="true" />;
  const o = female ? a.outline.female : a.outline.male;
  return (
    <div className="anat">
      <div className="anat-figs">
        <Figure parts={female ? a.femaleFront : a.maleFront} outline={o.front} view={o.viewFront} level={level} sel={sel} onPick={pick} label="Frente" delay={0} />
        <Figure parts={female ? a.femaleBack : a.maleBack} outline={o.back} view={o.viewBack} level={level} sel={sel} onPick={pick} label="Costas" delay={0.06} />
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={sel || 'none'} className="anat-info" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.16 }} aria-live="polite">
          {info ? (
            <><span className={`pal-dot ${info.lv || 'off'}`} /><span className="t-h3">{info.name}</span><span className="t-cap">{info.text}</span></>
          ) : (
            <span className="t-cap">{worked ? 'Toque num músculo para ver as séries da semana' : 'Treine esta semana para ver os músculos trabalhados'}</span>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
