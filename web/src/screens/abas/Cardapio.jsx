import { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useNav, useScreen } from '../../nav/nav';
import { useStore, LIVE } from '../../store';
import { Screen, Btn, Tap, Chip, Seg, Bar, Empty, Sk } from '../../ui/kit';
import { Sheet } from '../../ui/Overlay';
import Icon from '../../ui/Icon';
import { useRemote, prime } from '../../api/remote';
import * as live from '../../api/live';
import { DIET_CATALOG, DIET_GROUPS, DEMO_ALTERNATIVES } from '../../data/diet';
import { haptics } from '../../lib/haptics';
import { SPRING, springOr } from '../../lib/physics';

const fmt = (n) => Math.round(n).toLocaleString('pt-BR');
const MEAL_SLOT = { cafe: 'Café da manhã', almoco: 'Almoço', lanche: 'Lanche', jantar: 'Jantar' };

// Cardápio atual: servidor no modo real, exemplo no demo.
// day: 0 = segunda … 6 = domingo; sem day = hoje
export function useMealPlan(day) {
  const { s, profile } = useStore();
  const base = LIVE && profile ? `/profiles/${profile.id}/meal-plan` : null;
  const path = base && (day != null ? `${base}?day=${day}` : base);
  const r = useRemote(path, null);
  return { plan: LIVE ? (r.error?.code === 'no_meal_plan' ? null : r.data) : s.mealPlan, loading: LIVE && r.loading, path, base, reload: r.reload };
}
export const WEEK_SHORT = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
export const SLOT_OF = (m) => MEAL_SLOT[m.diary_meal] || 'Lanche';

// "Comi isso": joga a refeição do cardápio no diário de hoje
export function useLogMeal() {
  const { act, profile, showToast } = useStore();
  return async (m, day) => {
    haptics.success();
    if (LIVE) {
      try {
        await live.post(`/profiles/${profile.id}/meal-plan/meals/${m.key}/log`, { date: live.today(), ...(day != null ? { day } : {}), entry_ids: m.items.map(() => live.uuid()) });
        await act.loadProfile(profile.id);
      } catch { showToast('Sem conexão. Tente de novo.', { icon: 'alert' }); return false; }
    } else {
      m.items.forEach((it) => act.addFood(SLOT_OF(m), `mp-${it.food_id}-${it.grams}`, 1, undefined, { id: `mp-${it.food_id}-${it.grams}`, name: it.name, portion: it.measure, kcal: it.kcal, p: it.protein_g, c: it.carbs_g, g: it.fat_g }));
    }
    showToast(`${m.label} registrado no diário`, { icon: 'check' });
    return true;
  };
}
export const todayIdx = () => (new Date().getDay() + 6) % 7;

