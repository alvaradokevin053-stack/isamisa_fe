import { useEffect, useRef, useState } from 'react';
import { Maximize, Minimize, X } from 'lucide-react';
import { compactMoney, integer, percentage, plural, pp, share, signedPercent } from './dashboardData';
import { severity, toneLabel } from './dashboardTheme';
import { ToneIcon } from './dashboardUi';
import { EriBar, LiveClock, Meter, Parts, compactSigned } from './dashboardOverview';

// Vista TV del dashboard 360°: pantalla completa, fondo oscuro, cifras grandes y sin controles a la vista.
// Usa el mismo modelo que la vista de escritorio, que se refresca cada minuto.

const stampFmt = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit', hour12: false });
const heatTone = {
  good: { background: 'rgba(10,172,35,.22)', color: '#86e29a' },
  warning: { background: 'rgba(251,179,21,.2)', color: '#fcd06b' },
  serious: { background: 'rgba(241,138,89,.26)', color: '#f9b48f' },
  critical: { background: 'rgba(220,60,61,.34)', color: '#ffb4b4' },
  none: { background: 'rgba(255,255,255,.04)', color: '#5f7187' },
};

// Colores de las figuras sobre el fondo oscuro: exactas en neutro claro, diferencias en rojo y azul.
const tvColors = { exact: '#c9d6e3', short: '#ff6b6b', over: '#5aa9ff' };

// Variación con flecha; `better` dice si bajar es bueno.
function TvDelta({ value, text, better = 'up' }) {
  if (value == null || !Number.isFinite(value)) return <span className="ii-tv-muted">Sin cierre anterior</span>;
  const tone = value === 0 ? 'flat' : (value > 0) === (better === 'up') ? 'good' : 'bad';
  return <span className="ii-tv-delta" data-tone={tone}>{value > 0 ? '▲' : value < 0 ? '▼' : '='} {text}</span>;
}

const TvKey = ({ color, children }) => <span className="ii-tv-key"><i style={{ background: color }}/>{children}</span>;

// Los mismos siete indicadores del escritorio, con cifras grandes y sin paneles de detalle.
function TvKpis({ view, rules }) {
  const { eri, counts, kpis, deviation, currency: cur, scopeLine, openAudits } = view;
  const totals = deviation.totals || {};
  const stock = kpis.stock || {};
  const stockShare = totals.absolute != null && stock.value > 0 ? totals.absolute / stock.value * 100 : null;
  const stale = openAudits.filter(item => item.stale).length;
  const tone = eri.tone;
  return <section className="ii-tv-kpis" aria-label="Indicadores principales">
    <article className="ii-tv-kpi ii-tv-hero" data-tone={tone}>
      <div className="ii-tv-kpi-head">
        <h2>Exactitud de registros (ERI)</h2>
        <span className="ii-tv-chip" data-tone={tone}><ToneIcon tone={tone === 'none' ? 'info' : tone} size={18}/>{toneLabel[tone]}</span>
      </div>
      <p className="ii-tv-hero-value" data-tone={tone}>{percentage(eri.current)}</p>
      <EriBar value={eri.current} previous={eri.previous} meta={rules.meta} tone={tone}/>
      <footer>
        <TvDelta value={eri.variation} text={`${pp(Math.abs(eri.variation ?? 0))} vs cierre anterior`}/>
        {eri.gap > 0 && <span className="ii-tv-muted">Faltan {pp(eri.gap).replace('+', '')} para la meta</span>}
        {eri.previous != null && <span className="ii-tv-muted">Cierre anterior {percentage(eri.previous)}</span>}
      </footer>
    </article>

    <article className="ii-tv-kpi">
      <h2>Resultado del conteo</h2>
      <p>{integer(counts.counted)}<small>registros</small></p>
      <Parts label="Resultado del conteo" parts={[{ key: 'exact', value: counts.exact, color: tvColors.exact },
        { key: 'short', value: counts.short, color: tvColors.short }, { key: 'over', value: counts.over, color: tvColors.over }]}/>
      <footer className="ii-tv-keys">
        <TvKey color={tvColors.exact}>{integer(counts.exact)} exactos</TvKey>
        <TvKey color={tvColors.short}>{plural(counts.short, 'faltante', 'faltantes')}</TvKey>
        <TvKey color={tvColors.over}>{plural(counts.over, 'excedente', 'excedentes')}</TvKey>
      </footer>
    </article>

    <article className="ii-tv-kpi">
      <h2>Avance del conteo</h2>
      <p>{share(counts.progress)}</p>
      <Meter value={counts.progress} label="Avance del conteo"/>
      <footer><span className="ii-tv-muted">{integer(counts.counted)} de {integer(counts.planned)} registros</span></footer>
    </article>

    <article className="ii-tv-kpi">
      <h2>Faltantes</h2>
      <p data-tone={totals.short > 0 ? 'bad' : undefined}>{compactMoney(totals.short, cur)}</p>
      <footer>
        <TvDelta value={kpis.short.change} better="down" text={`${signedPercent(kpis.short.change).replace(/^[+−]/, '')} vs anterior`}/>
        <span className="ii-tv-muted">{plural(counts.short, 'registro', 'registros')}</span>
      </footer>
    </article>

    <article className="ii-tv-kpi">
      <h2>Excedentes</h2>
      <p>{compactMoney(totals.over, cur)}</p>
      <footer>
        <TvDelta value={kpis.over.change} better="down" text={`${signedPercent(kpis.over.change).replace(/^[+−]/, '')} vs anterior`}/>
        <span className="ii-tv-muted">{plural(counts.over, 'registro', 'registros')}</span>
      </footer>
    </article>

    <article className="ii-tv-kpi">
      <h2>Desviación neta</h2>
      <p data-tone={totals.net < 0 ? 'bad' : undefined}>{compactSigned(totals.net, cur)}</p>
      <Parts label="Faltantes y excedentes" parts={[{ key: 'short', value: totals.short, color: tvColors.short },
        { key: 'over', value: totals.over, color: tvColors.over }]}/>
      <footer><span className="ii-tv-muted">Absoluta {compactMoney(totals.absolute, cur)}{stockShare != null ? ` · ${share(stockShare)} del stock` : ''}</span></footer>
    </article>

    <article className="ii-tv-kpi">
      <h2>Auditorías en curso</h2>
      <p data-tone={stale ? 'warn' : undefined}>{integer(scopeLine.open)}</p>
      <footer><span className={stale ? 'ii-tv-warn' : 'ii-tv-muted'}>{stale ? `${integer(stale)} sin avance hace ${rules.stale}+ días` : 'Todas con avance reciente'}</span></footer>
    </article>
  </section>;
}

