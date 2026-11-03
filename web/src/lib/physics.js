// Física de gestos — valores e fórmulas do "Designing Fluid Interfaces" (WWDC 2018).

// Projeção de momentum: para onde o elemento iria se continuasse desacelerando.
// decelerationRate 0.998 = sensação de scroll normal; 0.99 = mais seco.
export function project(velocity /* px/s */, decelerationRate = 0.998) {
  return ((velocity / 1000) * decelerationRate) / (1 - decelerationRate);
}

// Rubber-band: quanto mais passa do limite, menos o elemento acompanha.
export function rubberband(overshoot, dimension, constant = 0.55) {
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}

export const nearest = (value, points) =>
  points.reduce((best, p) => (Math.abs(p - value) < Math.abs(best - value) ? p : best), points[0]);

// Rastreador de velocidade: guarda as últimas amostras do ponteiro (não só o ponto atual).
export function velocityTracker() {
  let samples = [];
  return {
    reset() { samples = []; },
    add(v, t = performance.now()) {
      samples.push({ v, t });
      while (samples.length > 1 && t - samples[0].t > 100) samples.shift();
    },
    get() {
      if (samples.length < 2) return 0;
      const a = samples[0], b = samples[samples.length - 1];
      const dt = (b.t - a.t) / 1000;
      return dt > 0 ? (b.v - a.v) / dt : 0;
    },
  };
}

// Springs da casa. Padrão sem overshoot; bounce só quando o gesto trouxe impulso.
export const SPRING = {
  default: { type: 'spring', bounce: 0, duration: 0.4 },     // damping 1.0, response 0.4
  snappy:  { type: 'spring', bounce: 0, duration: 0.3 },
  sheet:   { type: 'spring', bounce: 0.15, duration: 0.35 }, // ~damping 0.8 após flick
  flick:   { type: 'spring', bounce: 0.2, duration: 0.4 },
};

export const prefersReducedMotion = () =>
  document.documentElement.dataset.reduceMotion === 'true' ||
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// Com movimento reduzido: troca deslocamento por um fade curto.
export const springOr = (spring) =>
  prefersReducedMotion() ? { type: 'tween', duration: 0.18, ease: 'easeOut' } : spring;