// ---------------- Card na aba Alimentação ----------------
export function DietCard() {
  const nav = useNav();
  const { plan, loading } = useMealPlan();
  if (loading) return <Sk h={96} r={20} />;
  if (!plan) {
    return (
      <Tap className="card row" soft style={{ width: '100%', textAlign: 'left', boxShadow: 'inset 0 0 0 1.5px var(--acc-line)' }} onClick={() => nav.push('diet-interview')}>
        <span className="ai-badge"><Icon name="food" size={18} /></span>
        <span className="grow col" style={{ gap: 2 }}><span className="t-h3">Montar meu cardápio</span><span className="t-cap">Entrevista de 1 minuto sobre o que você come. O cardápio já sai dentro da sua meta.</span></span>
        <Icon name="fwd" size={18} className="chev dim" />
      </Tap>
    );
  }
  const h = new Date().getHours();
  const next = plan.meals.find((m) => ({ cafe: 10, lanche_manha: 11, almoco: 15, lanche: 18, jantar: 22, ceia: 24 }[m.key] > h)) || plan.meals[0];
  return (
    <Tap className="card col" soft style={{ width: '100%', textAlign: 'left', gap: '.5rem' }} onClick={() => nav.push('meal-plan')}>
      <div className="row between"><span className="t-over">Seu cardápio · {fmt(plan.totals.kcal)} kcal</span><Icon name="fwd" size={18} className="chev dim" /></div>
      <span className="t-h3">Próxima: {next.label}</span>
      <span className="t-sub ell" style={{ whiteSpace: 'normal', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{next.items.map((i) => i.name).join(', ')}</span>
    </Tap>
  );
}

// ---------------- Entrevista ----------------
const STEPS = 5;
const RESTR = [{ v: 'nenhuma', l: 'Nenhuma' }, { v: 'vegetariano', l: 'Vegetariano' }, { v: 'vegano', l: 'Vegano' }, { v: 'sem_lactose', l: 'Sem lactose' }, { v: 'sem_gluten', l: 'Sem glúten' }];
const okFor = (f, r) => !(r.includes('vegano') && !f.vegan) && !(r.includes('vegetariano') && !f.veg) && !(r.includes('sem_lactose') && f.lactose) && !(r.includes('sem_gluten') && f.gluten);

export function DietInterview() {
  const nav = useNav();
  const { canBack } = useScreen();
  const { s, act, profile, showToast } = useStore();
  const prev = s.dietPrefs || {};
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);
  const [a, setA] = useState({ meals: prev.meals_per_day || 4, restr: prev.restrictions || [], likes: prev.likes || [], dislikes: prev.dislikes || [], budget: prev.budget || 'moderado', routine: prev.routine || 'cozinho' });
  const [busy, setBusy] = useState(false);
  const toggle = (k, v) => { haptics.tap(); setA((x) => ({ ...x, [k]: x[k].includes(v) ? x[k].filter((y) => y !== v) : [...x[k], v] })); };
  const pool = useMemo(() => DIET_CATALOG.filter((f) => okFor(f, a.restr)), [a.restr]);
  const titles = ['Quantas refeições por dia?', 'Alguma restrição?', 'O que você come no dia a dia?', 'Algo que você não come?', 'Orçamento e rotina'];
  const subs = ['Conte as que você faz de verdade, não as ideais.', 'O cardápio só usa o que combina com isso.', 'Marque o que costuma ter em casa. Quanto mais, mais variado fica.', 'Opcional. Isso nunca vai aparecer no seu cardápio.', 'Para escolher alimentos que cabem no seu bolso e no seu dia.'];
  const valid = [true, true, a.likes.length >= 3, true, true][step];

  const finish = async () => {
    const prefs = { meals_per_day: a.meals, restrictions: a.restr.filter((r) => r !== 'nenhuma'), likes: a.likes.filter((id) => pool.some((f) => f.id === id)), dislikes: a.dislikes, budget: a.budget, routine: a.routine };
    act.set({ dietPrefs: prefs });
    if (!LIVE) { haptics.success(); nav.replace('meal-plan', { fresh: true }); return; }
    setBusy(true);
    try {
      await live.put(`/profiles/${profile.id}/nutrition/preferences`, prefs);
      const plan = await live.post(`/profiles/${profile.id}/meal-plan/generate`, {});
      prime(`/profiles/${profile.id}/meal-plan`, plan);
      haptics.success(); nav.replace('meal-plan', { fresh: true });
    } catch (e) {
      setBusy(false);
      showToast(e?.code === 'consent_required' ? 'Aceite o uso dos dados de saúde no perfil primeiro.' : 'Sem conexão. Suas respostas estão aqui; tente de novo.', { icon: 'alert' });
    }
  };
  const next = () => { if (step < STEPS - 1) { haptics.tap(); setDir(1); setStep(step + 1); } else finish(); };
  const back = () => { if (step > 0) { setDir(-1); setStep(step - 1); } else nav.pop(); };

  return (
    <Screen
      left={(step > 0 || canBack) ? <Tap className="nav-btn icon-only" onClick={back} aria-label="Voltar"><Icon name="back" size={20} /></Tap> : null}
      right={<span className="t-cap tnum" style={{ padding: '0 .75rem' }}>{step + 1}/{STEPS}</span>}
      footer={<Btn full disabled={!valid || busy} onClick={next}>{busy ? 'Montando…' : step === STEPS - 1 ? 'Montar meu cardápio' : step === 2 && !valid ? `Marque pelo menos ${3 - a.likes.length}` : 'Continuar'}</Btn>}>
      <div className="pad" style={{ position: 'absolute', top: 'calc(var(--sat) + 1.1rem)', left: '3.5rem', right: '3.5rem', zIndex: 31 }}>
        <div className="progress-steps" aria-label={`Passo ${step + 1} de ${STEPS}`}>
          {Array.from({ length: STEPS }, (_, k) => <i key={k}><motion.b initial={false} animate={{ scaleX: k <= step ? 1 : 0 }} transition={springOr(SPRING.default)} /></i>)}
        </div>
      </div>
      <AnimatePresence mode="popLayout" initial={false} custom={dir}>
        <motion.div key={step} custom={dir} initial={{ x: dir * 60, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: -dir * 60, opacity: 0 }} transition={springOr(SPRING.default)}>
          <div className="pad col gap-s" style={{ paddingTop: '1rem' }}>
            <h1 className="t-title" style={{ margin: 0 }}>{titles[step]}</h1>
            <p className="t-sub" style={{ margin: 0 }}>{subs[step]}</p>
          </div>
          <div className="section" style={{ marginTop: '1.25rem' }}>
            {step === 0 && (
              <div className="col gap-s">
                {[[3, 'Café, almoço e jantar'], [4, 'Com um lanche à tarde'], [5, 'Com lanche de manhã e à tarde'], [6, 'Com ceia antes de dormir']].map(([n, d]) => (
                  <Tap key={n} className={`opt ${a.meals === n ? 'on' : ''}`} onClick={() => { haptics.tap(); setA((x) => ({ ...x, meals: n })); }} role="radio" aria-checked={a.meals === n}>
                    <span className="oico num-md tnum" style={{ fontSize: '1.125rem' }}>{n}</span>
                    <span className="grow col" style={{ gap: 2 }}><span className="t-h3">{n} refeições</span><span className="t-cap">{d}</span></span>
                    <span className={`check ${a.meals === n ? 'on' : ''}`}>{a.meals === n && <Icon name="check" size={14} stroke={3} />}</span>
                  </Tap>
                ))}
              </div>
            )}
            {step === 1 && (
              <div className="chips wrap" style={{ padding: 0, margin: 0 }}>
                {RESTR.map((r) => <Chip key={r.v} on={r.v === 'nenhuma' ? a.restr.length === 0 : a.restr.includes(r.v)} onClick={() => { haptics.tap(); setA((x) => ({ ...x, restr: r.v === 'nenhuma' ? [] : x.restr.includes(r.v) ? x.restr.filter((y) => y !== r.v) : [...x.restr, r.v] })); }}>{r.l}</Chip>)}
              </div>
            )}
            {step === 2 && (
              <div className="col gap-l">
                {DIET_GROUPS.map((g) => {
                  const items = pool.filter((f) => f.group === g);
                  if (!items.length) return null;
                  return (
                    <div key={g} className="col gap-s">
                      <span className="t-over">{g}</span>
                      <div className="chips wrap" style={{ padding: 0, margin: 0 }}>{items.map((f) => <Chip key={f.id} on={a.likes.includes(f.id)} onClick={() => toggle('likes', f.id)}>{shortFood(f.name)}</Chip>)}</div>
                    </div>
                  );
                })}
              </div>
            )}
            {step === 3 && (
              <div className="chips wrap" style={{ padding: 0, margin: 0 }}>
                {pool.filter((f) => !a.likes.includes(f.id)).map((f) => <Chip key={f.id} on={a.dislikes.includes(f.id)} onClick={() => toggle('dislikes', f.id)}>{shortFood(f.name)}</Chip>)}
              </div>
            )}
            {step === 4 && (
              <div className="col gap-l">
                <div className="field"><label>Orçamento com comida</label><Seg options={[{ value: 'economico', label: 'Econômico' }, { value: 'moderado', label: 'Moderado' }, { value: 'livre', label: 'Livre' }]} value={a.budget} onChange={(v) => setA((x) => ({ ...x, budget: v }))} label="Orçamento" /></div>
                <div className="field"><label>No dia a dia você…</label><Seg options={[{ value: 'cozinho', label: 'Cozinha' }, { value: 'marmita', label: 'Leva marmita' }, { value: 'pratico', label: 'Quer prático' }]} value={a.routine} onChange={(v) => setA((x) => ({ ...x, routine: v }))} label="Rotina" /></div>
                <div className="card row" style={{ alignItems: 'flex-start' }}><Icon name="info" size={20} className="acc-t" style={{ flexShrink: 0 }} /><span className="t-sub">O cardápio fica dentro da sua meta de {fmt(s.kcalGoal)} kcal, com os alimentos que você marcou e valores da Tabela TACO.</span></div>
              </div>
            )}
          </div>
          <div className="footer-space" />
        </motion.div>
      </AnimatePresence>
    </Screen>
  );
}
const shortFood = (n) => n;
const nb = (m) => m.replace(/ (g|ml)\)$/, '\u00a0$1)');

