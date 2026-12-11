import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { and, eq, notInArray, sql } from 'drizzle-orm';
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

type ExtraEx = {
  id: string; name: string; en: string; muscle: string; sec: string[]; equip: string; kind: string; home: string[];
  place: 'academia' | 'casa' | 'ambos'; level: string; type: string; timed: boolean; img: string[]; source: string; sourceId: string;
  pattern: string; stresses: string[];
};
type ExtraFile = { sources: Record<string, { license: string; attribution: string }>; count: number; exercises: ExtraEx[] };
const SOURCE_NAME: Record<string, string> = { fx: 'free-exercise-db', wg: 'workout-guide', hx: 'exercises-dataset' };

type FreeEx = { id: string; name: string; level: string; equipment: string | null; primary: string[]; secondary: string[]; category: string; images: string[] };

export async function seedExercises() {
  const curatedIds = new Set(CURATED.map((c) => c.id));
  const full: FreeEx[] = dataFile('free-exercise-db.json');
  const rows = CURATED.map((c) => ({
    id: c.id, namePt: c.name, nameEn: c.en, muscle: c.muscle, secondary: c.sec, equipment: c.equip, equipmentKind: c.kind,
    requiresHome: c.home, place: c.place, level: c.level, pattern: c.pattern, stresses: c.stresses, timed: !!c.timed,
    baseKg: c.base, cues: c.cues, mistakes: c.mistakes, aliases: c.aliases, curated: true, source: 'free-exercise-db', sourceId: c.source || null,
    chain: c.chain ?? null, step: c.step ?? null, category: 'forca',
    search: normalize([c.name, c.en, c.muscle, ...c.aliases].join(' ')),
  }));
  // Catálogo ampliado (free-exercise-db + workout-guide + exercises-dataset), já traduzido.
  // Gerado por scripts/catalog/build_catalog.py. Fica fora do planejador automático (curated: false),
  // mas aparece na biblioteca e pode ser adicionado ao treino.
  const extra: ExtraFile = dataFile('catalog-extra.json');
  const extraMedia = new Map<string, { urls: string[]; license: string; attribution: string }>();
  for (const e of extra.exercises) {
    if (curatedIds.has(e.id)) continue;
    rows.push({
      id: e.id, namePt: e.name, nameEn: e.en, muscle: e.muscle, secondary: e.sec,
      equipment: e.equip, equipmentKind: e.kind, requiresHome: e.home, place: e.place, level: e.level,
      pattern: e.pattern, stresses: e.stresses, timed: e.timed, baseKg: null, cues: [], mistakes: [], aliases: [], curated: false, chain: null, step: null,
      category: e.type, source: SOURCE_NAME[e.source] ?? e.source, sourceId: e.sourceId,
      search: normalize([e.name, e.en, e.muscle, e.equip].join(' ')),
    });
    const src = extra.sources[e.source];
    if (e.img.length) extraMedia.set(e.id, { urls: e.img, license: src?.license ?? '', attribution: src?.attribution ?? '' });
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
          timed: sql`excluded.timed`, category: sql`excluded.category`, baseKg: sql`excluded.base_kg`, cues: sql`case when excluded.curated then excluded.cues else ${exercises.cues} end`,
          mistakes: sql`case when excluded.curated then excluded.mistakes else ${exercises.mistakes} end`,
          aliases: sql`excluded.aliases`, curated: sql`excluded.curated`, search: sql`excluded.search`, chain: sql`excluded.chain`, step: sql`excluded.step`, source: sql`excluded.source`, sourceId: sql`excluded.source_id`, updatedAt: sql`now()`,
        },
      });
    }
    // Exercícios não curados que saíram do catálogo (duplicatas da versão antiga, em inglês):
    // apaga só os que ninguém usou em plano, sessão ou recorde.
    const keep = rows.map((r) => r.id);
    await tx.delete(exercises).where(and(
      eq(exercises.curated, false), notInArray(exercises.id, keep),
      sql`not exists (select 1 from plan_exercises p where p.exercise_id = ${exercises.id})`,
      sql`not exists (select 1 from session_sets s where s.exercise_id = ${exercises.id})`,
      sql`not exists (select 1 from session_swaps w where ${exercises.id} in (w.from_exercise_id, w.to_exercise_id))`,
      sql`not exists (select 1 from personal_records r where r.exercise_id = ${exercises.id})`,
    ));
    await tx.delete(exerciseMedia);
    const media = rows.flatMap((r) => {
      const ex = extraMedia.get(r.id);
      if (ex) {
        // 2 quadros = início/fim; 3 quadros (workout-guide) = início, meio e fim
        const kinds = ex.urls.length >= 3 ? ['start', 'mid', 'end'] : ['start', 'end'];
        return ex.urls.slice(0, kinds.length).map((url, i) => ({ exerciseId: r.id, kind: kinds[i], url, license: ex.license, attribution: ex.attribution }));
      }
      if (!r.curated) return [];
      const imgs = r.sourceId ? byId.get(r.sourceId)?.images ?? [] : [];
      return imgs.slice(0, 2).map((img, i) => ({ exerciseId: r.id, kind: i === 0 ? 'start' : 'end', url: `${MEDIA_BASE}/${img}`, license: LICENSE, attribution: ATTRIBUTION }));
    });
    for (let i = 0; i < media.length; i += 500) await tx.insert(exerciseMedia).values(media.slice(i, i + 500));
  });
  return rows.length;
}

