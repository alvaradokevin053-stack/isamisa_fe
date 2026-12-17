import { useId, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Info } from 'lucide-react';
import { decimal, integer, joinNames, outcomeLabels, percentage, plural, pp } from './dashboardData';
import { eriTone, palette, severity } from './dashboardTheme';
import { Delta, Swatch, ToneIcon } from './dashboardUi';

// Resumen ejecutivo: el ERI con su escala de bandas (panel azul) y, a la derecha,
// el resultado del conteo, las alertas prioritarias y la lectura del periodo.

const ERI_HELP = 'ERI: líneas contadas sin diferencia sobre el total de líneas contadas';
const ALL_LOCATIONS = 'Todas las ubicaciones';
const TOP_ALERTS = 3;
const outcomeNames = { exact: 'Exactas', short: 'Faltantes', over: 'Excedentes', pending: 'Pendientes', ...outcomeLabels };
const outcomeItems = [
  { key: 'exact', color: palette.eri, only: 'las líneas exactas' },
  { key: 'short', color: palette.short, only: 'las líneas con faltante' },
  { key: 'over', color: palette.over, only: 'las líneas con excedente' },
  { key: 'pending', color: palette.pending, bordered: true, only: 'las líneas pendientes' },
];

const finite = value => value != null && value !== '' && Number.isFinite(Number(value));
const count = value => finite(value) ? Number(value) : 0;
// Umbrales de las reglas: sin decimales si son enteros (98 %), con uno si no (97.5 %).
const bare = value => Number.isInteger(Number(value)) ? integer(Number(value)) : decimal(Number(value), 1);
const level = value => `${bare(value)} %`;
const gapText = gap => `${decimal(gap, Math.abs(gap) < 0.1 ? 2 : 1)} pp`;
// Dos decimales solo cuando uno haría parecer el ERI igual a la meta sin serlo.
const eriText = (value, meta) => percentage(value, value !== meta && Math.round(value * 10) / 10 === meta ? 2 : 1);

// Marcas de la escala: cada 5 puntos; si la escala es muy amplia, cada 10 o 20 para que no se encimen.
function scaleTicks(min) {
  const span = 100 - min;
  const step = span <= 30 ? 5 : span <= 60 ? 10 : 20;
  const ticks = [];
  for (let tick = 100; tick >= min; tick -= step) ticks.unshift(tick);
  if (ticks[0] !== min) {
    if (ticks[0] - min <= step / 2) ticks.shift();
    ticks.unshift(min);
  }
  return ticks;
}

function statusText(tone, current, meta, gap) {
  if (tone === 'none') return 'Sin líneas contadas en esta selección';
  if (tone === 'good') return current > meta ? `En meta: ${eriText(current, meta)} supera la meta de ${level(meta)}` : 'En meta';
  if (tone === 'warning') return `Bajo la meta: faltan ${gapText(gap)} para llegar a ${level(meta)}`;
  if (tone === 'serious') return `En alerta: ${gapText(gap)} bajo la meta`;
  return `Crítico: ${gapText(gap)} bajo la meta`;
}