// ---------------- Cardápio ----------------
export function MealPlan() {
  const nav = useNav();
  const { s, act, profile, showToast } = useStore();
  const [day, setDay] = useState(todayIdx);
  const { plan, loading, base } = useMealPlan(day);
  const [busy, setBusy] = useState(false);
  const [logged, setLogged] = useState({});
  const week = (plan?.days || 1) > 1;
  const isToday = !week || day === todayIdx();
  const shared = plan?.shared_with || [];
  const others = (s.profiles || []).filter((p) => p.id !== profile?.id);

  const regenerate = async (body, msg) => {
    if (!LIVE) { showToast('No modo demonstração o cardápio é fixo.', { icon: 'info' }); return; }
    setBusy(true);
    try {
      await live.post(`/profiles/${profile.id}/meal-plan/generate?day=${day}`, body);
      prime(base, undefined); // recarrega todos os dias e a lista de compras
      act.loadProfile(profile.id); // meta do diário igual à do cardápio
      haptics.success(); if (msg) showToast(msg, { icon: 'check' });
    } catch (e) { showToast(e?.code === 'not_found' || e?.status === 404 ? 'Não tenho acesso ao perfil dessa pessoa.' : 'Sem conexão. Tente de novo.', { icon: 'alert' }); }
    setBusy(false);
  };
  const toggleMember = async (p) => {
    const ids = shared.map((x) => x.profile_id);
    const on = ids.includes(p.id);
    const next = on ? ids.filter((x) => x !== p.id) : [...ids, p.id];
    const ok = await nav.confirm(on
      ? { title: `Separar o cardápio de ${p.name}?`, message: `Gera uma semana nova só para ${profile.name}. O cardápio de ${p.name} continua como está.`, confirm: 'Separar' }
      : { title: `Cozinhar junto com ${p.name}?`, message: `Gera a semana com a mesma comida para os dois, cada um com a porção da própria meta. O cardápio atual de ${p.name} é substituído.`, confirm: 'Gerar semana' });
    if (ok) regenerate({ with: next }, on ? 'Cardápio separado' : `Cardápio da semana para ${[profile.name, p.name].join(' e ')}`);
  };
  const log = useLogMeal();
  const logMeal = async (m) => { if (await log(m, week ? day : undefined)) setLogged((x) => ({ ...x, [`${day}:${m.key}`]: true })); };

  if (loading && !plan) return <Screen large title="Cardápio"><div className="section col gap-m"><Sk h={110} r={20} /><Sk h={220} r={20} /></div></Screen>;
  if (!plan) return <Screen large title="Cardápio"><div className="section"><div className="card"><Empty icon="food" title="Ainda sem cardápio" text="Responda a entrevista e ele sai na hora, dentro da sua meta." action={<Btn size="sm" onClick={() => nav.replace('diet-interview')}>Começar</Btn>} /></div></div></Screen>;
  const g = plan.goal, t = plan.totals;
  return (
    <Screen large title={week ? 'Cardápio da semana' : 'Cardápio'} backLabel="Alimentação"
      right={<Tap className="nav-btn" onClick={() => nav.push('shopping')}>Compras</Tap>}>
      {week ? (
        <div className="chips" style={{ marginTop: '.25rem' }} role="tablist" aria-label="Dia da semana">
          {WEEK_SHORT.map((d, k) => (
            <Chip key={d} on={k === day} onClick={() => setDay(k)}>{k === todayIdx() ? `${d} · hoje` : d}</Chip>
          ))}
        </div>
      ) : LIVE && (
        <div className="section" style={{ marginTop: '.25rem' }}>
          <Tap className="card row" soft style={{ width: '100%', textAlign: 'left', boxShadow: 'inset 0 0 0 1.5px var(--acc-line)' }} onClick={() => regenerate({}, 'Cardápio da semana pronto')} disabled={busy}>
            <span className="ai-badge"><Icon name="calendar" size={18} /></span>
            <span className="grow col" style={{ gap: 2 }}><span className="t-h3">{busy ? 'Montando…' : 'Montar a semana inteira'}</span><span className="t-cap">Segunda a domingo, com variação e lista de compras.</span></span>
          </Tap>
        </div>
      )}

      {LIVE && plan.goal_changed && (
        <div className="section" style={{ marginTop: '.75rem' }}>
          <Tap className="card row" soft style={{ width: '100%', textAlign: 'left', boxShadow: 'inset 0 0 0 1.5px var(--acc-line)' }} disabled={busy}
            onClick={() => regenerate(shared.length ? { with: shared.map((x) => x.profile_id) } : {}, 'Cardápio refeito com a meta nova')}>
            <span className="ai-badge"><Icon name="refresh" size={18} /></span>
            <span className="grow col" style={{ gap: 2 }}><span className="t-h3">{busy ? 'Refazendo…' : `Sua meta agora é ${fmt(plan.current_goal.kcal)} kcal`}</span><span className="t-cap">Este cardápio foi montado para {fmt(plan.goal.kcal)} kcal. Toque para refazer a semana{shared.length ? ' da casa' : ''} na meta nova.</span></span>
          </Tap>
        </div>
      )}
      <div className="section" style={{ marginTop: '.75rem' }}>
        <div className="card">
          {shared.length > 0 && <span className="t-over acc-t" style={{ display: 'block', marginBottom: '.375rem' }}>Comida da casa · com {shared.map((x) => x.name).join(', ')} · porção de {profile.name}</span>}
          <div className="row between" style={{ alignItems: 'baseline' }}>
            <span className="num-lg tnum">{fmt(t.kcal)}<small className="t-cap"> kcal</small></span>
            <span className="t-cap tnum">meta {fmt(g.kcal)} kcal</span>
          </div>
          <div className="row gap-m mt-m">
            {[['Proteína', t.protein_g, g.protein_g], ['Carboidrato', t.carbs_g, g.carbs_g], ['Gordura', t.fat_g, g.fat_g]].map(([l, v, goal]) => (
              <div key={l} className="macro"><span className="t-cap">{l}</span><Bar thin value={v / goal} /><span className="t-cap tnum" style={{ color: 'var(--tx)' }}>{fmt(v)} <span className="dim">/ {fmt(goal)} g</span></span></div>
            ))}
          </div>
          {plan.quality && (
            <div className="row gap-m mt-m t-cap" style={{ flexWrap: 'wrap' }}>
              <span className="row gap-xs"><Icon name={plan.quality.fiber_g >= plan.quality.fiber_goal_g * 0.9 ? 'check' : 'info'} size={14} className={plan.quality.fiber_g >= plan.quality.fiber_goal_g * 0.9 ? 'acc-t' : ''} />Fibra {plan.quality.fiber_g} g <span className="dim">/ {plan.quality.fiber_goal_g} g</span></span>
              <span className="row gap-xs"><Icon name={plan.quality.fruits_veg_g >= 400 ? 'check' : 'info'} size={14} className={plan.quality.fruits_veg_g >= 400 ? 'acc-t' : ''} />Frutas e verduras {plan.quality.fruits_veg_g} g <span className="dim">/ 400 g</span></span>
            </div>
          )}
        </div>
      </div>

      {plan.meals.map((m, mi) => {
        const done = logged[`${day}:${m.key}`];
        return (
          <motion.div key={`${day}:${m.key}`} className="section" style={{ marginTop: '1.25rem' }} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ ...springOr(SPRING.default), delay: mi * 0.04 }}>
            <div className="section-h"><span className="t-h2">{m.label}</span><span className="t-cap tnum">{fmt(m.kcal)} kcal · {m.protein_g} g prot.</span></div>
            <div className="list">
              {m.items.map((it) => (
                <Tap key={it.id} className="list-row" onClick={() => nav.openSheet('meal-swap', { itemId: it.id, day: week ? day : undefined })} aria-label={`${it.name}. Trocar`}>
                  <span className="grow col" style={{ gap: 2, minWidth: 0 }}>
                    <span className="t-body" style={{ fontWeight: 500 }}>{shortFood(it.name)}</span>
                    <span className="t-cap">{nb(it.measure)}</span>
                  </span>
                  <span className="t-cap tnum">{fmt(it.kcal)} kcal</span>
                  <Icon name="swap" size={16} className="dim" />
                </Tap>
              ))}
              {isToday && (
                <Tap className="list-row no-icon" onClick={() => !done && logMeal(m)} disabled={done}>
                  <span className={`row gap-s ${done ? 'ok-t' : 'acc-t'}`} style={{ fontWeight: 600 }}><Icon name={done ? 'check' : 'plus'} size={18} />{done ? 'Registrado no diário' : 'Comi isso'}</span>
                </Tap>
              )}
            </div>
          </motion.div>
        );
      })}

      {LIVE && others.length > 0 && (
        <div className="section" style={{ marginTop: '1.5rem' }}>
          <div className="section-h"><span className="t-h2">Quem come junto</span></div>
          <p className="t-cap" style={{ margin: '0 .25rem .625rem' }}>Mesma comida para a casa, cada um com a porção da própria meta. A lista de compras soma todo mundo.</p>
          <div className="chips wrap" style={{ padding: 0, margin: 0 }}>
            {others.map((p) => { const on = shared.some((x) => x.profile_id === p.id); return <Chip key={p.id} on={on} onClick={() => !busy && toggleMember(p)}>{on ? '✓ ' : '+ '}{p.name}</Chip>; })}
          </div>
        </div>
      )}

      <div className="section col gap-s">
        <Btn kind="secondary" full icon="refresh" disabled={busy} onClick={() => { haptics.tap(); regenerate({ vary: true, ...(shared.length ? { with: shared.map((x) => x.profile_id) } : {}) }); }}>{busy ? 'Montando…' : week ? 'Outra semana' : 'Outra combinação'}</Btn>
        <Btn kind="ghost" full onClick={() => nav.push('diet-interview')}>Refazer a entrevista</Btn>
        <p className="t-cap" style={{ margin: '.5rem .25rem 0' }}>Toque num alimento para trocar ou tirar{shared.length ? ' (vale para todos da casa)' : ''}; o resto do dia se ajusta para fechar a meta. Valores da Tabela TACO. Para uma dieta individual, principalmente com alguma condição de saúde, procure um nutricionista.</p>
      </div>
    </Screen>
  );
}

