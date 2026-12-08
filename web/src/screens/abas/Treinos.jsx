import { useEffect, useMemo, useRef, useState } from 'react';
import { Reorder, useDragControls } from 'motion/react';
import { useNav, useScreen } from '../../nav/nav';
import { useStore, LIVE } from '../../store';
import { useRemote } from '../../api/remote';
import * as live from '../../api/live';
import { Screen, Btn, Tap, ExArt, Chip, Seg, Stepper, Empty, Avatar, Row, NavIcon } from '../../ui/kit';
import Icon from '../../ui/Icon';
import { ALL_EXERCISES, MUSCLES, TYPES, SOURCE_CREDIT, exById, substitutes, chainOf, placeLabel, goalShort } from '../../data/exercises';
import { WeekdayPicker } from '../../ui/kit';
import { daysSentence } from '../entrada/Configurar';
import { LOAD_HISTORY } from '../../data/mock';
import { haptics } from '../../lib/haptics';
import { SPRING, springOr } from '../../lib/physics';

// ---------------- Aba Treinos ----------------
export default function Treinos() {
  const nav = useNav();
  const { s, profile } = useStore();
  const today = useRemote(LIVE && profile ? `/profiles/${profile.id}/today` : null, null).data;
  const plan = s.plan.map((w) => (LIVE ? { ...w, day: today?.today_workout?.code === w.id ? 'Hoje' : today?.next_workout?.code === w.id ? today.next_workout.weekday : '' } : w));
  if (LIVE && !s.plan.length) {
    return (
      <Screen tabs tabRoot="treinos" large title="Treinos" left={null} right={<Avatar profile={profile} size={34} onClick={() => nav.openCover('conta')} />}>
        <div className="section"><div className="card"><Empty icon="sparkle" title="Ainda sem plano" text="Responda a anamnese e o personal monta seus treinos da semana." action={<Btn size="sm" onClick={() => nav.push(profile?.goal ? 'generating' : 'anamnese', { step: 0, redo: true })}>Montar meu plano</Btn>} /></div></div>
      </Screen>
    );
  }
  return (
    <Screen tabs tabRoot="treinos" large title="Treinos" left={null}
      right={<Avatar profile={profile} size={34} onClick={() => nav.openCover('conta')} />}>
      <div className="pad">
        <div className="chips" style={{ marginTop: '.25rem' }}>
          <Chip tint>{goalShort(profile.goal)}</Chip><Chip>{profile.days}x por semana</Chip><Chip>{profile.minutes} min</Chip><Chip>{placeLabel(profile.place)}</Chip>
        </div>
      </div>

      <div className="section" style={{ marginTop: '1rem' }}>
        <div className="card note-card">
          <span className="ai-badge"><Icon name="sparkle" size={18} /></span>
          <span className="col gap-xs grow">
            <span className="t-h3">Revisão do personal</span>
            <span className="t-sub">{LIVE ? (today?.coach_note || s.planMeta?.coachNote || 'A cada treino eu ajusto as cargas pelo que você realmente fez.') : 'Subi 2,5 kg no supino reto: você fechou as repetições nas duas últimas semanas.'}</span>
          </span>
        </div>
      </div>

      <div className="section">
        <div className="section-h"><span className="t-h2">Seu plano da semana</span><Tap className="nav-btn" style={{ fontSize: '.9375rem', height: 'auto' }} onClick={() => nav.push('edit-plan')}>Ajustar</Tap></div>
        <div className="col gap-s">
          {plan.map((w, k) => (
            <Tap key={w.id} className="card row" soft style={{ width: '100%', textAlign: 'left' }} onClick={() => nav.push('workout', { id: w.id })}>
              <span className="ai-badge" style={{ width: 48, height: 48, borderRadius: 14, font: '750 1.375rem var(--font-display)', background: k === 0 ? 'var(--acc)' : 'var(--s3)', color: k === 0 ? 'var(--acc-ink)' : 'var(--tx)' }}>{w.id}</span>
              <span className="grow col" style={{ gap: 3 }}>
                <span className="t-h3">{w.name}</span>
                <span className="t-cap">{w.exercises.length} exercícios · ~{w.minutes} min</span>
              </span>
              <span className={`t-cap ${w.day === 'Hoje' ? 'acc-t' : w.day === 'Feito' ? 'ok-t' : ''}`} style={{ fontWeight: 600 }}>{w.day === 'Feito' ? '✓ Feito' : w.day}</span>
              <Icon name="fwd" size={18} className="chev dim" />
            </Tap>
          ))}
        </div>
      </div>

      <div className="section">
        <div className="list">
          <Row icon="search" iconKind="acc" title="Biblioteca de exercícios" sub={`${ALL_EXERCISES.length.toLocaleString('pt-BR')} exercícios para casa e academia`} onClick={() => nav.push('library')} />
          <Row icon="calendar" title="Histórico de treinos" sub="Calendário e sessões anteriores" onClick={() => nav.push('history')} />
        </div>
      </div>
    </Screen>
  );
}

