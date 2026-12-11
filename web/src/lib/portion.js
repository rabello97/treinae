// "1,5 × 1 unidade (50 g)" → "1½ unidade (75 g)": quantidade em fração de cozinha e o total em gramas.
const frac = (q) => {
  const whole = Math.floor(q + 1e-6), f = q - whole;
  const s = f > 0.7 ? '¾' : f > 0.4 ? '½' : f > 0.15 ? '¼' : '';
  return whole === 0 && s ? s : `${whole}${s}`;
};
const plural = (w, q) => (q > 1 ? w.replace(/^(unidade|fatia|colher|concha|xícara|copo|pote|média|pedaço)\b/, (x) => ({ unidade: 'unidades', fatia: 'fatias', colher: 'colheres', concha: 'conchas', 'xícara': 'xícaras', copo: 'copos', pote: 'potes', 'média': 'médias', 'pedaço': 'pedaços' })[x]) : w);
export function fmtPortion(qty, portion = '') {
  const g = portion.match(/^(\d+(?:[.,]\d+)?)\s*(g|ml)$/i); // "100 g" × 1,2 → "120 g"
  if (g) return `${Math.round(parseFloat(g[1].replace(',', '.')) * qty)} ${g[2]}`;
  if (qty === 1) return portion;
  const m = portion.match(/^1\s+(.*?)\s*\((\d+(?:[.,]\d+)?)\s*(g|ml)\)\s*$/i);
  if (!m) return `${qty.toLocaleString('pt-BR')} × ${portion}`;
  const total = Math.round(parseFloat(m[2].replace(',', '.')) * qty);
  return `${frac(qty)} ${plural(m[1], qty)} (${total} ${m[3]})`;
}
