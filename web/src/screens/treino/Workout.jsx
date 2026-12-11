import { useNav, useScreen } from '../../nav/nav';
import { useStore } from '../../store';
import { Screen, Btn, Tap, ExArt, Chip } from '../../ui/kit';
import Icon from '../../ui/Icon';
import { exById, placeLabel, fmtRest, compactLast } from '../../data/exercises';
import { haptics } from '../../lib/haptics';

// Ficha do treino: lista para consultar e marcar (substitui a folha de papel).
// Marcar um exercício registra todas as séries com a carga e as repetições do plano.
// O modo guiado (série por série, descanso, cronômetro) continua disponível.
export default function Workout({ id = 'A' }) {
  const nav = useNav();
  const { stackId } = useScreen();
  const { s, act, profile } = useStore();
  const w = s.plan.find((x) => x.id === id) || s.plan[0];
  const series = w.exercises.reduce((a, e) => a + e.sets.length, 0);
  const inProgress = s.workout?.planId === w.id;
  const live = inProgress ? s.workout.exercises : null;
  const doneSets = (i) => (live?.[i] ? live[i].sets.filter((x) => x.done).length : 0);
  const totalSets = (i) => (live?.[i] ? live[i].sets.length : w.exercises[i].sets.length);
  const isDone = (i) => totalSets(i) > 0 && doneSets(i) === totalSets(i);
  const doneCount = w.exercises.filter((_, i) => isDone(i)).length;
  const anyDone = live ? live.some((e) => e.sets.some((x) => x.done)) : false;
  const toggle = (i) => { const v = !isDone(i); (v ? haptics.success : haptics.tap)(); act.checkExercises(w.id, i, v); };
  const manage = async () => {
    const v = await nav.confirm({
      title: 'Treino em andamento',
      message: anyDone ? `${doneCount} de ${w.exercises.length} exercícios marcados. Recomeçar ou cancelar apaga o que foi marcado.` : undefined,
      actions: [{ value: 'restart', label: 'Recomeçar do zero' }, { value: 'cancel', label: 'Cancelar treino', destructive: true }],
    });
    if (v === 'restart') act.restartWorkout();
    else if (v === 'cancel') act.cancelWorkout();
  };
  const finish = () => { if (!anyDone) act.checkExercises(w.id, null, true); act.minimize(false); nav.openCover('finish'); };
  return (
    <Screen
      large eyebrow={`Treino ${w.id}`} title={w.name} backLabel={stackId === 'hoje' ? 'Hoje' : 'Treinos'}
      right={<Tap className="nav-btn" onClick={() => nav.push('edit-workout', { id: w.id })}>Editar</Tap>}
      footerTwo
      footer={<>
        <Btn full icon="check" sub={anyDone ? `${doneCount} de ${w.exercises.length} exercícios feitos` : 'Marca todos os exercícios como feitos'} onClick={finish}>
          {anyDone ? 'Concluir treino' : 'Fiz tudo · concluir'}
        </Btn>
        <Btn full kind="ghost" size="sm" onClick={() => { act.startWorkout(w.id); nav.openCover('exec'); }}>
          {anyDone ? 'Continuar no modo guiado' : 'Modo guiado (série por série e descanso)'}
        </Btn>
      </>}
    >
      <div className="pad">
        <div className="chips wrap" style={{ padding: 0, margin: 0 }}>
          <Chip tint>{w.focus}</Chip>
          <Chip>{series} séries</Chip>
          <Chip>~{w.minutes} min</Chip>
          <Chip>{placeLabel(profile.place)}</Chip>
        </div>
      </div>

      <div className="section" style={{ marginTop: '1.25rem' }}>
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline', padding: '0 .25rem .5rem' }}>
          <span className="t-cap">Toque no círculo para marcar o que fez</span>
          {doneCount < w.exercises.length
            ? <Tap className="t-cap acc-t" onClick={() => { haptics.success(); act.checkExercises(w.id, null, true); }}>Marcar todos</Tap>
            : <Tap className="t-cap acc-t" onClick={() => act.checkExercises(w.id, null, false)}>Desmarcar</Tap>}
          {inProgress && <Tap className="t-cap" style={{ marginLeft: '.75rem' }} onClick={manage}>Recomeçar / cancelar</Tap>}
        </div>
        <div className="list">
          {w.exercises.map((e, i) => {
            const ex = exById(e.ex);
            return (
              <div key={e.ex + i} className="list-row" style={{ paddingTop: '.75rem', paddingBottom: '.75rem', paddingLeft: '.25rem' }}>
                <Tap aria-label={isDone(i) ? `Desmarcar ${ex.name}` : `Marcar ${ex.name} como feito`} onClick={() => toggle(i)}
                  style={{ width: 44, height: 52, display: 'grid', placeItems: 'center', flex: 'none' }}>
                  <span className={`check ${isDone(i) ? 'on' : ''}`} style={{ width: '1.75rem', height: '1.75rem' }}>
                    {isDone(i) ? <Icon name="check" size={16} stroke={3} /> : doneSets(i) > 0 ? <span className="t-cap tnum" style={{ fontSize: '.625rem' }}>{doneSets(i)}/{totalSets(i)}</span> : null}
                  </span>
                </Tap>
                <Tap className="row grow" onClick={() => nav.push('exercise', { id: e.ex })} style={{ gap: '.75rem', minWidth: 0, textAlign: 'left', justifyContent: 'flex-start', opacity: isDone(i) ? 0.5 : 1, transition: 'opacity .2s' }}>
                <ExArt id={ex.id} size={52} radius={12} />
                <span className="grow col" style={{ gap: 3, minWidth: 0 }}>
                  {['warmup', 'cooldown', 'cardio'].includes(e.role) && <span className="t-over acc-t">{{ warmup: 'Aquecimento', cooldown: 'Alongamento final', cardio: 'Aeróbico' }[e.role]}</span>}
                  {(e.supersetNext || w.exercises[i - 1]?.supersetNext) && <span className="t-over acc-t">Bi-set {e.supersetNext ? '· 1º' : '· 2º'}</span>}
                  <span className="t-h3">{ex.name}</span>
                  <span className="t-cap tnum">{e.target} · {ex.muscle}</span>
                  <span className="t-cap dim tnum ell">{e.last && e.last !== '—' ? `Última ${compactLast(e.last)} · ` : ''}pausa {fmtRest(e.rest)}</span>
                </span>
                <Icon name="fwd" size={18} className="chev" />
                </Tap>
              </div>
            );
          })}
        </div>
        <p className="t-cap" style={{ padding: '.625rem .25rem 0', margin: 0 }}>Máquina ocupada durante o treino? Você troca por um exercício equivalente sem perder o plano.</p>
      </div>
    </Screen>
  );
}
