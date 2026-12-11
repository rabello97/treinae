import { useNav } from '../../nav/nav';
import { useStore, workoutStats, mealTotals, QS, LIVE } from '../../store';
import { useRemote, prime } from '../../api/remote';
import { Screen, Avatar, Btn, Tap, ExArt, Ring, Bar, OfflineBanner, Sk, Empty, Chip } from '../../ui/kit';
import Icon from '../../ui/Icon';
import { exById, placeLabel } from '../../data/exercises';
import { useState } from 'react';
import { useMealPlan, useLogMeal, SLOT_OF } from './Cardapio';
import { useMeasurements } from './Medidas';
import * as liveApi from '../../api/live';
import { haptics } from '../../lib/haptics';

const fmtKg = (n) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const daysSince = (d) => Math.floor((new Date(liveApi.today()) - new Date(d)) / 86400000);

function CheckRow({ done, title, sub, onCheck, onOpen, checkLabel }) {
  return (
    <div className="list-row" style={{ paddingLeft: '.25rem' }}>
      <Tap aria-label={checkLabel} onClick={onCheck} style={{ width: 44, height: 44, display: 'grid', placeItems: 'center', flex: 'none' }} disabled={!onCheck}>
        <span className={`check ${done ? 'on' : ''}`} style={{ width: '1.625rem', height: '1.625rem' }}>{done && <Icon name="check" size={15} stroke={3} />}</span>
      </Tap>
      <Tap className="row grow" onClick={onOpen} style={{ gap: '.5rem', minWidth: 0, textAlign: 'left', justifyContent: 'flex-start' }}>
        <span className="grow col" style={{ gap: 2, minWidth: 0, opacity: done ? 0.55 : 1 }}>
          <span className="t-body" style={{ fontWeight: 600 }}>{title}</span>
          {sub && <span className="t-cap">{sub}</span>}
        </span>
        {onOpen && <Icon name="fwd" size={16} className="chev dim" />}
      </Tap>
    </div>
  );
}

