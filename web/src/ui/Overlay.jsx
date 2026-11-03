import { useEffect, useLayoutEffect, useRef } from 'react';
import { motion, useMotionValue, useTransform, animate } from 'motion/react';
import { useNav } from '../nav/nav';
import { project, rubberband, nearest, velocityTracker, SPRING, prefersReducedMotion } from '../lib/physics';
import { haptics } from '../lib/haptics';
import Icon from './Icon';
import { Tap } from './kit';

// ---------------------------------------------------------------------------
// Sheet arrastável com snap points, projeção de momentum e rubber-band.
// snaps = frações da altura visíveis (ex.: [0.5, 0.92]). O gesto nasce no
// cabeçalho/alça; o corpo rola normalmente.
// ---------------------------------------------------------------------------
export function Sheet({ entryKey, snaps = [0.92], initial = 0, title, sub, headRight, children, onClosed, footer, closeLabel = 'Fechar', scrim = true, onSnap }) {
  const nav = useNav();
  const box = useRef(null);
  const H = useRef(800);
  const y = useMotionValue(10000);
  const anim = useRef(null);
  const rm = prefersReducedMotion();
  const snapY = () => snaps.map((f) => H.current * (1 - f));
  const scrimOpacity = useTransform(y, (v) => {
    const top = H.current * (1 - Math.max(...snaps));
    return Math.max(0, Math.min(1, 1 - (v - top) / (H.current - top)));
  });
  const run = (to, opts) => { anim.current?.stop(); anim.current = animate(y, to, opts); return anim.current; };
  const current = useRef(initial);

  useLayoutEffect(() => {
    H.current = box.current.parentElement.offsetHeight;
    y.set(H.current);
    run(snapY()[initial], rm ? { duration: 0.2 } : SPRING.default);
  }, []);

  const close = (velocity = 0) => {
    run(H.current, rm ? { duration: 0.18 } : { ...SPRING.default, velocity }).then(() => { nav._removeSheet(entryKey); onClosed?.(); });
  };
  useEffect(() => nav.register('sheet:' + entryKey, { close: () => close(0) }), [entryKey]);

  const g = useRef(null);
  const down = (e) => {
    anim.current?.stop(); // interrompe de onde estiver
    g.current = { py: e.clientY, y0: y.get(), t: velocityTracker(), id: e.pointerId, active: false };
  };
  const move = (e) => {
    const s = g.current; if (!s || s.id !== e.pointerId) return;
    const dy = e.clientY - s.py;
    if (!s.active && Math.abs(dy) < 8) return;
    if (!s.active) e.currentTarget.setPointerCapture(e.pointerId); // só captura depois de virar arrasto (toques em botões continuam funcionando)
    s.active = true;
    const top = Math.min(...snapY());
    let ny = s.y0 + dy;
    if (ny < top) ny = top + rubberband(ny - top, H.current); // acima do limite: resiste
    y.set(ny); s.t.add(ny);
  };
  const up = () => {
    const s = g.current; g.current = null; if (!s) return;
    if (!s.active) { run(snapY()[current.current], SPRING.default); return; }
    const v = s.t.get();
    const target = nearest(y.get() + project(v, 0.99), [...snapY(), H.current]);
    if (target === H.current) { close(v); return; }
    const idx = snapY().indexOf(target);
    if (idx !== current.current) { haptics.snap(); onSnap?.(idx); }
    current.current = idx;
    run(target, { ...(Math.abs(v) > 500 ? SPRING.sheet : SPRING.default), velocity: v });
  };

  const grabProps = { onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up };
  return (
    <div className="overlay-layer" ref={box} role="dialog" aria-modal="true" aria-label={title}>
      {scrim && <motion.div className="scrim" style={{ opacity: scrimOpacity }} onClick={() => close(0)} />}
      <motion.div className="sheet" style={{ y }}>
        <div {...grabProps} style={{ touchAction: 'none' }}>
          <div className="sheet-grab"><i /></div>
          {(title || headRight) && (
            <div className="sheet-head">
              <div className="grow col" style={{ gap: 2 }}>
                {title && <div className="t-h2">{title}</div>}
                {sub && <div className="t-cap">{sub}</div>}
              </div>
              {headRight}
              <Tap className="close-btn" onClick={() => close(0)} aria-label={closeLabel}><Icon name="x" size={16} stroke={2.4} /></Tap>
            </div>
          )}
        </div>
        <div className="sheet-body" style={{ maxHeight: `calc(${Math.max(...snaps) * 100}% - 4.5rem)` }}>{children}</div>
        {footer && <div style={{ padding: '0.75rem var(--gut) calc(var(--sab) + .75rem)' }}>{footer}</div>}
        <div style={{ height: '40vh', flex: 'none' }} aria-hidden />{/* área extra para o rubber-band não revelar o fundo */}
      </motion.div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Cover: tela cheia que sobe de baixo e volta para baixo (mesmo caminho).
// dismissible → arrastar para baixo pela alça fecha, herdando a velocidade.
// ---------------------------------------------------------------------------
export function Cover({ entryKey, children, dismissible = true, onClosed, extraHandles }) {
  const nav = useNav();
  const box = useRef(null);
  const y = useMotionValue(2000);
  const anim = useRef(null);
  const H = useRef(800);
  const rm = prefersReducedMotion();
  const scrim = useTransform(y, (v) => 0.5 * (1 - Math.min(1, Math.max(0, v / H.current))));
  const run = (to, opts) => { anim.current?.stop(); anim.current = animate(y, to, opts); return anim.current; };

  useLayoutEffect(() => {
    H.current = box.current.offsetHeight;
    y.set(rm ? 0 : H.current);
    if (!rm) run(0, SPRING.default);
  }, []);

  const close = (velocity = 0, after) => run(H.current, rm ? { duration: 0.18 } : { ...SPRING.default, velocity }).then(() => {
    nav._removeCover(entryKey); after?.(); onClosed?.();
  });
  useEffect(() => nav.register('cover:' + entryKey, { close: () => close(0), ...(extraHandles?.(close) || {}) }), [entryKey]);

  const g = useRef(null);
  const down = (e) => {
    if (!dismissible) return;
    anim.current?.stop();
    g.current = { py: e.clientY, y0: y.get(), t: velocityTracker(), active: false, id: e.pointerId };
  };
  const move = (e) => {
    const s = g.current; if (!s) return;
    const dy = e.clientY - s.py;
    if (!s.active && Math.abs(dy) < 8) return;
    if (!s.active) e.currentTarget.setPointerCapture(s.id);
    s.active = true;
    let ny = s.y0 + dy;
    if (ny < 0) ny = rubberband(ny, H.current);
    y.set(ny); s.t.add(ny);
  };
  const up = () => {
    const s = g.current; g.current = null; if (!s || !s.active) { if (s) run(0, SPRING.default); return; }
    const v = s.t.get();
    const commit = Math.abs(v) > 300 ? v > 0 : y.get() + project(v) > H.current * 0.4;
    if (commit) close(v); else run(0, { ...SPRING.default, velocity: v });
  };

  return (
    <div className="overlay-layer" ref={box}>
      <motion.div className="scrim" style={{ opacity: scrim, background: '#000' }} />
      <motion.div className="cover" style={{ y }}>
        {typeof children === 'function' ? children({ close, grab: { onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up, style: { touchAction: 'none' } } }) : children}
      </motion.div>
    </div>
  );
}
