import { useEffect, useLayoutEffect, useRef } from 'react';
import { motion, useMotionValue, useTransform, animate } from 'motion/react';
import { useNav, useWidth, ScreenCtx } from './nav';
import { project, rubberband, velocityTracker, SPRING, prefersReducedMotion } from '../lib/physics';
import { haptics } from '../lib/haptics';

// Pilha com push/pop e swipe-back pela borda esquerda.
// Toda animação parte do valor atual de `x` — dá para agarrar um pop no meio e desfazer.
export default function Stack({ id, entries, render, hidden }) {
  const ref = useRef(null);
  const W = useWidth(ref);
  const nav = useNav();
  const x = useMotionValue(0);
  const prevKeys = useRef(entries.map((e) => e.key));
  const anim = useRef(null);
  const popToken = useRef(null);
  const rm = prefersReducedMotion();

  const underX = useTransform(x, (v) => (v - W) * 0.3);
  const dim = useTransform(x, (v) => 0.38 * (1 - Math.min(1, Math.max(0, v / W))));
  const topOpacity = useTransform(x, (v) => 1 - Math.min(1, Math.max(0, v / W)));

  const run = (to, opts) => { anim.current?.stop(); anim.current = animate(x, to, opts); return anim.current; };

  useLayoutEffect(() => {
    const keys = entries.map((e) => e.key);
    const before = prevKeys.current;
    const topNew = keys.at(-1), topOld = before.at(-1);
    if (topNew !== topOld) {
      if (!before.includes(topNew) && before.length) {
        // push: entra da direita (com movimento reduzido: aparece com fade)
        x.set(ref.current?.offsetWidth || W);
        run(0, rm ? { duration: 0.2, ease: 'easeOut' } : SPRING.default);
      } else {
        // pop concluído (ou volta para a raiz): nova tela do topo já no lugar
        anim.current?.stop(); x.set(0);
      }
    }
    prevKeys.current = keys;
  }, [entries]);

  // Saída da tela no "voltar": curva com duração fixa (sem cauda de mola), velocidade do dedo
  // aproveitada para encurtar o tempo, e a tela é removida assim que sai de vista. Antes a remoção
  // esperava a mola "assentar", o que no iPhone deixava a tela parada/preta por alguns segundos.
  const popAnimated = (velocity = 0) => {
    const token = {}; popToken.current = token;
    const w = ref.current?.offsetWidth || W;
    const remaining = Math.max(0, w - x.get());
    const v = Math.max(0, velocity);
    const duration = rm ? 0.15 : Math.min(0.24, Math.max(0.1, v > 300 ? remaining / v : (remaining / w) * 0.24));
    let done = false;
    const finish = () => {
      if (done) return;
      done = true; unsub(); clearTimeout(safety);
      if (popToken.current !== token) return; // agarrou a tela de volta no meio: não remove
      popToken.current = null;
      nav._removeTop(id);
    };
    const unsub = x.on('change', (val) => { if (val >= w - 0.5) finish(); });
    const safety = setTimeout(finish, duration * 1000 + 60); // garante a remoção mesmo se o quadro final não vier
    run(w, rm ? { duration, ease: 'easeIn' } : { type: 'tween', duration, ease: [0.25, 0.8, 0.25, 1] }).then(finish);
  };

  useEffect(() => nav.register('stack:' + id, { pop: () => popAnimated(0) }), [id]);

  // --- swipe-back pela borda ---
  const g = useRef(null);
  const onDown = (e) => {
    if (entries.length < 2) return;
    popToken.current = null; // agarrou no meio de um pop: cancela a remoção
    anim.current?.stop();
    g.current = { px: e.clientX, x0: x.get(), t: velocityTracker(), id: e.pointerId, active: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e) => {
    const s = g.current; if (!s || s.id !== e.pointerId) return;
    let nx = s.x0 + (e.clientX - s.px);
    if (!s.active && Math.abs(e.clientX - s.px) < 6) return; // histerese pequena
    s.active = true;
    if (nx < 0) nx = rubberband(nx, W); // resiste à esquerda em vez de travar
    x.set(nx); s.t.add(nx);
  };
  const onUp = (e) => {
    const s = g.current; g.current = null; if (!s) return;
    if (!s.active) { x.set(s.x0); if (s.x0 > 0) popAnimated(0); return; }
    const v = s.t.get();
    const projected = x.get() + project(v);
    // decide pelo SINAL da velocidade quando houve impulso; senão pela posição projetada
    const commit = Math.abs(v) > 220 ? v > 0 : projected > W / 2;
    if (commit) { haptics.tap(); popAnimated(v); }
    else run(0, { ...SPRING.default, velocity: v });
  };

  // --- arrastar para voltar de qualquer ponto da tela (não só da borda) ---
  // Só vira gesto de voltar quando o movimento é claramente para a direita; se for vertical,
  // a rolagem segue normal. Ignora carrosséis, listas que rolam de lado, campos e controles.
  const NO_SWIPE = 'input, textarea, select, [data-no-swipe], .seg, .grip, .reorder-row, .stepper, .pager';
  const scrollsSideways = (el, root) => {
    for (let e = el; e && e !== root; e = e.parentElement) {
      if (e.scrollWidth > e.clientWidth + 1) { const o = getComputedStyle(e).overflowX; if (o === 'auto' || o === 'scroll') return true; }
    }
    return false;
  };
  const suppressClick = useRef(false);
  const fsDown = (e) => {
    if (entries.length < 2 || g.current || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (e.target.closest('.edge-swipe, ' + NO_SWIPE) || scrollsSideways(e.target, e.currentTarget)) return;
    g.current = { px: e.clientX, py: e.clientY, x0: x.get(), t: velocityTracker(), id: e.pointerId, active: false, pending: true, fs: true };
  };
  const fsMove = (e) => {
    const s = g.current; if (!s || !s.fs || s.id !== e.pointerId) return;
    if (!s.pending) return onMove(e);
    const dx = e.clientX - s.px, dy = e.clientY - s.py;
    if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { g.current = null; return; } // é rolagem
    if (dx > 12 && dx > Math.abs(dy) * 1.3) {
      s.pending = false; s.active = true; s.px = e.clientX; s.x0 = x.get();
      popToken.current = null; anim.current?.stop();
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
      suppressClick.current = true;
    } else if (dx < -12) { g.current = null; }
  };
  const fsUp = (e) => {
    const s = g.current;
    if (!s || !s.fs || s.id !== e.pointerId) return;
    if (s.pending) { g.current = null; return; }
    onUp(e);
    setTimeout(() => { suppressClick.current = false; }, 0);
  };
  const fsClick = (e) => { if (suppressClick.current) { e.stopPropagation(); e.preventDefault(); suppressClick.current = false; } };

  const n = entries.length;
  return (
    <div className="stack" ref={ref} style={hidden ? { visibility: 'hidden' } : undefined} aria-hidden={hidden || undefined}>
      {entries.map((e, i) => {
        const isTop = i === n - 1, isUnder = i === n - 2;
        const style = isTop && i > 0
          ? (rm ? { opacity: topOpacity } : { x })
          : isUnder && !rm ? { x: underX } : undefined;
        return (
          <motion.div
            key={e.key}
            className={`stack-screen${i < n - 2 ? ' is-hidden' : ''}${isTop && i > 0 && !rm ? ' has-shadow' : ''}`}
            style={{ ...style, zIndex: i }}
            aria-hidden={!isTop || undefined}
            inert={!isTop ? '' : undefined}
            {...(isTop && i > 0 ? { onPointerDownCapture: fsDown, onPointerMoveCapture: fsMove, onPointerUpCapture: fsUp, onPointerCancelCapture: fsUp, onClickCapture: fsClick } : {})}
          >
            <ScreenCtx.Provider value={{ canBack: i > 0, stackId: id, isTop, params: e.params }}>
              {render(e, isTop)}
            </ScreenCtx.Provider>
            {isUnder && !rm && <motion.div className="stack-dim" style={{ opacity: dim }} />}
            {isTop && i > 0 && (
              <div className="edge-swipe" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} />
            )}
          </motion.div>
        );
      })}
    </div>
  );
}