// O dia em uma lista: treino (ou caminhada no descanso), próxima refeição, proteína e pesagem.
function DayChecklist({ today, restDay, trainedToday, inProgress, streak = 0 }) {
  const nav = useNav();
  const { s, profile } = useStore();
  const { plan } = useMealPlan();
  const logMeal = useLogMeal();
  const { summary } = useMeasurements();
  const [busy, setBusy] = useState(false);
  const walkKey = `treinae.caminhada.${profile.id}.${liveApi.today()}`;
  const [walk, setWalk] = useState(() => { try { return localStorage.getItem(walkKey) === '1'; } catch { return false; } });
  const totals = mealTotals(s.meals);
  const pGoal = (s.macroGoal || { p: 150 }).p;
  const meals = plan?.meals || [];
  const loggedSlot = (m) => (s.meals[SLOT_OF(m)] || []).length > 0;
  const next = meals.find((m) => !loggedSlot(m));
  const mealsDone = meals.filter(loggedSlot).length;
  const w = summary.latest.weight_kg;
  const age = w ? daysSince(w.date) : null;
  const weighDue = !w || age >= 7;

  const rows = [];
  if (restDay) {
    rows.push({ key: 'walk', done: walk || trainedToday, title: trainedToday ? 'Treino feito' : 'Descanso ativo: caminhada de 30 min', sub: trainedToday ? `Treino ${today.id} · ${today.name}` : 'Ajuda no gasto do dia sem cansar para o próximo treino',
      onCheck: trainedToday ? null : () => { const v = !walk; setWalk(v); try { localStorage.setItem(walkKey, v ? '1' : '0'); } catch { /* ok */ } if (v) haptics.success(); },
      checkLabel: walk ? 'Desmarcar caminhada' : 'Marcar caminhada feita' });
  } else {
    rows.push({ key: 'train', done: trainedToday, title: trainedToday ? `Treino ${today.id} feito` : `Treino ${today.id} · ${today.name}`, sub: trainedToday ? 'Bom trabalho' : inProgress ? 'Em andamento · toque para continuar' : `${today.exercises.length} exercícios · ~${today.minutes} min`,
      onOpen: () => nav.push('workout', { id: today.id }), checkLabel: 'Abrir a ficha do treino', onCheck: trainedToday ? null : () => nav.push('workout', { id: today.id }) });
  }
  if (plan) {
    rows.push({ key: 'meal', done: !next, title: next ? `${next.label}: ${next.items.slice(0, 3).map((i) => i.name).join(', ')}${next.items.length > 3 ? '…' : ''}` : 'Refeições do dia registradas',
      sub: `${mealsDone} de ${meals.length} refeições${next ? ` · ${Math.round(next.kcal)} kcal, ${next.protein_g} g de proteína` : ''}`,
      onCheck: next && !busy ? async () => { setBusy(true); await logMeal(next); setBusy(false); } : null, checkLabel: next ? `Comi ${next.label.toLowerCase()} do cardápio` : '',
      onOpen: () => nav.setTab('alimentacao') });
  } else {
    rows.push({ key: 'meal', done: false, title: 'Montar o cardápio da semana', sub: '1 minuto de perguntas · sai com lista de compras', onOpen: () => nav.push('diet-interview'), onCheck: () => nav.push('diet-interview'), checkLabel: 'Montar cardápio' });
  }
  rows.push({ key: 'prot', done: totals.p >= pGoal, title: totals.p >= pGoal ? 'Proteína do dia batida' : `Faltam ${Math.round(pGoal - totals.p)} g de proteína`, sub: `${Math.round(totals.p)} de ${pGoal} g`, onOpen: () => nav.setTab('alimentacao'), checkLabel: 'Proteína do dia' });
  if (weighDue || age === 0) {
    rows.push({ key: 'weigh', done: age === 0, title: age === 0 ? `Pesagem feita · ${fmtKg(w.value)} kg` : 'Pesagem da semana', sub: age === 0 ? (w.delta != null ? `${w.delta > 0 ? '+' : ''}${fmtKg(w.delta)} kg desde o início` : 'Primeiro registro') : 'De manhã, em jejum, depois do banheiro', onOpen: () => nav.push('measure-add'), onCheck: age === 0 ? null : () => nav.push('measure-add'), checkLabel: 'Registrar peso' });
  }
  // cada refeição do cardápio conta como um item feito
  const mealExtra = plan ? Math.max(0, meals.length - 1) : 0;
  const done = rows.filter((r) => r.done && r.key !== 'meal').length + (plan ? mealsDone : 0);
  const total = rows.length + mealExtra;
  return (
    <div className="section" style={{ marginTop: '1rem' }}>
      <div className="section-h"><span className="t-h2">Seu dia</span><span className="t-cap tnum">{done} de {total} feitos</span></div>
      {streak > 0 && <p className="t-cap row gap-xs" style={{ margin: '-.25rem .25rem .5rem' }}><Icon name="flame" size={15} className="acc-t" /><b className="tnum" style={{ color: 'var(--tx)' }}>{streak} {streak === 1 ? 'dia' : 'dias'} seguidos</b> treinando ou batendo a proteína</p>}
      <div className="list">{rows.map(({ key, ...r }) => <CheckRow key={key} {...r} />)}</div>
    </div>
  );
}

const WD = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const DAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

export function greeting(d = new Date()) {
  const h = d.getHours();
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
}

