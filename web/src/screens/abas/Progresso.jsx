import { useState } from 'react';
import { motion } from 'motion/react';
import { useNav } from '../../nav/nav';
import { useStore, exName, QS, LIVE } from '../../store';
import { useRemote } from '../../api/remote';
import { Screen, Tap, Chip, Seg, Avatar, Row, Empty, Btn, Sk } from '../../ui/kit';
import Icon from '../../ui/Icon';
import { LOAD_HISTORY, RECORDS, HISTORY_DAYS, SESSIONS, PLAN } from '../../data/mock';
import { exById } from '../../data/exercises';
import { SPRING, springOr } from '../../lib/physics';
import { haptics } from '../../lib/haptics';

// ---------------- Aba Progresso ----------------
export default function Progresso() {
  const nav = useNav();
  const { profile } = useStore();
  const base = LIVE && profile ? `/profiles/${profile.id}` : null;
  const sum = useRemote(base && `${base}/progress/summary`, null).data;
  const chips = LIVE ? (sum?.chart_exercises || []).map((c) => c.exercise_id).filter(exById) : Object.keys(LOAD_HISTORY);
  const [exSel, setEx] = useState(null);
  const ex = exSel && chips.includes(exSel) ? exSel : chips[0] || 'supino-reto';
  const [side, setSide] = useState('frente');
  const loads = useRemote(base && chips.length ? `${base}/progress/loads?exercise_id=${ex}&weeks=8` : null, null).data;
  const muscles = useRemote(base && `${base}/progress/muscles`, null).data;
  const recs = useRemote(base && `${base}/records?limit=3`, null).data;
  const empty = QS.estado === 'vazio' || (LIVE && sum && sum.total_workouts === 0);
  const h = LIVE ? (loads?.points.map((p) => p.filled_kg).filter((v) => v != null) ?? []) : LOAD_HISTORY[ex];
  const records = LIVE ? (recs?.items || []).map((r) => ({ ex: r.exercise_id, value: r.value, when: when(r.achieved_at) })) : RECORDS;
  return (
    <Screen tabs tabRoot="progresso" large title="Progresso" left={null}
      right={<Avatar profile={profile} size={34} onClick={() => nav.openCover('conta')} />}>
      {empty ? (
        <div className="section">
          <div className="card"><Empty icon="chart" title="Seu progresso aparece aqui" text="Depois do primeiro treino você vê cargas, recordes e os músculos que mais trabalhou." action={<Btn size="sm" onClick={() => nav.setTab('hoje')}>Ir para o treino de hoje</Btn>} /></div>
        </div>
      ) : (
        <>
          <div className="section stat-grid" style={{ marginTop: '.5rem' }}>
            <div className="stat"><span className="num-lg tnum">{LIVE ? sum?.workouts_this_month ?? '—' : 13}</span><span className="t-cap">treinos este mês</span></div>
            <div className="stat"><span className="num-lg tnum acc-t">{LIVE ? sum?.streak_days ?? profile.streak : profile.streak}</span><span className="t-cap">dias seguidos</span></div>
          </div>

          <div className="section">
            <div className="card">
              <div className="t-over">Carga por exercício</div>
              <div className="chips mt-s" style={{ marginLeft: '-1rem', marginRight: '-1rem', padding: '0 1rem' }}>
                {chips.map((id) => <Chip key={id} on={ex === id} onClick={() => setEx(id)}>{exById(id).name.split(' ').slice(0, 2).join(' ')}</Chip>)}
              </div>
              {h.length >= 2 ? (
                <>
                  <div className="row mt-m" style={{ alignItems: 'baseline', gap: '.5rem' }}>
                    <span className="num-xl tnum">{h.at(-1).toLocaleString('pt-BR')}<small className="t-h3"> kg</small></span>
                    <span className="acc-t t-h3 tnum">{h.at(-1) - h[0] >= 0 ? '+' : ''}{(h.at(-1) - h[0]).toLocaleString('pt-BR')} kg</span>
                  </div>
                  <span className="t-cap">Melhor carga nas últimas 8 semanas</span>
                  <LineChart key={ex} data={h} />
                </>
              ) : <p className="t-sub" style={{ margin: '.75rem 0 0' }}>{h.length === 1 ? `Melhor carga: ${h[0].toLocaleString('pt-BR')} kg. Com mais uma semana de treino o gráfico aparece.` : 'Treine com carga para ver a evolução aqui.'}</p>}
            </div>
          </div>

          <div className="section">
            <div className="card">
              <div className="row between"><span className="t-over">Músculos na semana</span>
                <div style={{ width: 150 }}><Seg options={[{ value: 'frente', label: 'Frente' }, { value: 'costas', label: 'Costas' }]} value={side} onChange={setSide} label="Vista" /></div>
              </div>
              <BodyMap side={side} muscles={LIVE ? muscles?.muscles || {} : null} />
              <div className="row center gap-l t-cap"><span className="row gap-xs"><i className="pal-dot" style={{ '--pc': 'var(--acc)' }} />Mais trabalhado</span><span className="row gap-xs"><i className="pal-dot" style={{ '--pc': 'var(--acc-line)' }} />Trabalhado</span></div>
            </div>
          </div>

          <div className="section">
            <div className="section-h"><span className="t-h2">Recordes recentes</span><Tap className="nav-btn" style={{ fontSize: '.9375rem', height: 'auto' }} onClick={() => nav.push('records')}>Ver todos</Tap></div>
            <div className="list">
              {records.length === 0 && <div className="list-row no-icon"><span className="t-cap">Seus recordes aparecem a partir do segundo treino de cada exercício.</span></div>}
              {records.slice(0, 3).map((r) => (
                <div key={r.ex} className="list-row"><span className="ri acc"><Icon name="trophy" size={16} /></span><span className="grow col" style={{ gap: 2 }}><span className="t-body" style={{ fontWeight: 500 }}>{exName(r.ex)}</span><span className="t-cap">{r.when}</span></span><span className="t-h3 tnum">{r.value}</span></div>
              ))}
            </div>
          </div>

          <div className="section">
            <div className="list"><Row icon="calendar" title="Histórico de treinos" sub="Calendário e sessões anteriores" onClick={() => nav.push('history')} /></div>
          </div>
        </>
      )}
    </Screen>
  );
}

