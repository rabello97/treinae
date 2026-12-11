// Ponte entre a API e o formato de estado que as telas já usam.
import { get, post, put, patch, del, session, uuid, ApiError } from './client';
import { enqueue, flush, clearOutbox } from './outbox';
import { clearCache, invalidate } from './remote';

export const GOAL_LABEL = { hipertrofia: 'Ganhar massa muscular', forca: 'Ficar mais forte', emagrecimento: 'Perder gordura', condicionamento: 'Condicionamento geral' };
export const GOAL_KEY = Object.fromEntries(Object.entries(GOAL_LABEL).map(([k, v]) => [v, k]));
export const EXP_KEY = { 'Nunca treinei': 'nunca', 'Menos de 6 meses': 'lt_6m', '6 meses a 2 anos': '6m_2a', 'Mais de 2 anos': 'gt_2a' };
export const SEX_KEY = { Feminino: 'F', Masculino: 'M', 'Prefiro não dizer': 'nao_informado' };
export const EQUIP_KEY = { Halteres: 'halteres', 'Elástico': 'elastico', 'Barra fixa': 'barra_fixa', Banco: 'banco', Kettlebell: 'kettlebell', Colchonete: 'colchonete', Paralelas: 'paralelas', Argolas: 'argolas', 'Bola suíça': 'bola_suica', 'Rolo de liberação': 'rolo', 'TRX (fita de suspensão)': 'trx', 'Step ou degrau': 'step' };
export const LIMIT_KEY = { Ombro: 'ombro', Joelho: 'joelho', Lombar: 'lombar', Punho: 'punho', Quadril: 'quadril', Outra: 'outra' };
export const MEAL_KEY = { 'Café da manhã': 'cafe', 'Almoço': 'almoco', Lanche: 'lanche', Jantar: 'jantar' };
export const MEAL_SLOT = Object.fromEntries(Object.entries(MEAL_KEY).map(([k, v]) => [v, k]));

export const mapProfile = (p) => ({
  id: p.id, name: p.name, sex: p.sex, heightCm: p.height_cm, weightKg: p.weight_kg, palette: p.palette, level: p.level, levelProgress: p.level_progress,
  goal: GOAL_LABEL[p.goal] || null, goalKey: p.goal, days: p.days_per_week, weekdays: p.training_weekdays, minutes: p.minutes_per_session,
  place: p.place, homeEquipment: p.home_equipment, limitations: p.limitations, streak: p.streak_days, owner: p.is_owner, role: p.role,
  healthConsent: p.health_consent, onboarded: p.onboarded, hasPlan: p.has_plan, units: p.units, rest: p.default_rest_seconds,
  medicalClearance: p.medical_clearance_recommended, tz: p.tz,
});

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const FOCUS = { peito: 'Peitoral', costas: 'Costas', ombros: 'Ombros', triceps: 'Tríceps', biceps: 'Bíceps', pernas: 'Pernas', gluteos: 'Glúteos', posterior: 'Posterior', core: 'Core' };

export const mapPlan = (plan) => ({
  meta: { id: plan.id, coachNote: plan.coach_note, generatedBy: plan.generated_by, edited: plan.edited_by_user },
  workouts: plan.workouts.map((w) => ({
    id: w.code, pwId: w.id, name: w.name, focus: w.focus.map((f) => FOCUS[f] || cap(f)).join(' · '), minutes: w.est_minutes, day: '',
    exercises: w.exercises.map((e) => ({
      ex: e.exercise_id, peId: e.id, last: e.last || '—', target: e.target, rest: e.rest_seconds, repMin: e.rep_min, repMax: e.rep_max, timed: e.timed,
      supersetNext: !!e.superset_next, role: e.role || 'main',
      sets: Array.from({ length: e.sets }, () => ({ kg: e.target_kg ?? 0, reps: e.rep_max, done: false })),
    })),
  })),
});

export const mapFood = (f) => ({ id: f.id, name: f.name, portion: f.portion_label, portionG: f.portion_g, kcal: f.per_portion.kcal, p: f.per_portion.protein_g, c: f.per_portion.carbs_g, g: f.per_portion.fat_g });

