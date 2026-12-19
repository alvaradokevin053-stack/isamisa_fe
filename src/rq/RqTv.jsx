import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, ChevronRight, CircleAlert, Maximize, Minimize, Pause, Target, Users, X } from 'lucide-react';
import { duration, num, pct, rq } from './rqModel';
import { usePolling } from './RqUi';
import { Delta, EChart, FONT, GOAL_STATUS, LEVEL, PRESETS, STAGE_COLORS, Sparkline, kpiValue, range } from './rqDashKit';

// Serie validada para daltonismo sobre la superficie oscura (#10243a): preparados (azul) y entregados (aqua).
const D = { packed: '#338ced', delivered: '#00a888', pace: '#94a3b8', text: '#dbe7f3', muted: '#9fb3c8', grid: '#ffffff14' };
const TZ = 'America/Lima';
const clockFmt = new Intl.DateTimeFormat('es-PE', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });
const secondsFmt = new Intl.DateTimeFormat('es-PE', { timeZone: TZ, second: '2-digit' });
const dateFmt = new Intl.DateTimeFormat('es-PE', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' });
const capitalize = text => text.charAt(0).toUpperCase() + text.slice(1);
const stampFmt = new Intl.DateTimeFormat('es-PE', { timeZone: TZ, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

export default function RqTv({ preset, scope, warehouses, onExit, version }) {
  const ref = useRef(null);
  const wasFull = useRef(false);
  const exit = useRef(onExit);
  exit.current = onExit;
  const [live, setLive] = useState(null);
  const [panel, setPanel] = useState(null);
  const [offline, setOffline] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [idle, setIdle] = useState(false);
  const [slide, setSlide] = useState(0);
  const [full, setFull] = useState(false);
  const query = new URLSearchParams(scope).toString();
  const panelQuery = new URLSearchParams({ ...range(preset), ...scope }).toString();

  usePolling(() => rq(`/api/rq/dashboard/live?${query}`).then(data => { setLive({ ...data, _at: Date.now() }); setOffline(false); })
    .catch(() => setOffline(true)), 15, [query, version]);
  usePolling(() => rq(`/api/rq/dashboard/panel?${panelQuery}`).then(setPanel).catch(() => setOffline(true)), 60, [panelQuery, version]);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  useEffect(() => { const timer = setInterval(() => setSlide(value => value + 1), 10000); return () => clearInterval(timer); }, []);

  // Pantalla completa, pantalla siempre encendida y cursor oculto en reposo.
  useEffect(() => {
    const element = ref.current;
    element.requestFullscreen?.().catch(() => {});
    const change = () => {
      const active = document.fullscreenElement === element;
      setFull(active);
      if (active) wasFull.current = true;
      else if (wasFull.current) exit.current();
    };
    const key = event => { if (event.key === 'Escape' && !document.fullscreenElement) exit.current(); };
    let lock = null;
    const awake = () => { if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').then(value => { lock = value; }).catch(() => {}); };
    awake();
    let timer = setTimeout(() => setIdle(true), 3000);
    const move = () => { setIdle(false); clearTimeout(timer); timer = setTimeout(() => setIdle(true), 3000); };
    document.addEventListener('fullscreenchange', change);
    document.addEventListener('visibilitychange', awake);
    window.addEventListener('keydown', key);
    element.addEventListener('mousemove', move);
    return () => {
      document.removeEventListener('fullscreenchange', change);
      document.removeEventListener('visibilitychange', awake);
      window.removeEventListener('keydown', key);
      element.removeEventListener('mousemove', move);
      clearTimeout(timer);
      lock?.release().catch(() => {});
      if (document.fullscreenElement === element) document.exitFullscreen().catch(() => {});
    };
  }, []);
  const toggleFull = () => {
    const request = full ? document.exitFullscreen?.() : ref.current?.requestFullscreen?.();
    request?.catch(() => {});
  };

  const dayChart = useMemo(() => {
    if (!live) return null;
    const { hourly, goal } = live;
    const [start, end] = goal.workday;
    let packed = 0, delivered = 0;
    const cumulative = hourly.map(hour => {
      packed += hour.packed; delivered += hour.delivered;
      return hour.elapsed ? [packed, delivered] : [null, null];
    });
    const pace = hourly.map(hour => (goal.target ? Math.round(goal.target * Math.min(1, Math.max(0, (hour.hour + 1 - start) / (end - start))) * 10) / 10 : null));
    return {
      tooltip: { trigger: 'axis', confine: true, backgroundColor: '#0b1a2b', borderColor: '#ffffff26', textStyle: { color: D.text, fontFamily: FONT, fontSize: 13 },
        valueFormatter: value => (value === null || value === undefined ? '—' : num(value, 0)) },
      grid: { left: 6, right: 64, top: 16, bottom: 4, containLabel: true },
      xAxis: { type: 'category', data: hourly.map(hour => `${String(hour.hour).padStart(2, '0')}:00`), boundaryGap: false,
        axisLabel: { color: D.muted, fontFamily: FONT, fontSize: 12 }, axisTick: { show: false }, axisLine: { lineStyle: { color: '#ffffff33' } } },
      yAxis: { type: 'value', minInterval: 1, axisLabel: { color: D.muted, fontFamily: FONT, fontSize: 12 }, splitLine: { lineStyle: { color: D.grid } } },
      series: [
        { name: 'Ritmo de la meta', type: 'line', data: pace, symbol: 'none', color: D.pace, lineStyle: { type: 'dashed', width: 2 }, z: 1,
          endLabel: goal.target ? { show: true, formatter: `Meta ${goal.target}`, color: D.muted, fontFamily: FONT, fontSize: 12, fontWeight: 700 } : undefined },
        { name: 'RQ preparados', type: 'line', data: cumulative.map(value => value[0]), color: D.packed, lineStyle: { width: 3 }, symbolSize: 8, z: 3,
          areaStyle: { color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: '#338ced55' }, { offset: 1, color: '#338ced00' }] } } },
        { name: 'RQ entregados', type: 'line', data: cumulative.map(value => value[1]), color: D.delivered, lineStyle: { width: 3 }, symbolSize: 8, z: 2 },
      ],
    };
  }, [live]);

  const origin = warehouses.find(w => String(w.id) === String(scope.origin_id));
  const periodLabel = PRESETS.find(([key]) => key === preset)?.[1];
  if (!live || !panel) return <div ref={ref} className="rq-tv loading"><span className="rq-tv-spinner" aria-hidden="true"/>Conectando con el centro de control…</div>;

  const goal = live.goal;
  const status = GOAL_STATUS[goal.status];
  const gap = goal.expected_now !== null ? goal.done - goal.expected_now : null;
  const insights = panel.insights;
  const insight = insights[slide % insights.length];
  const InsightIcon = insight ? LEVEL[insight.level].icon : CheckCircle2;
  const teamMax = Math.max(1, ...live.team.map(member => member.operations));

  return <div ref={ref} className={`rq-tv${idle ? ' idle' : ''}`}>
    <header className="rq-tv-head">
      <span className="rq-tv-logo"><img src="/grupo-isamisa-logo.png" alt="Grupo Isamisa"/></span>
      <div className="rq-tv-title"><h1>CENTRO DE CONTROL</h1>
        <span>{origin ? origin.name : 'Todos los almacenes'}{scope.priority ? ` · Prioridad ${scope.priority.toLowerCase()}` : ''} · Indicadores {periodLabel?.toLowerCase()}</span></div>
      <div className="rq-tv-clock"><strong>{clockFmt.format(now)}<small>:{secondsFmt.format(now).padStart(2, '0')}</small></strong><span>{capitalize(dateFmt.format(now))}</span></div>
      <span className={`rq-tv-live${offline ? ' off' : ''}`}><i/>{offline ? 'Sin conexión' : 'En vivo'}</span>
      <div className="rq-tv-controls">
        <button type="button" onClick={toggleFull} aria-label={full ? 'Salir de pantalla completa' : 'Pantalla completa'}>
          {full ? <Minimize size={18}/> : <Maximize size={18}/>}</button>
        <button type="button" onClick={onExit} aria-label="Cerrar modo TV"><X size={18}/></button>
      </div>
    </header>

    <ol className="rq-tv-pipeline">
      {live.pipeline.map((stage, index) => <li key={stage.key} style={{ '--c': STAGE_COLORS[stage.key] }} className={stage.over_sla ? 'late' : ''}>
        <span className="rq-tv-stage">{stage.label}</span>
        <strong>{stage.count}</strong>
        <span className="rq-tv-sub">{stage.count ? `Más antiguo ${duration(stage.oldest_seconds)}` : 'Sin RQ'}</span>
        <span className="rq-tv-flags">
          {stage.over_sla > 0 && <em className="bad"><CircleAlert size={14}/>{stage.over_sla} fuera de SLA</em>}
          {stage.critical > 0 && <em className="warn">{stage.critical} crítico(s)</em>}
        </span>
        {index < live.pipeline.length - 1 && <ChevronRight className="rq-tv-arrow" aria-hidden="true"/>}
      </li>)}
    </ol>

    <section className="rq-tv-main">
      <article className="rq-tv-card rq-tv-goal">
        <h2><Target/> Meta del día</h2>
        <div className="rq-tv-goal-value"><strong>{goal.done}</strong><span>/ {goal.target ?? 'N/D'}<small>RQ preparados</small></span></div>
        <div className="rq-tv-goal-track">
          <span style={{ width: `${Math.min(100, goal.pct || 0)}%` }}/>
          {goal.target && goal.expected_now !== null && <i style={{ left: `${Math.min(100, goal.expected_now / goal.target * 100)}%` }}/>}
        </div>
        <div className="rq-tv-goal-status">
          <b>{goal.pct === null ? 'N/D' : pct(goal.pct, 0)}</b>
          {status && <em className={status.tone}>{status.label}{gap !== null && Math.abs(gap) >= 1 ? ` ${gap > 0 ? '+' : '−'}${num(Math.abs(gap), 0)}` : ''}</em>}
          {!goal.working_day && <em className="neutral">Día no operativo</em>}
        </div>
        {goal.expected_now !== null && <p className="rq-tv-pace">Ritmo esperado a esta hora: <b>{num(goal.expected_now, 0)} RQ</b></p>}
        {goal.automatic && goal.target && <p className="rq-tv-pace">Meta = promedio de los últimos 30 días</p>}
        <dl className="rq-tv-today">
          <div><dt>Picking finalizados</dt><dd>{goal.picked}</dd></div>
          <div><dt>Entregados</dt><dd>{goal.delivered}</dd></div>
          <div><dt>Registrados hoy</dt><dd>{live.today.registered}</dd></div>
          <div><dt>Backlog</dt><dd className={(live.backlog.pct || 0) >= 80 ? 'bad' : ''}>{live.backlog.open}<small>/{live.backlog.capacity}</small></dd></div>
        </dl>
      </article>

      <article className="rq-tv-card rq-tv-day">
        <h2>Avance del día</h2>
        <div className="rq-tv-legend"><span><i style={{ background: D.packed }}/>Preparados</span><span><i style={{ background: D.delivered }}/>Entregados</span>
          <span><i className="dashed"/>Ritmo de la meta</span></div>
        <div className="rq-tv-chart-wrap"><EChart option={dayChart} height="100%" label="Avance acumulado del día por hora"/></div>
      </article>

      <article className="rq-tv-card rq-tv-team">
        <h2><Users/> Equipo hoy</h2>
        {live.team.length ? <ol>{live.team.slice(0, 7).map((member, index) => {
          const working = live.operations.find(op => op.user === member.user);
          return <li key={member.user}>
            <span className="rq-tv-rank">{index + 1}</span>
            <div><b>{member.user}{working && <em className={working.paused ? 'paused' : ''}>{working.paused ? <Pause size={11}/> : null}{working.paused ? 'En pausa' : 'Operando'}</em>}</b>
              <span className="rq-tv-bar"><span style={{ width: `${member.operations / teamMax * 100}%` }}/></span>
              <small>{member.pickings} picking · {member.packings} packing · {member.lines} líneas · {member.packages} bultos</small></div>
            <strong>{member.operations}</strong>
          </li>;
        })}</ol> : <p className="rq-tv-empty">Aún sin operaciones finalizadas hoy.</p>}
      </article>
    </section>

    <section className="rq-tv-bottom">
      <div className="rq-tv-kpis">{panel.kpis.map(item => <article key={item.key} className={`rq-tv-kpi ${item.trend || ''}`}>
        <span>{item.label}</span>
        <strong>{kpiValue(item)}</strong>
        <Delta kpi={item}/>
        <div className="rq-tv-spark"><Sparkline series={item.series} height={40} reference={item.previous} unit={item.unit}/></div>
      </article>)}</div>
      <article className="rq-tv-card rq-tv-alerts">
        <h2><CircleAlert/> Requiere atención{live.attention_total > 0 && <em>{live.attention_total}</em>}</h2>
        {live.attention.length ? <ul>{live.attention.slice(0, 3).map((item, index) => <li key={index} className={item.level}>
          <b>{item.title}</b><span>{item.detail}</span></li>)}</ul>
          : <p className="rq-tv-ok"><CheckCircle2/> Sin alertas activas</p>}
      </article>
    </section>

    <footer className={`rq-tv-foot ${insight?.level || 'success'}`}>
      <span className="rq-tv-insight" key={slide % Math.max(1, insights.length)}><InsightIcon/>{insight ? <><b>{insight.title}</b>{insight.detail}</> : 'Operación estable'}</span>
      <span className="rq-tv-stamp">Actualizado {stampFmt.format(live._at)}{insights.length > 1 ? ` · ${slide % insights.length + 1}/${insights.length}` : ''}</span>
    </footer>
  </div>;
}
