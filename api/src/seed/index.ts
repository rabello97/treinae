import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { sql } from 'drizzle-orm';
import { db, sqlClient } from '../db/client.js';
import { exercises, exerciseMedia, foods, legalDocuments } from '../db/schema.js';
import { normalize } from '../lib/text.js';
import { CURATED, MUSCLE_PT, EQUIP_KIND } from './data/exercises.js';
import { LEGAL } from './data/legal.js';

const here = path.dirname(fileURLToPath(import.meta.url));
// os JSON ficam em src/seed/data (o build copia para dist/seed/data)
const dataFile = (f: string) => {
  for (const p of [path.join(here, 'data', f), path.resolve(here, '../../src/seed/data', f)]) {
    try { return JSON.parse(readFileSync(p, 'utf8')); } catch { /* tenta o próximo */ }
  }
  throw new Error(`arquivo de seed não encontrado: ${f}`);
};

const MEDIA_BASE = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises';
const LICENSE = 'Unlicense (domínio público)';
const ATTRIBUTION = 'free-exercise-db (github.com/yuhonas/free-exercise-db)';

type FreeEx = { id: string; name: string; level: string; equipment: string | null; primary: string[]; secondary: string[]; category: string; images: string[] };

export async function seedExercises() {
  const curatedSources = new Set(CURATED.map((c) => c.source));
  const rows = CURATED.map((c) => ({
    id: c.id, namePt: c.name, nameEn: c.en, muscle: c.muscle, secondary: c.sec, equipment: c.equip, equipmentKind: c.kind,
    requiresHome: c.home, place: c.place, level: c.level, pattern: c.pattern, stresses: c.stresses, timed: !!c.timed,
    baseKg: c.base, cues: c.cues, mistakes: c.mistakes, aliases: c.aliases, curated: true, source: 'free-exercise-db', sourceId: c.source || null,
    chain: c.chain ?? null, step: c.step ?? null,
    search: normalize([c.name, c.en, c.muscle, ...c.aliases].join(' ')),
  }));
  // Catálogo completo do free-exercise-db (nomes em inglês, fica fora da biblioteca padrão até ser traduzido)
  const full: FreeEx[] = dataFile('free-exercise-db.json');
  for (const e of full) {
    if (curatedSources.has(e.id)) continue;
    if (e.category === 'stretching' || e.category === 'cardio') continue;
    const muscle = MUSCLE_PT[e.primary[0]] ?? 'Core';
    rows.push({
      id: 'fx-' + e.id.toLowerCase().replace(/_/g, '-'), namePt: e.name, nameEn: e.name, muscle,
      secondary: [...new Set(e.secondary.map((m) => MUSCLE_PT[m]).filter((m): m is string => !!m && m !== muscle))],
      equipment: e.equipment ?? 'peso corporal', equipmentKind: EQUIP_KIND[e.equipment ?? 'body only'] ?? 'maquina',
      requiresHome: [], place: e.equipment === 'body only' || !e.equipment ? 'ambos' : 'academia',
      level: e.level === 'beginner' ? 'Iniciante' : e.level === 'expert' ? 'Avançado' : 'Intermediário',
      pattern: 'outro', stresses: [], timed: false, baseKg: null, cues: [], mistakes: [], aliases: [], curated: false, chain: null, step: null,
      source: 'free-exercise-db', sourceId: e.id, search: normalize(`${e.name} ${muscle}`),
    });
  }
  const byId = new Map(full.map((e) => [e.id, e]));
  await db.transaction(async (tx) => {
    for (let i = 0; i < rows.length; i += 200) {
      await tx.insert(exercises).values(rows.slice(i, i + 200)).onConflictDoUpdate({
        target: exercises.id,
        set: {
          namePt: sql`excluded.name_pt`, nameEn: sql`excluded.name_en`, muscle: sql`excluded.muscle`, secondary: sql`excluded.secondary`,
          equipment: sql`excluded.equipment`, equipmentKind: sql`excluded.equipment_kind`, requiresHome: sql`excluded.requires_home`,
          place: sql`excluded.place`, level: sql`excluded.level`, pattern: sql`excluded.pattern`, stresses: sql`excluded.stresses`,
          timed: sql`excluded.timed`, baseKg: sql`excluded.base_kg`, cues: sql`excluded.cues`, mistakes: sql`excluded.mistakes`,
          aliases: sql`excluded.aliases`, curated: sql`excluded.curated`, search: sql`excluded.search`, chain: sql`excluded.chain`, step: sql`excluded.step`, sourceId: sql`excluded.source_id`, updatedAt: sql`now()`,
        },
      });
    }
    await tx.delete(exerciseMedia);
    const media = rows.flatMap((r) => {
      const imgs = r.sourceId ? byId.get(r.sourceId)?.images ?? [] : [];
      return imgs.slice(0, 2).map((img, i) => ({ exerciseId: r.id, kind: i === 0 ? 'start' : 'end', url: `${MEDIA_BASE}/${img}`, license: LICENSE, attribution: ATTRIBUTION }));
    });
    for (let i = 0; i < media.length; i += 500) await tx.insert(exerciseMedia).values(media.slice(i, i + 500));
  });
  return rows.length;
}

type FoodSeed = { id: string; source: string; name: string; category: string; kcal100: number; protein100: number; carbs100: number; fat100: number; portionLabel: string; portionG: number; portions: { label: string; g: number }[]; popular: number };

export async function seedFoods() {
  const list: FoodSeed[] = dataFile('foods.json');
  const rows = list.map((f) => ({ ...f, search: normalize(f.name) }));
  for (let i = 0; i < rows.length; i += 200) {
    await db.insert(foods).values(rows.slice(i, i + 200)).onConflictDoUpdate({
      target: foods.id,
      set: { name: sql`excluded.name`, search: sql`excluded.search`, kcal100: sql`excluded.kcal100`, protein100: sql`excluded.protein100`,
        carbs100: sql`excluded.carbs100`, fat100: sql`excluded.fat100`, portionLabel: sql`excluded.portion_label`, portionG: sql`excluded.portion_g`,
        portions: sql`excluded.portions`, popular: sql`excluded.popular`, category: sql`excluded.category` },
    });
  }
  return rows.length;
}

export async function seedLegal() {
  // mesma versão: corrige o texto (ajustes de redação); mudança de conteúdo pede versão nova
  for (const d of LEGAL) await db.insert(legalDocuments).values(d).onConflictDoUpdate({ target: [legalDocuments.slug, legalDocuments.version], set: { title: d.title, sections: d.sections } });
}

export async function seedAll() {
  const ex = await seedExercises();
  const fo = await seedFoods();
  await seedLegal();
  return { exercises: ex, foods: fo };
}

// Na subida do servidor: só popula se o catálogo estiver vazio ou desatualizado.
export async function seedIfEmpty(log: { info: (o: unknown, m?: string) => void }) {
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(exercises).where(sql`${exercises.curated} = true`);
  const [{ f }] = await db.select({ f: sql<number>`count(*)::int` }).from(foods);
  const foodsInFile = (dataFile('foods.json') as unknown[]).length;
  if (n < CURATED.length || f < foodsInFile) log.info(await seedAll(), 'seed aplicado');
  else await seedLegal();
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  seedAll().then((r) => { console.log('seed', r); return sqlClient.end(); }).catch((e) => { console.error(e); process.exit(1); });
}