function LineChart({ data }) {
  const W = 320, H = 150, pad = { l: 28, r: 8, t: 12, b: 22 };
  const min = Math.floor(Math.min(...data) / 5) * 5 - 5, max = Math.ceil(Math.max(...data) / 5) * 5 + 2;
  const X = (i) => pad.l + (i / (data.length - 1)) * (W - pad.l - pad.r);
  const Y = (v) => pad.t + (1 - (v - min) / (max - min)) * (H - pad.t - pad.b);
  const d = data.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
  const area = `${d} L${X(data.length - 1)},${H - pad.b} L${X(0)},${H - pad.b} Z`;
  const ticks = [min, (min + max) / 2, max].map((v) => Math.round(v));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ marginTop: '.75rem', overflow: 'visible' }} role="img" aria-label={`Carga subiu de ${data[0]} para ${data.at(-1)} kg em 8 semanas`}>
      <defs><linearGradient id="accFade" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--acc)" stopOpacity=".28" /><stop offset="1" stopColor="var(--acc)" stopOpacity="0" /></linearGradient></defs>
      {ticks.map((t) => <g key={t}><line className="chart-grid" x1={pad.l} x2={W - pad.r} y1={Y(t)} y2={Y(t)} /><text className="chart-lbl" x={pad.l - 6} y={Y(t) + 3} textAnchor="end">{t}</text></g>)}
      <motion.path className="chart-area" d={area} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.35, duration: 0.4 }} />
      <motion.path className="chart-line" d={d} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={springOr({ type: 'spring', bounce: 0, duration: 0.9 })} />
      {data.map((v, i) => <motion.circle key={i} cx={X(i)} cy={Y(v)} r={i === data.length - 1 ? 5 : 3} fill={i === data.length - 1 ? 'var(--acc)' : 'var(--bg)'} stroke="var(--acc)" strokeWidth="2" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.1 + i * 0.06 }} />)}
      {data.map((_, i) => <text key={i} className="chart-lbl" x={X(i)} y={H - 6} textAnchor="middle">S{i + 1}</text>)}
    </svg>
  );
}