export default function DashboardTv({ view, rules, alerts, updatedAt, offline, onExit }) {
  const ref = useRef(null);
  const wasFull = useRef(false);
  const exit = useRef(onExit);
  exit.current = onExit;
  const [full, setFull] = useState(false);
  const [idle, setIdle] = useState(false);

  // Pantalla completa, pantalla siempre encendida y cursor oculto en reposo (igual que la TV de RQ).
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

  const cur = view?.currency;
  const months = view ? view.heatmap.columns.slice(-12) : [];
  const offset = view ? view.heatmap.columns.length - months.length : 0;
  const heatRows = view ? view.heatmap.rows.slice(0, 8) : [];
  const devRows = view ? view.deviation.byWarehouse.slice(0, 6) : [];
  const devMax = Math.max(1, ...devRows.flatMap(row => [row.short || 0, row.over || 0]));

  return <div ref={ref} className="ii-tv" data-idle={idle || undefined}>
    <header className="ii-tv-head">
      <div className="ii-tv-title">
        <h1>Dashboard 360° · Inventarios</h1>
        {view && <span className="ii-tv-scope">{view.locationLabel} · {view.periodLabel}</span>}
      </div>
      <div className="ii-tv-status">
        <span className="ii-tv-live" data-offline={offline || undefined}>
          <i aria-hidden="true"/>{offline ? 'Sin conexión' : updatedAt ? `En vivo · datos ${stampFmt.format(new Date(updatedAt))}` : 'En vivo'}
        </span>
        <LiveClock className="ii-tv-clock"/>
      </div>
      <div className="ii-tv-controls">
        {document.fullscreenEnabled && <button type="button" onClick={toggleFull} aria-label={full ? 'Salir de pantalla completa' : 'Pantalla completa'}>
          {full ? <Minimize size={18}/> : <Maximize size={18}/>}</button>}
        <button type="button" onClick={onExit} aria-label="Cerrar vista TV"><X size={18}/></button>
      </div>
    </header>

    {!view ? <p className="ii-tv-empty">Cargando datos…</p> : <>
      <TvKpis view={view} rules={rules}/>

      <section className="ii-tv-grid">
        <article className="ii-tv-panel ii-tv-heat">
          <h2>ERI por almacén y mes</h2>
          {!heatRows.length ? <p className="ii-tv-muted">Sin auditorías cerradas en el periodo.</p> :
            <div className="ii-tv-heat-grid" style={{ gridTemplateColumns: `minmax(140px, 2.4fr) repeat(${months.length}, minmax(0, 1fr))` }}>
              <span/>
              {months.map(month => <span key={month.key} className="ii-tv-heat-month">{month.short}</span>)}
              {heatRows.map(row => <div key={row.key} className="ii-tv-heat-row">
                <span className="ii-tv-heat-name" title={row.name}>{row.name}</span>
                {row.cells.slice(offset).map(cell => <span key={cell.key} className="ii-tv-heat-cell" style={heatTone[cell.tone] || heatTone.none}>
                  {cell.eri == null ? '·' : cell.eri.toFixed(1)}</span>)}
              </div>)}
            </div>}
        </article>

        <article className="ii-tv-panel">
          <h2>Desviación por almacén</h2>
          {!devRows.length ? <p className="ii-tv-muted">Sin diferencias valorizadas.</p> : <div className="ii-tv-dev">
            {devRows.map(row => <div key={row.key} className="ii-tv-dev-row">
              <span className="ii-tv-dev-name" title={row.name}>{row.name}</span>
              <span className="ii-tv-dev-left"><b>{row.short ? `−${compactMoney(row.short, cur)}` : ''}</b>
                <i style={{ width: `${(row.short || 0) / devMax * 100}%` }}/></span>
              <span className="ii-tv-dev-right"><i style={{ width: `${(row.over || 0) / devMax * 100}%` }}/>
                <b>{row.over ? `+${compactMoney(row.over, cur)}` : ''}</b></span>
            </div>)}
            <div className="ii-tv-legend"><span><i data-kind="short"/>Faltantes</span><span><i data-kind="over"/>Excedentes</span></div>
          </div>}
        </article>

        <article className="ii-tv-panel">
          <h2>Requiere acción</h2>
          {!alerts.length ? <p className="ii-tv-muted">Sin alertas.</p> : <ul className="ii-tv-alerts">
            {alerts.slice(0, 3).map(alert => <li key={alert.id}>
              <ToneIcon tone={severity[alert.severity]?.tone || 'info'} size={22}/>
              <span><b>{alert.title}</b><small>{alert.detail}</small></span>
            </li>)}
          </ul>}
        </article>
      </section>
    </>}
  </div>;
}
