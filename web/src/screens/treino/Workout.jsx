import { useNav, useScreen } from '../../nav/nav';
import { useStore } from '../../store';
import { Screen, Btn, Tap, ExArt, Chip } from '../../ui/kit';
import Icon from '../../ui/Icon';
import { exById, placeLabel, fmtRest, compactLast } from '../../data/exercises';

// Visão geral de um treino antes de começar.
export default function Workout({ id = 'A' }) {
  const nav = useNav();
  const { stackId } = useScreen();
  const { s, act, profile } = useStore();
  const w = s.plan.find((x) => x.id === id) || s.plan[0];
  const series = w.exercises.reduce((a, e) => a + e.sets.length, 0);
  const inProgress = s.workout?.planId === w.id;
  return (
    <Screen
      large eyebrow={`Treino ${w.id}`} title={w.name} backLabel={stackId === 'hoje' ? 'Hoje' : 'Treinos'}
      right={<Tap className="nav-btn" onClick={() => nav.push('edit-workout', { id: w.id })}>Editar</Tap>}
      footer={
        <Btn full sub={`${w.exercises.length} exercícios · ~${w.minutes} min`} onClick={() => { act.startWorkout(w.id); nav.openCover('exec'); }}>
          {inProgress ? 'Continuar treino' : 'Começar treino'}
        </Btn>
      }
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
        <div className="list">
          {w.exercises.map((e, i) => {
            const ex = exById(e.ex);
            return (
              <Tap key={e.ex + i} className="list-row" onClick={() => nav.push('exercise', { id: e.ex })} style={{ paddingTop: '.75rem', paddingBottom: '.75rem' }}>
                <ExArt id={ex.id} size={52} radius={12} />
                <span className="grow col" style={{ gap: 3 }}>
                  {['warmup', 'cooldown', 'cardio'].includes(e.role) && <span className="t-over acc-t">{{ warmup: 'Aquecimento', cooldown: 'Alongamento final', cardio: 'Aeróbico' }[e.role]}</span>}
                  {(e.supersetNext || w.exercises[i - 1]?.supersetNext) && <span className="t-over acc-t">Bi-set {e.supersetNext ? '· 1º' : '· 2º'}</span>}
                  <span className="t-h3">{ex.name}</span>
                  <span className="t-cap tnum">{e.target} · {ex.muscle}</span>
                  <span className="t-cap dim tnum ell">{e.last && e.last !== '—' ? `Última ${compactLast(e.last)} · ` : ''}pausa {fmtRest(e.rest)}</span>
                </span>
                <Icon name="fwd" size={18} className="chev" />
              </Tap>
            );
          })}
        </div>
        <p className="t-cap" style={{ padding: '.625rem .25rem 0', margin: 0 }}>Máquina ocupada durante o treino? Você troca por um exercício equivalente sem perder o plano.</p>
      </div>
    </Screen>
  );
}
