import { createContext, useContext, useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { DEFAULT_PROFILES, PLAN, DEFAULT_MEALS, FOODS, KCAL_GOAL } from './data/mock';
import { exById } from './data/exercises';
import { applyTheme, paletteById } from './lib/palettes';
import { load, save, clear } from './lib/storage';

// Estado global simples. Ações em um objeto estável; componentes leem `s` e chamam `act.*`.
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

const makeWorkout = (plan, planId) => {
  const w = plan.find((x) => x.id === planId);
  return {
    planId, cur: 0, startedAt: Date.now(), minimized: false, swaps: {}, extraKg: 0,
    exercises: w.exercises.map((e) => ({ ...e, sets: e.sets.map((x) => ({ ...x, done: false })) })),
  };
};

const clonePlan = () => PLAN.map((w) => ({ ...w, exercises: w.exercises.map((e) => ({ ...e, sets: e.sets.map((x) => ({ ...x })) })) }));

function initialState() {
  const saved = load();
  const base = {
    account: null,            // { email, provider }
    consent: null,            // { terms, health, at }
    onboarded: false,
    profiles: DEFAULT_PROFILES,
    activeId: 'rodrigo',
    settings: {
      mode: 'dark', reduceMotion: false, reduceTransparency: false,
      units: 'kg', rest: 90,
      notif: { treino: true, descanso: true, resumo: false, hora: '07:00', dias: [1, 3, 4, 6] },
      health: { sync: false, peso: true, treinos: true, calorias: true },
      permNotif: null, permHealth: null,
    },
    plan: clonePlan(),
    workout: null,            // treino em andamento
    meals: DEFAULT_MEALS,
    kcalGoal: KCAL_GOAL,
    premium: null,            // null | 'individual' | 'familia'
    feel: null,
  };
  // links de revisão de telas do treino já abrem com um treino em andamento
  const review = ['exec', 'swap', 'rest', 'coach', 'pain', 'finish'].includes(QS.tela);
  if (review) {
    const w = makeWorkout(base.plan, 'A');
    w.startedAt = Date.now() - 1000 * 60 * 23;
    if (QS.tela === 'finish') w.exercises.forEach((e) => e.sets.forEach((x) => { x.done = true; }));
    else { w.exercises[0].sets[0].done = true; }
    base.workout = w;
  }
  if (!saved || QS.tela) return base;
  return { ...base, ...saved, settings: { ...base.settings, ...saved.settings }, plan: saved.plan || base.plan, workout: null };
}

export function StoreProvider({ children }) {
  const [s, setS] = useState(initialState);
  const [toast, setToast] = useState(null);
  const [online, setOnline] = useState(() => QS.estado !== 'offline' && navigator.onLine !== false);
  const sRef = useRef(s); sRef.current = s;

  // tema: paleta do perfil ativo + modo
  const profile = s.profiles.find((p) => p.id === s.activeId) || s.profiles[0];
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

  // persiste o que importa (sem o treino em andamento)
  useEffect(() => {
    if (QS.tela) return; // links de revisão não sobrescrevem dados reais
    const { workout, _colorTouched, ...rest } = s;
    save(rest);
  }, [s]);

  const showToast = useCallback((text, opts = {}) => {
    const id = Math.random();
    setToast({ id, text, ...opts });
    setTimeout(() => setToast((t) => (t && t.id === id ? null : t)), opts.duration || 3200);
  }, []);

  const act = useMemo(() => {
    const up = (fn) => setS((prev) => ({ ...prev, ...fn(prev) }));
    const upProfile = (id, patch) => up((p) => ({ profiles: p.profiles.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
    return {
      set: (patch) => up(() => patch),
      settings: (patch) => up((p) => ({ settings: { ...p.settings, ...patch } })),
      signIn: (account) => up(() => ({ account })),
      acceptConsent: (c) => up(() => ({ consent: { ...c, at: Date.now() } })),
      finishOnboarding: () => up(() => ({ onboarded: true })),
      switchProfile: (id) => up(() => ({ activeId: id, workout: null, _colorTouched: true })),
      updateProfile: upProfile,
      setPalette: (id, palette) => { up(() => ({ _colorTouched: true })); upProfile(id, { palette }); },
      addProfile: (data) => {
        const id = data.name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '') + '-' + Math.random().toString(36).slice(2, 5);
        up((p) => ({ profiles: [...p.profiles, { id, level: 'Iniciante', goal: 'Condicionamento geral', days: 3, minutes: 45, place: 'casa', streak: 0, ...data }] }));
        return id;
      },
      removeProfile: (id) => up((p) => ({ profiles: p.profiles.filter((x) => x.id !== id), activeId: p.activeId === id ? p.profiles[0].id : p.activeId })),
      signOut: () => { up(() => ({ account: null, onboarded: false, consent: null })); },
      deleteAccount: () => { clear(); setS({ ...initialState(), account: null, onboarded: false, consent: null }); },

      // --- treino ---
      startWorkout: (planId) => up((p) => {
        if (p.workout && p.workout.planId === planId) return { workout: { ...p.workout, minimized: false } };
        return { workout: makeWorkout(p.plan, planId) };
      }),
      minimize: (v = true) => up((p) => (p.workout ? { workout: { ...p.workout, minimized: v } } : {})),
      setCur: (i) => up((p) => ({ workout: { ...p.workout, cur: i } })),
      editSet: (exIdx, setIdx, patch) => up((p) => {
        const exercises = p.workout.exercises.map((e, i) => (i !== exIdx ? e : { ...e, sets: e.sets.map((x, j) => (j === setIdx ? { ...x, ...patch } : x)) }));
        return { workout: { ...p.workout, exercises } };
      }),
      bumpRemaining: (kg) => up((p) => {
        const w = p.workout, i = w.cur;
        const exercises = w.exercises.map((e, k) => (k !== i ? e : { ...e, sets: e.sets.map((x) => (x.done || !x.kg ? x : { ...x, kg: +(x.kg + kg).toFixed(1) })) }));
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
      swapExercise: (exIdx, newId) => up((p) => {
        const w = p.workout;
        const old = w.exercises[exIdx];
        const orig = w.swaps[exIdx] ?? old.ex;
        const ratio = newId === orig ? 1 : 0.85;
        const exercises = w.exercises.map((e, i) => (i !== exIdx ? e : {
          ...e, ex: newId, last: newId === orig ? e.last : '—',
          sets: e.sets.map((x) => (x.done ? x : { ...x, kg: x.kg ? Math.round((x.kg * ratio) / 2.5) * 2.5 || x.kg : 0 })),
        }));
        const swaps = { ...w.swaps };
        if (newId === orig) delete swaps[exIdx]; else swaps[exIdx] = orig;
        return { workout: { ...w, exercises, swaps } };
      }),
      endWorkout: () => up(() => ({ workout: null })),

      // --- plano ---
      reorderPlan: (planId, from, to) => up((p) => ({
        plan: p.plan.map((w) => {
          if (w.id !== planId) return w;
          const ex = [...w.exercises];
          const [m] = ex.splice(from, 1); ex.splice(to, 0, m);
          return { ...w, exercises: ex };
        }),
      })),
      setPlanExercises: (planId, exercises) => up((p) => ({ plan: p.plan.map((w) => (w.id !== planId ? w : { ...w, exercises })) })),
      removeFromPlan: (planId, idx) => up((p) => ({ plan: p.plan.map((w) => (w.id !== planId ? w : { ...w, exercises: w.exercises.filter((_, i) => i !== idx) })) })),
      restoreToPlan: (planId, idx, item) => up((p) => ({ plan: p.plan.map((w) => { if (w.id !== planId) return w; const ex = [...w.exercises]; ex.splice(idx, 0, item); return { ...w, exercises: ex }; }) })),
      addToPlan: (planId, exId) => up((p) => ({
        plan: p.plan.map((w) => (w.id !== planId ? w : {
          ...w, exercises: [...w.exercises, { ex: exId, last: '—', target: '3 × 10', rest: 75, sets: [0, 1, 2].map(() => ({ kg: 10, reps: 10, done: false })) }],
        })),
      })),
      resetPlan: () => up(() => ({ plan: clonePlan() })),

      // --- refeições ---
      addFood: (slot, food, qty) => up((p) => ({ meals: { ...p.meals, [slot]: [...(p.meals[slot] || []), { food, qty }] } })),
      removeFood: (slot, idx) => up((p) => ({ meals: { ...p.meals, [slot]: p.meals[slot].filter((_, i) => i !== idx) } })),
    };
  }, []);

  const value = { s, act, profile, palette: paletteById(paletteId), toast, showToast, online };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useStore = () => useContext(Ctx);

// Derivados úteis
export const foodById = (id) => FOODS.find((f) => f.id === id);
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
