import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { useNav } from '../../nav/nav';
import { useStore, LIVE } from '../../store';
import { Screen, Btn, Tap, Chip, Empty, Sk } from '../../ui/kit';
import Icon from '../../ui/Icon';
import { useRemote } from '../../api/remote';
import { MEASURE_FIELDS, fieldOf, fmtNum, fmtDelta, fmtDate, summarize, series } from '../../lib/measures';
import { haptics } from '../../lib/haptics';
import { SPRING, springOr } from '../../lib/physics';

// Junta o que veio do servidor com o que foi registrado neste aparelho e ainda não subiu.
export function useMeasurements() {
  const { s, profile } = useStore();
  const remote = useRemote(LIVE && profile ? `/profiles/${profile.id}/measurements` : null, null);
  const items = useMemo(() => {
    const base = LIVE ? remote.data?.items || [] : [];
    const ids = new Set(base.map((x) => x.id));
    const local = (s.measurements || []).filter((x) => (LIVE ? x.profileId === profile?.id && !ids.has(x.id) : true));
    const gone = new Set(s.measurementsDeleted || []);
    return [...local, ...base].filter((x) => !gone.has(x.id)).sort((a, b) => b.date.localeCompare(a.date));
  }, [remote.data, s.measurements, s.measurementsDeleted, profile?.id]);
  return { items, summary: summarize(items, profile?.heightCm ?? profile?.height_cm ?? 175), loading: LIVE && remote.loading && !items.length, reload: remote.reload };
}

