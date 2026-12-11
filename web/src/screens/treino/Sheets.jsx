import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { useNav } from '../../nav/nav';
import { useStore, exName, QS, LIVE } from '../../store';
import * as live from '../../api/live';
import { enqueue } from '../../api/outbox';
import { useRemote } from '../../api/remote';
import { scheduleRestPush, cancelRestPush } from '../../api/push';
import { Sheet } from '../../ui/Overlay';
import { Btn, Tap, ExArt, Chip, Seg, Stepper, Bar, Toggle } from '../../ui/kit';
import Icon from '../../ui/Icon';
import { exById, substitutes } from '../../data/exercises';
import { COACH_REPLIES } from '../../data/mock';
import { haptics } from '../../lib/haptics';
import { springOr, SPRING, prefersReducedMotion } from '../../lib/physics';
import { notifyRestDone } from '../../lib/pwa';

// ---------------- Descanso ----------------
export function RestSheet({ entryKey, seconds = 90, next = 'Série 2 de 4', nextDetail = '62,5 kg × 10' }) {
  const nav = useNav();
  const { showToast, profile } = useStore();
  const [total, setTotal] = useState(seconds);
  const [end, setEnd] = useState(() => Date.now() + seconds * 1000);
  const [left, setLeft] = useState(seconds);
  const done = useRef(false);
  // modo real: o servidor manda o push de fim de descanso se o app estiver em segundo plano (iOS inclusive)
  useEffect(() => {
    if (!LIVE || !profile) return;
    let id = null, cancelled = false;
    scheduleRestPush(profile.id, end, `${next} · ${nextDetail}`).then((x) => { if (cancelled) cancelRestPush(x); else id = x; });
    return () => { cancelled = true; if (!done.current || Date.now() < end) cancelRestPush(id); };
  }, [end]);
  useEffect(() => {
    const t = setInterval(() => {
      const l = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setLeft(l);
      if (l === 0 && !done.current) {
        done.current = true; haptics.restDone();
        notifyRestDone(`${next} · ${nextDetail}`); // só aparece se o app estiver em segundo plano
        showToast('Descanso concluído. Bora para a próxima.', { icon: 'timer' }); nav.closeSheet();
      }
    }, 250);
    return () => clearInterval(t);
  }, [end]);
  // O fim é calculado pelo relógio (não por contagem), então o timer não atrasa se o app ficar em segundo plano.
  const size = 208, stroke = 12, r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return (
    <Sheet entryKey={entryKey} snaps={[0.64]} title="Descanso" sub="Arraste para baixo para esconder" scrim={false}>
      <div className="rest-ring mt-s">
        <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }} aria-hidden>
          <circle className="ring-track" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} />
          <motion.circle className="ring-val" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeDasharray={c}
            animate={{ strokeDashoffset: c * (1 - left / total) }} transition={prefersReducedMotion() ? { duration: 0 } : { duration: 0.3, ease: 'linear' }} />
        </svg>
        <div className="rest-num">
          <span className="num-xl tnum" role="timer" aria-live="off">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span>
          <span className="t-cap tnum">de {Math.floor(total / 60)}:{String(total % 60).padStart(2, '0')}</span>
        </div>
      </div>
      <div className="row gap-s mt-l">
        <Btn kind="secondary" className="grow" onClick={() => { haptics.tap(); setEnd((e) => e + 15000); setTotal((t) => t + 15); }}>+15 s</Btn>
        <Btn kind="secondary" className="grow" onClick={() => nav.closeSheet()}>Pular</Btn>
      </div>
      <div className="card row mt-m" style={{ background: 'var(--s2)' }}>
        <Icon name="fwd" size={18} className="acc-t" />
        <div className="col grow" style={{ gap: 2 }}>
          <span className="t-over">A seguir</span>
          <span className="t-h3">{next}</span>
          <span className="t-cap tnum">{nextDetail}</span>
        </div>
      </div>
    </Sheet>
  );
}

