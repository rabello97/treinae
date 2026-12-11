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

// picks: alimentos já escolhidos por refeição (cardápio da casa: o outro perfil come a mesma comida,
// só as porções mudam para a meta dele).
export type Picks = Record<string, { role: DietRole; food_id: string }[]>;
export function generateMealPlan(goal: Goal, prefs: Prefs, nutrients: Map<string, Nutrients>, seed = 0, forced?: Picks) {
  const split = SPLITS[Math.min(6, Math.max(3, prefs.meals_per_day))];
  const used: Record<string, number> = {}; // quantas vezes cada papel já apareceu (variedade entre refeições)
  const meals: { key: string; label: string; target_kcal: number; items: PlanItem[] }[] = [];

  for (const [key, share] of split) {
    const targetK = goal.kcal * share, targetP = goal.proteinG * share;
    const picks: { role: DietRole; f: DietFood }[] = [];
    const taken = new Set<string>();
    if (forced) {
      for (const x of forced[key] ?? []) { const f = dietFood(x.food_id, x.role); if (f && nutrients.has(f.id)) picks.push({ role: x.role, f }); }
    }
    for (const role of forced ? [] : STRUCTURE[key]) {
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

// ---------------- Semana ----------------
// 0 = segunda … 6 = domingo
export const WEEKDAYS = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];
const MAIN = new Set(['almoco', 'jantar']);
// Marmita (preparo no domingo): almoço e jantar se repetem em blocos (seg–qua, qui–sáb) e domingo é diferente.
// Quem cozinha todo dia: cada dia muda. Café e lanches variam todo dia nos dois casos.
const mainSeed = (routine: Prefs['routine'], d: number) => (routine === 'marmita' ? (d <= 2 ? 0 : d <= 5 ? 1 : 2) : d);

export function generateWeek(goal: Goal, prefs: Prefs, nutrients: Map<string, Nutrients>, seed = 0) {
  const base = seed * 7;
  return Array.from({ length: 7 }, (_, d) => {
    const daily = generateMealPlan(goal, prefs, nutrients, base + d);
    const main = generateMealPlan(goal, prefs, nutrients, base + mainSeed(prefs.routine, d));
    const meals = daily.meals.map((m) => (MAIN.has(m.key) ? main.meals.find((x) => x.key === m.key) ?? m : m));
    return { day: d, meals: balanceDay(meals, goal, nutrients) };
  });
}

// mesma comida da semana de outra pessoa, com as porções recalculadas para esta meta
export function weekFromPicks(goal: Goal, prefs: Prefs, nutrients: Map<string, Nutrients>, week: { day: number; meals: { key: string; items: { role: DietRole; food_id: string }[] }[] }[]) {
  return week.map((d) => {
    const picks: Picks = Object.fromEntries(d.meals.map((m) => [m.key, m.items.map((i) => ({ role: i.role, food_id: i.food_id }))]));
    const out = generateMealPlan(goal, prefs, nutrients, 0, picks);
    return { day: d.day, meals: balanceDay(out.meals, goal, nutrients) };
  });
}

// ---------------- Lista de compras ----------------
// Cardápio fala em comida pronta (arroz cozido); a compra é do cru. Fator = g cru por g pronto.
const RAW: Record<string, number> = { arroz: 0.4, 'taco-1': 0.4, macarrao: 0.43, feijao: 0.45, 'taco-567': 0.45, 'taco-577': 0.45 };
// o que se compra por unidade
const COUNT: Record<string, [string, string]> = {
  pao: ['pão', 'pães'], ovo: ['ovo', 'ovos'], 'taco-490': ['ovo', 'ovos'], banana: ['banana', 'bananas'],
  'taco-222': ['maçã', 'maçãs'], 'taco-214': ['laranja', 'laranjas'], 'taco-228': ['manga', 'mangas'], 'taco-157': ['tomate', 'tomates'],
  iogurte: ['pote', 'potes'], 'taco-277': ['lata', 'latas'], 'taco-319': ['lata', 'latas'],
  'batata-doce': ['batata', 'batatas'], 'taco-91': ['batata', 'batatas'],
};
const ML = new Set(['leite', 'leite-desnatado', 'bebida-vegetal', 'taco-260']);
const SKIP = new Set(['cafe', 'cafe-preto', 'salada']); // vira item genérico
const UNIT_G: Record<string, number> = { ovo: 50, 'taco-490': 50, pao: 50, banana: 70, 'taco-222': 130, 'taco-214': 140, 'taco-228': 140, 'taco-157': 80, iogurte: 170, 'taco-277': 120, 'taco-319': 84, 'batata-doce': 150, 'taco-91': 140 };

const br = (n: number, d = 1) => n.toLocaleString('pt-BR', { maximumFractionDigits: d });
export function buyLabel(foodId: string, grams: number) {
  if (COUNT[foodId]) { const n = Math.ceil(grams / UNIT_G[foodId] - 0.15); return `${n} ${n === 1 ? COUNT[foodId][0] : COUNT[foodId][1]}`; }
  if (ML.has(foodId)) return grams >= 1000 ? `${br(Math.ceil(grams / 500) / 2)} L` : `${Math.ceil(grams / 100) * 100} ml`;
  const g = grams * (RAW[foodId] ?? 1);
  if (g >= 1000) return `${br(Math.ceil(g / 100) / 10)} kg`;
  return `${Math.max(50, Math.ceil(g / 50) * 50)} g`;
}
export const buyNote = (foodId: string) => (RAW[foodId] ? 'peso cru' : null);
export const shoppingSkip = (foodId: string) => SKIP.has(foodId);
// nome de compra: "Arroz branco", não "Arroz branco cozido"
export const buyName = (name: string) => name.replace(/\s+(cozid[oa]s?|grelhad[oa]s?)\b/gi, '').replace(/\s{2,}/g, ' ').trim();

// ---------------- Ajuste fino do dia ----------------
// Cada refeição sai perto da sua fatia da meta, mas a soma do dia pode escapar (ovos de 50 em 50 g,
// arroz de concha em concha…). Aqui o dia inteiro é ajustado passo a passo, sempre dentro das
// porções possíveis de cada alimento, para fechar calorias e proteína e não estourar gordura.
type DayMeal = { key: string; items: PlanItem[] };
const MEAL_SHARE = (keys: string[]) => {
  const split = SPLITS[Math.min(6, Math.max(3, keys.length))] ?? SPLITS[4];
  const share = new Map(split.map(([k, v]) => [k, v]));
  const tot = keys.reduce((a, k) => a + (share.get(k) ?? 0.15), 0);
  return new Map(keys.map((k) => [k, (share.get(k) ?? 0.15) / tot]));
};

export function dayTotals(meals: DayMeal[]) {
  const all = meals.flatMap((m) => m.items);
  return { kcal: sum(all, 'kcal'), protein_g: sum(all, 'protein_g'), carbs_g: sum(all, 'carbs_g'), fat_g: sum(all, 'fat_g') };
}

export function balanceDay(meals: DayMeal[], goal: Goal, nutrients: Map<string, Nutrients>) {
  const out = meals.map((m) => ({ key: m.key, items: m.items.map((i) => ({ ...i })) }));
  const share = MEAL_SHARE(out.map((m) => m.key));
  const score = () => {
    const t = dayTotals(out);
    const dk = (t.kcal - goal.kcal) / goal.kcal;
    const pu = Math.max(0, goal.proteinG - t.protein_g) / goal.proteinG;
    const po = Math.max(0, t.protein_g - goal.proteinG * 1.15) / goal.proteinG;
    const df = (t.fat_g - goal.fatG) / goal.fatG;
    const dc = (t.carbs_g - goal.carbsG) / goal.carbsG;
    let meal = 0;
    for (const m of out) { const target = goal.kcal * (share.get(m.key) ?? 0.25); meal += ((sum(m.items, 'kcal') - target) / target) ** 2; }
    return 6 * dk * dk + 10 * pu * pu + po * po + 3 * Math.max(0, df) ** 2 + 0.6 * Math.min(0, df) ** 2 + 1.2 * dc * dc + (0.6 * meal) / out.length;
  };
  let best = score();
  for (let guard = 0; guard < 400; guard++) {
    let move: { mi: number; ii: number; g: number; s: number } | null = null;
    out.forEach((m, mi) => m.items.forEach((it, ii) => {
      const f = dietFood(it.food_id, it.role);
      const n = nutrients.get(it.food_id);
      if (!f || !n || f.min >= f.max) return;
      for (const dir of [-1, 1]) {
        const g = it.grams + dir * f.step;
        if (g < f.min - 1e-6 || g > f.max + 1e-6) continue;
        const prev = m.items[ii];
        m.items[ii] = itemFor(m.key, it.role, f, g, n);
        const s = score();
        m.items[ii] = prev;
        if (s < best - 1e-7 && (!move || s < move.s)) move = { mi, ii, g, s };
      }
    }));
    if (!move) break;
    const { mi, ii, g, s } = move as { mi: number; ii: number; g: number; s: number };
    const it = out[mi].items[ii];
    out[mi].items[ii] = itemFor(out[mi].key, it.role, dietFood(it.food_id, it.role)!, g, nutrients.get(it.food_id)!);
    best = s;
  }
  return out;
}
