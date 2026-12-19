import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import {
  Activity, AlertTriangle, ArrowRight, BarChart3, CheckCircle2, ChevronDown, ChevronRight, CircleAlert, Download, Lightbulb, MonitorPlay,
  Pause, Table2, Target, Timer, TrendingUp, Users,
} from 'lucide-react';
import { duration, exportRows, hours, limaToday, minutes, num, pct, rq } from './rqModel';
import { Empty, Segmented, Waiting, usePolling } from './RqUi';
import { Delta, EChart, FONT, GOAL_STATUS, LEVEL, PRESETS, STAGE_COLORS, Sparkline, kpiValue, range, shortDate } from './rqDashKit';

const RqTv = lazy(() => import('./RqTv'));
// Par validado para daltonismo sobre blanco: registrados (azul) y atendidos (verde azulado).
const C = { main: '#1757ac', second: '#0D9488', ink: '#17263a', muted: '#546478', grid: '#e7edf3', ref: '#5f6b7a', danger: '#DC2626' };
const tooltip = { confine: true, backgroundColor: '#fff', borderColor: '#e3e9f0', borderWidth: 1, padding: [8, 10], textStyle: { fontFamily: FONT, color: C.ink, fontSize: 12 } };
const axisText = { fontFamily: FONT, color: C.muted, fontSize: 11 };
const quiet = { axisTick: { show: false }, axisLine: { show: false } };
const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const TV_KEY = 'isamisa:rq:tv';