// ---------------- Lista de compras ----------------
const loadChecked = (k) => { try { return JSON.parse(localStorage.getItem(k) || '{}'); } catch { return {}; } };
export function Shopping() {
  const { s, profile, showToast } = useStore();
  const [range, setRange] = useState('semana');
  const from = range === 'semana' ? 0 : todayIdx();
  const { plan } = useMealPlan();
  const r = useRemote(LIVE && profile ? `/profiles/${profile.id}/meal-plan/shopping?from=${from}&to=6` : null, null);
  const demo = useMemo(() => {
    if (LIVE || !s.mealPlan) return null;
    const by = new Map();
    s.mealPlan.meals.flatMap((m) => m.items).forEach((it) => { const x = by.get(it.name) || { food_id: it.food_id, name: it.name, n: 0, measure: it.measure }; x.n += 7 - from; by.set(it.name, x); });
    return { people: [profile?.name || 'Você'], groups: [{ group: 'Semana', items: [...by.values()].map((x) => ({ food_id: x.food_id, name: x.name, buy: `${x.n}× ${x.measure.replace(/^[\d¼½¾×\s]+/, '')}` })) }], extras: [] };
  }, [s.mealPlan, from]);
  const data = LIVE ? r.data : demo;
  const key = `treinae.compras.${plan?.id || 'demo'}.${from}`;
  const [checked, setChecked] = useState(() => loadChecked(key));
  useEffect(() => { setChecked(loadChecked(key)); }, [key]);
  const toggle = (id) => { haptics.tap(); setChecked((c) => { const n = { ...c, [id]: !c[id] }; try { localStorage.setItem(key, JSON.stringify(n)); } catch { /* ok */ } return n; }); };
  const items = data?.groups.flatMap((g) => g.items) || [];
  const left = items.filter((i) => !checked[i.food_id]).length;
  const share = async () => {
    const text = [`Lista de compras (${data.people.join(' e ')})`, ...data.groups.flatMap((g) => [``, g.group.toUpperCase(), ...g.items.map((i) => `${checked[i.food_id] ? '✓' : '•'} ${i.name}: ${i.buy}`)]), ...(data.extras?.length ? ['', ...data.extras.map((x) => `• ${x}`)] : [])].join('\n');
    try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); showToast('Lista copiada', { icon: 'copy' }); } } catch { /* cancelado */ }
  };
  return (
    <Screen large title="Lista de compras" backLabel="Cardápio" right={data && <Tap className="nav-btn" onClick={share}>Enviar</Tap>}>
      <div className="pad"><Seg value={range} onChange={setRange} options={[{ value: 'semana', label: 'Semana toda' }, { value: 'resto', label: 'De hoje a domingo' }]} /></div>
      {!data && (r.error ? <div className="section"><div className="card"><Empty icon="food" title="Sem cardápio da semana" text="Monte o cardápio primeiro; a lista sai dele." /></div></div> : <div className="section col gap-m"><Sk h={80} r={16} /><Sk h={160} r={16} /></div>)}
      {data && (
        <>
          <p className="t-sub pad" style={{ margin: '.75rem 0 0' }}>Para {data.people.join(' e ')}. {left ? `Faltam ${left} de ${items.length} itens.` : 'Tudo no carrinho.'} Arroz e feijão estão em peso cru.</p>
          {data.groups.map((g) => (
            <div key={g.group} className="section" style={{ marginTop: '1.25rem' }}>
              <div className="section-h"><span className="t-h2">{g.group}</span></div>
              <div className="list">
                {g.items.map((i) => (
                  <Tap key={i.food_id} className="list-row" onClick={() => toggle(i.food_id)} role="checkbox" aria-checked={!!checked[i.food_id]}>
                    <span className={`check sq ${checked[i.food_id] ? 'on' : ''}`}>{checked[i.food_id] && <Icon name="check" size={14} stroke={3} />}</span>
                    <span className="grow col" style={{ gap: 2, minWidth: 0, opacity: checked[i.food_id] ? 0.45 : 1, textDecoration: checked[i.food_id] ? 'line-through' : 'none' }}>
                      <span className="t-body" style={{ fontWeight: 500 }}>{i.name}</span>
                      {i.note && <span className="t-cap">{i.note}</span>}
                    </span>
                    <span className="t-h3 tnum" style={{ opacity: checked[i.food_id] ? 0.45 : 1 }}>{i.buy}</span>
                  </Tap>
                ))}
              </div>
            </div>
          ))}
          {data.extras?.length > 0 && <p className="t-cap pad" style={{ marginTop: '1rem' }}>Também: {data.extras.join(', ')}.</p>}
        </>
      )}
    </Screen>
  );
}

