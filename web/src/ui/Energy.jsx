import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Tap } from './kit';
import Icon from './Icon';
import { springOr, SPRING } from '../lib/physics';

const fmt = (n) => n.toLocaleString('pt-BR');

// Gasto calórico médio estimado. Sempre com "~", a faixa e a explicação a um toque:
// é uma média, não uma medida.
export function EnergyCard({ energy, compact = false }) {
  const [open, setOpen] = useState(false);
  if (!energy) return null;
  return (
    <div className="card energy-card">
      <div className="row" style={{ gap: '.75rem', alignItems: 'center' }}>
        <span className="ri acc"><Icon name="flame" size={18} /></span>
        <span className="grow col" style={{ gap: 2 }}>
          <span className="t-cap">Gasto médio estimado</span>
          <span className={compact ? 'num-md tnum' : 'num-lg tnum'}>~{fmt(energy.kcal)}<small className="t-cap"> kcal</small></span>
          <span className="t-cap tnum">média · entre {fmt(energy.low)} e {fmt(energy.high)} kcal</span>
        </span>
        <Tap className="icon-btn" aria-expanded={open} aria-label="Como essa média é calculada" onClick={() => setOpen((v) => !v)}>
          <Icon name="info" size={18} />
        </Tap>
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div key="exp" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={springOr(SPRING.default)} style={{ overflow: 'hidden' }}>
            <div className="t-cap energy-exp">
              <p>É uma <b>média estimada</b>, não uma medida. Conta {energy.work_minutes} min em série e {energy.rest_minutes} min de descanso, a carga de cada série perto do seu máximo e o seu peso ({fmt(energy.body_kg)} kg).</p>
              <p>O gasto real pode variar uns 25% para mais ou para menos, como em relógios e outros apps.</p>
              <p>Esse número <b>não entra na sua meta de calorias</b>: a meta já considera os seus dias de treino.</p>
              {energy.body_kg_assumed && <p>Usei um peso de referência. Registre seu peso em Medidas para a média ficar mais perto de você.</p>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