export default function Hoje() {
  const nav = useNav();
  const { s, act, profile } = useStore();
  const now = new Date();
  const remote = useRemote(LIVE && profile ? `/profiles/${profile.id}/today` : null, null);
  const t = remote.data;
  const loading = QS.estado === 'carregando' || (LIVE && remote.loading && !s.plan.length);
  const noPlan = LIVE && !s.plan.length && !loading;
  // modo real: o servidor decide o treino do dia pela rotação A→B→C→D e pelos dias escolhidos
  const restDay = LIVE && t && !t.today_workout;
  const todayCode = LIVE ? (t?.today_workout?.code || t?.next_workout?.code) : null;
  const today = (LIVE ? s.plan.find((x) => x.id === todayCode) : null) || s.plan[0];
  const empty = QS.estado === 'vazio' || (LIVE && t && !t.has_history && !restDay);
  const w = s.workout;
  const st = workoutStats(w);
  const totals = mealTotals(s.meals);
  const macros = s.macroGoal || { p: 150, c: 260, g: 70 };

  // semana começando na segunda
  const monday = new Date(now); monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  const planned = [0, 3, 5]; // índices (seg=0) com treino além de hoje
  const todayIdx = (now.getDay() + 6) % 7;

  const start = () => { act.startWorkout(today.id); nav.openCover('exec'); };
  const weekDays = LIVE && t ? t.week.days : null;
  const streak = LIVE && t ? t.streak_days : profile?.streak;
  const lvl = LIVE && t ? t.level : null;
  const note = LIVE ? (t?.coach_note || s.planMeta?.coachNote) : 'Hoje o foco é peito. Subi 2,5 kg no supino reto porque você fechou todas as repetições na semana passada.';
  const nextLabel = LIVE ? (t?.next_workout ? `${t.next_workout.weekday} · Treino ${t.next_workout.code}` : '—') : 'Qui · Treino C';

  return (
    <Screen
      tabs tabRoot="hoje" large
      eyebrow={`${DAYS[now.getDay()]}, ${now.getDate()} de ${MONTHS[now.getMonth()]}`}
      title={`${greeting(now)}, ${profile.name}`}
      left={null}
      right={<Avatar profile={profile} size={34} onClick={() => nav.openCover('conta')} />}
    >
      <OfflineBanner />

      {loading ? <HojeSkeleton /> : noPlan ? (
        <div className="section">
          <div className="card hero-card">
            <div className="glow" />
            <Empty icon="sparkle" title="Vamos montar seu plano" text="Leva 2 minutos: objetivo, rotina e o que você tem à mão." action={<Btn onClick={() => nav.push(profile?.goal ? 'generating' : 'anamnese', { step: 0, redo: true })} icon="sparkle">Montar meu plano</Btn>} />
          </div>
        </div>
      ) : empty ? (
        <div className="section">
          <div className="card hero-card">
            <div className="glow" />
            <Empty icon="sparkle" title="Seu primeiro treino está pronto"
              text="Comece pelo Treino A. O personal ajusta as cargas a partir do que você fizer hoje."
              action={<Btn onClick={() => nav.push('workout', { id: today.id })} icon="check">Abrir a ficha do Treino {today.id}</Btn>} />
          </div>
          <DayChecklist today={today} restDay={false} trainedToday={false} inProgress={w?.planId === today.id} />
        </div>
      ) : (
        <>
          <DayChecklist today={today} restDay={restDay} trainedToday={!!t?.week?.days?.some((d) => d.date === t.date && d.status === 'done')} inProgress={w?.planId === today.id} streak={LIVE && t ? t.streak_days : 0} />
          <HouseholdCard />

          {/* Treino do dia (no descanso vira um lembrete do próximo, menor) */}
          {restDay && !(w && w.planId === today.id) ? (
            <div className="section" style={{ marginTop: '1rem' }}>
              <div className="list">
                <Tap className="list-row" onClick={() => nav.push('workout', { id: today.id })}>
                  <ExArt id={today.exercises[0]?.ex} size={44} radius={12} />
                  <span className="grow col" style={{ gap: 2 }}><span className="t-cap">Próximo treino · {nextLabel}</span><span className="t-body" style={{ fontWeight: 600 }}>{today.name}</span></span>
                  <span className="t-cap acc-t" style={{ fontWeight: 600 }}>Treinar hoje</span>
                </Tap>
              </div>
            </div>
          ) : (
          <div className="section" style={{ marginTop: '1rem' }}>
            <div className="card hero-card">
              <div className="glow" />
              <div className="row between">
                <span className="t-over acc-t">{restDay ? `${t.week.days.some((d) => d.date === t.date && d.status === 'done') ? 'Feito hoje' : 'Hoje é descanso'} · próximo: ${today.id}` : `Treino de hoje · ${today.id}`}</span>
                <Chip sm>~{today.minutes} min</Chip>
              </div>
              <h2 className="t-title" style={{ margin: '.5rem 0 .25rem' }}>{today.name}</h2>
              <p className="t-sub" style={{ margin: 0 }}>{today.exercises.length} exercícios · {today.exercises.reduce((a, e) => a + e.sets.length, 0)} séries · {placeLabel(profile.place)}</p>
              <div className="ex-strip mt-m">
                {today.exercises.slice(0, 6).map((e) => <ExArt key={e.ex} id={e.ex} size={44} radius={12} />)}
              </div>
              {w && w.planId === today.id ? (
                <div className="col gap-s mt-m">
                  <div className="row between t-cap"><span>Em andamento</span><span className="tnum">{st.done}/{st.total} séries</span></div>
                  <Bar value={st.total ? st.done / st.total : 0} />
                  <Btn full className="mt-s" icon="play" onClick={() => { if (w.list) nav.push('workout', { id: today.id }); else { act.minimize(false); nav.openCover('exec'); } }}>Continuar treino</Btn>
                </div>
              ) : (
                <div className="row gap-s mt-m">
                  <Btn kind="secondary" className="grow" icon="play" onClick={start}>Modo guiado</Btn>
                  <Btn className="grow" icon="check" onClick={() => nav.push('workout', { id: today.id })}>Abrir ficha</Btn>
                </div>
              )}
            </div>
          </div>
          )}

          {/* Nota do personal */}
          <div className="section" style={{ marginTop: '.75rem' }}>
            <Tap className="card note-card" soft style={{ width: '100%', textAlign: 'left' }} onClick={() => nav.openSheet('coach', { context: 'hoje' })}>
              <span className="ai-badge"><Icon name="sparkle" size={18} /></span>
              <span className="col grow" style={{ gap: 4 }}>
                <span className="t-h3">Do seu personal</span>
                <span className="t-sub">{note || 'Pergunte sobre execução, cargas ou o plano da semana.'}</span>
                <span className="t-cap acc-t" style={{ fontWeight: 600, marginTop: 2 }}>Perguntar algo</span>
              </span>
            </Tap>
          </div>

          {/* Semana */}
          <div className="section">
            <div className="section-h"><span className="t-h2">Esta semana</span><span className="t-cap tnum">{LIVE && t ? t.week.done : 1} de {profile.days} treinos</span></div>
            <div className="card">
              <div className="week">
                {Array.from({ length: 7 }, (_, i) => {
                  const d = new Date(monday); d.setDate(monday.getDate() + i);
                  const st = weekDays?.[i]?.status;
                  const cls = weekDays ? (st === 'done' ? 'done' : st === 'today' ? 'today' : st === 'planned' ? 'planned' : '') : i === todayIdx ? 'today' : i < todayIdx && planned.includes(i) ? 'done' : planned.includes(i) || i === 3 ? 'planned' : '';
                  return (
                    <div key={i} className={`wd ${cls}`}>
                      <span className="wl">{WD[d.getDay()]}</span>
                      <span className="wn">{d.getDate()}</span>
                    </div>
                  );
                })}
              </div>
              <div className="row mt-m" style={{ gap: '1.25rem' }}>
                <span className="row gap-xs t-cap"><Icon name="flame" size={16} className="acc-t" /> <b className="tnum" style={{ color: 'var(--tx)' }}>{streak} {streak === 1 ? 'dia' : 'dias'}</b> seguidos</span>
                <span className="row gap-xs t-cap"><Icon name="calendar" size={16} /> Próximo: {nextLabel}</span>
              </div>
            </div>
          </div>

          {/* Nível e alimentação */}
          <div className="section">
            <div className="stat-grid">
              <Tap className="stat" soft style={{ textAlign: 'left' }} onClick={() => nav.setTab('progresso')}>
                <Ring size={46} stroke={6} value={lvl ? lvl.progress : 0.7}><Icon name="star" size={16} /></Ring>
                <span className="t-h3 mt-s">{lvl ? lvl.name : profile.level}</span>
                <span className="t-cap">{lvl ? (lvl.key === 'avancado' ? 'Nível máximo' : `Faltam ${lvl.workouts_to_next} treinos para ${lvl.key === 'iniciante' ? 'Intermediário' : 'Avançado'}`) : 'Faltam 6 treinos para Avançado'}</span>
              </Tap>
              <WeightTile />
            </div>
          </div>

          {/* Macros do dia */}
          <div className="section">
            <Tap className="card col gap-m" soft style={{ width: '100%', textAlign: 'left' }} onClick={() => nav.setTab('alimentacao')} aria-label="Macros de hoje. Abrir alimentação">
              <span className="row between"><span className="t-h3">Macros de hoje</span><Icon name="fwd" size={16} className="dim" /></span>
              <div className="row gap-m">
                {[['Proteína', totals.p, macros.p], ['Carboidrato', totals.c, macros.c], ['Gordura', totals.g, macros.g]].map(([l, v, g]) => (
                  <div key={l} className="macro">
                    <span className="t-cap">{l}</span>
                    <span className="num-md tnum" style={{ fontSize: '1.25rem' }}>{v}<span className="t-cap" style={{ fontFamily: 'var(--font-ui)' }}> / {g} g</span></span>
                    <Bar thin value={g ? v / g : 0} />
                    <span className="t-cap tnum">{v >= g ? 'Meta batida' : `Faltam ${g - v} g`}</span>
                  </div>
                ))}
              </div>
            </Tap>
          </div>
        </>
      )}
    </Screen>
  );
}