// Mapa muscular estilizado (frente/costas)
const BODY = { peito: ['peito'], ombros: ['ombros', 'ombros-c'], biceps: ['biceps'], triceps: ['triceps-f', 'triceps'], core: ['core'], pernas: ['quad'], costas: ['costas'], lombar: ['lombar'], gluteos: ['gluteo'], posterior: ['post'] };
function BodyMap({ side, muscles }) {
  const fromApi = (lvl) => Object.entries(muscles || {}).filter(([, v]) => v === lvl).flatMap(([g]) => BODY[g] || []);
  const hi = muscles ? fromApi('hi') : side === 'frente' ? ['peito', 'triceps-f'] : ['costas', 'triceps'];
  const mid = muscles ? fromApi('mid') : side === 'frente' ? ['ombros', 'biceps'] : ['ombros-c', 'biceps-c'];
  const cls = (id) => `m ${hi.includes(id) ? 'hi' : mid.includes(id) ? 'mid' : ''}`;
  return (
    <motion.div className="body-map" key={side} initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={springOr(SPRING.snappy)}>
      <svg viewBox="0 0 140 230" width="150" height="246" role="img" aria-label={`Mapa do corpo, vista ${side === 'frente' ? 'frontal' : 'de costas'}${hi.length ? `: mais trabalhados ${[...new Set(hi)].join(', ')}` : ''}`}>
        <circle className="base" cx="70" cy="20" r="14" />
        <rect className="base" x="64" y="32" width="12" height="10" rx="4" />
        {side === 'frente' ? (
          <>
            <ellipse className={cls('ombros')} cx="42" cy="52" rx="11" ry="9" /><ellipse className={cls('ombros')} cx="98" cy="52" rx="11" ry="9" />
            <ellipse className={cls('peito')} cx="58" cy="60" rx="14" ry="11" /><ellipse className={cls('peito')} cx="82" cy="60" rx="14" ry="11" />
            <ellipse className={cls('biceps')} cx="34" cy="78" rx="7" ry="14" /><ellipse className={cls('biceps')} cx="106" cy="78" rx="7" ry="14" />
            <ellipse className={cls('triceps-f')} cx="28" cy="80" rx="3" ry="11" /><ellipse className={cls('triceps-f')} cx="112" cy="80" rx="3" ry="11" />
            <rect className={cls('core')} x="57" y="74" width="26" height="38" rx="8" />
            <ellipse className="base" cx="28" cy="110" rx="6" ry="14" /><ellipse className="base" cx="112" cy="110" rx="6" ry="14" />
            <ellipse className={cls('quad')} cx="58" cy="148" rx="11" ry="26" /><ellipse className={cls('quad')} cx="82" cy="148" rx="11" ry="26" />
            <ellipse className="base" cx="57" cy="196" rx="8" ry="20" /><ellipse className="base" cx="83" cy="196" rx="8" ry="20" />
          </>
        ) : (
          <>
            <ellipse className={cls('ombros-c')} cx="42" cy="52" rx="11" ry="9" /><ellipse className={cls('ombros-c')} cx="98" cy="52" rx="11" ry="9" />
            <path className={cls('costas')} d="M52 48h36l6 22-8 26H54l-8-26z" />
            <ellipse className={cls('triceps')} cx="33" cy="78" rx="7" ry="14" /><ellipse className={cls('triceps')} cx="107" cy="78" rx="7" ry="14" />
            <rect className={cls('lombar')} x="58" y="98" width="24" height="14" rx="6" />
            <ellipse className="base" cx="28" cy="110" rx="6" ry="14" /><ellipse className="base" cx="112" cy="110" rx="6" ry="14" />
            <ellipse className={cls('gluteo')} cx="60" cy="124" rx="11" ry="10" /><ellipse className={cls('gluteo')} cx="80" cy="124" rx="11" ry="10" />
            <ellipse className={cls('post')} cx="58" cy="156" rx="10" ry="22" /><ellipse className={cls('post')} cx="82" cy="156" rx="10" ry="22" />
            <ellipse className="base" cx="57" cy="198" rx="8" ry="18" /><ellipse className="base" cx="83" cy="198" rx="8" ry="18" />
          </>
        )}
      </svg>
    </motion.div>
  );
}