// Escala tipo bullet: bandas de crítico, alerta y meta; anillo = cierre anterior, punto = actual.
function Bullet({ current, previous, meta, limits, scaleMin }) {
  const alerta = Number(limits.alerta);
  const critico = Number(limits.critico);
  const fit = Math.max(0, Math.min(85, ...[current, previous, critico].filter(finite).map(value => Math.floor(value / 5) * 5)));
  const min = finite(scaleMin) ? Math.max(0, Math.min(Number(scaleMin), fit)) : fit;
  const at = value => Math.min(100, Math.max(0, (value - min) / (100 - min) * 100));
  const ticks = scaleTicks(min);
  const bands = [['critical', min, critico], ['serious', critico, alerta], ['warning', alerta, meta], ['good', meta, 100]];
  const metaAt = at(meta);
  const values = [`ERI actual ${eriText(current, meta)}`, ...(previous == null ? [] : [`cierre anterior ${eriText(previous, meta)}`]), `meta ${level(meta)}`];
  const label = `${joinNames(values)}, en una escala de ${level(min)} a 100 %. Bandas: crítico bajo ${level(critico)}, `
    + `en alerta de ${bare(critico)} a ${level(alerta)}, bajo la meta de ${bare(alerta)} a ${level(meta)} y en meta desde ${level(meta)}.`;
  return <div className="ii-summary-bullet" role="img" aria-label={label}>
    <div className="ii-summary-scale">
      <span className="ii-summary-meta-label" style={{ left: `${metaAt}%`, transform: `translateX(${metaAt > 88 ? -100 : metaAt < 12 ? 0 : -50}%)` }}>
        Meta {level(meta)}
      </span>
      <div className="ii-summary-track">
        {bands.map(([band, from, to]) => <span key={band} data-band={band}
          style={{ left: `${at(from)}%`, width: `${Math.max(0, at(to) - at(from))}%` }}/>)}
      </div>
      <span className="ii-summary-meta-mark" style={{ left: `${metaAt}%` }}/>
      {previous != null && <span className="ii-summary-link"
        style={{ left: `${Math.min(at(previous), at(current))}%`, width: `${Math.abs(at(current) - at(previous))}%` }}/>}
      {previous != null && <span className="ii-summary-previous" style={{ left: `${at(previous)}%` }}/>}
      <span className="ii-summary-current" style={{ left: `${at(current)}%` }}/>
    </div>
    <div className="ii-summary-ticks">
      {ticks.map((tick, index) => <span key={tick} style={{ left: `${at(tick)}%` }}
        data-edge={index === 0 ? 'start' : index === ticks.length - 1 ? 'end' : undefined}>{level(tick)}</span>)}
    </div>
    <div className="ii-summary-keys">
      {previous != null && <span><span className="ii-summary-key" data-shape="ring"/>Cierre anterior {eriText(previous, meta)}</span>}
      <span><span className="ii-summary-key" data-shape="dot"/>Actual {eriText(current, meta)}</span>
    </div>
  </div>;
}

function AlertItem({ alert, onFilter }) {
  const grade = severity[alert.severity] || severity.info;
  const body = <>
    <ToneIcon tone={grade.tone} size={22}/>
    <span className="ii-summary-alert-text">
      <span className="ii-summary-alert-level">{grade.label}</span>
      <span className="ii-summary-alert-title">{alert.title}</span>
      {alert.detail && <span className="ii-summary-alert-detail">{alert.detail}</span>}
    </span>
  </>;
  if (!alert.filter || !onFilter) return <div className="ii-summary-alert">{body}</div>;
  return <button type="button" className="ii-summary-alert" title="Filtrar el dashboard con esta alerta"
    onClick={() => onFilter(alert.filter)}>{body}</button>;
}

