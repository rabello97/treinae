import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { useNav } from '../../nav/nav';
import { useStore, mealTotals, foodById, QS } from '../../store';
import { Screen, Btn, Tap, Ring, Bar, Avatar, Stepper, Empty, Chip } from '../../ui/kit';
import { Sheet } from '../../ui/Overlay';
import Icon from '../../ui/Icon';
import { FOODS, MEAL_SLOTS, WEEK_KCAL } from '../../data/mock';
import { haptics } from '../../lib/haptics';
import { SPRING, springOr } from '../../lib/physics';

const fmt = (n) => Math.round(n).toLocaleString('pt-BR');

// ---------------- Aba Alimentação ----------------
export default function Alimentacao() {
  const nav = useNav();
  const { s, act, profile, showToast } = useStore();
  const empty = QS.estado === 'vazio';
  const meals = empty ? { 'Café da manhã': [], 'Almoço': [], 'Lanche': [], 'Jantar': [] } : s.meals;
  const t = mealTotals(meals);
  const left = s.kcalGoal - t.kcal;
  const goals = { p: 150, c: 260, g: 70 };
  return (
    <Screen tabs tabRoot="alimentacao" large title="Alimentação" eyebrow="Hoje" left={null}
      right={<Avatar profile={profile} size={34} onClick={() => nav.openCover('conta')} />}>
      <div className="section" style={{ marginTop: '.5rem' }}>
        <div className="card">
          <div className="row" style={{ gap: '1.25rem' }}>
            <Ring size={112} stroke={11} value={t.kcal / s.kcalGoal}>
              <div className="col center" style={{ gap: 2 }}>
                <span className="num-md tnum">{fmt(Math.abs(left))}</span>
                <span className="t-cap" style={{ fontSize: '.6875rem' }}>{left >= 0 ? 'kcal restantes' : 'kcal acima'}</span>
              </div>
            </Ring>
            <div className="col grow gap-s">
              <div className="col" style={{ gap: 2 }}><span className="t-cap">Consumido</span><span className="num-md tnum">{fmt(t.kcal)} <small className="t-cap">kcal</small></span></div>
              <div className="col" style={{ gap: 2 }}><span className="t-cap">Meta do dia</span><span className="t-h3 tnum">{fmt(s.kcalGoal)} kcal</span></div>
            </div>
          </div>
          <div className="row gap-m mt-l">
            {[['Proteína', t.p, goals.p], ['Carboidrato', t.c, goals.c], ['Gordura', t.g, goals.g]].map(([l, v, g]) => (
              <div key={l} className="macro"><span className="t-cap">{l}</span><Bar thin value={v / g} /><span className="t-cap tnum" style={{ color: 'var(--tx)' }}>{v} <span className="dim">/ {g} g</span></span></div>
            ))}
          </div>
        </div>
      </div>

      {MEAL_SLOTS.map((slot) => {
        const items = meals[slot] || [];
        const kcal = items.reduce((a, it) => a + (foodById(it.food)?.kcal || 0) * it.qty, 0);
        return (
          <div className="section" key={slot} style={{ marginTop: '1.25rem' }}>
            <div className="section-h"><span className="t-h2">{slot}</span><span className="t-cap tnum">{kcal ? `${fmt(kcal)} kcal` : ''}</span></div>
            <div className="list">
              {items.map((it, idx) => {
                const f = foodById(it.food);
                return (
                  <motion.div key={it.food + idx} className="list-row no-icon" layout transition={springOr(SPRING.default)}>
                    <span className="grow col" style={{ gap: 2 }}><span className="t-body" style={{ fontWeight: 500 }}>{f.name}</span><span className="t-cap">{it.qty !== 1 ? `${it.qty.toLocaleString('pt-BR')} × ` : ''}{f.portion}</span></span>
                    <span className="t-cap tnum">{fmt(f.kcal * it.qty)} kcal</span>
                    <Tap className="close-btn" style={{ width: 28, height: 28 }} aria-label={`Remover ${f.name}`} onClick={() => {
                      act.removeFood(slot, idx); haptics.tap();
                      showToast(`${f.name} removido`, { icon: 'trash', action: { label: 'Desfazer', run: () => act.addFood(slot, it.food, it.qty) } });
                    }}><Icon name="x" size={14} stroke={2.4} /></Tap>
                  </motion.div>
                );
              })}
              <Tap className="list-row no-icon" onClick={() => nav.push('meal-add', { slot })}>
                <span className="row gap-s acc-t" style={{ fontWeight: 600 }}><Icon name="plus" size={18} />Adicionar {items.length ? 'mais' : 'alimento'}</span>
              </Tap>
            </div>
          </div>
        );
      })}

      <div className="section">
        <div className="list">
          <Tap className="list-row" onClick={() => nav.push('meal-week')}>
            <span className="ri acc"><Icon name="chart" size={17} /></span>
            <span className="grow col" style={{ gap: 2 }}><span className="t-body" style={{ fontWeight: 500 }}>Resumo da semana</span><span className="t-cap">Média de {fmt(WEEK_KCAL.reduce((a, b) => a + b) / 7)} kcal por dia</span></span>
            <Icon name="fwd" size={18} className="chev" />
          </Tap>
        </div>
        <p className="t-cap" style={{ margin: '.75rem .25rem 0' }}>Valores aproximados, com base na Tabela TACO. Para uma dieta individual, procure um nutricionista.</p>
      </div>
    </Screen>
  );
}