// ---------------- Trocar exercício ----------------
export function SwapSheet({ entryKey, exIdx }) {
  const nav = useNav();
  const { s, act, showToast, profile } = useStore();
  const w = s.workout;
  const i = exIdx ?? w.cur;
  const item = w.exercises[i];
  const orig = w.swaps[i];
  const [where, setWhere] = useState(profile.place === 'casa' ? 'casa' : 'academia');
  const curKg = item.sets.find((x) => !x.done)?.kg || item.sets[0]?.kg || 0;
  // modo real: substitutos do servidor (respeitam limitações e o que você tem em casa)
  const remote = useRemote(LIVE ? `/exercises/${orig || item.ex}/substitutes?place=${where}&profile_id=${profile.id}${curKg ? `&current_kg=${curKg}` : ''}` : null, null).data;
  const local = substitutes(orig || item.ex, where);
  const list = LIVE && remote ? remote.items.filter((x) => exById(x.exercise_id)).map((x) => ({ ...exById(x.exercise_id), score: x.similarity, tag: x.tag, kg: x.suggested_kg })) : local;
  const pick = (id) => {
    const before = item.ex;
    act.swapExercise(i, id, list.find((x) => x.id === id)?.kg ?? undefined);
    haptics.snap();
    nav.closeSheet();
    showToast(`Trocado por ${exName(id)}`, { icon: 'swap', action: { label: 'Desfazer', run: () => { act.swapExercise(i, before); haptics.tap(); } } });
  };
  return (
    <Sheet entryKey={entryKey} snaps={[0.66, 0.94]} title="Máquina ocupada? Troque por:" sub={`Ordenado por semelhança com ${exName(orig || item.ex)}`}>
      <Seg options={[{ value: 'academia', label: 'Academia' }, { value: 'casa', label: 'Em casa' }]} value={where} onChange={setWhere} label="Onde você está" />
      {orig && (
        <Tap className="card row mt-m" style={{ width: '100%', textAlign: 'left', background: 'var(--acc-soft)' }} onClick={() => pick(orig)}>
          <Icon name="refresh" size={20} className="acc-t" />
          <span className="grow t-h3">Voltar para {exName(orig)}</span>
        </Tap>
      )}
      <div className="col gap-s mt-m" style={{ paddingBottom: '2rem' }}>
        {list.map((e, k) => (
          <motion.div key={e.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ ...springOr(SPRING.default), delay: k * 0.035 }}>
            <Tap className="card row" style={{ width: '100%', textAlign: 'left', background: 'var(--s1)' }} onClick={() => pick(e.id)}>
              <ExArt id={e.id} size={52} radius={12} />
              <span className="grow col" style={{ gap: 4 }}>
                <span className="t-h3">{e.name}</span>
                <span className="t-cap ell">{e.equip}</span>
                <span className="row gap-xs"><Chip sm tint>{e.tag}</Chip>{e.place !== 'academia' && <Chip sm>dá em casa</Chip>}</span>
              </span>
              <span className="col" style={{ alignItems: 'flex-end', gap: 4, width: 56 }}>
                <span className="num-md tnum">{e.score}%</span>
                <span className="t-cap" style={{ fontSize: '.6875rem' }}>parecido</span>
                <div style={{ width: '100%' }}><Bar thin value={e.score / 100} /></div>
              </span>
            </Tap>
          </motion.div>
        ))}
      </div>
    </Sheet>
  );
}