// ---------------- Biblioteca ----------------
const PAGE = 60;
const GUIDES = new Map(); // passo a passo gerado pela IA, por exercício (cache da sessão)
const fold = (t) => t.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
export function Library({ pickFor }) {
  const nav = useNav();
  const { act, showToast } = useStore();
  const [q, setQ] = useState('');
  const [muscle, setMuscle] = useState(null);
  const [place, setPlace] = useState('todos');
  const [type, setType] = useState(null);
  const [onlyImg, setOnlyImg] = useState(false);
  const [shown, setShown] = useState(PAGE);
  useEffect(() => setShown(PAGE), [q, muscle, place, type, onlyImg]);
  const list = useMemo(() => {
    const terms = fold(q.trim()).split(/\s+/).filter(Boolean);
    return ALL_EXERCISES.filter((e) => {
      if (muscle && e.muscle !== muscle) return false;
      if (place !== 'todos' && !(place === 'calistenia' ? e.bodyweight : e.place === place || e.place === 'ambos')) return false;
      if (type && e.type !== type) return false;
      if (onlyImg && !(e.curated || e.img)) return false;
      if (!terms.length) return true;
      const hay = e._hay ||= fold(`${e.name} ${e.en || ''} ${e.muscle} ${e.equip}`);
      return terms.every((t) => hay.includes(t));
    });
  }, [q, muscle, place, type, onlyImg]);
  const clear = () => { setQ(''); setMuscle(null); setPlace('todos'); setType(null); setOnlyImg(false); };
  return (
    <Screen large title={pickFor ? 'Adicionar exercício' : 'Biblioteca'} backLabel="Voltar">
      <div className="pad col gap-s">
        <label className="search"><Icon name="search" size={18} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar exercício, músculo ou equipamento" aria-label="Buscar" />{q && <button onClick={() => setQ('')} aria-label="Limpar busca"><Icon name="x" size={16} /></button>}</label>
        <Seg options={[{ value: 'todos', label: 'Todos' }, { value: 'casa', label: 'Casa' }, { value: 'academia', label: 'Academia' }, { value: 'calistenia', label: 'Calistenia' }]} value={place} onChange={setPlace} label="Local" />
      </div>
      <div className="chips mt-m" style={{ margin: '1rem 0 0' }} aria-label="Tipo">
        <Chip on={!type && !onlyImg} onClick={() => { setType(null); setOnlyImg(false); }}>Todos os tipos</Chip>
        <Chip on={onlyImg} onClick={() => setOnlyImg(!onlyImg)}>Com imagem</Chip>
        {TYPES.map((t) => <Chip key={t.value} on={type === t.value} onClick={() => setType(type === t.value ? null : t.value)}>{t.label}</Chip>)}
      </div>
      <div className="chips" style={{ margin: '.5rem 0 0' }} aria-label="Músculo">
        <Chip on={!muscle} onClick={() => setMuscle(null)}>Todos</Chip>
        {MUSCLES.map((m) => <Chip key={m} on={muscle === m} onClick={() => setMuscle(muscle === m ? null : m)}>{m}</Chip>)}
      </div>
      <div className="section" style={{ marginTop: '1rem' }}>
        {list.length === 0 ? (
          <Empty icon="search" title="Nada encontrado" text="Tente outro nome, músculo ou tire os filtros." action={<Btn kind="tinted" size="sm" onClick={clear}>Limpar filtros</Btn>} />
        ) : (
          <div className="list">
            {list.slice(0, shown).map((e) => (
              <Tap key={e.id} className="list-row" onClick={() => {
                if (pickFor) { act.addToPlan(pickFor, e.id); haptics.success(); showToast(`${e.name} adicionado ao Treino ${pickFor}`); nav.pop(); }
                else nav.push('exercise', { id: e.id });
              }}>
                <ExArt id={e.id} size={48} radius={12} />
                <span className="grow col" style={{ gap: 2, minWidth: 0 }}><span className="t-h3">{e.name}</span><span className="t-cap ell">{e.muscle} · {e.equip}</span></span>
                {pickFor ? <Icon name="plus" size={20} className="acc-t" /> : <Icon name="fwd" size={18} className="chev dim" />}
              </Tap>
            ))}
          </div>
        )}
        {list.length > shown && <div className="row" style={{ justifyContent: 'center', marginTop: '.75rem' }}><Btn kind="tinted" size="sm" onClick={() => setShown((n) => n + PAGE * 2)}>Mostrar mais</Btn></div>}
        <p className="t-cap" style={{ textAlign: 'center', marginTop: '.75rem' }}>{list.length.toLocaleString('pt-BR')} exercícios</p>
      </div>
    </Screen>
  );
}