function HojeSkeleton() {
  return (
    <div className="section col gap-m" style={{ marginTop: '1rem' }} aria-busy="true" aria-label="Carregando">
      <div className="card col gap-m"><Sk h={12} w="40%" /><Sk h={26} w="70%" /><Sk h={14} w="55%" /><div className="row gap-s">{[0, 1, 2, 3, 4].map((i) => <Sk key={i} h={44} w={44} r={12} />)}</div><Sk h={52} r={16} /></div>
      <Sk h={92} r={20} />
      <Sk h={110} r={20} />
    </div>
  );
}

function WeightTile() {
  const nav = useNav();
  const { summary } = useMeasurements();
  const w = summary.latest.weight_kg;
  return (
    <Tap className="stat" soft style={{ textAlign: 'left' }} onClick={() => nav.push(w ? 'measurements' : 'measure-add')}>
      <span className="row between"><Icon name="scale" size={20} className="acc-t" />{w?.delta != null && <span className={`t-cap tnum ${w.delta <= 0 ? 'acc-t' : ''}`}>{w.delta > 0 ? '+' : ''}{fmtKg(w.delta)} kg</span>}</span>
      <span className="num-md mt-s tnum">{w ? fmtKg(w.value) : '—'}<span className="t-cap" style={{ fontFamily: 'var(--font-ui)' }}> kg</span></span>
      <span className="t-cap">{w ? (w.delta != null ? 'desde o início' : 'peso atual') : 'Registrar peso'}</span>
    </Tap>
  );
}