// ---------------- Histórico (calendário) ----------------
const MON = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const WDL = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
export function when(iso) {
  const d = new Date(iso), days = Math.floor((Date.now() - d.getTime()) / 86400000);
  if (days <= 0) return 'hoje';
  if (days === 1) return 'ontem';
  if (days < 7) return `há ${days} dias`;
  if (days < 14) return 'semana passada';
  if (days < 31) return `há ${Math.floor(days / 7)} semanas`;
  return `${d.getDate()} ${MON[d.getMonth()]}`;
}
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const FEEL = { facil: 'Fácil', ok: 'Ok', pesado: 'Pesado' };
const WD = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
export function History() {
  const nav = useNav();
  const { profile } = useStore();
  const [offset, setOffset] = useState(LIVE ? 0 : -1); // no demo, o mês anterior tem o histórico de exemplo
  const now = new Date();
  const m = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const days = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
  const first = m.getDay();
  const month = `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`;
  const base = LIVE && profile ? `/profiles/${profile.id}` : null;
  const cal = useRemote(base && `${base}/sessions/calendar?month=${month}`, null).data;
  const list = useRemote(base && `${base}/sessions?limit=20`, null).data;
  const byDay = LIVE ? Object.fromEntries((cal?.items || []).map((x) => [+x.date.slice(8), x])) : null;
  const isMock = !LIVE && offset === -1;
  const count = LIVE ? cal?.count ?? 0 : isMock ? Object.keys(HISTORY_DAYS).length : offset === 0 ? 1 : 0;
  const sessions = LIVE ? (list?.items || []).map((x) => { const d = new Date(x.started_at); return { id: x.id, plan: x.workout_code || '—', name: x.workout_name || 'Treino livre', date: `${WDL[d.getDay()]}, ${d.getDate()} ${MON[d.getMonth()]}`, duration: mmss(x.duration_seconds), records: x.records }; })
    : SESSIONS.map((ss) => ({ ...ss, name: PLAN.find((x) => x.id === ss.plan).name }));
  return (
    <Screen large title="Histórico">
      <div className="section" style={{ marginTop: '.5rem' }}>
        <div className="card">
          <div className="row between mb-m">
            <Tap className="nav-btn icon-only" onClick={() => { haptics.tap(); setOffset(offset - 1); }} aria-label="Mês anterior"><Icon name="back" size={18} /></Tap>
            <div className="col center" style={{ gap: 2 }}><span className="t-h3">{MONTHS[m.getMonth()]} {m.getFullYear()}</span><span className="t-cap tnum">{count} treinos</span></div>
            <Tap className="nav-btn icon-only" onClick={() => { haptics.tap(); setOffset(Math.min(0, offset + 1)); }} aria-label="Próximo mês" disabled={offset >= 0}><Icon name="fwd" size={18} /></Tap>
          </div>
          <motion.div key={offset} className="cal" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.18 }}>
            {WD.map((d, i) => <span key={i} className="cl">{d}</span>)}
            {Array.from({ length: first }, (_, i) => <span key={'e' + i} />)}
            {Array.from({ length: days }, (_, i) => {
              const d = i + 1;
              const has = LIVE ? byDay[d]?.plan_code || (byDay[d] && '•') : isMock ? HISTORY_DAYS[d] : offset === 0 && d === 1 ? 'B' : null;
              const today = offset === 0 && d === now.getDate();
              return has ? (
                <Tap key={d} className={`cal-day has ${today ? 'today' : ''}`} onClick={() => nav.push('session', { id: LIVE ? byDay[d].session_id : SESSIONS[(d % SESSIONS.length)].id })} aria-label={`${d}: Treino ${has}`}>{d}<i /></Tap>
              ) : <span key={d} className={`cal-day ${today ? 'today' : ''}`}>{d}</span>;
            })}
          </motion.div>
        </div>
      </div>
      <div className="section">
        <div className="section-h"><span className="t-h2">Últimas sessões</span></div>
        <div className="list">
          {sessions.length === 0 && <div className="list-row no-icon"><span className="t-cap">Nenhum treino registrado ainda.</span></div>}
          {sessions.map((ss) => {
            return (
              <Tap key={ss.id} className="list-row" onClick={() => nav.push('session', { id: ss.id })}>
                <span className="ri" style={{ font: '750 .9375rem var(--font-display)' }}>{ss.plan}</span>
                <span className="grow col" style={{ gap: 2 }}><span className="t-body" style={{ fontWeight: 500 }}>{ss.name}</span><span className="t-cap">{ss.date} · {ss.duration}</span></span>
                {ss.records > 0 && <span className="chip sm tint"><Icon name="trophy" size={12} />{ss.records}</span>}
                <Icon name="fwd" size={18} className="chev" />
              </Tap>
            );
          })}
        </div>
      </div>
    </Screen>
  );
}

