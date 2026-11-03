// Medidas corporais: campos, formatação e resumo (o mesmo cálculo do servidor, para o modo demonstração).
export const MEASURE_FIELDS = [
  { k: 'weight_kg', l: 'Peso', u: 'kg', step: 0.1, group: 'corpo' },
  { k: 'body_fat_pct', l: 'Gordura corporal', u: '%', step: 0.1, group: 'corpo' },
  { k: 'neck_cm', l: 'Pescoço', u: 'cm', step: 0.5, group: 'circ' },
  { k: 'chest_cm', l: 'Peito', u: 'cm', step: 0.5, group: 'circ' },
  { k: 'waist_cm', l: 'Cintura', u: 'cm', step: 0.5, group: 'circ', hint: 'na altura do umbigo' },
  { k: 'hip_cm', l: 'Quadril', u: 'cm', step: 0.5, group: 'circ', hint: 'na parte mais larga' },
  { k: 'arm_cm', l: 'Braço', u: 'cm', step: 0.5, group: 'circ', hint: 'contraído, no meio do bíceps' },
  { k: 'thigh_cm', l: 'Coxa', u: 'cm', step: 0.5, group: 'circ', hint: 'no meio da coxa' },
  { k: 'calf_cm', l: 'Panturrilha', u: 'cm', step: 0.5, group: 'circ', hint: 'na parte mais grossa' },
];
export const fieldOf = (k) => MEASURE_FIELDS.find((f) => f.k === k);
export const fmtNum = (v, d = 1) => (v == null ? '—' : v.toLocaleString('pt-BR', { maximumFractionDigits: d }));
export const fmtDelta = (v) => (v == null ? null : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}`);
const MON = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const fmtDate = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${d} ${MON[m - 1]}${y !== new Date().getFullYear() ? ` ${y}` : ''}`; };

export function summarize(items, heightCm) {
  const asc = [...items].sort((a, b) => a.date.localeCompare(b.date));
  const latest = {};
  for (const { k } of MEASURE_FIELDS) {
    const w = asc.filter((r) => r[k] != null);
    if (!w.length) continue;
    latest[k] = { value: w.at(-1)[k], date: w.at(-1).date, delta: w.length > 1 ? +(w.at(-1)[k] - w[0][k]).toFixed(1) : null, first_date: w[0].date };
  }
  const h = heightCm ? heightCm / 100 : null;
  return {
    latest, count: items.length,
    bmi: latest.weight_kg && h ? +(latest.weight_kg.value / (h * h)).toFixed(1) : null,
    waist_hip_ratio: latest.waist_cm && latest.hip_cm ? +(latest.waist_cm.value / latest.hip_cm.value).toFixed(2) : null,
  };
}

export const series = (items, k) => [...items].filter((r) => r[k] != null).sort((a, b) => a.date.localeCompare(b.date)).map((r) => ({ date: r.date, v: r[k] }));
