// Montador de cardápio determinístico: escolhe alimentos que a pessoa come (respeitando restrições,
// orçamento e o que ela não come) e ajusta as porções para bater a meta de calorias e proteína.
// Sem IA: a conta é toda aqui. A IA pode no futuro sugerir trocas, sempre validadas por estas regras.
import { DIET_FOODS, type DietFood, type DietRole } from '../seed/data/diet.js';

export type Nutrients = { id: string; name: string; kcal100: number; protein100: number; carbs100: number; fat100: number };
export type Prefs = {
  meals_per_day: number; // 3 a 6
  restrictions: string[]; // vegetariano | vegano | sem_lactose | sem_gluten
  likes: string[]; // ids de DIET_FOODS
  dislikes: string[];
  budget: 'economico' | 'moderado' | 'livre';
  routine: 'cozinho' | 'marmita' | 'pratico';
};
export type Goal = { kcal: number; proteinG: number; carbsG: number; fatG: number };

export const MEAL_LABEL: Record<string, string> = {
  cafe: 'Café da manhã', lanche_manha: 'Lanche da manhã', almoco: 'Almoço', lanche: 'Lanche da tarde', jantar: 'Jantar', ceia: 'Ceia',
};
// refeição do cardápio → refeição do diário (o diário tem 4)
export const DIARY_MEAL: Record<string, string> = { cafe: 'cafe', lanche_manha: 'lanche', almoco: 'almoco', lanche: 'lanche', jantar: 'jantar', ceia: 'jantar' };

const SPLITS: Record<number, [string, number][]> = {
  3: [['cafe', 0.3], ['almoco', 0.4], ['jantar', 0.3]],
  4: [['cafe', 0.25], ['almoco', 0.35], ['lanche', 0.15], ['jantar', 0.25]],
  5: [['cafe', 0.2], ['lanche_manha', 0.1], ['almoco', 0.3], ['lanche', 0.15], ['jantar', 0.25]],
  6: [['cafe', 0.2], ['lanche_manha', 0.1], ['almoco', 0.3], ['lanche', 0.15], ['jantar', 0.2], ['ceia', 0.05]],
};
// papéis de cada refeição; o primeiro papel de proteína e o de carboidrato são os ajustáveis
const STRUCTURE: Record<string, DietRole[]> = {
  cafe: ['carbo_cafe', 'proteina_cafe', 'fruta', 'bebida'],
  lanche_manha: ['fruta', 'laticinio'],
  almoco: ['carbo', 'leguminosa', 'proteina', 'vegetal', 'vegetal', 'gordura'],
  lanche: ['carbo_cafe', 'proteina_cafe', 'fruta'],
  jantar: ['carbo', 'leguminosa', 'proteina', 'vegetal', 'vegetal', 'gordura'],
  ceia: ['laticinio'],
};
const ADJUST_PROTEIN = new Set<DietRole>(['proteina', 'proteina_cafe']);
const ADJUST_CARB = new Set<DietRole>(['carbo', 'carbo_cafe']);

// restrição é sempre respeitada; orçamento não barra o que a pessoa disse que come
export function allowed(f: DietFood, p: Pick<Prefs, 'restrictions' | 'budget'> & { likes?: string[] }) {
  const r = new Set(p.restrictions);
  if (r.has('vegano') && !f.vegan) return false;
  if (r.has('vegetariano') && !f.veg) return false;
  if (r.has('sem_lactose') && f.lactose) return false;
  if (r.has('sem_gluten') && f.gluten) return false;
  if (p.likes?.includes(f.id)) return true;
  if (p.budget === 'economico' && f.cost > 1) return false;
  if (p.budget === 'moderado' && f.cost > 2) return false;
  return true;
}