export function mapDay(day) {
  const meals = { 'Café da manhã': [], 'Almoço': [], Lanche: [], Jantar: [] };
  const foods = {};
  for (const [k, items] of Object.entries(day.meals)) {
    meals[MEAL_SLOT[k]] = items.map((it) => {
      const per = it.qty ? 1 / it.qty : 1;
      // mesma comida com porções diferentes (cardápio, foto) não pode dividir a mesma chave
      const key = `${it.food_id}@${Math.round(it.grams / (it.qty || 1))}`;
      foods[key] = { id: it.food_id, name: it.name, portion: it.portion_label, portionG: it.grams / it.qty, kcal: it.kcal * per, p: it.protein_g * per, c: it.carbs_g * per, g: it.fat_g * per };
      return { food: key, qty: it.qty, entryId: it.entry_id };
    });
  }
  return { meals, foods, goal: day.goal };
}

export const today = () => new Date().toLocaleDateString('en-CA');

// ---------- sessão ----------
export async function bootstrap() {
  const me = await get('/me');
  const { profiles, family, max_profiles } = await get('/profiles');
  // "você" = o primeiro perfil da conta (titular) ou o próprio perfil de quem entrou por convite
  const mapped = profiles.map(mapProfile).map((p, i) => ({ ...p, owner: p.role === 'self' || i === 0 }));
  return { me, profiles: mapped, family, maxProfiles: max_profiles };
}

export async function loadProfileData(profileId, hasPlan = true) {
  const out = { plan: null, planMeta: null, day: null };
  if (hasPlan) try { const p = mapPlan(await get(`/profiles/${profileId}/plans/current`)); out.plan = p.workouts; out.planMeta = p.meta; } catch (e) { if (!(e instanceof ApiError && e.code === 'no_plan')) throw e; }
  try { out.day = mapDay(await get(`/profiles/${profileId}/nutrition/days/${today()}`)); } catch { /* offline: mantém o local */ }
  return out;
}

export async function signOut() {
  const s = session.get();
  try { if (s?.refresh_token) await post('/auth/logout', { refresh_token: s.refresh_token }); } catch { /* offline */ }
  session.set(null); clearOutbox(); clearCache();
}

export const login = async (email, password) => { const r = await post('/auth/login', { email, password }, { auth: false }); session.set(r); return r; };
export const signup = async (email, password) => { const r = await post('/auth/signup', { email, password }, { auth: false }); session.set(r); return r; };
export const forgot = (email) => post('/auth/password/forgot', { email }, { auth: false });
export const resetPassword = (token, new_password) => post('/auth/password/reset', { token, new_password }, { auth: false });

// ---------- treino ----------
export function startSession(profileId, sessionId, planWorkoutId, startedAt) {
  return enqueue('PUT', `/profiles/${profileId}/sessions/${sessionId}`, { plan_workout_id: planWorkoutId || null, started_at: startedAt || new Date().toISOString() });
}
export function saveSet(sessionId, setId, body) { return enqueue('PUT', `/sessions/${sessionId}/sets/${setId}`, { done_at: new Date().toISOString(), ...body }); }
export function discardSession(sessionId) { return enqueue('DELETE', `/sessions/${sessionId}`); }
export function removeSet(sessionId, setId) { return enqueue('DELETE', `/sessions/${sessionId}/sets/${setId}`); }
export function recordSwap(sessionId, order, from, to) { return enqueue('POST', `/sessions/${sessionId}/swaps`, { order, from_exercise_id: from, to_exercise_id: to }); }
export function finishSession(sessionId, feel) {
  const p = enqueue('POST', `/sessions/${sessionId}/finish`, { finished_at: new Date().toISOString(), ...(feel ? { feel } : {}) });
  p.then(() => invalidate('/profiles/'));
  return p;
}
export const setFeel = (sessionId, feel) => enqueue('PATCH', `/sessions/${sessionId}`, { feel });
export const painReport = (sessionId, body) => post(`/sessions/${sessionId}/pain-reports`, body);

// ---------- alimentação ----------
export const saveEntry = (profileId, entryId, body) => enqueue('PUT', `/profiles/${profileId}/nutrition/entries/${entryId}`, body);
export const removeEntry = (entryId) => enqueue('DELETE', `/nutrition/entries/${entryId}`);

export { get, post, put, patch, del, uuid, flush, invalidate, session };
