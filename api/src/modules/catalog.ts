import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { and, asc, desc, eq, gte, ilike, inArray, or, sql, type SQL } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import { db } from '../db/client.js';
import { exerciseMedia, exercises, foods, nutritionEntries, sessionSets, sessions } from '../db/schema.js';
import { authenticate, profileAccess } from '../plugins/auth.js';
import { normalize } from '../lib/text.js';
import { localDate } from '../lib/time.js';
import { notFound } from '../lib/errors.js';
import { ai } from '../ai/index.js';
import {
  availableAt, blockedRegions, conversionFactor, roundLoad, similarity, similarityTag, bestSet, type ExLike,
} from '../domain/rules.js';

type Ex = typeof exercises.$inferSelect;
type Media = typeof exerciseMedia.$inferSelect;

export function exerciseView(e: Ex, media: Media[] = []) {
  const m = media.filter((x) => x.exerciseId === e.id);
  return {
    id: e.id, name: e.namePt, name_en: e.nameEn, muscle: e.muscle, secondary: e.secondary, equipment: e.equipment,
    equipment_kind: e.equipmentKind, place: e.place, level: e.level, pattern: e.pattern, timed: e.timed, category: e.category, curated: e.curated, chain: e.chain, step: e.step,
    cues: e.cues, mistakes: e.mistakes, cues_source: e.cuesSource ?? (e.curated ? 'curado' : null),
    media: {
      start_url: m.find((x) => x.kind === 'start')?.url ?? null,
      mid_url: m.find((x) => x.kind === 'mid')?.url ?? null,
      end_url: m.find((x) => x.kind === 'end')?.url ?? null,
      gif_url: m.find((x) => x.kind === 'gif')?.url ?? null,
      video_url: m.find((x) => x.kind === 'video')?.url ?? null,
      license: m[0]?.license ?? null, attribution: m[0]?.attribution ?? null,
    },
  };
}

// Catálogo é quase estático: ETag + cache longo.
function cached(req: FastifyRequest, reply: FastifyReply, body: unknown) {
  const etag = '"' + createHash('sha1').update(JSON.stringify(body)).digest('base64url') + '"';
  reply.header('ETag', etag).header('Cache-Control', 'public, max-age=86400');
  if (req.headers['if-none-match'] === etag) return reply.status(304).send();
  return body;
}

export async function substitutesFor(orig: Ex, opts: { place: 'academia' | 'casa' | 'calistenia'; homeEquipment: string[]; blocked: Set<string>; currentKg?: number; limit?: number }) {
  // curados + exercícios de força do catálogo ampliado com padrão de movimento conhecido
  const pool = await db.select().from(exercises).where(and(
    sql`${exercises.id} <> ${orig.id}`,
    or(eq(exercises.curated, true), and(inArray(exercises.category, ['forca', 'pliometria']), sql`${exercises.pattern} <> 'outro'`)),
  ));
  const withMedia = new Set((await db.selectDistinct({ id: exerciseMedia.exerciseId }).from(exerciseMedia)).map((m) => m.id));
  return pool
    .filter((c) => !c.stresses.some((s) => opts.blocked.has(s)))
    .filter((c) => availableAt(c as ExLike, opts.place, opts.homeEquipment))
    .map((c) => ({ c, score: similarity(orig as ExLike, c as ExLike) }))
    .filter((x) => x.score > 0)
    // empate: curado (tem passo a passo) e com imagem primeiro
    .sort((a, b) => b.score - a.score || Number(b.c.curated) - Number(a.c.curated) || Number(withMedia.has(b.c.id)) - Number(withMedia.has(a.c.id)))
    .slice(0, opts.limit ?? 12)
    .map(({ c, score }) => ({
      exercise_id: c.id, name: c.namePt, equipment: c.equipment, similarity: score, tag: similarityTag(orig as ExLike, c as ExLike),
      suggested_kg: opts.currentKg && c.equipmentKind !== 'peso_corporal' ? roundLoad(opts.currentKg * conversionFactor(orig.equipmentKind, c.equipmentKind), c.equipmentKind) : null,
      home_ok: availableAt(c as ExLike, 'casa', opts.homeEquipment), curated: c.curated,
    }));
}