export function ExecutiveSummary({ view, alerts = [], reading = '', quality = [], rules, outcome = '', onFilter }) {
  const [qualityOpen, setQualityOpen] = useState(false);
  const [allAlerts, setAllAlerts] = useState(false);
  const titleId = useId();
  const qualityId = useId();
  const alertsId = useId();
  if (!view) return null;

  const eri = view.eri || {};
  const limits = { meta: 98, alerta: 95, critico: 90, ...rules };
  const meta = finite(eri.meta) ? Number(eri.meta) : Number(limits.meta);
  limits.meta = meta;
  const current = finite(eri.current) ? Number(eri.current) : null;
  const previous = finite(eri.previous) ? Number(eri.previous) : null;
  const tone = current == null ? 'none' : eri.tone && eri.tone !== 'none' ? eri.tone : eriTone(current, limits);
  const gap = finite(eri.gap) ? Number(eri.gap) : current == null ? null : meta - current;
  const variation = finite(eri.variation) ? Number(eri.variation) : null;
  const partial = finite(eri.compared) && finite(eri.locations) && Number(eri.compared) < Number(eri.locations);
  const deltaTitle = partial
    ? `Compara ${integer(Number(eri.compared))} de ${integer(Number(eri.locations))} ubicaciones: el resto no tiene un cierre anterior.`
    : 'Compara las mismas ubicaciones con su cierre anterior del mismo tipo.';
  const initial = finite(eri.initial) ? Number(eri.initial) : null;
  const reconciled = finite(eri.reconciled) ? Number(eri.reconciled) : null;

  const location = view.locationLabel && view.locationLabel !== ALL_LOCATIONS ? view.locationLabel : '';
  const heading = ['Resumen ejecutivo', view.periodLabel, location].filter(Boolean).join(' · ');
  const scope = view.scopeLine || {};
  const scopeText = [plural(count(scope.warehouses), 'almacén', 'almacenes'),
    plural(count(scope.closed), 'auditoría cerrada', 'auditorías cerradas'), `${integer(count(scope.open))} en curso`].join(' · ');
  const notes = Array.isArray(quality) ? quality : [];

  const counts = view.counts || {};
  const planned = count(counts.planned);
  const counted = count(counts.counted);
  const progress = finite(counts.progress) ? Number(counts.progress) : planned ? counted / planned * 100 : null;
  const share = value => {
    const pct = planned ? value / planned * 100 : null;
    return pct > 0 && pct < 0.05 ? '< 0.1 %' : percentage(pct);
  };
  const barLabel = `De ${plural(planned, 'línea programada', 'líneas programadas')}: ${plural(count(counts.exact), 'exacta', 'exactas')}, `
    + `${plural(count(counts.short), 'con faltante', 'con faltantes')}, ${plural(count(counts.over), 'con excedente', 'con excedentes')} `
    + `y ${plural(count(counts.pending), 'pendiente', 'pendientes')}.`;
  const filter = patch => onFilter?.(patch);

  const list = Array.isArray(alerts) ? alerts : [];
  const expanded = allAlerts && list.length > TOP_ALERTS;
  const shown = expanded ? list : list.slice(0, TOP_ALERTS);

  return <section className="ii-summary" aria-labelledby={titleId}>
    <div className="ii-summary-main">
      <h2 id={titleId}>{heading}</h2>
      <div className="ii-summary-eri">
        <p className="ii-summary-label">
          Exactitud del inventario (ERI)
          <span className="ii-summary-info" role="img" tabIndex={0} aria-label={ERI_HELP} title={ERI_HELP} data-tip={ERI_HELP}>
            <Info size={15} strokeWidth={2.2} aria-hidden="true"/>
          </span>
        </p>
        <div className="ii-summary-figure">
          <span className="ii-summary-big">{current == null ? '—' : eriText(current, meta)}</span>
          {current != null && (variation != null
            ? <Delta value={Math.round(variation * 10) / 10} better="up" text={`${pp(variation)} frente al cierre anterior`} title={deltaTitle}/>
            : <span className="ii-summary-quiet">Sin un cierre anterior comparable</span>)}
        </div>
      </div>
      {current != null && <Bullet current={current} previous={previous} meta={meta} limits={limits} scaleMin={eri.scaleMin}/>}
      <div className="ii-summary-status">
        <p className="ii-summary-state"><ToneIcon tone={tone}/>{statusText(tone, current, meta, gap)}</p>
        {(initial != null || reconciled != null) && <p className="ii-summary-initial">
          {initial != null && <span title="Resultado del primer conteo, antes de los reconteos">ERI inicial {percentage(initial)}</span>}
          {initial != null && reconciled != null && ' · '}
          {reconciled != null && <span title="Exactitud de las auditorías ya cerradas, después de conciliar sus diferencias">
            {initial != null ? 'tras conciliación' : 'ERI tras conciliación'} {percentage(reconciled)}
          </span>}
        </p>}
      </div>
      <div className="ii-summary-foot">
        <div className="ii-summary-scope">
          <span>{scopeText}</span>
          {notes.length > 0 && <button type="button" className="ii-summary-quality-toggle" aria-expanded={qualityOpen}
            aria-controls={qualityId} onClick={() => setQualityOpen(open => !open)}>
            <Info size={14} aria-hidden="true"/>Calidad de datos
          </button>}
        </div>
        {notes.length > 0 && <ul id={qualityId} className="ii-summary-quality" hidden={!qualityOpen}>
          {notes.map((item, index) => <li key={item.id ?? index}>{item.text}</li>)}
        </ul>}
      </div>
    </div>

    <div className="ii-summary-side">
      <div className="ii-summary-cols">
        <div className="ii-summary-block">
          <div className="ii-summary-head">
            <h3>Resultado del conteo</h3>
            <span>{plural(planned, 'línea programada', 'líneas programadas')}</span>
          </div>
          {planned > 0 ? <>
            <div className="ii-summary-bar" role="img" aria-label={barLabel}>
              {outcomeItems.filter(item => count(counts[item.key]) > 0).map(item => <span key={item.key}
                style={{ flex: `${count(counts[item.key])} 1 0px`, background: item.color }}/>)}
            </div>
            <div className="ii-summary-legend">
              {outcomeItems.map(item => {
                const active = outcome === item.key;
                const name = outcomeNames[item.key];
                return <button key={item.key} type="button" aria-pressed={active} disabled={!onFilter}
                  title={active ? 'Volver a ver todas las líneas' : `Ver solo ${item.only}`}
                  onClick={() => filter({ outcome: active ? '' : item.key })}>
                  <Swatch color={item.color} bordered={item.bordered}/>
                  <span className="ii-summary-legend-text">
                    <span>{name}</span>
                    <span className="ii-summary-legend-count">{integer(count(counts[item.key]))} <span>· {share(count(counts[item.key]))}</span></span>
                  </span>
                  {active && <Check size={14} strokeWidth={2.6} aria-hidden="true"/>}
                </button>;
              })}
            </div>
            <p className="ii-summary-progress">
              <strong>Avance {percentage(progress)}</strong> · {integer(counted)} de {plural(planned, 'línea contada', 'líneas contadas')}
            </p>
          </> : <div className="ii-summary-empty">
            <p>No hay líneas programadas en esta selección. Amplía el periodo o quita algún filtro.</p>
            {outcome && onFilter && <button type="button" className="ii-link" onClick={() => filter({ outcome: '' })}>Ver todas las líneas</button>}
          </div>}
        </div>

        <div className="ii-summary-block ii-summary-attention">
          <div className="ii-summary-head">
            <h3>Atención prioritaria</h3>
            <span>{list.length ? plural(list.length, 'alerta activa', 'alertas activas') : 'Sin alertas'}</span>
          </div>
          {list.length ? <>
            <ul id={alertsId} className="ii-summary-alerts" data-expanded={expanded || undefined}
              tabIndex={expanded ? 0 : undefined} aria-label={expanded ? 'Todas las alertas activas' : undefined}>
              {shown.map((alert, index) => <li key={alert.id ?? index}><AlertItem alert={alert} onFilter={onFilter}/></li>)}
            </ul>
            {list.length > TOP_ALERTS && <button type="button" className="ii-link ii-summary-more" aria-expanded={expanded}
              aria-controls={alertsId} onClick={() => setAllAlerts(open => !open)}>
              {expanded ? 'Mostrar menos' : `Ver las ${integer(list.length)} alertas`}
              {expanded ? <ChevronUp size={14} aria-hidden="true"/> : <ChevronDown size={14} aria-hidden="true"/>}
            </button>}
          </> : <p className="ii-summary-calm"><ToneIcon tone="good"/>Sin alertas con las reglas actuales.</p>}
        </div>
      </div>

      {reading && <p className="ii-summary-reading"><strong>Lectura del periodo.</strong> {reading}</p>}
    </div>
  </section>;
}