// candidatos de um papel em ordem de preferência: o que a pessoa marcou → prático (se for o caso) → mais barato
export function candidates(role: DietRole, p: Prefs) {
  const like = new Map(p.likes.map((id, i) => [id, i]));
  const list = DIET_FOODS.filter((f) => f.role === role && allowed(f, p) && !p.dislikes.includes(f.id));
  return list.sort((a, b) =>
    (like.has(a.id) ? like.get(a.id)! : 999) - (like.has(b.id) ? like.get(b.id)! : 999)
    || (p.routine === 'pratico' ? Number(!!b.ready) - Number(!!a.ready) : 0)
    || a.cost - b.cost);
}

const round = (g: number, f: DietFood) => Math.min(f.max, Math.max(f.min, Math.round(g / f.step) * f.step));

export type PlanItem = { meal: string; role: DietRole; food_id: string; grams: number; kcal: number; protein_g: number; carbs_g: number; fat_g: number };

export function itemFor(meal: string, role: DietRole, f: DietFood, grams: number, n: Nutrients): PlanItem {
  const k = grams / 100;
  return { meal, role, food_id: f.id, grams, kcal: Math.round(n.kcal100 * k), protein_g: +(n.protein100 * k).toFixed(1), carbs_g: +(n.carbs100 * k).toFixed(1), fat_g: +(n.fat100 * k).toFixed(1) };
}

const sum = (items: PlanItem[], key: 'kcal' | 'protein_g' | 'carbs_g' | 'fat_g') => items.reduce((a, i) => a + i[key], 0);

