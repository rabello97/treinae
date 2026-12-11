import { useState } from 'react';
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
  const finish = () => { if (!anyDone) act.checkExercises(w.id, null, true); nav.push('workout-review', { id: w.id }); };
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
        <div className="row" style={{ justifyContent: 'space-between', padding: '0 .25rem .25rem' }}>
          {doneCount < w.exercises.length
            ? <Tap className="t-cap acc-t" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center', fontWeight: 600 }} onClick={() => { haptics.success(); act.checkExercises(w.id, null, true); }}>Marcar todos</Tap>
            : <Tap className="t-cap acc-t" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center', fontWeight: 600 }} onClick={() => act.checkExercises(w.id, null, false)}>Desmarcar todos</Tap>}
          {inProgress && <Tap className="t-cap" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center' }} onClick={manage}>Recomeçar / cancelar</Tap>}
        </div>
        <div className="list">
          {w.exercises.map((e0, i) => {
            const e = live?.[i] ? { ...e0, ex: live[i].ex } : e0; // exercício trocado durante o treino
            const swapped = !!s.workout?.swaps?.[i] && inProgress;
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
                  {swapped && <span className="t-cap acc-t">No lugar de {exById(s.workout.swaps[i]).name}</span>}
                  <span className="t-cap tnum">{e.target} · {ex.muscle}</span>
                  <span className="t-cap dim tnum ell">{e.last && e.last !== '—' ? `Última ${compactLast(e.last)} · ` : ''}pausa {fmtRest(e.rest)}</span>
                </span>
                </Tap>
                <Tap aria-label={`Trocar ${ex.name}`} className="nav-btn icon-only" style={{ flex: 'none', color: swapped ? 'var(--acc-text)' : undefined }}
                  onClick={() => { act.prepareWorkout(w.id); nav.openSheet('swap', { exIdx: i }); }}>
                  <Icon name="swap" size={19} />
                </Tap>
              </div>
            );
          })}
        </div>
        <p className="t-cap" style={{ padding: '.625rem .25rem 0', margin: 0 }}>Máquina ocupada? Toque em <Icon name="swap" size={13} /> para trocar por um equivalente; o plano continua o mesmo.</p>
      </div>
    </Screen>
  );
}

// Revisão no fim do treino: cargas e repetições já vêm do plano; só ajusta o que mudou.
const fmtNum = (n) => (n ? String(+n.toFixed(2)).replace('.', ',') : '');
const parseNum = (v) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) && n >= 0 ? n : null; };

function NumCell({ value, onCommit, label, decimals, suffix }) {
  const [v, setV] = useState(null); // null = mostrando o valor salvo
  const shown = v ?? fmtNum(value);
  const commit = () => { if (v == null) return; const n = parseNum(v); setV(null); if (n != null && n !== value) onCommit(decimals ? Math.round(n * 4) / 4 : Math.round(n)); };
  return (
    <label className="val-btn row" style={{ justifyContent: 'center', gap: 2, padding: '0 .5rem' }}>
      <input aria-label={label} inputMode={decimals ? 'decimal' : 'numeric'} enterKeyHint="done" autoComplete="off" value={shown} placeholder="0"
        onChange={(e) => setV(e.target.value.replace(/[^0-9.,]/g, ''))} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
        onFocus={(e) => e.currentTarget.select()}
        style={{ width: '100%', minWidth: 0, background: 'none', border: 0, outline: 0, color: 'inherit', font: 'inherit', textAlign: 'center', fontSize: 16 }} />
      {suffix && <span className="t-cap" style={{ flex: 'none' }}>{suffix}</span>}
    </label>
  );
}

export function WorkoutReview({ id }) {
  const nav = useNav();
  const { s, act } = useStore();
  const w = s.workout;
  if (!w) return <Screen title="Revisão" />;
  const rows = w.exercises.map((e, i) => ({ e, i, ex: exById(e.ex) })).filter(({ e }) => e.sets.some((x) => x.done));
  const sets = rows.reduce((a, r) => a + r.e.sets.filter((x) => x.done).length, 0);
  return (
    <Screen large title="Como foi?" eyebrow="Revisar o treino" backLabel="Ficha"
      footer={<Btn full icon="check" sub={`${rows.length} exercícios · ${sets} séries`} onClick={() => { act.minimize(false); nav.openCover('finish'); }}>Salvar e concluir</Btn>}>
      <p className="t-sub pad" style={{ margin: 0 }}>Já veio preenchido com o plano. Só mude o que foi diferente; é isso que faz o personal ajustar a próxima carga.</p>
      {rows.map(({ e, i, ex }) => {
        const timed = !!(e.timed ?? ex.timed);
        const body = !e.sets.some((x) => x.kg) && /peso corporal|nenhum/i.test(ex.equip || '');
        return (
          <div key={e.ex + i} className="section" style={{ marginTop: '1.25rem' }}>
            <div className="row gap-s" style={{ marginBottom: '.5rem' }}>
              <ExArt id={ex.id} size={40} radius={10} />
              <span className="grow col" style={{ gap: 2, minWidth: 0 }}><span className="t-h3 ell">{ex.name}</span><span className="t-cap">{e.target}</span></span>
              {e.sets.length > 1 && !timed && !body && (
                <Tap className="t-cap acc-t" onClick={() => { const k = e.sets.find((x) => x.done)?.kg || 0; e.sets.forEach((x, j) => x.done && x.kg !== k && act.editSet(i, j, { kg: k })); }}>Mesma carga</Tap>
              )}
            </div>
            <div className="col" style={{ gap: '.375rem' }}>
              {e.sets.map((x, j) => x.done && (
                <div key={j} className="row gap-s">
                  <span className="t-cap tnum" style={{ width: '1.5rem', textAlign: 'center' }}>{j + 1}</span>
                  {!timed && !body && <span className="grow"><NumCell label={`Série ${j + 1}, carga em kg`} decimals value={x.kg || 0} suffix="kg" onCommit={(kg) => act.editSet(i, j, { kg })} /></span>}
                  <span className="grow"><NumCell label={`Série ${j + 1}, ${timed ? 'segundos' : 'repetições'}`} value={x.reps || 0} suffix={timed ? 's' : 'reps'} onCommit={(reps) => act.editSet(i, j, { reps })} /></span>
                  <Tap aria-label={`Não fiz a série ${j + 1}`} className="nav-btn icon-only" onClick={() => act.editSet(i, j, { done: false })}><Icon name="x" size={16} /></Tap>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </Screen>
  );
}