// Gráfico de linha simples com datas no eixo.
export function TrendChart({ points, unit }) {
  const W = 320, H = 140, pad = { l: 34, r: 10, t: 12, b: 22 };
  if (points.length < 2) return null;
  const vals = points.map((p) => p.v);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const span = Math.max(1, hi - lo);
  const min = lo - span * 0.25, max = hi + span * 0.25;
  const X = (i) => pad.l + (i / (points.length - 1)) * (W - pad.l - pad.r);
  const Y = (v) => pad.t + (1 - (v - min) / (max - min)) * (H - pad.t - pad.b);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(p.v).toFixed(1)}`).join(' ');
  const area = `${d} L${X(points.length - 1)},${H - pad.b} L${X(0)},${H - pad.b} Z`;
  const ticks = [lo, (lo + hi) / 2, hi];
  const labels = points.length <= 4 ? points.map((_, i) => i) : [0, Math.floor((points.length - 1) / 2), points.length - 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ marginTop: '.75rem', overflow: 'visible' }} role="img" aria-label={`De ${fmtNum(vals[0])} para ${fmtNum(vals.at(-1))} ${unit}`}>
      <defs><linearGradient id="mFade" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--acc)" stopOpacity=".26" /><stop offset="1" stopColor="var(--acc)" stopOpacity="0" /></linearGradient></defs>
      {ticks.map((t, i) => <g key={i}><line className="chart-grid" x1={pad.l} x2={W - pad.r} y1={Y(t)} y2={Y(t)} /><text className="chart-lbl" x={pad.l - 6} y={Y(t) + 3} textAnchor="end">{fmtNum(t)}</text></g>)}
      <motion.path d={area} fill="url(#mFade)" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3, duration: 0.4 }} />
      <motion.path className="chart-line" d={d} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={springOr({ type: 'spring', bounce: 0, duration: 0.9 })} />
      {points.map((p, i) => <circle key={p.date} cx={X(i)} cy={Y(p.v)} r={i === points.length - 1 ? 5 : 3} fill={i === points.length - 1 ? 'var(--acc)' : 'var(--bg)'} stroke="var(--acc)" strokeWidth="2" />)}
      {labels.map((i) => <text key={i} className="chart-lbl" x={X(i)} y={H - 6} textAnchor={i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'}>{fmtDate(points[i].date)}</text>)}
    </svg>
  );
}

// ---------------- Medidas corporais ----------------
export function Measurements() {
  const nav = useNav();
  const { act, showToast } = useStore();
  const { items, summary, loading } = useMeasurements();
  const available = MEASURE_FIELDS.filter((f) => summary.latest[f.k]);
  const [field, setField] = useState(null);
  const sel = field && summary.latest[field] ? field : available[0]?.k;
  const f = sel ? fieldOf(sel) : null;
  const pts = sel ? series(items, sel) : [];
  const L = summary.latest;

  return (
    <Screen large title="Medidas" backLabel="Progresso" footer={<Btn full icon="plus" onClick={() => nav.push('measure-add')}>Registrar medidas</Btn>}>
      {loading ? (
        <div className="section col gap-m"><Sk h={96} r={20} /><Sk h={220} r={20} /></div>
      ) : !items.length ? (
        <div className="section"><div className="card"><Empty icon="ruler" title="Comece pelas suas medidas de hoje" text="Peso, cintura e braço já bastam. Repita a cada 2 semanas, de manhã, no mesmo horário: a balança sozinha engana, as medidas mostram a mudança de verdade." /></div></div>
      ) : (
        <>
          <div className="section stat-grid" style={{ marginTop: '.5rem' }}>
            <Stat label="Peso" v={L.weight_kg} unit="kg" />
            <Stat label="Gordura" v={L.body_fat_pct} unit="%" />
            <div className="stat"><span className="num-md tnum">{fmtNum(summary.bmi)}</span><span className="t-cap">IMC</span></div>
            <div className="stat"><span className="num-md tnum">{fmtNum(summary.waist_hip_ratio, 2)}</span><span className="t-cap">Cintura ÷ quadril</span></div>
          </div>

          {f && (
            <div className="section">
              <div className="card">
                <div className="t-over">Evolução</div>
                <div className="chips mt-s chips-bleed">
                  {available.map((x) => <Chip key={x.k} on={sel === x.k} onClick={() => { haptics.tap(); setField(x.k); }}>{x.l}</Chip>)}
                </div>
                <div className="row mt-m" style={{ alignItems: 'baseline', gap: '.5rem' }}>
                  <span className="num-xl tnum">{fmtNum(L[sel].value)}<small className="t-h3"> {f.u}</small></span>
                  {L[sel].delta != null && <span className="t-h3 tnum dim">{fmtDelta(L[sel].delta)} {f.u}</span>}
                </div>
                <span className="t-cap">{L[sel].delta != null ? `desde ${fmtDate(L[sel].first_date)}` : `medido em ${fmtDate(L[sel].date)}`}</span>
                {pts.length >= 2 ? <TrendChart key={sel} points={pts} unit={f.u} /> : <p className="t-sub" style={{ margin: '.75rem 0 0' }}>Registre de novo daqui a alguns dias para ver a linha.</p>}
              </div>
            </div>
          )}

          <div className="section">
            <div className="section-h"><span className="t-h2">Registros</span><span className="t-cap">{items.length}</span></div>
            <div className="list">
              {items.map((m) => (
                <motion.div key={m.id} layout className="list-row" transition={springOr(SPRING.default)}>
                  <span className="ri"><Icon name="ruler" size={16} /></span>
                  <span className="grow col" style={{ gap: 2, minWidth: 0 }}>
                    <span className="t-body" style={{ fontWeight: 500 }}>{fmtDate(m.date)}</span>
                    <span className="t-cap ell">{MEASURE_FIELDS.filter((x) => m[x.k] != null).map((x) => `${x.l} ${fmtNum(m[x.k])}${x.u === '%' ? '%' : ''}`).join(' · ')}</span>
                  </span>
                  <Tap className="close-btn" style={{ width: 28, height: 28 }} aria-label={`Apagar registro de ${fmtDate(m.date)}`} onClick={async () => {
                    const ok = await nav.confirm({ title: 'Apagar este registro?', message: `As medidas de ${fmtDate(m.date)} saem do histórico.`, confirm: 'Apagar', destructive: true });
                    if (ok) { act.removeMeasurement(m); showToast('Registro apagado', { icon: 'trash' }); }
                  }}><Icon name="x" size={14} stroke={2.4} /></Tap>
                </motion.div>
              ))}
            </div>
            <p className="t-cap" style={{ margin: '.75rem .25rem 0' }}>Medidas são dados de saúde: só você vê, e elas entram na exportação e na exclusão da conta.</p>
          </div>
        </>
      )}
    </Screen>
  );
}

const Stat = ({ label, v, unit }) => (
  <div className="stat">
    <span className="num-md tnum">{v ? fmtNum(v.value) : '—'}{v && <small className="t-cap"> {unit}</small>}</span>
    <span className="t-cap">{label}{v?.delta != null ? ` · ${fmtDelta(v.delta)}` : ''}</span>
  </div>
);

// ---------------- Registrar medidas ----------------
const today = () => new Date().toLocaleDateString('en-CA');
export function MeasureAdd() {
  const nav = useNav();
  const { act, showToast, online } = useStore();
  const { summary } = useMeasurements();
  const [date, setDate] = useState(today());
  const [v, setV] = useState({});
  const parse = (x) => { const n = parseFloat(String(x).replace(',', '.')); return Number.isFinite(n) ? n : null; };
  const filled = MEASURE_FIELDS.filter((f) => parse(v[f.k]) != null);
  const save = () => {
    const m = { date, ...Object.fromEntries(MEASURE_FIELDS.map((f) => [f.k, parse(v[f.k])])) };
    act.addMeasurement(m);
    haptics.success(); nav.pop();
    showToast(LIVE && !online ? 'Medidas salvas. Sobem quando a internet voltar.' : 'Medidas salvas', { icon: 'check' });
  };
  // função (e não componente) para o campo não perder o foco a cada tecla
  const field = (f) => (
    <div key={f.k} className="measure-row">
      <label htmlFor={`m-${f.k}`} className="grow col" style={{ gap: 2 }}>
        <span className="t-body" style={{ fontWeight: 500 }}>{f.l}</span>
        {f.hint && <span className="t-cap">{f.hint}</span>}
      </label>
      <div className="measure-input">
        <input id={`m-${f.k}`} inputMode="decimal" autoComplete="off" value={v[f.k] ?? ''} onChange={(e) => setV((x) => ({ ...x, [f.k]: e.target.value.replace(/[^0-9.,]/g, '') }))}
          placeholder={summary.latest[f.k] ? fmtNum(summary.latest[f.k].value) : '—'} aria-describedby={`u-${f.k}`} />
        <span id={`u-${f.k}`} className="t-cap">{f.u}</span>
      </div>
    </div>
  );
  return (
    <Screen title="Registrar medidas" backLabel="Medidas" footer={<Btn full disabled={!filled.length} onClick={save}>{filled.length ? `Salvar ${filled.length} ${filled.length === 1 ? 'medida' : 'medidas'}` : 'Preencha pelo menos uma'}</Btn>}>
      <div className="section col gap-m" style={{ marginTop: '.5rem' }}>
        <div className="field"><label htmlFor="m-date">Data</label><input id="m-date" className="input" type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value || today())} /></div>
        <div className="card row" style={{ alignItems: 'flex-start', background: 'var(--acc-soft)' }}>
          <Icon name="info" size={20} className="acc-t" />
          <span className="t-sub">Meça de manhã, antes de comer, com a fita firme sem apertar. Em cinza, o seu último valor.</span>
        </div>
      </div>
      <div className="section">
        <div className="section-h"><span className="t-h2">Peso e composição</span></div>
        <div className="list">{MEASURE_FIELDS.filter((f) => f.group === 'corpo').map(field)}</div>
      </div>
      <div className="section">
        <div className="section-h"><span className="t-h2">Circunferências</span><span className="t-cap">opcional</span></div>
        <div className="list">{MEASURE_FIELDS.filter((f) => f.group === 'circ').map(field)}</div>
      </div>
      <div className="footer-space" />
    </Screen>
  );
}

// Card do Progresso
export function MeasuresCard() {
  const nav = useNav();
  const { items, summary } = useMeasurements();
  const w = summary.latest.weight_kg, waist = summary.latest.waist_cm;
  const pts = series(items, 'weight_kg').slice(-8);
  return (
    <Tap className="card col" soft style={{ width: '100%', textAlign: 'left', gap: '.5rem' }} onClick={() => nav.push(items.length ? 'measurements' : 'measure-add')}>
      <div className="row between"><span className="t-over">Medidas corporais</span><Icon name="fwd" size={18} className="chev dim" /></div>
      {items.length ? (
        <div className="row" style={{ gap: '1.5rem', alignItems: 'flex-end' }}>
          <div className="col" style={{ gap: 2 }}><span className="num-md tnum">{w ? fmtNum(w.value) : '—'}<small className="t-cap"> kg</small></span><span className="t-cap">peso{w?.delta != null ? ` · ${fmtDelta(w.delta)}` : ''}</span></div>
          <div className="col" style={{ gap: 2 }}><span className="num-md tnum">{waist ? fmtNum(waist.value) : '—'}<small className="t-cap"> cm</small></span><span className="t-cap">cintura{waist?.delta != null ? ` · ${fmtDelta(waist.delta)}` : ''}</span></div>
          {pts.length >= 2 && <Spark pts={pts.map((p) => p.v)} />}
        </div>
      ) : (
        <span className="t-sub">Registre peso e circunferências para acompanhar o que a balança não mostra.</span>
      )}
    </Tap>
  );
}
function Spark({ pts }) {
  const W = 84, H = 30, lo = Math.min(...pts), hi = Math.max(...pts), span = Math.max(0.1, hi - lo);
  const d = pts.map((v, i) => `${i ? 'L' : 'M'}${((i / (pts.length - 1)) * W).toFixed(1)},${(H - 3 - ((v - lo) / span) * (H - 6)).toFixed(1)}`).join(' ');
  return <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ marginLeft: 'auto' }} aria-hidden><path d={d} fill="none" stroke="var(--acc)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
