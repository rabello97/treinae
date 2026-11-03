import { useMemo, useState } from 'react';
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
export function useMealPlan() {
  const { s, profile } = useStore();
  const path = LIVE && profile ? `/profiles/${profile.id}/meal-plan` : null;
  const r = useRemote(path, null);
  return { plan: LIVE ? (r.error?.code === 'no_meal_plan' ? null : r.data) : s.mealPlan, loading: LIVE && r.loading, path, reload: r.reload };
}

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
  const { act, profile, showToast } = useStore();
  const { plan, loading, path } = useMealPlan();
  const [busy, setBusy] = useState(false);
  const [logged, setLogged] = useState({});

  const vary = async () => {
    haptics.tap();
    if (!LIVE) { showToast('No modo demonstração o cardápio é fixo.', { icon: 'info' }); return; }
    setBusy(true);
    try { prime(path, await live.post(`/profiles/${profile.id}/meal-plan/generate`, { vary: true })); haptics.success(); }
    catch { showToast('Sem conexão. Tente de novo.', { icon: 'alert' }); }
    setBusy(false);
  };
  const logMeal = async (m) => {
    haptics.success();
    const slot = MEAL_SLOT[m.diary_meal] || 'Lanche';
    if (LIVE) {
      const ids = m.items.map(() => live.uuid());
      try {
        await live.post(`/profiles/${profile.id}/meal-plan/meals/${m.key}/log`, { date: live.today(), entry_ids: ids });
        await act.loadProfile(profile.id);
      } catch { showToast('Sem conexão. Tente de novo.', { icon: 'alert' }); return; }
    } else {
      m.items.forEach((it) => act.addFood(slot, `mp-${it.food_id}-${it.grams}`, 1, undefined, { id: `mp-${it.food_id}-${it.grams}`, name: it.name, portion: it.measure, kcal: it.kcal, p: it.protein_g, c: it.carbs_g, g: it.fat_g }));
    }
    setLogged((x) => ({ ...x, [m.key]: true }));
    showToast(`${m.label} registrado no diário`, { icon: 'check' });
  };

  if (loading && !plan) return <Screen large title="Cardápio"><div className="section col gap-m"><Sk h={110} r={20} /><Sk h={220} r={20} /></div></Screen>;
  if (!plan) return <Screen large title="Cardápio"><div className="section"><div className="card"><Empty icon="food" title="Ainda sem cardápio" text="Responda a entrevista e ele sai na hora, dentro da sua meta." action={<Btn size="sm" onClick={() => nav.replace('diet-interview')}>Começar</Btn>} /></div></div></Screen>;
  const g = plan.goal, t = plan.totals;
  return (
    <Screen large title="Cardápio" backLabel="Alimentação">
      <div className="section" style={{ marginTop: '.5rem' }}>
        <div className="card">
          <div className="row between" style={{ alignItems: 'baseline' }}>
            <span className="num-lg tnum">{fmt(t.kcal)}<small className="t-cap"> kcal</small></span>
            <span className="t-cap tnum">meta {fmt(g.kcal)} kcal</span>
          </div>
          <div className="row gap-m mt-m">
            {[['Proteína', t.protein_g, g.protein_g], ['Carboidrato', t.carbs_g, g.carbs_g], ['Gordura', t.fat_g, g.fat_g]].map(([l, v, goal]) => (
              <div key={l} className="macro"><span className="t-cap">{l}</span><Bar thin value={v / goal} /><span className="t-cap tnum" style={{ color: 'var(--tx)' }}>{fmt(v)} <span className="dim">/ {fmt(goal)} g</span></span></div>
            ))}
          </div>
        </div>
      </div>

      {plan.meals.map((m, mi) => (
        <motion.div key={m.key} className="section" style={{ marginTop: '1.25rem' }} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ ...springOr(SPRING.default), delay: mi * 0.04 }}>
          <div className="section-h"><span className="t-h2">{m.label}</span><span className="t-cap tnum">{fmt(m.kcal)} kcal · {m.protein_g} g prot.</span></div>
          <div className="list">
            {m.items.map((it) => (
              <Tap key={it.id} className="list-row" onClick={() => nav.openSheet('meal-swap', { itemId: it.id })} aria-label={`${it.name}. Trocar`}>
                <span className="grow col" style={{ gap: 2, minWidth: 0 }}>
                  <span className="t-body" style={{ fontWeight: 500 }}>{shortFood(it.name)}</span>
                  <span className="t-cap">{nb(it.measure)}</span>
                </span>
                <span className="t-cap tnum">{fmt(it.kcal)} kcal</span>
                <Icon name="swap" size={16} className="dim" />
              </Tap>
            ))}
            <Tap className="list-row no-icon" onClick={() => !logged[m.key] && logMeal(m)} disabled={logged[m.key]}>
              <span className={`row gap-s ${logged[m.key] ? 'ok-t' : 'acc-t'}`} style={{ fontWeight: 600 }}><Icon name={logged[m.key] ? 'check' : 'plus'} size={18} />{logged[m.key] ? 'Registrado no diário' : 'Comi isso'}</span>
            </Tap>
          </div>
        </motion.div>
      ))}

      <div className="section col gap-s">
        <Btn kind="secondary" full icon="refresh" disabled={busy} onClick={vary}>{busy ? 'Montando…' : 'Outra combinação'}</Btn>
        <Btn kind="ghost" full onClick={() => nav.push('diet-interview')}>Refazer a entrevista</Btn>
        <p className="t-cap" style={{ margin: '.5rem .25rem 0' }}>Toque num alimento para trocar por outro equivalente. Valores da Tabela TACO. Para uma dieta individual, principalmente com alguma condição de saúde, procure um nutricionista.</p>
      </div>
    </Screen>
  );
}

// ---------------- Trocar alimento ----------------
export function MealSwapSheet({ entryKey, itemId }) {
  const nav = useNav();
  const { s, act, profile, showToast } = useStore();
  const { plan, path } = useMealPlan();
  const item = plan?.meals.flatMap((m) => m.items).find((i) => i.id === itemId);
  const remote = useRemote(LIVE && profile ? `/profiles/${profile.id}/meal-plan/items/${itemId}/alternatives` : null, null).data;
  const list = LIVE ? remote?.items : DEMO_ALTERNATIVES[itemId];
  const pick = async (alt) => {
    haptics.snap();
    if (LIVE) {
      try { prime(path, await live.put(`/profiles/${profile.id}/meal-plan/items/${itemId}`, { food_id: alt.food_id })); }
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
  return (
    <Sheet entryKey={entryKey} snaps={[0.66, 0.94]} title={item ? `Trocar ${shortFood(item.name).toLowerCase()}` : 'Trocar'} sub={item ? (item.role.startsWith('proteina') ? 'Com a mesma proteína, mais ou menos' : 'Com as mesmas calorias, mais ou menos') : ''}>
      <div className="col gap-s mt-s" style={{ paddingBottom: '2rem' }}>
        {!list && <><Sk h={64} r={16} /><Sk h={64} r={16} /><Sk h={64} r={16} /></>}
        {list?.length === 0 && <p className="t-sub">Não achei outra opção que combine com suas restrições.</p>}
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
