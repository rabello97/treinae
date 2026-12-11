// Regenera DIET_CATALOG em web/src/data/diet.js a partir de api/src/seed/data/diet.ts
import { readFileSync, writeFileSync } from 'node:fs';
import foodsJson from '../src/seed/data/foods.json' with { type: 'json' };
import { DIET_FOODS, dietName } from '../src/seed/data/diet.js';
const names = new Map((foodsJson as any[]).map((f) => [f.id, f.name]));
const seen = new Set<string>();
const list = DIET_FOODS.filter((f) => !seen.has(f.id) && seen.add(f.id) && names.has(f.id))
  .map((f) => ({ id: f.id, name: dietName(f.id, names.get(f.id)), group: f.group, role: f.role, veg: f.veg, vegan: f.vegan, lactose: f.lactose, gluten: f.gluten, cost: f.cost }));
const p = new URL('../../web/src/data/diet.js', import.meta.url);
const src = readFileSync(p, 'utf8').split('\n');
const i = src.findIndex((l) => l.startsWith('export const DIET_CATALOG = '));
src[i] = `export const DIET_CATALOG = ${JSON.stringify(list)};`;
writeFileSync(p, src.join('\n'));
console.log('DIET_CATALOG', list.length);