// ---------------- Detalhe do exercício ----------------
export function Exercise({ id = 'supino-reto' }) {
  const nav = useNav();
  const ex = exById(id);
  const { profile } = useStore();
  const stats = useRemote(LIVE && profile ? `/profiles/${profile.id}/exercises/${id}/stats` : null, null).data;
  const demo = LOAD_HISTORY[id];
  const best = LIVE ? (stats?.best_kg || null) : demo ? Math.max(...demo) : null;
  const delta = LIVE ? stats?.delta_8w_kg : demo ? demo.at(-1) - demo[0] : null;
  const subs = substitutes(id);
  const [allSubs, setAllSubs] = useState(false);
  // exercício sem passo a passo escrito: pede para a IA (gera uma vez no servidor e fica salvo)
  const [guide, setGuide] = useState(() => GUIDES.get(id) || null);
  const [guideLoading, setGuideLoading] = useState(false);
  useEffect(() => {
    if (!LIVE || ex.cues.length || GUIDES.has(id)) return;
    let alive = true;
    setGuideLoading(true);
    live.post(`/exercises/${id}/guide`).then((g) => { if (g?.cues?.length) GUIDES.set(id, g); if (alive) setGuide(g); }).catch(() => {}).finally(() => alive && setGuideLoading(false));
    return () => { alive = false; };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const cues = ex.cues.length ? ex.cues : guide?.cues || [];
  const mistakes = ex.mistakes.length ? ex.mistakes : guide?.mistakes || [];
  const chain = chainOf(id);
  return (
    <Screen title={ex.name} titleAlways={false} large={false}>
      <div className="pad"><div style={{ aspectRatio: '1.3' }}><ExArt id={ex.id} size="fill" radius={24} live /></div></div>
      <div className="pad mt-m col gap-s">
        <h1 className="t-title" style={{ margin: 0 }}>{ex.name}</h1>
        {ex.extra && ex.en && <span className="t-cap dim" style={{ marginTop: '-.25rem' }}>{ex.en}</span>}
        <div className="row wrap gap-xs"><Chip sm tint>{ex.muscle}</Chip>{ex.sec.map((m) => <Chip sm key={m}>{m}</Chip>)}<Chip sm>{ex.level}</Chip></div>
        <div className="row gap-l mt-s t-cap"><span className="row gap-xs"><Icon name="dumbbell" size={16} />{ex.equip}</span><span className="row gap-xs"><Icon name={ex.place === 'academia' ? 'gym' : 'home'} size={16} />{ex.place === 'ambos' ? 'Casa ou academia' : ex.place === 'casa' ? 'Em casa' : 'Academia'}</span></div>
      </div>
      {best > 0 && (
        <div className="section">
          <div className="card row">
            <Icon name="trophy" size={22} className="acc-t" />
            <span className="grow col" style={{ gap: 2 }}><span className="t-cap">Sua melhor marca</span><span className="num-md tnum">{best.toLocaleString('pt-BR')} kg</span></span>
            {delta != null && <span className="t-cap acc-t tnum" style={{ fontWeight: 650 }}>{delta >= 0 ? '+' : ''}{delta.toLocaleString('pt-BR')} kg em 8 sem.</span>}
          </div>
        </div>
      )}
      {chain.length > 1 && (
        <div className="section">
          <div className="section-h"><span className="t-h2">Progressão</span><span className="t-cap">do mais fácil ao mais difícil</span></div>
          <div className="list">
            {chain.map((e, i) => (
              <Tap key={e.id} className="list-row" onClick={() => e.id !== ex.id && nav.replace('exercise', { id: e.id })} aria-current={e.id === ex.id ? 'step' : undefined}>
                <span className={`ri ${e.id === ex.id ? 'acc' : ''}`} style={{ font: '700 .875rem var(--font-ui)' }}>{i + 1}</span>
                <span className="grow col" style={{ gap: 2 }}><span className="t-body" style={{ fontWeight: e.id === ex.id ? 650 : 500 }}>{e.name}</span><span className="t-cap">{e.level}{e.id === ex.id ? ' · você está vendo' : ''}</span></span>
                {e.id !== ex.id && <Icon name="fwd" size={18} className="chev dim" />}
              </Tap>
            ))}
          </div>
          <p className="t-cap" style={{ margin: '.5rem .25rem 0' }}>Fechou as repetições em dois treinos seguidos? O personal passa você para o próximo nível.</p>
        </div>
      )}
      <div className="section">
        <div className="section-h"><span className="t-h2">Como fazer</span></div>
        {guideLoading && !cues.length ? (
          <div className="card row gap-s"><span className="typing"><i /><i /><i /></span><span className="t-sub">O personal está escrevendo o passo a passo…</span></div>
        ) : cues.length > 0 ? (
          <ol className="list" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {cues.map((c, i) => (
              <li key={i} className="list-row no-icon" style={{ alignItems: 'flex-start' }}>
                <span className="num-md tnum acc-t" style={{ width: '1.5rem', fontSize: '1.125rem' }}>{i + 1}</span>
                <span className="t-body grow">{c}</span>
              </li>
            ))}
          </ol>
        ) : (
          <div className="card col gap-s">
            <span className="t-sub">Esse exercício ainda não tem passo a passo escrito. O personal explica a execução, os cuidados e quanto de carga usar.</span>
            <Btn kind="tinted" size="sm" icon="chat" onClick={() => nav.openSheet('coach', { exerciseId: ex.id, ask: `Como faço ${ex.name.toLowerCase()}?` })}>Pedir passo a passo ao personal</Btn>
          </div>
        )}
      </div>
      {guide?.source === 'ia' && !ex.cues.length && cues.length > 0 && <p className="t-cap dim" style={{ margin: '.5rem 1.5rem 0' }}>Passo a passo escrito pela IA. Na dúvida, peça ajuda a um profissional.</p>}
      {mistakes.length > 0 && (
        <div className="section">
          <div className="section-h"><span className="t-h2">Erros comuns</span></div>
          <div className="list">
            {mistakes.map((m, i) => <div key={i} className="list-row"><span className="ri danger"><Icon name="x" size={16} stroke={2.4} /></span><span className="t-body grow">{m}</span></div>)}
          </div>
        </div>
      )}
      {subs.length > 0 && (
        <div className="section">
          <div className="section-h"><span className="t-h2">Variações</span><span className="t-cap">se não der pra fazer esse</span></div>
          <div className="list">
            {subs.slice(0, allSubs ? subs.length : 5).map((e) => (
              <Tap key={e.id} className="list-row" onClick={() => nav.push('exercise', { id: e.id })}>
                <ExArt id={e.id} size={44} radius={10} />
                <span className="grow col" style={{ gap: 2 }}><span className="t-h3">{e.name}</span><span className="t-cap">{e.score}% parecido · {e.tag}</span></span>
                <Icon name="fwd" size={18} className="chev dim" />
              </Tap>
            ))}
          </div>
          {subs.length > 5 && !allSubs && <div className="row" style={{ justifyContent: 'center', marginTop: '.75rem' }}><Btn kind="tinted" size="sm" onClick={() => setAllSubs(true)}>Ver mais {subs.length - 5} variações</Btn></div>}
        </div>
      )}
      {ex.extra && SOURCE_CREDIT[ex.source] && (
        <p className="t-cap dim" style={{ textAlign: 'center', margin: '1rem 1.5rem 0' }}>
          {ex.img ? (ex.source === 'wg' ? 'Ilustração' : 'Fotos') : 'Dados'}: <a href={SOURCE_CREDIT[ex.source].url} target="_blank" rel="noreferrer">{SOURCE_CREDIT[ex.source].label}</a> · {SOURCE_CREDIT[ex.source].license}
        </p>
      )}
    </Screen>
  );
}

// ---------------- Editar treino (reordenar, remover, adicionar) ----------------
export function EditWorkout({ id = 'A' }) {
  const nav = useNav();
  const { s, act, showToast } = useStore();
  const w = s.plan.find((x) => x.id === id);
  const [order, setOrder] = useState(() => w.exercises.map((e, i) => ({ ...e, _k: e.ex + i })));
  // mantém sincronizado quando algo é adicionado pela biblioteca
  const keys = w.exercises.map((e) => e.ex + (e.supersetNext ? '+' : '')).join();
  const prevKeys = useRef(keys);
  if (prevKeys.current !== keys) { prevKeys.current = keys; setOrder(w.exercises.map((e, i) => ({ ...e, _k: e.ex + i + Math.random() }))); }

  const commitOrder = (next) => {
    setOrder(next);
  };
  const orderRef = useRef(order); orderRef.current = order;
  const onDragEnd = () => {
    const next = orderRef.current.map(({ _k, ...e }) => e);
    prevKeys.current = next.map((e) => e.ex + (e.supersetNext ? '+' : '')).join();
    act.setPlanExercises(id, next);
    haptics.snap();
  };
  const remove = (idx) => {
    const item = w.exercises[idx];
    act.removeFromPlan(id, idx); haptics.tap();
    showToast(`${exById(item.ex).name} removido`, { icon: 'trash', action: { label: 'Desfazer', run: () => act.restoreToPlan(id, idx, item) } });
  };
  return (
    <Screen title={`Editar Treino ${id}`} right={<Tap className="nav-btn" style={{ fontWeight: 650 }} onClick={() => { nav.pop(); showToast('Treino salvo'); }}>OK</Tap>} left={<span />}>
      <div className="pad"><p className="t-sub" style={{ margin: '0 0 1rem' }}>Arraste pela alça para mudar a ordem. Toque em <b>Bi-set</b> para fazer um exercício e o seguinte em sequência, sem descanso entre eles.</p></div>
      <div className="pad">
        <Reorder.Group axis="y" values={order} onReorder={commitOrder} className="col gap-s" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {order.map((e, i) => <EditRow key={e._k} item={e} last={i === order.length - 1} onDragEnd={onDragEnd} onRemove={() => remove(w.exercises.findIndex((x) => x.ex === e.ex))}
            onToggleSuperset={() => { act.toggleSuperset(id, w.exercises.findIndex((x) => x.ex === e.ex)); haptics.tap(); }} />)}
        </Reorder.Group>
        <Btn kind="tinted" full className="mt-m" icon="plus" onClick={() => nav.push('library', { pickFor: id })}>Adicionar exercício</Btn>
      </div>
    </Screen>
  );
}
function EditRow({ item, last, onDragEnd, onRemove, onToggleSuperset }) {
  const ex = exById(item.ex);
  const controls = useDragControls();
  return (
    <Reorder.Item value={item} className="reorder-row" onDragEnd={onDragEnd} dragListener={false} dragControls={controls} whileDrag={{ scale: 1.03, boxShadow: 'var(--shadow)' }} transition={springOr(SPRING.default)} style={{ listStyle: 'none', flexWrap: 'wrap' }}>
      <ExArt id={ex.id} size={44} radius={10} />
      <span className="grow col" style={{ gap: 2, minWidth: 0 }}>
        <span className="t-h3 clamp2">{ex.name}</span>
        <span className="t-cap tnum">{item.target}{{ warmup: ' · aquecimento', cooldown: ' · alongamento', cardio: ' · aeróbico' }[item.role] || ''}</span>
        {!last && (!item.role || item.role === 'main') && <Tap className="t-cap" onClick={onToggleSuperset} aria-pressed={!!item.supersetNext} style={{ textAlign: 'left', fontWeight: 650, color: item.supersetNext ? 'var(--acc-text)' : 'var(--tx2)' }}>{item.supersetNext ? '✓ Bi-set com o próximo' : '+ Bi-set com o próximo'}</Tap>}
      </span>
      <Tap className="grip" onClick={onRemove} aria-label={`Remover ${ex.name}`} style={{ color: 'var(--danger)', cursor: 'pointer' }}><Icon name="trash" size={18} /></Tap>
      <span className="grip" aria-label="Arrastar para reordenar" onPointerDown={(e) => { haptics.tap(); controls.start(e); }}><Icon name="grip" size={22} stroke={3} /></span>
    </Reorder.Item>
  );
}

// ---------------- Ajustar plano ----------------
export function EditPlan() {
  const nav = useNav();
  const { act, profile, showToast } = useStore();
  const [weekdays, setWeekdays] = useState(profile.weekdays?.length ? profile.weekdays : [1, 3, 5].slice(0, profile.days));
  const days = weekdays.length;
  const [minutes, setMinutes] = useState(profile.minutes);
  const [place, setPlace] = useState(['casa', 'calistenia'].includes(profile.place) ? profile.place : 'academia');
  const dirty = weekdays.join() !== (profile.weekdays || []).join() || minutes !== profile.minutes || place !== profile.place;
  // trocar só os dias (mesma quantidade) não precisa gerar plano novo
  const onlyDays = weekdays.length === profile.days && minutes === profile.minutes && place === profile.place;
  return (
    <Screen large title="Ajustar plano" footer={<Btn full disabled={!dirty} onClick={async () => {
      if (LIVE) {
        try { act.upsertProfile(live.mapProfile(await live.patch(`/profiles/${profile.id}`, { days_per_week: days, training_weekdays: weekdays, minutes_per_session: minutes, place }))); }
        catch { showToast('Sem conexão. Tente de novo.', { icon: 'alert' }); return; }
      } else act.updateProfile(profile.id, { days, weekdays, minutes, place });
      if (onlyDays) { nav.pop(); showToast('Dias de treino atualizados'); return; }
      nav.push('generating', { redo: true });
    }}>{onlyDays && dirty ? 'Salvar dias' : 'Gerar plano ajustado'}</Btn>}>
      <div className="section col gap-l" style={{ marginTop: '.5rem' }}>
        <div className="field"><label>Dias de treino · {days}x por semana</label><WeekdayPicker value={weekdays} onChange={setWeekdays} min={2} max={6} /><span className="hint">Treinos: {daysSentence(weekdays)}.</span></div>
        <div className="field"><label>Tempo por treino</label><div className="chips wrap" style={{ padding: 0, margin: 0 }}>{[30, 45, 60, 75, 90].map((m) => <Chip key={m} on={minutes === m} onClick={() => setMinutes(m)}>{m} min</Chip>)}</div></div>
        <div className="field"><label>Onde</label><Seg options={[{ value: 'academia', label: 'Academia' }, { value: 'casa', label: 'Em casa' }, { value: 'calistenia', label: 'Calistenia' }]} value={place} onChange={setPlace} label="Onde treina" /></div>
      </div>
      <div className="section">
        <div className="list">
          <Row icon="refresh" title="Refazer anamnese completa" sub="Objetivo, limitações, equipamentos" onClick={() => nav.push('anamnese', { step: 0, redo: true })} />
          <Row icon="dumbbell" title="Voltar ao plano original" sub="Desfaz suas edições manuais" onClick={async () => {
            const ok = await nav.confirm({ title: 'Voltar ao plano original?', message: 'Suas mudanças manuais nos treinos serão perdidas.', confirm: 'Restaurar', destructive: true });
            if (ok) { try { await act.resetPlan(); showToast('Plano original restaurado'); } catch { showToast('Sem conexão. Tente de novo.', { icon: 'alert' }); } }
          }} />
        </div>
      </div>
    </Screen>
  );
}
