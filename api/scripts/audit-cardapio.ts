// Auditoria do cardápio com olhar de nutricionista: gera a semana para vários perfis e confere cada dia.
// Uso: npx tsx scripts/audit-cardapio.ts [--verbose]
import foodsJson from '../src/seed/data/foods.json' with { type: 'json' };
import { DIET_FOODS, FIBER100 } from '../src/seed/data/diet.js';
import { generateWeek, planGoal, weekFromPicks, type Nutrients, type Prefs } from '../src/domain/mealplan.js';
import { kcalGoal } from '../src/domain/rules.js';

const map = new Map<string, Nutrients>((foodsJson as any[]).map((r) => [r.id, { id: r.id, name: r.name, kcal100: r.kcal100, protein100: r.protein100, carbs100: r.carbs100, fat100: r.fat100 }]));
const role = (id: string, r: string) => DIET_FOODS.find((f) => f.id === id && f.role === r) ?? DIET_FOODS.find((f) => f.id === id)!;
const EGGS = new Set(['ovo', 'taco-490']);
const FV = new Set(['vegetal', 'fruta']);
const MAIN = new Set(['cafe', 'almoco', 'jantar']);
// porção máxima realista por refeição (g) — acima disso ninguém come de verdade
const CAP: Record<string, number> = { pao: 100, 'taco-52': 100, 'taco-533': 210, 'taco-551': 100, aveia: 60, 'taco-13': 42, arroz: 270, 'taco-1': 270, macarrao: 330, 'batata-doce': 300, 'taco-91': 280, 'taco-129': 250, feijao: 172, 'taco-567': 172, 'taco-577': 180, frango: 200, 'taco-398': 210, carne: 180, 'taco-326': 180, 'taco-304': 200, 'taco-277': 120, 'taco-319': 126, ovo: 150, 'taco-490': 150, queijo: 60, 'taco-463': 60, whey: 45, 'taco-584': 250, 'taco-260': 16 };

const ALL_LIKES = [...new Set(DIET_FOODS.map((f) => f.id))];
const people = [
  { n: 'H 94kg emagrecer', sex: 'M', w: 94, h: 178, age: 29, goal: 'emagrecimento', days: 4 },
  { n: 'M 72kg emagrecer', sex: 'F', w: 72, h: 163, age: 28, goal: 'emagrecimento', days: 4 },
  { n: 'M 58kg emagrecer', sex: 'F', w: 58, h: 158, age: 35, goal: 'emagrecimento', days: 3 },
  { n: 'H 120kg emagrecer', sex: 'M', w: 120, h: 180, age: 40, goal: 'emagrecimento', days: 3 },
  { n: 'H 75kg hipertrofia', sex: 'M', w: 75, h: 180, age: 24, goal: 'hipertrofia', days: 5 },
  { n: 'M 62kg condicionamento', sex: 'F', w: 62, h: 165, age: 45, goal: 'condicionamento', days: 3 },
] as const;
const prefSets: { n: string; p: Prefs }[] = [
  { n: 'come de tudo', p: { meals_per_day: 4, restrictions: [], likes: ALL_LIKES, dislikes: [], budget: 'moderado', routine: 'cozinho' } },
  { n: 'básico (pão, ovo, arroz, feijão, frango)', p: { meals_per_day: 4, restrictions: [], likes: ['pao', 'ovo', 'arroz', 'feijao', 'frango', 'banana', 'salada'], dislikes: [], budget: 'economico', routine: 'marmita' } },
  { n: '3 refeições', p: { meals_per_day: 3, restrictions: [], likes: ALL_LIKES, dislikes: [], budget: 'moderado', routine: 'cozinho' } },
  { n: '6 refeições', p: { meals_per_day: 6, restrictions: [], likes: ALL_LIKES, dislikes: [], budget: 'livre', routine: 'pratico' } },
  { n: 'vegetariano', p: { meals_per_day: 4, restrictions: ['vegetariano'], likes: ALL_LIKES, dislikes: [], budget: 'moderado', routine: 'cozinho' } },
  { n: 'vegano', p: { meals_per_day: 5, restrictions: ['vegano'], likes: ALL_LIKES, dislikes: [], budget: 'livre', routine: 'cozinho' } },
  { n: 'sem lactose e sem glúten', p: { meals_per_day: 4, restrictions: ['sem_lactose', 'sem_gluten'], likes: ALL_LIKES, dislikes: [], budget: 'moderado', routine: 'marmita' } },
];
const verbose = process.argv.includes('--verbose');
const show = process.argv[process.argv.indexOf('--show') + 1];
const fails = new Map<string, number>();
let checks = 0;
const fail = (rule: string, msg: string) => { fails.set(rule, (fails.get(rule) ?? 0) + 1); if (verbose) console.log(`  ✗ ${rule}: ${msg}`); };