// ---------------- Trocar alimento ----------------
export function MealSwapSheet({ entryKey, itemId, day }) {
  const nav = useNav();
  const { s, act, profile, showToast } = useStore();
  const { plan, path, base } = useMealPlan(day);
  const item = plan?.meals.flatMap((m) => m.items).find((i) => i.id === itemId);
  const remote = useRemote(LIVE && profile ? `/profiles/${profile.id}/meal-plan/items/${itemId}/alternatives` : null, null).data;
  const list = LIVE ? remote?.items : DEMO_ALTERNATIVES[itemId];
  const pick = async (alt) => {
    haptics.snap();
    if (LIVE) {
      try { const v = await live.put(`/profiles/${profile.id}/meal-plan/items/${itemId}`, { food_id: alt.food_id }); prime(base, undefined); prime(path, v); }
      catch { showToast('Sem conexão. Tente de novo.', { icon: 'alert' }); return; }
    } else {
      const meals = s.mealPlan.meals.map((m) => ({ ...m, items: m.items.map((i) => (i.id === itemId ? { ...i, ...alt, id: i.id } : i)) }));
      meals.forEach((m) => { m.kcal = m.items.reduce((a, i) => a + i.kcal, 0); });
      const all = meals.flatMap((m) => m.items);
      act.set({ mealPlan: { ...s.mealPlan, meals, totals: { kcal: all.reduce((a, i) => a + i.kcal, 0), protein_g: Math.round(all.reduce((a, i) => a + i.protein_g, 0)), carbs_g: Math.round(all.reduce((a, i) => a + i.carbs_g, 0)), fat_g: Math.round(all.reduce((a, i) => a + i.fat_g, 0)) } } });
    }
    nav.closeSheet();
    showToast(`Trocado por ${shortFood(alt.name)}`, { icon: 'swap' });
  };
  const remove = async () => {
    haptics.tap();
    if (!LIVE) { showToast('No modo demonstração o cardápio é fixo.', { icon: 'info' }); return; }
    try { const v = await live.del(`/profiles/${profile.id}/meal-plan/items/${itemId}`); prime(base, undefined); prime(path, v); }
    catch (e) { showToast(e?.code === 'last_item' ? 'A refeição precisa de pelo menos um alimento.' : 'Sem conexão. Tente de novo.', { icon: 'alert' }); return; }
    nav.closeSheet();
    showToast(`${shortFood(item?.name || 'Alimento')} saiu do cardápio; o resto do dia foi ajustado`, { icon: 'trash' });
  };
  return (
    <Sheet entryKey={entryKey} snaps={[0.66, 0.94]} title={item ? `Trocar ${shortFood(item.name).toLowerCase()}` : 'Trocar'} sub={item ? (item.role.startsWith('proteina') ? 'Com a mesma proteína, mais ou menos' : 'Com as mesmas calorias, mais ou menos') : ''}>
      <div className="col gap-s mt-s" style={{ paddingBottom: '2rem' }}>
        {!list && <><Sk h={64} r={16} /><Sk h={64} r={16} /><Sk h={64} r={16} /></>}
        {list?.length === 0 && <p className="t-sub">Não achei outra opção que combine com suas restrições.</p>}
        {item && <Btn kind="danger" full icon="trash" onClick={remove}>Tirar {shortFood(item.name).toLowerCase()} do cardápio</Btn>}
        {list?.map((alt, k) => (
          <motion.div key={alt.food_id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ ...springOr(SPRING.default), delay: k * 0.03 }}>
            <Tap className="card row" style={{ width: '100%', textAlign: 'left', background: 'var(--s1)' }} onClick={() => pick(alt)}>
              <span className="grow col" style={{ gap: 2, minWidth: 0 }}><span className="t-h3">{shortFood(alt.name)}</span><span className="t-cap">{nb(alt.measure)}</span></span>
              <span className="col" style={{ alignItems: 'flex-end', gap: 2 }}><span className="t-h3 tnum">{fmt(alt.kcal)} kcal</span><span className="t-cap tnum">{fmt(alt.protein_g)} g prot.</span></span>
            </Tap>
          </motion.div>
        ))}
      </div>
    </Sheet>
  );
}