export function Session({ id = 's3' }) {
  const r = useRemote(LIVE ? `/sessions/${id}` : null, null).data;
  if (LIVE && !r) return <Screen large title="Sessão"><div className="section"><Sk h={120} r={20} /></div></Screen>;
  if (LIVE) {
    const d = new Date(r.started_at);
    return (
      <Screen large eyebrow={`${WDL[d.getDay()]}, ${d.getDate()} ${MON[d.getMonth()]}`} title={r.workout_code ? `Treino ${r.workout_code} · ${r.workout_name}` : 'Treino livre'}>
        <div className="section stat-grid" style={{ marginTop: '.5rem' }}>
          <div className="stat"><span className="num-md tnum">{r.volume_kg.toLocaleString('pt-BR')} kg</span><span className="t-cap">Volume</span></div>
          <div className="stat"><span className="num-md tnum">{mmss(r.duration_seconds)}</span><span className="t-cap">Tempo</span></div>
          <div className="stat"><span className="num-md tnum">{r.sets_done}/{r.sets_planned || r.sets_done}</span><span className="t-cap">Séries</span></div>
          <div className="stat"><span className="num-md tnum">{FEEL[r.feel] || '—'}</span><span className="t-cap">Como foi</span></div>
        </div>
        <div className="section">
          <div className="section-h"><span className="t-h2">Exercícios</span></div>
          <div className="list">
            {r.exercises.map((e, i) => (
              <div key={i} className="list-row no-icon">
                <span className="grow col" style={{ gap: 2 }}>
                  <span className="t-body" style={{ fontWeight: 500 }}>{e.name}</span>
                  <span className="t-cap tnum">{e.sets.map((x) => (e.timed ? `${x.reps} s` : x.kg ? `${x.kg.toLocaleString('pt-BR')}×${x.reps}` : `${x.reps}`)).join(' · ')}</span>
                  {e.swapped_from && <span className="t-cap">no lugar de {e.swapped_from}</span>}
                </span>
                {e.record && <span className="chip sm tint"><Icon name="trophy" size={12} />Recorde</span>}
              </div>
            ))}
          </div>
        </div>
      </Screen>
    );
  }
  const ss = SESSIONS.find((x) => x.id === id) || SESSIONS[0];
  const p = PLAN.find((x) => x.id === ss.plan);
  return (
    <Screen large eyebrow={ss.date} title={`Treino ${p.id} · ${p.name}`}>
      <div className="section stat-grid" style={{ marginTop: '.5rem' }}>
        <div className="stat"><span className="num-md tnum">{ss.volume.toLocaleString('pt-BR')} kg</span><span className="t-cap">Volume</span></div>
        <div className="stat"><span className="num-md tnum">{ss.duration}</span><span className="t-cap">Tempo</span></div>
        <div className="stat"><span className="num-md tnum">{ss.sets}</span><span className="t-cap">Séries</span></div>
        <div className="stat"><span className="num-md tnum">{ss.feel}</span><span className="t-cap">Como foi</span></div>
      </div>
      <div className="section">
        <div className="section-h"><span className="t-h2">Exercícios</span></div>
        <div className="list">
          {p.exercises.map((e, i) => (
            <div key={i} className="list-row no-icon">
              <span className="grow col" style={{ gap: 2 }}><span className="t-body" style={{ fontWeight: 500 }}>{exName(e.ex)}</span><span className="t-cap tnum">{e.sets.length} séries · {e.last}</span></span>
              {i < ss.records && <span className="chip sm tint"><Icon name="trophy" size={12} />Recorde</span>}
            </div>
          ))}
        </div>
      </div>
    </Screen>
  );
}

export function Records() {
  const { profile } = useStore();
  const recs = useRemote(LIVE && profile ? `/profiles/${profile.id}/records` : null, null).data;
  const list = LIVE ? (recs?.items || []).map((r) => ({ ex: r.exercise_id, value: r.value, when: when(r.achieved_at) })) : RECORDS;
  return (
    <Screen large title="Recordes">
      <div className="section" style={{ marginTop: '.5rem' }}>
        <div className="list">
          {list.length === 0 && <div className="list-row no-icon"><span className="t-cap">Nenhum recorde ainda.</span></div>}
          {list.map((r) => (
            <div key={r.ex} className="list-row"><span className="ri acc"><Icon name="trophy" size={16} /></span><span className="grow col" style={{ gap: 2 }}><span className="t-body" style={{ fontWeight: 500 }}>{exName(r.ex)}</span><span className="t-cap">{r.when}</span></span><span className="t-h3 tnum">{r.value}</span></div>
          ))}
        </div>
        <p className="t-cap" style={{ margin: '.75rem .25rem 0' }}>Recorde = maior carga já feita no exercício com a técnica completa registrada.</p>
      </div>
    </Screen>
  );
}