// A casa: meta somada de quilos e o dia de cada um (treinou? proteína?), para um puxar o outro.
function HouseholdCard() {
  const { profile, showToast } = useStore();
  const path = LIVE && profile ? `/profiles/${profile.id}/household` : null;
  const r = useRemote(path, null);
  const [edit, setEdit] = useState(false);
  const h = r.data;
  if (!h || h.members.length < 2) return null;
  const save = async (body, msg) => {
    try { prime(path, await liveApi.put(path, body)); haptics.success(); if (msg) showToast(msg, { icon: 'check' }); }
    catch { showToast('Sem conexão. Tente de novo.', { icon: 'alert' }); }
  };
  const me = h.members.find((m) => m.me);
  return (
    <div className="section" style={{ marginTop: '1.25rem' }}>
      <div className="section-h"><span className="t-h2">Vocês</span><Tap className="t-cap acc-t" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center' }} onClick={() => setEdit((v) => !v)}>{edit ? 'Pronto' : 'Ajustar'}</Tap></div>
      <div className="card">
        {h.goal_kg ? (
          <>
            <div className="row between" style={{ alignItems: 'baseline' }}>
              <span className="num-md tnum">{fmtKg(h.lost_kg)}<span className="t-cap"> de {fmtKg(h.goal_kg)} kg</span></span>
              <span className="t-cap">meta da casa</span>
            </div>
            <Bar value={h.lost_kg / h.goal_kg} />
          </>
        ) : <span className="t-sub">Juntos já foram <b className="tnum">{fmtKg(h.lost_kg)} kg</b>. Defina uma meta da casa em “Ajustar”.</span>}
        <div className="col mt-m" style={{ gap: '.625rem' }}>
          {h.members.map((m) => (
            <div key={m.profile_id} className="row gap-s">
              <Avatar profile={m} size={34} />
              <span className="grow col" style={{ gap: 2, minWidth: 0 }}>
                <span className="t-body" style={{ fontWeight: 600 }}>{m.name}{m.me ? ' (você)' : ''}</span>
                {m.shared ? (
                  <span className="t-cap row gap-s" style={{ flexWrap: 'wrap' }}>
                    <span className={m.today.trained ? 'acc-t' : ''}>{m.today.trained ? '✓ treinou' : '· sem treino'}</span>
                    <span className={m.today.protein_pct >= 90 ? 'acc-t' : ''}>{m.today.protein_pct >= 90 ? '✓' : '·'} proteína {m.today.protein_pct}%</span>
                    {m.weight.lost > 0 && <span>−{fmtKg(m.weight.lost)} kg</span>}
                  </span>
                ) : <span className="t-cap">Não compartilha o progresso</span>}
              </span>
              {m.shared && m.streak > 0 && <span className="row gap-xs t-cap tnum"><Icon name="flame" size={15} className="acc-t" />{m.streak}</span>}
            </div>
          ))}
        </div>
        {edit && (
          <div className="col gap-s mt-m">
            <span className="t-over">Meta da casa (kg a perder, somando todos)</span>
            <div className="chips wrap" style={{ padding: 0, margin: 0 }}>
              {[5, 10, 15, 20, 25, 30].map((k) => <Chip key={k} on={h.goal_kg === k} onClick={() => save({ goal_kg: k }, `Meta da casa: ${k} kg`)}>{k} kg</Chip>)}
            </div>
            {me && <Tap className="row between" style={{ minHeight: 44 }} onClick={() => save({ share: !me.share_household })}>
              <span className="t-sub">Mostrar meu progresso para a casa</span>
              <span className={`check ${me.share_household ? 'on' : ''}`}>{me.share_household && <Icon name="check" size={14} stroke={3} />}</span>
            </Tap>}
          </div>
        )}
      </div>
    </div>
  );
}
