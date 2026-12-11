import { createContext, useContext, useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { DEMO_MEAL_PLAN } from './data/diet';
import { DEFAULT_PROFILES, PLAN, DEFAULT_MEALS, FOODS, KCAL_GOAL, MEASUREMENTS } from './data/mock';
import { enqueue } from './api/outbox';
import { invalidate } from './api/remote';
import { exById } from './data/exercises';
import { applyTheme, paletteById } from './lib/palettes';
import { load, save, clear } from './lib/storage';
import { LIVE, REVIEW, session } from './api/client';
import * as live from './api/live';
import { onPending, pendingCount } from './api/outbox';

// Estado global simples. Ações em um objeto estável; componentes leem `s` e chamam `act.*`.
// LIVE = ligado à API (VITE_API_URL). Sem isso, ou em link de revisão, é modo demonstração com dados de exemplo.
const Ctx = createContext(null);

const params = new URLSearchParams(location.search);
// Também aceita #tela (ex.: #exec) — útil onde a URL não carrega query string.
const hashTela = location.hash.slice(1).replace(/[^a-z0-9-]/gi, '') || null;
export const QS = {
  tela: params.get('tela') || hashTela,
  estado: params.get('estado'), // vazio | offline | erro | carregando
  cor: params.get('cor'),
  modo: params.get('modo'),
};
export { LIVE, REVIEW };

const makeWorkout = (plan, planId) => {
  const w = plan.find((x) => x.id === planId);
  return {
    planId, pwId: w.pwId ?? null, sessionId: live.uuid(), cur: 0, startedAt: null, minimized: false, swaps: {}, extraKg: 0,
    exercises: w.exercises.map((e) => ({ ...e, sets: e.sets.map((x) => ({ ...x, done: false, setId: live.uuid() })) })),
  };
};

const clonePlan = () => PLAN.map((w) => ({ ...w, exercises: w.exercises.map((e) => ({ ...e, sets: e.sets.map((x) => ({ ...x })) })) }));
const EMPTY_MEALS = { 'Café da manhã': [], 'Almoço': [], 'Lanche': [], 'Jantar': [] };

function initialState() {
  const saved = load();
  const base = {
    account: null,            // { email, provider }
    consent: null,            // { terms, health, at }
    onboarded: false,
    profiles: LIVE ? [] : DEFAULT_PROFILES,
    family: [],               // perfis de convidados (só nome e cor)
    maxProfiles: 2,
    activeId: LIVE ? null : 'rodrigo',
    settings: {
      mode: 'dark', reduceMotion: false, reduceTransparency: false,
      units: 'kg', rest: 90,
      notif: { treino: true, descanso: true, resumo: false, hora: '07:00', dias: [1, 3, 4, 6] },
      health: { sync: false, peso: true, treinos: true, calorias: true },
      permNotif: null, permHealth: null,
    },
    plan: LIVE ? [] : clonePlan(),
    planMeta: null,
    workout: null,            // treino em andamento
    meals: LIVE ? EMPTY_MEALS : DEFAULT_MEALS,
    foods: {},                // alimentos vindos da API (além dos locais)
    mealPlan: LIVE ? null : DEMO_MEAL_PLAN,
    dietPrefs: null,
    measurements: LIVE ? [] : MEASUREMENTS, // no modo real: só os registrados aqui que ainda não subiram
    measurementsDeleted: [],
    kcalGoal: KCAL_GOAL,
    macroGoal: { p: 150, c: 260, g: 70 },
    premium: null,            // null | 'individual' | 'familia'
    feel: null,
    booting: LIVE && !!session.get(),
  };
  // links de revisão de telas do treino já abrem com um treino em andamento
  const reviewWorkout = REVIEW && ['exec', 'swap', 'rest', 'coach', 'pain', 'finish'].includes(QS.tela);
  if (reviewWorkout) {
    const w = makeWorkout(base.plan, 'A');
    w.startedAt = Date.now() - 1000 * 60 * 23;
    if (QS.tela === 'finish') w.exercises.forEach((e) => e.sets.forEach((x) => { x.done = true; }));
    else { w.exercises[0].sets[0].done = true; }
    base.workout = w;
  }
  if (!saved || REVIEW) return base;
  const merged = { ...base, ...saved, settings: { ...base.settings, ...saved.settings }, plan: saved.plan || base.plan, booting: base.booting };
  // no modo real o treino em andamento sobrevive a fechar o app
  if (!LIVE) merged.workout = null;
  return merged;
}

const toApiExercises = (w) => w.exercises.map((e, i) => ({
  exercise_id: e.ex, sets: Math.max(1, e.sets.length), rep_min: e.repMin ?? e.sets[0]?.reps ?? 10, rep_max: e.repMax ?? e.sets[0]?.reps ?? 10,
  rest_seconds: Math.max(15, e.rest ?? 90), target_kg: e.sets[0]?.kg || null,
  superset_next: !!e.supersetNext && i < w.exercises.length - 1, role: e.role || 'main',
}));

export function StoreProvider({ children }) {
  const [s, setS] = useState(initialState);
  const [toast, setToast] = useState(null);
  const [online, setOnline] = useState(() => QS.estado !== 'offline' && navigator.onLine !== false);
  const [pending, setPending] = useState(pendingCount());
  const sRef = useRef(s); sRef.current = s;

  // tema: paleta do perfil ativo + modo
  const profile = s.profiles.find((p) => p.id === s.activeId) || s.profiles[0] || null;
  const paletteId = QS.cor && !sRef.current._colorTouched ? QS.cor : profile?.palette;
  useEffect(() => {
    applyTheme({ paletteId, mode: QS.modo || s.settings.mode });
    document.documentElement.dataset.reduceMotion = String(!!s.settings.reduceMotion);
    document.documentElement.dataset.reduceTransparency = String(!!s.settings.reduceTransparency);
  }, [paletteId, s.settings.mode, s.settings.reduceMotion, s.settings.reduceTransparency]);

  useEffect(() => {
    if (QS.estado === 'offline') return;
    const on = () => setOnline(true), off = () => setOnline(false);
    addEventListener('online', on); addEventListener('offline', off);
    return () => { removeEventListener('online', on); removeEventListener('offline', off); };
  }, []);
  useEffect(() => onPending(setPending), []);
  useEffect(() => {
    if (!LIVE) return;
    let last = Date.now();
    const vis = () => { if (document.visibilityState === 'visible' && Date.now() - last > 60_000) { last = Date.now(); act.loadProfile(sRef.current.activeId); } };
    document.addEventListener('visibilitychange', vis);
    return () => document.removeEventListener('visibilitychange', vis);
  }, []);

  // persiste o que importa
  useEffect(() => {
    if (REVIEW) return; // links de revisão não sobrescrevem dados reais
    const { workout, _colorTouched, booting, ...rest } = s;
    save(LIVE ? { ...rest, workout } : rest);
  }, [s]);

  const showToast = useCallback((text, opts = {}) => {
    const id = Math.random();
    setToast({ id, text, ...opts });
    setTimeout(() => setToast((t) => (t && t.id === id ? null : t)), opts.duration || 3200);
  }, []);

  const act = useMemo(() => {
    const up = (fn) => setS((prev) => ({ ...prev, ...fn(prev) }));
    const upProfile = (id, patch) => up((p) => ({ profiles: p.profiles.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
    const pid = () => sRef.current.activeId;

    // ---------- modo real: carregar dados ----------
    const applyProfileData = (d) => up((p) => ({
      plan: d.plan ?? p.plan, planMeta: d.planMeta ?? p.planMeta,
      ...(d.day ? { meals: d.day.meals, foods: { ...p.foods, ...d.day.foods }, kcalGoal: d.day.goal.kcal, macroGoal: { p: d.day.goal.protein_g, c: d.day.goal.carbs_g, g: d.day.goal.fat_g } } : {}),
    }));
    const loadProfile = async (id, hasPlan) => {
      if (!LIVE || !id) return;
      const prof = sRef.current.profiles.find((x) => x.id === id);
      try { applyProfileData(await live.loadProfileData(id, hasPlan ?? (prof ? prof.hasPlan !== false : false))); } catch (e) { console.warn('[live] perfil', e); }
    };
    const reloadAll = async () => {
      if (!LIVE || !session.get()) { up(() => ({ booting: false })); return null; }
      try {
        const b = await live.bootstrap();
        const ent = b.me.entitlements;
        const keep = b.profiles.some((x) => x.id === sRef.current.activeId) ? sRef.current.activeId : b.profiles[0]?.id ?? null;
        up(() => ({
          account: { email: b.me.email, providers: b.me.providers, id: b.me.id, isGuest: b.me.is_guest },
          consent: b.me.consents.needs_acceptance ? null : { terms: true, at: Date.now() },
          profiles: b.profiles, family: b.family, maxProfiles: b.maxProfiles, activeId: keep,
          premium: ent.tier === 'gratis' ? null : ent.tier, booting: false,
          onboarded: !!b.profiles.find((x) => x.id === keep)?.onboarded,
        }));
        if (keep) await loadProfile(keep, b.profiles.find((x) => x.id === keep)?.hasPlan !== false);
        return b;
      } catch (e) {
        up(() => ({ booting: false }));
        if (e.status === 401) { session.set(null); up(() => ({ account: null, onboarded: false })); }
        return null;
      }
    };

    return {
      set: (patch) => up(() => patch),
      settings: (patch) => up((p) => ({ settings: { ...p.settings, ...patch } })),
      signIn: (account) => up(() => ({ account })),
      acceptConsent: (c) => up(() => ({ consent: { ...c, at: Date.now() } })),
      finishOnboarding: () => {
        up(() => ({ onboarded: true }));
        if (LIVE && pid()) live.patch(`/profiles/${pid()}`, { onboarded: true }).catch(() => {});
      },
      switchProfile: (id) => { up(() => ({ activeId: id, workout: null, _colorTouched: true })); loadProfile(id); },
      updateProfile: upProfile,
      upsertProfile: (prof) => up((p) => ({ profiles: p.profiles.some((x) => x.id === prof.id) ? p.profiles.map((x) => (x.id === prof.id ? { ...x, ...prof } : x)) : [...p.profiles, prof] })),
      setPalette: (id, palette) => {
        up(() => ({ _colorTouched: true })); upProfile(id, { palette });
        if (LIVE) live.patch(`/profiles/${id}`, { palette }).catch(() => {});
      },
      addProfile: (data) => {
        const id = data.name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '') + '-' + Math.random().toString(36).slice(2, 5);
        up((p) => ({ profiles: [...p.profiles, { id, level: 'Iniciante', goal: 'Condicionamento geral', days: 3, minutes: 45, place: 'casa', streak: 0, ...data }] }));
        return id;
      },
      removeProfile: (id) => {
        up((p) => ({ profiles: p.profiles.filter((x) => x.id !== id), family: p.family.filter((x) => x.id !== id), activeId: p.activeId === id ? p.profiles.find((x) => x.id !== id)?.id ?? null : p.activeId }));
        if (LIVE) live.del(`/profiles/${id}`).catch(() => {});
      },
      signOut: () => {
        if (LIVE) live.signOut();
        up(() => ({ account: null, onboarded: false, consent: null, ...(LIVE ? { profiles: [], activeId: null, plan: [], meals: EMPTY_MEALS, workout: null, family: [] } : {}) }));
      },
      deleteAccount: () => { clear(); if (LIVE) live.signOut(); setS({ ...initialState(), account: null, onboarded: false, consent: null, profiles: LIVE ? [] : DEFAULT_PROFILES, booting: false }); },
      reloadAll, loadProfile,

      // --- treino ---
      startWorkout: (planId) => {
        const p = sRef.current;
        if (p.workout && p.workout.planId === planId) { up(() => ({ workout: { ...p.workout, minimized: false, list: false } })); return; }
        // só abre a execução; o tempo (e a sessão no servidor) começa no "Iniciar" ou na 1ª série concluída
        up(() => ({ workout: makeWorkout(p.plan, planId) }));
      },
      // ficha: prepara o treino (sem começar o relógio) para trocar exercício antes de marcar
      prepareWorkout: (planId) => {
        const w = sRef.current.workout;
        if (w && w.planId === planId) return;
        up((p) => ({ workout: { ...makeWorkout(p.plan, planId), list: true } }));
      },
      startClock: (at = Date.now()) => {
        const w = sRef.current.workout;
        if (!w || w.startedAt) return;
        up((p) => ({ workout: { ...p.workout, startedAt: at } }));
        if (LIVE) {
          live.startSession(pid(), w.sessionId, w.pwId, new Date(at).toISOString());
          Object.entries(w.swaps || {}).forEach(([i, from]) => live.recordSwap(w.sessionId, +i, from, w.exercises[i].ex));
        }
      },
      // Cancelar: descarta tudo do treino em andamento (no servidor também). Recomeçar: cancela e abre do zero.
      cancelWorkout: () => {
        const w = sRef.current.workout;
        if (!w) return;
        if (LIVE && w.startedAt) live.discardSession(w.sessionId);
        up(() => ({ workout: null }));
      },
      restartWorkout: () => {
        const w = sRef.current.workout;
        if (!w) return;
        if (LIVE && w.startedAt) live.discardSession(w.sessionId);
        up((p) => ({ workout: { ...makeWorkout(p.plan, w.planId), list: w.list } }));
      },
      minimize: (v = true) => up((p) => (p.workout ? { workout: { ...p.workout, minimized: v } } : {})),
      setCur: (i) => up((p) => ({ workout: { ...p.workout, cur: i } })),
      editSet: (exIdx, setIdx, patch) => {
        const w = sRef.current.workout;
        if (!w) return;
        const e = w.exercises[exIdx], before = e.sets[setIdx], after = { ...before, ...patch };
        if (!after.setId) after.setId = live.uuid();
        if (patch.done && !w.startedAt) act.startClock();
        // atualização funcional: várias edições seguidas (aplicar nas próximas) não se sobrescrevem
        up((p) => ({ workout: { ...p.workout, exercises: p.workout.exercises.map((x, i) => (i !== exIdx ? x : { ...x, sets: x.sets.map((y, j) => (j === setIdx ? { ...y, ...patch, setId: after.setId, ...('done' in patch ? { doneAt: patch.done ? (y.done ? y.doneAt : Date.now()) : undefined } : {}) } : y)) })) } }));
        if (!LIVE) return;
        const setId = after.setId;
        if (after.done) live.saveSet(w.sessionId, setId, { exercise_id: e.ex, order: exIdx, set_index: setIdx, kg: after.kg || 0, reps: after.reps || 0 });
        else if (before.done) live.removeSet(w.sessionId, setId);
      },
      bumpRemaining: (kg) => up((p) => {
        const w = p.workout, i = w.cur;
        const exercises = w.exercises.map((e, k) => (k !== i ? e : { ...e, sets: e.sets.map((x) => (x.done || !x.kg ? x : { ...x, kg: +(x.kg + kg).toFixed(1) })) }));
        return { workout: { ...w, exercises } };
      }),
      scaleRemaining: (factor) => up((p) => {
        const w = p.workout, i = w.cur;
        const exercises = w.exercises.map((e, k) => (k !== i ? e : { ...e, sets: e.sets.map((x) => (x.done || !x.kg ? x : { ...x, kg: Math.max(0, Math.round((x.kg * factor) / 2.5) * 2.5) })) }));
        return { workout: { ...w, exercises } };
      }),
      dropSet: () => up((p) => {
        const w = p.workout, i = w.cur;
        const exercises = w.exercises.map((e, k) => {
          if (k !== i) return e;
          const lastOpen = e.sets.map((x) => x.done).lastIndexOf(false);
          return lastOpen > 0 ? { ...e, sets: e.sets.filter((_, j) => j !== lastOpen) } : e;
        });
        return { workout: { ...w, exercises } };
      }),
      swapExercise: (exIdx, newId, suggestedKg) => {
        const w = sRef.current.workout;
        const old = w.exercises[exIdx];
        const orig = w.swaps[exIdx] ?? old.ex;
        const ratio = newId === orig ? 1 : 0.85;
        const exercises = w.exercises.map((e, i) => (i !== exIdx ? e : {
          ...e, ex: newId, last: newId === orig ? e.last : '—',
          sets: e.sets.map((x) => (x.done ? x : { ...x, kg: suggestedKg != null ? suggestedKg : x.kg ? Math.round((x.kg * ratio) / 2.5) * 2.5 || x.kg : 0 })),
        }));
        const swaps = { ...w.swaps };
        if (newId === orig) delete swaps[exIdx]; else swaps[exIdx] = orig;
        up(() => ({ workout: { ...w, exercises, swaps } }));
        // sessão ainda não existe no servidor (relógio não começou): as trocas vão quando ela for criada
        if (LIVE && w.startedAt) live.recordSwap(w.sessionId, exIdx, old.ex, newId);
      },
      // Modo lista: marca o exercício inteiro (todas as séries com a carga/reps do plano) sem abrir a execução.
      // Começa a sessão em segundo plano no primeiro check. idx = null marca todos.
      checkExercises: (planId, idx, value = true) => {
        let w = sRef.current.workout;
        const now = Date.now();
        const pick = (e, i) => idx == null || i === idx;
        if (!w || w.planId !== planId) w = { ...makeWorkout(sRef.current.plan, planId), list: true };
        w = { ...w };
        const fresh = !w.startedAt && value;
        // Quem marca pela lista normalmente já fez o exercício: o tempo de cada série é estimado pelo
        // tempo previsto do treino, para duração e gasto calórico não saírem zerados.
        const planned = (sRef.current.plan.find((x) => x.id === planId)?.minutes || 45) * 60000;
        const total = w.exercises.reduce((a, e) => a + e.sets.length, 0) || 1;
        const marking = value ? w.exercises.reduce((a, e, i) => a + (pick(e, i) ? e.sets.filter((x) => !x.done).length : 0), 0) : 0;
        const span = (planned * marking) / total;
        if (fresh) {
          w.startedAt = now - span;
          if (LIVE) {
            live.startSession(pid(), w.sessionId, w.pwId, new Date(w.startedAt).toISOString());
            Object.entries(w.swaps || {}).forEach(([i, from]) => live.recordSwap(w.sessionId, +i, from, w.exercises[i].ex));
          }
        }
        const lastDone = Math.max(w.startedAt, ...w.exercises.flatMap((e) => e.sets.map((x) => x.doneAt || 0)));
        const from = Math.max(lastDone, now - span);
        let k = 0;
        const saves = [];
        const exercises = w.exercises.map((e, i) => {
          if (!pick(e, i)) return e;
          return { ...e, sets: e.sets.map((x, j) => {
            if (!!x.done === value) return x;
            const doneAt = value ? Math.round(from + ((now - from) * ++k) / Math.max(1, marking)) : undefined;
            saves.push([e, i, j, x, value, doneAt]);
            return { ...x, done: value, doneAt };
          }) };
        });
        up(() => ({ workout: { ...w, exercises } }));
        if (!LIVE) return;
        for (const [e, i, j, x, v, at] of saves) {
          if (v) live.saveSet(w.sessionId, x.setId, { exercise_id: e.ex, order: i, set_index: j, kg: x.kg || 0, reps: x.reps || 0, done_at: new Date(at).toISOString() });
          else live.removeSet(w.sessionId, x.setId);
        }
      },
      endWorkout: () => up(() => ({ workout: null })),

      // --- plano ---
      ...(() => {
        // aplica a mudança no estado e, no modo real, manda o treino inteiro (PUT atômico)
        const changePlan = (planId, fn) => {
          const p = sRef.current;
          const plan = p.plan.map((w) => (w.id !== planId ? w : { ...w, exercises: fn(w.exercises) }));
          up(() => ({ plan, planMeta: p.planMeta ? { ...p.planMeta, edited: true } : p.planMeta }));
          const w = plan.find((x) => x.id === planId);
          if (LIVE && w?.pwId && w.exercises.length) live.put(`/plan-workouts/${w.pwId}/exercises`, { exercises: toApiExercises(w) }).catch((e) => console.warn('[live] plano', e));
        };
        return {
          reorderPlan: (planId, from, to) => changePlan(planId, (ex) => { const a = [...ex]; const [m] = a.splice(from, 1); a.splice(to, 0, m); return a; }),
          setPlanExercises: (planId, exercises) => changePlan(planId, () => exercises),
          removeFromPlan: (planId, idx) => changePlan(planId, (ex) => ex.filter((_, i) => i !== idx)),
          restoreToPlan: (planId, idx, item) => changePlan(planId, (ex) => { const a = [...ex]; a.splice(idx, 0, item); return a; }),
          addToPlan: (planId, exId) => changePlan(planId, (ex) => {
            // padrão sensato pelo tipo: alongamento/cardio por tempo, peso corporal sem carga
            const e = exById(exId) || {};
            const timed = !!e.timed;
            const reps = timed ? 30 : 10;
            const kg = e.bodyweight || timed ? 0 : 10;
            return [...ex, { ex: exId, last: '—', target: timed ? '3 × 30 s' : '3 × 10', rest: timed ? 30 : 75, repMin: reps, repMax: reps, sets: [0, 1, 2].map(() => ({ kg, reps, done: false })) }];
          }),
          toggleSuperset: (planId, idx) => changePlan(planId, (ex) => ex.map((e, i) => (i === idx ? { ...e, supersetNext: !e.supersetNext } : e))),
          resetPlan: async () => {
            if (!LIVE) { up(() => ({ plan: clonePlan() })); return; }
            const meta = sRef.current.planMeta;
            if (!meta) return;
            const r = live.mapPlan(await live.post(`/plans/${meta.id}/restore`));
            up(() => ({ plan: r.workouts, planMeta: r.meta }));
          },
        };
      })(),

      // --- anotação por exercício (fica neste aparelho, por perfil) ---
      setNote: (exId, text) => up((p) => {
        const key = `${p.activeId}:${exId}`;
        const notes = { ...(p.notes || {}) };
        if (text?.trim()) notes[key] = text.trim().slice(0, 300); else delete notes[key];
        return { notes };
      }),

      // --- medidas corporais ---
      addMeasurement: (m) => {
        const id = live.uuid(), profileId = pid();
        up((p) => ({ measurements: [{ ...m, id, profileId }, ...p.measurements] }));
        if (LIVE) {
          const { ...body } = m; Object.keys(body).forEach((k) => body[k] == null && delete body[k]);
          enqueue('PUT', `/profiles/${profileId}/measurements/${id}`, body).then(() => invalidate(`/profiles/${profileId}/measurements`)).catch(() => {});
        }
      },
      removeMeasurement: (m) => {
        up((p) => ({ measurements: p.measurements.filter((x) => x.id !== m.id), measurementsDeleted: [...p.measurementsDeleted, m.id] }));
        if (LIVE) enqueue('DELETE', `/profiles/${pid()}/measurements/${m.id}`).then(() => invalidate(`/profiles/${pid()}/measurements`)).catch(() => {});
      },

      // --- refeições ---
      // portionG: porção em gramas fora da padrão (foto do prato: o peso estimado)
      addFood: (slot, food, qty, entryId = live.uuid(), foodData, portionG) => {
        const key = portionG ? `${food}@${portionG}` : food;
        up((p) => ({ meals: { ...p.meals, [slot]: [...(p.meals[slot] || []), { food: key, qty, entryId }] }, ...(foodData ? { foods: { ...p.foods, [key]: foodData } } : {}) }));
        if (LIVE) live.saveEntry(pid(), entryId, { date: live.today(), meal: live.MEAL_KEY[slot], food_id: food, qty, ...(portionG ? { portion_g: portionG } : {}) });
      },
      removeFood: (slot, idx) => {
        const it = sRef.current.meals[slot]?.[idx];
        up((p) => ({ meals: { ...p.meals, [slot]: p.meals[slot].filter((_, i) => i !== idx) } }));
        if (LIVE && it?.entryId) live.removeEntry(it.entryId);
        return it;
      },
    };
  }, []);

  // modo real: carrega conta e perfis ao abrir e quando a sessão muda
  useEffect(() => {
    if (!LIVE) return;
    act.reloadAll();
    return session.onChange((v) => { if (!v) setS((p) => ({ ...p, account: null, onboarded: false })); });
  }, []);

  foodCache = s.foods;
  const value = { s, act, profile, palette: paletteById(paletteId), toast, showToast, online, pending, live: LIVE };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useStore = () => useContext(Ctx);

// Derivados úteis
let foodCache = {};
// no modo real os valores vêm da API (TACO); os locais ficam como reserva offline
export const foodById = (id) => (LIVE && foodCache[id]) || FOODS.find((f) => f.id === id) || foodCache[id];
export function mealTotals(meals) {
  let kcal = 0, p = 0, c = 0, g = 0;
  Object.values(meals).forEach((items) => items.forEach(({ food, qty }) => {
    const f = foodById(food); if (!f) return;
    kcal += f.kcal * qty; p += f.p * qty; c += f.c * qty; g += f.g * qty;
  }));
  return { kcal: Math.round(kcal), p: Math.round(p), c: Math.round(c), g: Math.round(g) };
}
export function workoutStats(w) {
  if (!w) return { done: 0, total: 0, vol: 0 };
  let done = 0, total = 0, vol = 0;
  w.exercises.forEach((e) => e.sets.forEach((x) => { total++; if (x.done) { done++; vol += (x.kg || 0) * x.reps; } }));
  return { done, total, vol: Math.round(vol) };
}
export const exName = (id) => exById(id)?.name || id;