export function generateMealPlan(goal: Goal, prefs: Prefs, nutrients: Map<string, Nutrients>, seed = 0) {
  const split = SPLITS[Math.min(6, Math.max(3, prefs.meals_per_day))];
  const used: Record<string, number> = {}; // quantas vezes cada papel já apareceu (variedade entre refeições)
  const meals: { key: string; label: string; target_kcal: number; items: PlanItem[] }[] = [];

  for (const [key, share] of split) {
    const targetK = goal.kcal * share, targetP = goal.proteinG * share;
    const picks: { role: DietRole; f: DietFood }[] = [];
    const taken = new Set<string>();
    for (const role of STRUCTURE[key]) {
      let pool = candidates(role, prefs).filter((f) => nutrients.has(f.id) && !taken.has(f.id));
      // sem lactose e sem bebida vegetal no orçamento: o lanche usa proteína
      if (!pool.length && role === 'laticinio') pool = candidates('proteina_cafe', prefs).filter((f) => nutrients.has(f.id) && !taken.has(f.id));
      if (!pool.length) continue;
      const liked = pool.filter((f) => prefs.likes.includes(f.id)).length;
      const n = used[role] ?? 0;
      used[role] = n + 1;
      const f = pool[(n + seed) % Math.max(1, Math.min(pool.length, liked || pool.length))];
      taken.add(f.id);
      picks.push({ role: pool[0].role === role ? role : f.role, f });
    }

    // 1) itens de porção fixa (1 unidade)
    const items: PlanItem[] = [];
    const fixed = picks.filter((x) => !ADJUST_PROTEIN.has(x.role) && !ADJUST_CARB.has(x.role));
    for (const x of fixed) items.push(itemFor(key, x.role, x.f, round(x.f.unit.g, x.f), nutrients.get(x.f.id)!));
    // 2) proteína: cobre o que falta da meta (o carboidrato ainda vai trazer um pouco)
    const prot = picks.find((x) => ADJUST_PROTEIN.has(x.role));
    if (prot) {
      const n = nutrients.get(prot.f.id)!;
      const need = Math.max(0, targetP * 0.85 - sum(items, 'protein_g'));
      const g = n.protein100 >= 5 ? (need / n.protein100) * 100 : prot.f.min;
      items.push(itemFor(key, prot.role, prot.f, round(g, prot.f), n));
    }
    // 3) carboidrato fecha as calorias
    const carb = picks.find((x) => ADJUST_CARB.has(x.role));
    if (carb) {
      const n = nutrients.get(carb.f.id)!;
      const left = targetK - sum(items, 'kcal');
      items.push(itemFor(key, carb.role, carb.f, round((left / n.kcal100) * 100, carb.f), n));
    }
    // 4) balanceia: fora de ±5% da meta, mexe um passo por vez.
    //    passou → tira carboidrato, depois proteína (sem descer da meta de proteína)
    //    faltou → põe carboidrato, depois feijão, fruta e proteína
    const nudge = (idx: number, dir: 1 | -1) => {
      const it = items[idx], f = dietFood(it.food_id, it.role)!, g = it.grams + dir * f.step;
      if (g < f.min || g > f.max) return false;
      items[idx] = itemFor(key, it.role, f, g, nutrients.get(f.id)!);
      return true;
    };
    const idxOf = (pred: (r: DietRole) => boolean) => items.map((it, i) => (pred(it.role) ? i : -1)).filter((i) => i >= 0);
    for (let guard = 0; guard < 60; guard++) {
      const k = sum(items, 'kcal');
      if (k > targetK * 1.05) {
        const order = [...idxOf((r) => ADJUST_CARB.has(r)), ...idxOf((r) => ADJUST_PROTEIN.has(r)).filter(() => sum(items, 'protein_g') > targetP)];
        if (!order.some((i) => nudge(i, -1))) break;
      } else if (k < targetK * 0.95) {
        const order = [...idxOf((r) => ADJUST_CARB.has(r)), ...idxOf((r) => r === 'leguminosa' || r === 'fruta'), ...idxOf((r) => ADJUST_PROTEIN.has(r))];
        if (!order.some((i) => nudge(i, 1))) break;
      } else break;
    }
    // 5) gordura baixa: troca carboidrato por azeite (mantém as calorias da refeição)
    const targetF = goal.fatG * share;
    const gi = items.findIndex((i) => i.role === 'gordura'), ci = items.findIndex((i) => ADJUST_CARB.has(i.role));
    for (let guard = 0; gi >= 0 && guard < 6 && sum(items, 'fat_g') < targetF * 0.85; guard++) {
      if (!nudge(gi, 1)) break;
      if (ci >= 0 && sum(items, 'kcal') > targetK * 1.03) nudge(ci, -1);
    }
    // ordem de exibição: a da estrutura
    const order = STRUCTURE[key];
    items.sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role));
    meals.push({ key, label: MEAL_LABEL[key], target_kcal: Math.round(targetK), items });
  }
  const all = meals.flatMap((m) => m.items);
  return {
    meals,
    totals: { kcal: Math.round(sum(all, 'kcal')), protein_g: Math.round(sum(all, 'protein_g')), carbs_g: Math.round(sum(all, 'carbs_g')), fat_g: Math.round(sum(all, 'fat_g')) },
  };
}

// Trocas: mesmo papel; proteína troca por proteína equivalente, o resto por calorias equivalentes.
export function alternatives(item: PlanItem, prefs: Prefs, nutrients: Map<string, Nutrients>) {
  const keepProtein = ADJUST_PROTEIN.has(item.role);
  return DIET_FOODS
    .filter((f) => f.role === item.role && f.id !== item.food_id && allowed(f, prefs) && nutrients.has(f.id))
    .map((f) => {
      const n = nutrients.get(f.id)!;
      const g = keepProtein && n.protein100 >= 5 ? (item.protein_g / n.protein100) * 100 : (item.kcal / Math.max(1, n.kcal100)) * 100;
      const fixedPortion = !ADJUST_PROTEIN.has(f.role) && !ADJUST_CARB.has(f.role);
      return itemFor(item.meal, item.role, f, round(fixedPortion ? f.unit.g : g, f), n);
    })
    .sort((a, b) => Math.abs(a.kcal - item.kcal) - Math.abs(b.kcal - item.kcal))
    .slice(0, 8);
}

export const dietFood = (id: string, role: string) => DIET_FOODS.find((f) => f.id === id && f.role === role) ?? DIET_FOODS.find((f) => f.id === id);
