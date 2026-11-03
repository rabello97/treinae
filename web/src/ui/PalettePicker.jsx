import { motion } from 'motion/react';
import { PALETTES } from '../lib/palettes';
import { Tap } from './kit';
import Icon from './Icon';
import { haptics } from '../lib/haptics';
import { SPRING, springOr } from '../lib/physics';

// Grade de paletas. A escolha é aplicada ao vivo no app inteiro (prévia real, não miniatura).
export default function PalettePicker({ value, onChange, taken = [] }) {
  return (
    <div className="pal-grid" role="radiogroup" aria-label="Paleta de cores">
      {PALETTES.map((p) => {
        const on = p.id === value;
        const usedBy = taken.find((t) => t.palette === p.id);
        return (
          <Tap key={p.id} className={`pal ${on ? 'on' : ''}`} style={{ '--pc': p.accent, '--pi': p.ink }}
            role="radio" aria-checked={on} aria-label={`${p.name}${usedBy ? `, usada por ${usedBy.name}` : ''}`}
            onClick={() => { if (!on) { haptics.tap(); onChange(p.id); } }}>
            <span className="sw">
              <motion.span initial={false} animate={{ scale: on ? 1 : 0, opacity: on ? 1 : 0 }} transition={springOr(SPRING.flick)}><Icon name="check" size={20} stroke={2.8} /></motion.span>
            </span>
            <span>{p.name}</span>
            {usedBy && !on && <span className="t-cap" style={{ fontSize: '.625rem', marginTop: -4 }}>{usedBy.name}</span>}
          </Tap>
        );
      })}
    </div>
  );
}