// ---------------- Personal (chat) ----------------
export function CoachSheet({ entryKey, context, exerciseId, ask }) {
  const nav = useNav();
  const { s, act, online, showToast } = useStore();
  const w = s.workout;
  const item = context === 'exec' && w ? w.exercises[w.cur] : null;
  const about = !item && exerciseId ? exById(exerciseId) : null; // aberto pelo detalhe do exercício
  const ex = item ? exById(item.ex) : about || exById('supino-reto');
  const intro = item
    ? `Tô de olho no seu ${ex.name.toLowerCase()}. Última vez: ${item.last}. Pergunte o que quiser — respondo curto.`
    : about ? `Vamos falar de ${about.name.toLowerCase()}.`
    : context === 'alimentacao' ? 'Oi! Sou sua nutricionista no app. Vejo o que você comeu hoje e o seu cardápio; pergunte sobre proteína, trocas, o que comer agora ou como compensar uma refeição fora.'
    : 'Oi! Sou seu personal e nutricionista no app. Vejo seu treino, o que você comeu hoje e o cardápio. Pergunte o que quiser.';
  const [msgs, setMsgs] = useState([{ me: false, t: intro }]);
  // fora do treino, retoma a conversa de onde parou (últimas mensagens)
  useEffect(() => {
    if (!LIVE || item || about || ask || !profile) return;
    live.get(`/profiles/${profile.id}/coach/messages?limit=12`).then((r) => {
      if (r?.items?.length) setMsgs((m) => (m.length > 1 ? m : [...r.items.map((x) => ({ me: x.role === 'user', t: x.text, old: true })), { me: false, t: intro }]));
    }).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState('');
  const [failed, setFailed] = useState(null);
  const listRef = useRef(null);
  useEffect(() => { listRef.current?.scrollIntoView?.({ block: 'end', behavior: 'smooth' }); }, [msgs, typing]);

  const [limit, setLimit] = useState(false);
  const { profile } = useStore();
  const applyActions = (actions = []) => {
    for (const a of actions) {
      if (!w) break;
      if (a.name === 'bump_remaining_sets') { act.bumpRemaining(a.args.kg_delta); showToast(`+${a.args.kg_delta.toLocaleString('pt-BR')} kg nas séries restantes`, { icon: 'sparkle' }); }
      if (a.name === 'reduce_remaining_sets') { act.scaleRemaining(1 - a.args.percent / 100); showToast(`−${a.args.percent}% nas séries restantes`, { icon: 'sparkle' }); }
      if (a.name === 'drop_set') { act.dropSet(); showToast('Uma série a menos neste exercício', { icon: 'sparkle' }); }
      if (a.name === 'suggest_swap' && exById(a.args.exercise_id)) { act.swapExercise(w.cur, a.args.exercise_id); showToast(`Trocado por ${exName(a.args.exercise_id)}`, { icon: 'swap' }); }
    }
  };
  const reply = (q) => {
    if (!online) return;
    setTyping(true); setFailed(null);
    if (LIVE) {
      live.post(`/profiles/${profile.id}/coach/messages`, { text: q, context: { screen: item ? 'exec' : ['hoje', 'alimentacao', 'geral'].includes(context) ? context : 'outro', ...(item ? { exercise_id: item.ex, session_id: w.sessionId } : about ? { exercise_id: about.id } : {}) } })
        .then((r) => { setTyping(false); setMsgs((m) => [...m, { me: false, t: r.text, safety: r.safety }]); applyActions(r.actions); if (r.safety) haptics.warning(); })
        .catch((e) => { setTyping(false); if (e?.code === 'coach_limit') setLimit(true); else setFailed(q); });
      return;
    }
    setTimeout(() => {
      setTyping(false);
      if (QS.estado === 'erro') { setFailed(q); return; }
      const fn = COACH_REPLIES[q] || (q.startsWith('Como faço') ? COACH_REPLIES['Como faço?'] : null);
      const t = fn ? fn(ex) : 'Entendi. Vou considerar isso no seu próximo treino e te aviso se mudar alguma carga.';
      setMsgs((m) => [...m, { me: false, t }]);
      if (q === 'Quero mais difícil' && w) { act.bumpRemaining(2.5); showToast('+2,5 kg nas séries restantes', { icon: 'sparkle' }); }
    }, 1000);
  };
  const send = (q) => {
    if (!q.trim()) return;
    if (q === 'Senti dor') { nav.closeSheet(); setTimeout(() => nav.openSheet('pain', {}), 260); return; }
    haptics.tap();
    setMsgs((m) => [...m, { me: true, t: q }]); setText(''); reply(q);
  };
  const quick = item ? ['Como faço?', 'Quero mais difícil', 'Senti dor'] : about ? ['Como faço?', 'Que carga usar?', 'Posso fazer em casa?']
    : context === 'alimentacao' ? ['Quanto falta de proteína hoje?', 'O que como no lanche?', 'Comi fora, como compenso?', 'Troca pro jantar']
    : context === 'geral' ? ['Quanto falta de proteína hoje?', 'O que comer antes do treino?', 'Treino de hoje está bom?', 'Senti dor']
    : ['Está fácil demais?', 'Como faço?', 'Senti dor'];
  // pergunta já pronta (ex.: "Pedir passo a passo" no detalhe do exercício)
  const asked = useRef(false);
  useEffect(() => { if (ask && !asked.current) { asked.current = true; send(ask); } }, [ask]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Sheet entryKey={entryKey} snaps={[0.64, 0.94]} title={context === 'alimentacao' ? 'Sua nutricionista' : context === 'geral' ? 'Seu assistente' : 'Seu personal'} sub={item || about ? `Sobre: ${ex.name}` : context === 'alimentacao' ? 'Dieta, proteína e trocas' : context === 'geral' ? 'Personal e nutricionista' : 'Treino, cargas e dúvidas'}
      footer={
        <div className="col gap-s">
          <div className="chips">{quick.map((q) => <Chip key={q} onClick={() => send(q)}>{q}</Chip>)}</div>
          <form className="row gap-s" onSubmit={(e) => { e.preventDefault(); send(text); }}>
            <input className="input" style={{ height: '2.75rem', borderRadius: '1.375rem', background: 'var(--s2)' }} value={text} onChange={(e) => setText(e.target.value)}
              placeholder={online ? 'Pergunte qualquer coisa…' : 'Sem conexão'} disabled={!online} aria-label="Mensagem para o personal" />
            <Tap className="send" disabled={!online || !text.trim()} aria-label="Enviar" onClick={() => send(text)}><Icon name="back" size={20} style={{ transform: 'rotate(90deg)' }} stroke={2.4} /></Tap>
          </form>
        </div>
      }>
      <div className="msgs" aria-live="polite">
        {msgs.map((m, k) => (
          <motion.div key={k} className={`msg ${m.me ? 'me' : 'ai'}`} role={m.safety ? 'alert' : undefined} initial={{ opacity: 0, y: 8, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={springOr(SPRING.snappy)} style={{ transformOrigin: m.me ? 'right bottom' : 'left bottom' }}>{m.t}</motion.div>
        ))}
        {typing && <div className="msg ai" aria-label="Personal digitando"><span className="typing"><i /><i /><i /></span></div>}
        {failed && (
          <div className="card row" style={{ background: 'rgba(255,176,32,.1)' }}>
            <Icon name="alert" size={18} className="warn-t" />
            <span className="grow t-cap">Não consegui responder agora.</span>
            <Btn kind="tinted" size="sm" onClick={() => reply(failed)}>Tentar de novo</Btn>
          </div>
        )}
        {limit && (
          <div className="card row" style={{ background: 'var(--acc-soft)' }}>
            <Icon name="star" size={18} className="acc-t" />
            <span className="grow t-cap">Você usou as mensagens grátis de hoje. Com o Premium o personal responde sem limite.</span>
            <Btn kind="tinted" size="sm" onClick={() => { nav.closeSheet(); setTimeout(() => nav.openCover('paywall', { reason: 'coach' }), 260); }}>Ver planos</Btn>
          </div>
        )}
        {!online && <div className="t-cap" style={{ textAlign: 'center', padding: '.5rem' }}>O personal precisa de internet. Seu treino continua normalmente.</div>}
        <p className="t-cap dim" style={{ textAlign: 'center', fontSize: '.6875rem', margin: '.5rem 0 0' }}>Respostas geradas por IA. Não substituem orientação médica.</p>
        <div ref={listRef} />
      </div>
    </Sheet>
  );
}

// ---------------- Senti dor ----------------
const REGIONS = ['Ombro', 'Cotovelo', 'Punho', 'Lombar', 'Joelho', 'Quadril', 'Outro'];
export function PainSheet({ entryKey, exIdx }) {
  const nav = useNav();
  const { s, act, showToast } = useStore();
  const w = s.workout;
  const [where, setWhere] = useState(null);
  const [level, setLevel] = useState('leve');
  const strong = level === 'forte';
  const report = (action) => {
    if (!LIVE || !w || !where) return;
    const region = { Ombro: 'ombro', Cotovelo: 'cotovelo', Punho: 'punho', Lombar: 'lombar', Joelho: 'joelho', Quadril: 'quadril', Outro: 'outro' }[where];
    enqueue('POST', `/sessions/${w.sessionId}/pain-reports`, { exercise_id: w.exercises[exIdx ?? w.cur].ex, region, intensity: level, action });
  };
  const done = (msg, action = 'skip') => { report(action); nav.closeSheet(); showToast(msg, { icon: 'check' }); };
  return (
    <Sheet entryKey={entryKey} snaps={[0.8, 0.94]} title="Senti dor ou desconforto" sub={w ? `Durante: ${exName(w.exercises[exIdx ?? w.cur].ex)}` : undefined}>
      <div className="t-over mb-s mt-s">Onde?</div>
      <div className="chips wrap" style={{ padding: 0, margin: 0 }}>{REGIONS.map((r) => <Chip key={r} on={where === r} onClick={() => setWhere(r)}>{r}</Chip>)}</div>
      <div className="t-over mb-s mt-l">Intensidade</div>
      <Seg options={[{ value: 'leve', label: 'Leve' }, { value: 'moderada', label: 'Moderada' }, { value: 'forte', label: 'Forte' }]} value={level} onChange={setLevel} label="Intensidade da dor" />

      {strong ? (
        <motion.div className="card mt-l" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} style={{ background: 'rgba(255,90,82,.12)' }}>
          <div className="row" style={{ alignItems: 'flex-start' }}>
            <Icon name="alert" size={22} className="danger-t" />
            <div className="col gap-xs grow">
              <span className="t-h3">Pare este exercício agora</span>
              <span className="t-sub">Dor forte ou aguda não é para treinar por cima. Se não passar com descanso, procure um médico ou fisioterapeuta.</span>
            </div>
          </div>
          <Btn kind="danger" full className="mt-m" onClick={() => { if (w) { const ni = w.exercises.findIndex((e, k) => k > w.cur); if (ni >= 0) act.setCur(ni); } done('Exercício pulado. Anotei para o personal rever seu plano.'); }} disabled={!where}>Pular exercício</Btn>
        </motion.div>
      ) : (
        <div className="col gap-s mt-l" style={{ paddingBottom: '1.5rem' }}>
          <div className="t-over">O que fazer agora</div>
          <AdjustOpt icon="swap" title={`Trocar por um que poupe ${where ? 'o ' + where.toLowerCase() : 'a região'}`} sub="Mesmo músculo, outro ângulo" disabled={!where || !w}
            onClick={() => { report('swap'); nav.closeSheet(); setTimeout(() => nav.openSheet('swap', { exIdx: exIdx ?? w.cur }), 260); }} />
          <AdjustOpt icon="minus" title="Reduzir a carga em 20%" sub="Nas séries que faltam" disabled={!where || !w}
            onClick={() => { const it = w.exercises[w.cur]; const kg = it.sets.find((x) => !x.done)?.kg || 0; act.bumpRemaining(-Math.round((kg * 0.2) / 2.5) * 2.5); done('Carga reduzida nas séries restantes', 'reduce'); }} />
          <AdjustOpt icon="x" title="Tirar uma série" sub="Termina o exercício mais cedo" disabled={!where || !w}
            onClick={() => { act.dropSet(); done('Uma série a menos neste exercício', 'drop_set'); }} />
          <p className="t-cap" style={{ margin: '.25rem .25rem 0' }}>Se a dor continuar nos próximos treinos, procure um profissional de saúde. O app não faz diagnóstico.</p>
        </div>
      )}
    </Sheet>
  );
}
const AdjustOpt = ({ icon, title, sub, onClick, disabled }) => (
  <Tap className="opt" onClick={onClick} disabled={disabled}>
    <span className="oico"><Icon name={icon} size={20} /></span>
    <span className="grow col" style={{ gap: 2 }}><span className="t-h3">{title}</span><span className="t-cap">{sub}</span></span>
    <Icon name="fwd" size={18} className="chev dim" />
  </Tap>
);

// ---------------- Editar série ----------------
export function SetEditSheet({ entryKey, exIdx, setIdx }) {
  const nav = useNav();
  const { s, act } = useStore();
  const w = s.workout;
  const item = w.exercises[exIdx];
  const set = item.sets[setIdx];
  const [kg, setKg] = useState(set.kg);
  const [reps, setReps] = useState(set.reps);
  const [all, setAll] = useState(true);
  const save = () => {
    item.sets.forEach((x, j) => {
      if (j === setIdx || (all && j > setIdx && !x.done)) act.editSet(exIdx, j, { kg, reps });
    });
    haptics.tap(); nav.closeSheet();
  };
  return (
    <Sheet entryKey={entryKey} snaps={[0.58]} title={`Série ${setIdx + 1}`} sub={exName(item.ex)}
      footer={<Btn full onClick={save}>Salvar</Btn>}>
      <div className="col gap-m mt-s">
        <div className="field"><label>Carga (kg)</label><Stepper value={kg} step={2.5} onChange={setKg} format={(v) => (v ? v.toLocaleString('pt-BR') : 'Peso corporal')} label="Carga" /></div>
        <div className="field"><label>Repetições</label><Stepper value={reps} step={1} min={1} onChange={setReps} label="Repetições" /></div>
        <div className="row card" style={{ background: 'var(--s2)' }}>
          <span className="grow t-body">Aplicar nas próximas séries</span>
          <Toggle on={all} onChange={setAll} label="Aplicar nas próximas séries" />
        </div>
      </div>
    </Sheet>
  );
}