export async function catalogRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get('/exercises', {
    schema: {
      tags: ['catálogo'], security: [],
      querystring: z.object({
        q: z.string().max(80).optional(), muscle: z.string().max(40).optional(), place: z.enum(['academia', 'casa', 'calistenia']).optional(),
        all: z.coerce.boolean().optional(),
        category: z.enum(['forca', 'alongamento', 'mobilidade', 'cardio', 'pliometria', 'olimpico', 'strongman']).optional(),
        with_media: z.coerce.boolean().optional(),
        page: z.coerce.number().int().min(1).default(1), per_page: z.coerce.number().int().min(1).max(100).default(50),
      }),
    },
  }, async (req, reply) => {
    const { q, muscle, place, all, category, with_media, page, per_page } = req.query;
    const where: SQL[] = [];
    if (!all) where.push(eq(exercises.curated, true));
    if (category) where.push(eq(exercises.category, category));
    if (with_media) where.push(sql`exists (select 1 from exercise_media m where m.exercise_id = ${exercises.id})`);
    if (muscle) where.push(eq(exercises.muscle, muscle));
    if (place === 'casa') where.push(sql`${exercises.place} <> 'academia'`);
    if (place === 'calistenia') where.push(eq(exercises.equipmentKind, 'peso_corporal'));
    if (q) {
      // busca sem acento, por nome, apelido e nome em inglês ("supino", "bench")
      const terms = normalize(q).split(' ').filter(Boolean);
      for (const t of terms) where.push(ilike(exercises.search, `%${t}%`));
    }
    const rows = await db.select().from(exercises).where(where.length ? and(...where) : undefined)
      .orderBy(desc(exercises.curated), asc(exercises.muscle), asc(exercises.namePt)).limit(per_page).offset((page - 1) * per_page);
    const media = rows.length ? await db.select().from(exerciseMedia).where(inArray(exerciseMedia.exerciseId, rows.map((x) => x.id))) : [];
    return cached(req, reply, {
      page, items: rows.map((e) => {
        const v = exerciseView(e, media);
        return { id: v.id, name: v.name, muscle: v.muscle, equipment: v.equipment, place: v.place, level: v.level, category: v.category, curated: v.curated, thumb_url: v.media.start_url };
      }),
    });
  });

  // Passo a passo pela IA para exercícios do catálogo ampliado que ainda não têm. Gera uma vez e
  // guarda no exercício (vale para todo mundo). Sem IA configurada, devolve o que houver.
  const guideSchema = z.object({
    cues: z.array(z.string().trim().min(3).max(160)).min(2).max(6),
    mistakes: z.array(z.string().trim().min(3).max(160)).min(1).max(4),
  });
  const generating = new Map<string, Promise<unknown>>();
  r.post('/exercises/:id/guide', { preHandler: authenticate, schema: { tags: ['catálogo'], params: z.object({ id: z.string().max(120) }) } }, async (req) => {
    const [e] = await db.select().from(exercises).where(eq(exercises.id, req.params.id));
    if (!e) throw notFound('exercise_not_found');
    if (e.cues.length) return { cues: e.cues, mistakes: e.mistakes, source: e.cuesSource ?? 'curado' };
    const provider = ai();
    if (provider.name === 'none') return { cues: [], mistakes: [], source: null };
    // duas pessoas abrindo o mesmo exercício ao mesmo tempo: uma chamada só
    let job = generating.get(e.id);
    if (!job) {
      job = (async () => {
        const raw = await provider.exerciseGuide({ name: e.namePt, name_en: e.nameEn, muscle: e.muscle, equipment: e.equipment, category: e.category });
        const g = guideSchema.safeParse(raw);
        if (!g.success) return null;
        await db.update(exercises).set({ cues: g.data.cues, mistakes: g.data.mistakes, cuesSource: 'ia', updatedAt: new Date() }).where(and(eq(exercises.id, e.id), sql`cardinality(${exercises.cues}) = 0`));
        return g.data;
      })().catch(() => null).finally(() => generating.delete(e.id));
      generating.set(e.id, job);
    }
    const g = (await job) as z.infer<typeof guideSchema> | null;
    return g ? { cues: g.cues, mistakes: g.mistakes, source: 'ia' } : { cues: [], mistakes: [], source: null };
  });

  r.get('/exercises/:id', { schema: { tags: ['catálogo'], security: [], params: z.object({ id: z.string().max(120) }) } }, async (req, reply) => {
    const [e] = await db.select().from(exercises).where(eq(exercises.id, req.params.id));
    if (!e) throw notFound('exercise_not_found');
    const media = await db.select().from(exerciseMedia).where(eq(exerciseMedia.exerciseId, e.id));
    return cached(req, reply, exerciseView(e, media));
  });

  // Substitutos. Com profile_id, respeita limitações e equipamentos de casa do perfil.
  r.get('/exercises/:id/substitutes', {
    preHandler: authenticate,
    schema: {
      tags: ['catálogo'], params: z.object({ id: z.string().max(120) }),
      querystring: z.object({ place: z.enum(['academia', 'casa', 'calistenia']).default('academia'), profile_id: z.string().uuid().optional(), current_kg: z.coerce.number().min(0).max(1000).optional() }),
    },
  }, async (req) => {
    const [orig] = await db.select().from(exercises).where(eq(exercises.id, req.params.id));
    if (!orig) throw notFound('exercise_not_found');
    let blocked = new Set<string>(), home: string[] = [];
    if (req.query.profile_id) {
      const { profile } = await profileAccess(req, req.query.profile_id);
      blocked = blockedRegions(profile.limitations, profile.tempLimitations, localDate(new Date(), profile.tz));
      home = profile.homeEquipment;
    }
    return { items: await substitutesFor(orig, { place: req.query.place, homeEquipment: home, blocked, currentKg: req.query.current_kg }) };
  });

  r.get('/profiles/:id/exercises/:eid/stats', {
    preHandler: authenticate, schema: { tags: ['catálogo'], params: z.object({ id: z.string().uuid(), eid: z.string().max(120) }) },
  }, async (req) => {
    const { profile } = await profileAccess(req, req.params.id);
    const since = new Date(Date.now() - 56 * 86400_000);
    const rows = await db.select({ kg: sessionSets.kg, reps: sessionSets.reps, at: sessions.startedAt }).from(sessionSets)
      .innerJoin(sessions, eq(sessions.id, sessionSets.sessionId))
      .where(and(eq(sessions.profileId, profile.id), eq(sessionSets.exerciseId, req.params.eid)))
      .orderBy(asc(sessions.startedAt));
    const best = bestSet(rows);
    const recent = rows.filter((x) => x.at >= since);
    const first = recent.length ? Math.max(...recent.filter((x) => x.at.getTime() === recent[0].at.getTime()).map((x) => x.kg)) : null;
    const last = recent.length ? Math.max(...recent.filter((x) => x.at.getTime() === recent.at(-1)!.at.getTime()).map((x) => x.kg)) : null;
    return { best_kg: best?.kg ?? null, best_reps: best?.reps ?? null, delta_8w_kg: first != null && last != null ? +(last - first).toFixed(1) : null, sessions: new Set(rows.map((x) => x.at.getTime())).size };
  });

  // ---------- Alimentos ----------
  const foodView = (f: typeof foods.$inferSelect) => ({
    id: f.id, name: f.name, source: f.source, category: f.category,
    portion_label: f.portionLabel, portion_g: f.portionG, portions: f.portions,
    per_portion: { kcal: Math.round((f.kcal100 * f.portionG) / 100), protein_g: +((f.protein100 * f.portionG) / 100).toFixed(1), carbs_g: +((f.carbs100 * f.portionG) / 100).toFixed(1), fat_g: +((f.fat100 * f.portionG) / 100).toFixed(1) },
    per_100g: { kcal: f.kcal100, protein_g: f.protein100, carbs_g: f.carbs100, fat_g: f.fat100 },
  });

  r.get('/foods', {
    schema: { tags: ['alimentação'], security: [], querystring: z.object({ q: z.string().max(80).optional(), limit: z.coerce.number().int().min(1).max(50).default(30) }) },
  }, async (req, reply) => {
    const where: SQL[] = [];
    for (const t of normalize(req.query.q ?? '').split(' ').filter(Boolean)) where.push(ilike(foods.search, `%${t}%`));
    const rows = await db.select().from(foods).where(where.length ? and(...where) : undefined)
      .orderBy(desc(foods.popular), asc(sql`length(${foods.name})`)).limit(req.query.limit);
    return cached(req, reply, { items: rows.map(foodView) });
  });

  r.get('/foods/:id', { schema: { tags: ['alimentação'], security: [], params: z.object({ id: z.string().max(40) }) } }, async (req, reply) => {
    const [f] = await db.select().from(foods).where(eq(foods.id, req.params.id));
    if (!f) throw notFound('food_not_found');
    return cached(req, reply, foodView(f));
  });

  r.get('/profiles/:id/foods/frequent', { preHandler: authenticate, schema: { tags: ['alimentação'], params: z.object({ id: z.string().uuid() }) } }, async (req) => {
    const { profile } = await profileAccess(req, req.params.id);
    const since = localDate(new Date(Date.now() - 30 * 86400_000), profile.tz);
    const top = await db.select({ foodId: nutritionEntries.foodId, n: sql<number>`count(*)::int` }).from(nutritionEntries)
      .where(and(eq(nutritionEntries.profileId, profile.id), gte(nutritionEntries.date, since), sql`${nutritionEntries.deletedAt} is null`))
      .groupBy(nutritionEntries.foodId).orderBy(desc(sql`count(*)`)).limit(5);
    const rows = top.length ? await db.select().from(foods).where(inArray(foods.id, top.map((t) => t.foodId))) : await db.select().from(foods).orderBy(desc(foods.popular)).limit(5);
    const order = new Map(top.map((t, i) => [t.foodId, i]));
    return { items: rows.sort((a, b) => (order.get(a.id) ?? 9) - (order.get(b.id) ?? 9)).map(foodView) };
  });
}