// ---------------- Adicionar alimento ----------------
export function MealAdd({ slot = 'Almoço' }) {
  const nav = useNav();
  const { s } = useStore();
  const [q, setQ] = useState('');
  const frequent = ['frango', 'arroz', 'ovo', 'banana', 'whey'];
  const list = useMemo(() => {
    const n = q.trim().toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
    return FOODS.filter((f) => !n || f.name.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').includes(n));
  }, [q]);
  const added = (s.meals[slot] || []).length;
  return (
    <Screen title={slot} backLabel="Alimentação" right={<Tap className="nav-btn" style={{ fontWeight: 650 }} onClick={() => nav.pop()}>Concluído</Tap>}>
      <div className="pad col gap-m">
        <label className="search"><Icon name="search" size={18} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar alimento" aria-label="Buscar alimento" autoFocus={false} /></label>
        {!q && (
          <div className="col gap-s">
            <span className="t-over">Frequentes</span>
            <div className="chips">{frequent.map((id) => <Chip key={id} onClick={() => nav.openSheet('food', { slot, food: id })}>{foodById(id).name.split(' ').slice(0, 2).join(' ')}</Chip>)}</div>
          </div>
        )}
      </div>
      <div className="section" style={{ marginTop: '1rem' }}>
        {list.length === 0 ? (
          <Empty icon="search" title="Alimento não encontrado" text="Em breve: cadastrar alimento e ler código de barras." />
        ) : (
          <div className="list">
            {list.map((f) => (
              <Tap key={f.id} className="list-row no-icon" onClick={() => nav.openSheet('food', { slot, food: f.id })}>
                <span className="grow col" style={{ gap: 2 }}><span className="t-body" style={{ fontWeight: 500 }}>{f.name}</span><span className="t-cap">{f.portion}</span></span>
                <span className="t-cap tnum">{f.kcal} kcal</span>
                <span className="ri acc" style={{ width: 28, height: 28, borderRadius: 14 }}><Icon name="plus" size={16} stroke={2.4} /></span>
              </Tap>
            ))}
          </div>
        )}
        {added > 0 && <p className="t-cap" style={{ textAlign: 'center', marginTop: '.75rem' }}>{added} {added === 1 ? 'item' : 'itens'} no {slot.toLowerCase()}</p>}
      </div>
    </Screen>
  );
}

export function FoodSheet({ entryKey, slot, food }) {
  const nav = useNav();
  const { act, showToast } = useStore();
  const f = foodById(food);
  const [qty, setQty] = useState(1);
  return (
    <Sheet entryKey={entryKey} snaps={[0.56]} title={f.name} sub={`Porção: ${f.portion}`}
      footer={<Btn full onClick={() => { act.addFood(slot, food, qty); haptics.success(); nav.closeSheet(); showToast(`Adicionado ao ${slot.toLowerCase()}`); }}>Adicionar · {fmt(f.kcal * qty)} kcal</Btn>}>
      <div className="field mt-s"><label>Quantidade de porções</label><Stepper value={qty} min={0.5} max={10} step={0.5} onChange={setQty} format={(v) => v.toLocaleString('pt-BR')} label="Porções" /></div>
      <div className="row gap-s mt-m">
        {[['kcal', f.kcal], ['Prot.', f.p], ['Carb.', f.c], ['Gord.', f.g]].map(([l, v]) => (
          <div key={l} className="stat grow center" style={{ padding: '.75rem .5rem', background: 'var(--s2)' }}><span className="t-h3 tnum">{fmt(v * qty)}{l === 'kcal' ? '' : ' g'}</span><span className="t-cap">{l}</span></div>
        ))}
      </div>
    </Sheet>
  );
}

// ---------------- Resumo semanal ----------------
export function MealWeek() {
  const { s } = useStore();
  const max = Math.max(...WEEK_KCAL, s.kcalGoal) * 1.1;
  const avg = WEEK_KCAL.reduce((a, b) => a + b) / 7;
  const days = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'];
  const within = WEEK_KCAL.filter((k) => Math.abs(k - s.kcalGoal) <= 200).length;
  return (
    <Screen large title="Resumo da semana" backLabel="Alimentação">
      <div className="section" style={{ marginTop: '.5rem' }}>
        <div className="card">
          <div className="row between"><div className="col" style={{ gap: 2 }}><span className="t-cap">Média diária</span><span className="num-lg tnum">{fmt(avg)}<small className="t-cap"> kcal</small></span></div><Chip tint>Meta {fmt(s.kcalGoal)}</Chip></div>
          <div className="bars mt-l" role="img" aria-label="Calorias por dia na semana">
            <div className="goal" style={{ bottom: `calc(1.1rem + (9rem - 1.1rem) * ${s.kcalGoal / max})` }} />
            {WEEK_KCAL.map((k, i) => (
              <div key={i} className="bcol">
                <motion.div className={`b ${Math.abs(k - s.kcalGoal) <= 200 ? 'on' : ''}`} style={{ height: `calc((100% - 1.1rem) * ${k / max})` }} initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ ...springOr(SPRING.default), delay: i * 0.04 }} />
                <span className="t-cap" style={{ fontSize: '.6875rem' }}>{days[i]}</span>
              </div>
            ))}
          </div>
          <p className="t-cap" style={{ margin: '.75rem 0 0' }}>Em destaque, os dias a até 200 kcal da meta.</p>
        </div>
      </div>
      <div className="section stat-grid">
        <div className="stat"><span className="num-md tnum">{within}/7</span><span className="t-cap">dias perto da meta</span></div>
        <div className="stat"><span className="num-md tnum">{fmt(Math.max(...WEEK_KCAL))}</span><span className="t-cap">dia com mais calorias</span></div>
      </div>
      <div className="section">
        <div className="card note-card">
          <span className="ai-badge"><Icon name="sparkle" size={18} /></span>
          <span className="t-sub">No sábado você passou da meta, e no domingo ficou bem abaixo. Distribuir melhor ajuda a recuperar do treino de pernas.</span>
        </div>
      </div>
    </Screen>
  );
}