type FoodSeed = { id: string; source: string; name: string; category: string; kcal100: number; protein100: number; carbs100: number; fat100: number; portionLabel: string; portionG: number; portions: { label: string; g: number }[]; popular: number; aliases?: string[] };
// palavras que a pessoa digita e não estão no nome da tabela ("peixe" acha tilápia, pescada…)
const CATEGORY_WORDS: Record<string, string> = { 'Pescados e frutos do mar': 'peixe frutos do mar', 'Carnes e derivados': 'carne', 'Frutas e derivados': 'fruta', 'Verduras, hortaliças e derivados': 'legume verdura', 'Leite e derivados': 'laticinio', 'Bebidas (alcoólicas e não alcoólicas)': 'bebida' };

export async function seedFoods() {
  const list: FoodSeed[] = dataFile('foods.json');
  const rows = list.map(({ aliases, ...f }) => ({ ...f, search: normalize([f.name, CATEGORY_WORDS[f.category] ?? '', ...(aliases ?? [])].join(' ')) }));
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
  const [{ n, total }] = await db.select({
    n: sql<number>`count(*) filter (where ${exercises.curated})::int`, total: sql<number>`count(*)::int`,
  }).from(exercises);
  const extraFile = dataFile('catalog-extra.json') as ExtraFile;
  const extraInFile = extraFile.count;
  // catálogo mudou sem mudar a quantidade (padrão, regiões, equipamento de casa, categoria)?
  const sig = (x: { pattern: string; stresses: string[]; home: string[]; category: string; muscle: string }) =>
    [x.pattern, [...x.stresses].sort().join(','), [...x.home].sort().join(','), x.category, x.muscle].join('|');
  const inDb = new Map((await db.select({ id: exercises.id, pattern: exercises.pattern, stresses: exercises.stresses, home: exercises.requiresHome, category: exercises.category, muscle: exercises.muscle })
    .from(exercises).where(eq(exercises.curated, false))).map((r) => [r.id, sig(r)]));
  // mídia: alguma URL do arquivo ainda não está no banco (ex.: troca de formato das imagens)?
  const mediaInDb = new Set((await db.select({ url: exerciseMedia.url }).from(exerciseMedia)).map((m) => m.url));
  const changed = extraFile.exercises.some((e) => inDb.get(e.id) !== sig({ ...e, category: e.type }) || e.img.some((u) => !mediaInDb.has(u)));
  const [{ f }] = await db.select({ f: sql<number>`count(*)::int` }).from(foods);
  const foodsInFile = (dataFile('foods.json') as unknown[]).length;
  if (n < CURATED.length || total < CURATED.length + extraInFile || changed || f < foodsInFile) log.info(await seedAll(), 'seed aplicado');
  else await seedLegal();
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  seedAll().then((r) => { console.log('seed', r); return sqlClient.end(); }).catch((e) => { console.error(e); process.exit(1); });
}