export default function RqDashboard({ ctx }) {
  const { fail, openDetail, go, version } = ctx;
  const [preset, setPreset] = useState(() => sessionStorage.getItem('isamisa:rq:preset') || '30');
  const [scope, setScope] = useState({ origin_id: '', priority: '' });
  const [live, setLive] = useState(null);
  const [liveError, setLiveError] = useState(false);
  const [panel, setPanel] = useState(null);
  const [selected, setSelected] = useState('sla_pct');
  const [analysis, setAnalysis] = useState(false);
  const [warehouses, setWarehouses] = useState([]);
  const [tv, setTv] = useState(() => sessionStorage.getItem(TV_KEY) === '1');
  const [, tick] = useState(0);
  const scoped = Object.fromEntries(Object.entries(scope).filter(([, value]) => value));
  const query = new URLSearchParams(scoped).toString();
  const panelQuery = new URLSearchParams({ ...range(preset), ...scoped }).toString();

  useEffect(() => { rq('/api/warehouses').then(setWarehouses).catch(() => {}); }, []);
  useEffect(() => { const timer = setInterval(() => tick(value => value + 1), 5000); return () => clearInterval(timer); }, []);
  useEffect(() => { sessionStorage.setItem('isamisa:rq:preset', preset); }, [preset]);
  usePolling(() => { if (!tv) rq(`/api/rq/dashboard/live?${query}`).then(data => { setLive({ ...data, _at: Date.now() }); setLiveError(false); }).catch(() => setLiveError(true)); },
    20, [query, version, tv]);
  usePolling(() => { if (!tv) rq(`/api/rq/dashboard/panel?${panelQuery}`).then(setPanel).catch(fail); }, 120, [panelQuery, version, tv]);
  const openTv = () => { sessionStorage.setItem(TV_KEY, '1'); setTv(true); };
  const closeTv = () => { sessionStorage.removeItem(TV_KEY); setTv(false); };

  const kpi = panel?.kpis.find(item => item.key === selected);
  const progression = useMemo(() => {
    if (!kpi) return null;
    const isPct = kpi.unit === '%';
    return {
      tooltip: { ...tooltip, trigger: 'axis', formatter: params => {
        const point = kpi.series[params[0].dataIndex];
        return `${shortDate(point.date)} · últimos 7 días\n${kpi.label}: ${kpiValue(kpi, point.value)} (base ${point.base})`;
      } },
      grid: { left: 8, right: 18, top: 24, bottom: 8, containLabel: true },
      xAxis: { type: 'category', data: kpi.series.map(point => shortDate(point.date)), axisLabel: axisText, ...quiet, axisLine: { show: true, lineStyle: { color: '#c2cbd6' } } },
      yAxis: { type: 'value', ...(isPct ? { min: value => Math.max(0, Math.floor(value.min / 10) * 10), max: 100 } : { scale: true }),
        axisLabel: { ...axisText, formatter: value => (isPct ? `${value} %` : num(value, 1)) }, splitLine: { lineStyle: { color: C.grid } } },
      series: [{
        type: 'line', name: kpi.label, data: kpi.series.map(point => point.value), color: C.main, lineStyle: { width: 2 },
        symbolSize: 8, showSymbol: kpi.series.length <= 31, connectNulls: false,
        areaStyle: { color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: '#1757ac22' }, { offset: 1, color: '#1757ac00' }] } },
        markLine: kpi.previous === null || kpi.previous === undefined ? undefined : {
          silent: true, symbol: 'none', lineStyle: { type: 'dashed', width: 1.5, color: C.ref },
          label: { formatter: `Período anterior ${kpiValue(kpi, kpi.previous)}`, color: C.muted, fontFamily: FONT, fontSize: 11, fontWeight: 600, position: 'insideEndTop' },
          data: [{ yAxis: kpi.previous }],
        },
      }],
    };
  }, [kpi]);
  const flowChart = useMemo(() => {
    if (!panel) return null;
    const dates = panel.flow.map(day => shortDate(day.date));
    return {
      tooltip: { ...tooltip, trigger: 'axis', axisPointer: { type: 'line', lineStyle: { color: '#9aa7b6' } } },
      grid: [{ left: 8, right: 16, top: 14, height: '52%', containLabel: true }, { left: 8, right: 16, top: '72%', bottom: 8, containLabel: true }],
      xAxis: [
        { type: 'category', data: dates, gridIndex: 0, axisLabel: { show: false }, ...quiet },
        { type: 'category', data: dates, gridIndex: 1, axisLabel: axisText, ...quiet, axisLine: { show: true, lineStyle: { color: '#c2cbd6' } } },
      ],
      yAxis: [
        { type: 'value', gridIndex: 0, minInterval: 1, axisLabel: axisText, splitLine: { lineStyle: { color: C.grid } } },
        { type: 'value', gridIndex: 1, minInterval: 1, splitNumber: 2, axisLabel: axisText, splitLine: { lineStyle: { color: C.grid } } },
      ],
      series: [
        { name: 'Registrados', type: 'line', data: panel.flow.map(day => day.registered), color: C.main, lineStyle: { width: 2 }, symbolSize: 7, showSymbol: dates.length <= 31 },
        { name: 'Atendidos', type: 'line', data: panel.flow.map(day => day.attended), color: C.second, lineStyle: { width: 2 }, symbolSize: 7, showSymbol: dates.length <= 31 },
        { name: 'Backlog abierto', type: 'line', xAxisIndex: 1, yAxisIndex: 1, data: panel.flow.map(day => day.backlog), color: '#64748B', step: 'end', symbol: 'none',
          lineStyle: { width: 2 }, areaStyle: { color: '#64748B1f' } },
      ],
    };
  }, [panel]);

  if (tv) return <Suspense fallback={<Waiting text="Abriendo modo TV…"/>}>
    <RqTv preset={preset} scope={scoped} warehouses={warehouses} onExit={closeTv} version={version}/>
  </Suspense>;
  if (!live || !panel) return <Waiting text="Preparando el panel…"/>;
  const seconds = Math.round((Date.now() - live._at) / 1000);
  const maxStage = Math.max(...panel.stages.map(stage => stage.share || 0));
  const goal = live.goal;
  const goalStatus = GOAL_STATUS[goal.status];

  return <div className="rq-stack rq-smart">
    <div className="rq-smart-bar">
      <span className={`rq-live${liveError ? ' off' : ''}`} role="status">
        <i aria-hidden="true"/>{liveError ? 'Sin conexión · último dato disponible' : `En vivo · ${seconds < 5 ? 'actualizado' : `hace ${seconds} s`}`}
      </span>
      <div className="rq-smart-scope">
        <Segmented label="Período" value={preset} onChange={setPreset} options={PRESETS}/>
        <select value={scope.origin_id} onChange={event => setScope({ ...scope, origin_id: event.target.value })} aria-label="Almacén de origen">
          <option value="">Todos los almacenes</option>{warehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select>
        <select value={scope.priority} onChange={event => setScope({ ...scope, priority: event.target.value })} aria-label="Prioridad">
          <option value="">Todas las prioridades</option>{['CRITICA', 'ALTA', 'NORMAL', 'BAJA'].map(p => <option key={p} value={p}>{p[0] + p.slice(1).toLowerCase()}</option>)}
        </select>
        <button type="button" className="primary rq-tv-open" onClick={openTv}><MonitorPlay size={16}/> Modo TV</button>
      </div>
    </div>

    <section className="rq-live-panel" aria-label="Estado en vivo">
      <ol className="rq-pipeline">
        {live.pipeline.map((stage, index) => <li key={stage.key} style={{ '--c': STAGE_COLORS[stage.key] }}>
          <button type="button" onClick={() => go(stage.tab)}>
            <span className="rq-pipe-label">{stage.label}</span>
            <strong>{stage.count}</strong>
            <span className="rq-pipe-meta">{stage.count ? `Más antiguo ${duration(stage.oldest_seconds)}` : '—'}</span>
            {stage.over_sla > 0 && <span className="rq-pipe-alert"><CircleAlert size={12}/>{stage.over_sla} fuera de SLA</span>}
            {stage.critical > 0 && <span className="rq-pipe-alert soft"><AlertTriangle size={12}/>{stage.critical} crítico(s)</span>}
          </button>
          {index < live.pipeline.length - 1 && <ChevronRight className="rq-pipe-arrow" size={16} aria-hidden="true"/>}
        </li>)}
      </ol>
      <div className="rq-live-side">
        <div className="rq-goal">
          <div className="rq-goal-head"><span><Target size={14}/> Meta del día</span>
            {goalStatus && <em className={goalStatus.tone}>{goalStatus.label}</em>}</div>
          <strong>{goal.done}<small> / {goal.target ?? 'N/D'} RQ preparados</small></strong>
          <span className="rq-goal-track">
            <span style={{ width: `${Math.min(100, goal.pct || 0)}%` }}/>
            {goal.target && goal.expected_now !== null && <i style={{ left: `${Math.min(100, goal.expected_now / goal.target * 100)}%` }} title="Ritmo esperado a esta hora"/>}
          </span>
          <small>{goal.automatic ? 'Meta: promedio de los últimos 30 días' : 'Meta configurada'}{goal.expected_now !== null ? ` · esperado a esta hora ${num(goal.expected_now, 0)}` : ''}</small>
        </div>
        <div className="rq-today">
          <div><span>Registrados hoy</span><strong>{live.today.registered}</strong></div>
          <div><span>Entregados hoy</span><strong>{live.today.delivered}</strong></div>
          <div><span>Bultos despachados</span><strong>{live.today.dispatched_packages}</strong></div>
        </div>
        <div className="rq-backlog-meter" style={{ '--c': (live.backlog.pct || 0) >= 100 ? C.danger : (live.backlog.pct || 0) >= 80 ? '#CA8A04' : C.second }}>
          <span>Backlog <b>{live.backlog.open}</b> / {live.backlog.capacity} · {pct(live.backlog.pct, 0)}</span>
          <span className="rq-meter"><span style={{ width: `${Math.min(100, live.backlog.pct || 0)}%` }}/></span>
        </div>
        <div className="rq-operators">
          <span><Users size={14}/> {live.operations.length} en operación</span>
          <div>{live.operations.slice(0, 6).map(op => <button key={`${op.stage}-${op.id}`} type="button" className={`rq-op-chip${op.paused ? ' paused' : ''}`}
            onClick={() => go(op.stage.toLowerCase())} title={op.paused ? `En pausa: ${op.pause_reason}` : `${op.stage} · ${op.rq}`}>
            {op.paused ? <Pause size={11}/> : <Activity size={11}/>}{op.user.split(' ')[0]} · {op.rq.replace('RQ-', '')}</button>)}
            {live.operations.length > 6 && <span className="rq-op-chip more">+{live.operations.length - 6}</span>}</div>
        </div>
      </div>
    </section>

    <div className="rq-smart-grid">
      <section className="rq-section rq-insights" aria-label="Lectura inteligente">
        <header className="rq-section-head"><div><h3><Lightbulb size={16}/>Lectura inteligente</h3></div></header>
        <ul>{panel.insights.map((insight, index) => {
          const Icon = LEVEL[insight.level].icon;
          return <li key={index} className={insight.level}>
            <Icon size={18} aria-label={LEVEL[insight.level].label}/>
            <div><b>{insight.title}</b><p>{insight.detail}</p></div>
            {insight.action && <button type="button" className="secondary compact-btn" onClick={() => go(insight.action.tab)}>{insight.action.label} <ArrowRight size={13}/></button>}
          </li>;
        })}</ul>
      </section>
      <section className="rq-section rq-attention" aria-label="Requiere atención">
        <header className="rq-section-head"><div><h3><CircleAlert size={16}/>Requiere atención{live.attention_total > 0 && <span className="rq-count">{live.attention_total}</span>}</h3></div></header>
        {live.attention.length ? <ul>{live.attention.map((item, index) => <li key={index} className={item.level}>
          <button type="button" onClick={() => (item.rq_id ? openDetail(item.rq_id) : go(item.tab || 'cola'))}>
            <b>{item.title}</b><span>{item.detail}</span>
          </button>
        </li>)}</ul> : <Empty icon={CheckCircle2} title="Todo en orden"/>}
      </section>
    </div>

    <section aria-label="Indicadores estables">
      <div className="rq-smart-title"><h3><TrendingUp size={16}/>Indicadores del período</h3>
        <span className="rq-smart-meta">vs. {panel.period.days} días anteriores · media móvil 7 días</span></div>
      <div className="rq-stable-kpis">{panel.kpis.map(item => <button key={item.key} type="button" aria-pressed={selected === item.key}
        className={`rq-stable${selected === item.key ? ' active' : ''} ${item.trend || ''}`} onClick={() => setSelected(item.key)}>
        <span className="rq-stable-label">{item.label}</span>
        <strong>{kpiValue(item)}</strong>
        <Delta kpi={item}/>
        <Sparkline series={item.series} reference={item.previous} unit={item.unit}/>
        <small>Base {item.base} {item.key === 'fill_rate_pct' ? 'líneas' : item.key === 'dispatch_pct' ? 'salidas' : 'RQ'}</small>
      </button>)}</div>
    </section>

    <div className="rq-columns">
      <section className="rq-section">
        <header className="rq-section-head"><div><h3><TrendingUp size={16}/>Progresión · {kpi?.label}</h3></div></header>
        {kpi && kpi.series.some(point => point.value !== null) ? <EChart option={progression} height={250} label={`Progresión de ${kpi.label}`}/>
          : <Empty icon={BarChart3} title="Sin datos en el período"/>}
      </section>
      <section className="rq-section">
        <header className="rq-section-head"><div><h3><Activity size={16}/>Flujo diario y backlog</h3></div></header>
        <div className="rq-legend"><span><i style={{ background: C.main }}/>Registrados</span><span><i style={{ background: C.second }}/>Atendidos</span>
          <span><i style={{ background: '#64748B' }}/>Backlog abierto</span></div>
        <EChart option={flowChart} height={250} label="Registrados, atendidos y backlog por día"/>
      </section>
    </div>

    <section className="rq-section">
      <header className="rq-section-head"><div><h3><Timer size={16}/>Tiempo por etapa</h3></div></header>
      <ul className="rq-stage-bars">{panel.stages.map(stage => <li key={stage.key} className={stage.share && stage.share === maxStage ? 'worst' : ''}>
        <button type="button" onClick={() => go(stage.tab)}>
          <span className="rq-stage-name">{stage.label}{stage.share && stage.share === maxStage ? <em>Cuello de botella</em> : null}</span>
          <span className="rq-stage-track"><span style={{ width: `${stage.share || 0}%` }}/></span>
          <span className="rq-stage-value">{stage.hours === null ? 'N/D' : duration(stage.hours * 3600)}<small>{stage.share === null ? `base ${stage.base}` : `${num(stage.share, 0)} % · base ${stage.base}`}</small></span>
        </button>
      </li>)}</ul>
    </section>

    <section className="rq-section rq-analysis">
      <button type="button" className="rq-analysis-toggle" aria-expanded={analysis} onClick={() => setAnalysis(value => !value)}>
        <ChevronDown size={18} className={analysis ? 'open' : ''}/><b>Análisis detallado</b>
      </button>
      {analysis && <Analysis query={panelQuery} ctx={ctx}/>}
    </section>
  </div>;
}