for (const pe of people) {
  const g = kcalGoal({ sex: pe.sex, weightKg: pe.w, heightCm: pe.h, birthDate: `${2026 - pe.age}-06-01`, daysPerWeek: pe.days, goal: pe.goal }, '2026-12-11');
  const bmr = 10 * pe.w + 6.25 * pe.h - 5 * pe.age + (pe.sex === 'M' ? 5 : -161);
  checks++;
  if (g.kcal < bmr - 1) fail('meta abaixo do basal', `${pe.n}: ${g.kcal} < ${Math.round(bmr)}`);
  if (pe.goal === 'emagrecimento' && g.kcal < (pe.sex === 'F' ? 1300 : 1500)) fail('meta abaixo do mínimo', pe.n);
  if (g.fatG * 9 / g.kcal < 0.2) fail('meta de gordura < 20% kcal', `${pe.n}: ${g.fatG} g`);
  if (g.carbsG < 130) fail('meta de carboidrato < 130 g', `${pe.n}: ${g.carbsG} g`);
  console.log(`${pe.n}: meta ${g.kcal} kcal · P ${g.proteinG} · C ${g.carbsG} · G ${g.fatG} (basal ${Math.round(bmr)})`);
  for (const ps of prefSets) {
    for (const shared of [false, true]) {
      let week = generateWeek(g, ps.p, map, 0);
      if (shared) week = weekFromPicks(g, ps.p, map, generateWeek(kcalGoal({ sex: 'M', weightKg: 85, heightCm: 176, birthDate: '1990-01-01', daysPerWeek: 4, goal: 'emagrecimento' }, '2026-12-11'), ps.p, map, 0));
      const tag = `${pe.n} · ${ps.n}${shared ? ' · casa' : ''}`;
      const lunchProt: string[] = [];
      const G = planGoal(g, ps.p);
      const wk = { k: 0, p: 0 };
      for (const d of week) {
        const items = d.meals.flatMap((m) => m.items);
        const t = items.reduce((a, i) => ({ k: a.k + i.kcal, p: a.p + i.protein_g, c: a.c + i.carbs_g, f: a.f + i.fat_g, fib: a.fib + ((FIBER100[i.food_id] ?? 0) * i.grams) / 100 }), { k: 0, p: 0, c: 0, f: 0, fib: 0 });
        const day = `${tag} · dia ${d.day}`;
        if (show && process.argv.includes('--show') && day.includes(show)) console.log(day, Math.round(t.k), Math.round(t.p), '\n  ' + d.meals.map((m) => `${m.key}: ${m.items.map((i) => `${i.food_id} ${i.grams}g ${i.protein_g}p`).join(', ')}`).join('\n  '));
        checks += 12;
        wk.k += t.k / 7; wk.p += t.p / 7;
        if (Math.abs(t.k - G.kcal) / G.kcal > 0.07) fail('calorias do dia fora de ±7%', `${day}: ${Math.round(t.k)}/${G.kcal}`);
        if (t.p < G.proteinG * 0.88) fail('proteína do dia < 88% da meta', `${day}: ${Math.round(t.p)}/${G.proteinG}`);
        if (t.p > G.proteinG * 1.3) fail('proteína do dia > 130% da meta', `${day}: ${Math.round(t.p)}/${G.proteinG}`);
        const fatPct = (t.f * 9) / t.k;
        if (fatPct < 0.2 || fatPct > 0.35) fail('gordura fora de 20–35% kcal', `${day}: ${(fatPct * 100).toFixed(0)}%`);
        if (t.c < 130) fail('carboidrato < 130 g', `${day}: ${Math.round(t.c)} g`);
        if (t.fib < Math.max(25, (14 * t.k) / 1000) * 0.9) fail('fibra baixa', `${day}: ${t.fib.toFixed(0)} g`);
        const fv = items.filter((i) => FV.has(i.role)).reduce((a, i) => a + i.grams, 0);
        if (fv < 400) fail('frutas+verduras < 400 g', `${day}: ${fv} g`);
        const eggs = items.filter((i) => EGGS.has(i.food_id)).reduce((a, i) => a + i.grams, 0) / 50;
        if (eggs > 3) fail('mais de 3 ovos/dia', `${day}: ${eggs}`);
        for (const m of d.meals) {
          const mp = m.items.reduce((a, i) => a + i.protein_g, 0);
          if (MAIN.has(m.key) && mp < (m.key === 'cafe' ? (ps.p.restrictions.includes('vegano') ? 10 : 14.5) : 20)) fail('pouca proteína na refeição (café < 15 g [vegano 10 g], almoço/jantar < 20 g)', `${day} ${m.key}: ${mp.toFixed(0)} g`);
          for (const i of m.items) {
            if (CAP[i.food_id] && i.grams > CAP[i.food_id] * (d.meals.length <= 3 ? 1.3 : 1) + 1e-6) fail('porção irreal', `${day} ${m.key}: ${i.food_id} ${i.grams} g`);
            const f = role(i.food_id, i.role);
            const r = new Set(ps.p.restrictions);
            if ((r.has('vegano') && !f.vegan) || (r.has('vegetariano') && !f.veg) || (r.has('sem_lactose') && f.lactose) || (r.has('sem_gluten') && f.gluten)) fail('RESTRIÇÃO VIOLADA', `${day}: ${i.food_id}`);
          }
          if (m.key === 'almoco') lunchProt.push(m.items.find((i) => i.role === 'proteina')?.food_id ?? '-');
        }
        if (!d.meals.some((m) => m.items.some((i) => i.role === 'vegetal'))) fail('dia sem legumes/verduras', day);
      }
      checks += 3;
      if (Math.abs(wk.k - G.kcal) / G.kcal > 0.03) fail('média semanal de calorias fora de ±3%', `${tag}: ${Math.round(wk.k)}/${G.kcal}`);
      if (wk.p < G.proteinG * 0.95) fail('média semanal de proteína < 95%', `${tag}: ${Math.round(wk.p)}/${G.proteinG}`);
      const mainOptions = DIET_FOODS.filter((f) => f.role === 'proteina' && ps.p.likes.includes(f.id)).length;
      if (mainOptions >= 2 && new Set(lunchProt).size < 2) fail('almoço com a mesma proteína a semana toda', `${tag}: ${lunchProt.join(',')}`);
    }
  }
}
console.log(`\n${checks} conferências`);
const rows = [...fails].sort((a, b) => b[1] - a[1]);
if (!rows.length) console.log('Tudo dentro dos critérios.');
for (const [r, n] of rows) console.log(`${String(n).padStart(5)}  ${r}`);
const total = rows.reduce((a, [, n]) => a + n, 0);
console.log(`taxa de acerto: ${(100 - (100 * total) / checks).toFixed(2)}%`);
// reprova: qualquer restrição violada ou meta insegura, ou mais de 1% das conferências fora
const hard = rows.some(([r]) => /RESTRIÇÃO|meta abaixo|meta de/.test(r));
process.exitCode = hard || total / checks > 0.01 ? 1 : 0;
