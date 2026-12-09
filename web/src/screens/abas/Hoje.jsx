import { useNav } from '../../nav/nav';
import { useStore, workoutStats, mealTotals, QS, LIVE } from '../../store';
import { useRemote } from '../../api/remote';
import { Screen, Avatar, Btn, Tap, ExArt, Ring, Bar, OfflineBanner, Sk, Empty, Chip } from '../../ui/kit';
import Icon from '../../ui/Icon';
import { exById, placeLabel } from '../../data/exercises';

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
              action={<Btn onClick={start} icon="play">Começar Treino A</Btn>} />
          </div>
        </div>
      ) : (
        <>
          {/* Treino do dia */}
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
              <Tap className="stat" soft style={{ textAlign: 'left' }} onClick={() => nav.setTab('alimentacao')}>
                <span className="row between"><Icon name="food" size={20} className="acc-t" /><span className="t-cap tnum">{Math.round((totals.kcal / s.kcalGoal) * 100)}%</span></span>
                <span className="num-md mt-s tnum">{totals.kcal.toLocaleString('pt-BR')}<span className="t-cap" style={{ fontFamily: 'var(--font-ui)' }}> kcal</span></span>
                <Bar thin value={totals.kcal / s.kcalGoal} />
                <span className="t-cap">Meta {s.kcalGoal.toLocaleString('pt-BR')} kcal</span>
              </Tap>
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