function Analysis({ query, ctx }) {
  const { fail, version } = ctx;
  const [data, setData] = useState(null);
  const [view, setView] = useState('almacenes');
  useEffect(() => { rq(`/api/rq/dashboard?${query}`).then(setData).catch(fail); }, [query, version, fail]);
  const heatmap = useMemo(() => data && {
    tooltip: { ...tooltip, formatter: p => `${WEEKDAYS[p.value[1]]} ${String(p.value[0]).padStart(2, '0')}:00 · ${p.value[2]} RQ registrados` },
    grid: { left: 8, right: 12, top: 8, bottom: 4, containLabel: true },
    xAxis: { type: 'category', data: Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0')), axisLabel: axisText, ...quiet },
    yAxis: { type: 'category', data: WEEKDAYS, axisLabel: axisText, ...quiet, inverse: true },
    visualMap: { show: false, min: 0, max: Math.max(1, ...data.heatmap.map(h => h.count)), inRange: { color: ['#eef3f9', '#9dbde4', '#1757ac', '#0b2e4d'] } },
    series: [{ type: 'heatmap', data: data.heatmap.map(h => [h.hour, h.weekday, h.count]), itemStyle: { borderColor: '#fff', borderWidth: 2, borderRadius: 3 } }],
  }, [data]);
  if (!data) return <Waiting/>;

  function exportAll() {
    exportRows(`Analisis_RQ_${limaToday()}.xlsx`, 'Análisis', ['Almacén', 'RQ', 'Atendidos', 'Lead time (h)', 'SLA %', 'Líneas/RQ', 'Incidencias'], [
      ...data.warehouses.map(w => [w.warehouse, w.rq, w.attended, w.avg_lead_hours ?? 'N/D', w.sla_pct ?? 'N/D', w.lines_per_rq ?? 'N/D', w.incidents]),
      [], ['Gestor', 'Operaciones', 'Horas efectivas', 'Ops/h', 'Líneas/h', 'Bultos/h'],
      ...data.gestores.map(g => [g.user, g.operations, num(g.hours, 2), g.ops_per_hour ?? 'N/D', g.lines_per_hour ?? 'N/D', g.packages_per_hour ?? 'N/D']),
      [], ['Código', 'Incidencia', 'Cantidad'], ...data.incidents.map(i => [i.code, i.label, i.count]),
    ]).catch(fail);
  }
  const incidentTotal = data.incidents.reduce((sum, item) => sum + item.count, 0);

  return <div className="rq-stack rq-analysis-body">
    <div className="rq-toolbar">
      <Segmented label="Vista" value={view} onChange={setView} options={[['almacenes', 'Almacenes'], ['gestores', 'Gestores'], ['incidencias', 'Incidencias'], ['horario', 'Horario']]}/>
      <button type="button" className="secondary compact-btn" onClick={exportAll}><Download size={14}/> Excel</button>
    </div>
    {view === 'almacenes' && (data.warehouses.length ? <div className="table-wrap rq-table rq-mini-table"><table>
      <thead><tr><th>Almacén de origen</th><th>RQ</th><th>Atendidos</th><th>Lead time</th><th>SLA</th><th>Líneas/RQ</th><th>Incidencias</th></tr></thead>
      <tbody>{data.warehouses.map(w => <tr key={w.warehouse_id}><td>{w.warehouse}</td><td className="rq-num">{w.rq}</td><td className="rq-num">{w.attended}</td>
        <td className="rq-num">{hours(w.avg_lead_hours)}</td><td className="rq-num">{pct(w.sla_pct)}</td><td className="rq-num">{w.lines_per_rq === null ? 'N/D' : num(w.lines_per_rq, 1)}</td>
        <td className="rq-num">{w.incidents}</td></tr>)}</tbody></table></div> : <Empty title="Sin RQ en el período"/>)}
    {view === 'gestores' && (data.gestores.length ? <div className="table-wrap rq-table rq-mini-table"><table>
      <thead><tr><th>Gestor</th><th>Operaciones</th><th>Horas efectivas</th><th>Ops/h</th><th>Líneas/h</th><th>Bultos/h</th><th>Picking prom.</th><th>Packing prom.</th></tr></thead>
      <tbody>{data.gestores.map(g => <tr key={g.user}><td>{g.user}</td><td className="rq-num">{g.operations}</td><td className="rq-num">{num(g.hours, 1)}</td>
        <td className="rq-num">{g.ops_per_hour === null ? 'N/D' : num(g.ops_per_hour, 2)}</td><td className="rq-num">{g.lines_per_hour === null ? 'N/D' : num(g.lines_per_hour, 1)}</td>
        <td className="rq-num">{g.packages_per_hour === null ? 'N/D' : num(g.packages_per_hour, 1)}</td><td className="rq-num">{minutes(g.avg_picking_min)}</td>
        <td className="rq-num">{minutes(g.avg_packing_min)}</td></tr>)}</tbody></table></div> : <Empty icon={Table2} title="Sin operaciones finalizadas"/>)}
    {view === 'incidencias' && (data.incidents.length ? <ul className="rq-stage-bars">{data.incidents.map(item => <li key={item.code}>
      <div className="rq-stage-row"><span className="rq-stage-name">{item.code}<small>{item.label}</small></span>
        <span className="rq-stage-track danger"><span style={{ width: `${item.count / data.incidents[0].count * 100}%` }}/></span>
        <span className="rq-stage-value">{item.count}<small>{num(item.count / incidentTotal * 100, 0)} %</small></span></div>
    </li>)}</ul> : <Empty icon={CheckCircle2} title="Sin incidencias en el período"/>)}
    {view === 'horario' && <EChart option={heatmap} height={230} label="Registros por día de la semana y hora"/>}
  </div>;
}
