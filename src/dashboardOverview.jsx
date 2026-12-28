import { useEffect, useId, useState } from 'react';
import { Info } from 'lucide-react';
import { compactMoney, integer, money, percentage, plural, pp, share, signedMoney, signedPercent } from './dashboardData';
import { palette, severity, toneLabel } from './dashboardTheme';
import { Delta, ToneIcon } from './dashboardUi';

// Piezas del resumen gerencial: reloj, indicadores principales, cascada económica y decisiones pendientes.
// Las usan la vista de escritorio y la vista TV.

const TZ = 'America/Lima';
const clockFmt = new Intl.DateTimeFormat('es-PE', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });
const secondsFmt = new Intl.DateTimeFormat('es-PE', { timeZone: TZ, second: '2-digit' });
const dateFmt = new Intl.DateTimeFormat('es-PE', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' });
const shortDateFmt = new Intl.DateTimeFormat('es-PE', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' });
// «lun 21 dic»: sin comas ni puntos de abreviatura.
const shortDate = date => shortDateFmt.formatToParts(date).filter(part => part.type !== 'literal').map(part => part.value.replace('.', '')).join(' ');
const finite = value => value != null && value !== '' && Number.isFinite(Number(value));
const capitalize = text => text.charAt(0).toUpperCase() + text.slice(1);

export function useNow(interval = 1000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), interval);
    return () => clearInterval(timer);
  }, [interval]);
  return now;
}

// Hora de Lima con segundos y fecha larga.
// `compact`: hora y fecha corta en un chip discreto (barra del dashboard); sin él, reloj grande con segundos (Vista TV).
export function LiveClock({ className = '', compact = false }) {
  const now = useNow(compact ? 15000 : 1000);
  if (compact) {
    const full = `${capitalize(dateFmt.format(now))}, ${clockFmt.format(now)} (hora de Lima)`;
    return <div className={`ii-clock ii-clock-compact ${className}`} role="timer" aria-label={full} title={full}>
      <span className="ii-clock-time">{clockFmt.format(now)}</span>
      <span className="ii-clock-date">{capitalize(shortDate(now))}</span>
    </div>;
  }
  return <div className={`ii-clock ${className}`} role="timer" aria-label={`Hora ${clockFmt.format(now)}`}>
    <span className="ii-clock-time">{clockFmt.format(now)}<small>:{secondsFmt.format(now).padStart(2, '0')}</small></span>
    <span className="ii-clock-date">{capitalize(dateFmt.format(now))}</span>
  </div>;
}

export function compactSigned(value, currency) {
  if (!finite(value)) return '—';
  const text = compactMoney(Math.abs(value), currency);
  return Number(value) < 0 ? `−${text}` : Number(value) > 0 ? `+${text}` : text;
}

// ---------- Indicadores principales ----------
// Cada tarjeta: título, valor, una figura propia (escala, barra o medidor), un pie con la comparación
// y un panel que se abre al pasar el cursor o al enfocarla con el teclado (definición y desglose).

function Kpi({ title, value, unit, tone, chip, visual, foot, info, className = '' }) {
  const id = useId();
  return <article className={`ii-kpi ${className}`} tabIndex={0} aria-describedby={`${id}-pop`}>
    <header className="ii-kpi-head">
      <h3>{title}</h3>
      {chip}
      <Info className="ii-kpi-info" size={14} aria-hidden="true"/>
    </header>
    <p className="ii-kpi-value" data-tone={tone}>{value}{unit && <small>{unit}</small>}</p>
    {visual}
    {foot && <div className="ii-kpi-foot">{foot}</div>}
    {(info.rows?.length > 0 || info.note) && <div className="ii-kpi-pop" role="tooltip" id={`${id}-pop`}>
      {info.rows?.length > 0 && <dl>{info.rows.filter(Boolean).map(([label, text]) => <div key={label}><dt>{label}</dt><dd>{text}</dd></div>)}</dl>}
      {info.note && <small>{info.note}</small>}
    </div>}
  </article>;
}

// Barra del ERI de 0 a 100 %, estilo fino: relleno plano con el color del estado, burbuja con el valor,
// línea punteada hasta la meta y marca de la meta. La versión compacta (tabla) no lleva burbuja ni eje.
export function EriBar({ value, previous, meta, tone, compact = false }) {
  const pos = v => Math.max(0, Math.min(100, Number(v)));
  const now = finite(value) ? pos(value) : null;
  const gap = now != null && meta > now ? meta - now : 0;
  return <div className={`ii-eribar${compact ? ' is-compact' : ''}`} data-tone={tone || 'none'} aria-hidden="true">
    <div className="ii-eribar-track">
      {!compact && now != null && <span className="ii-eribar-bubble" style={{ left: `clamp(30px, ${now}%, calc(100% - 30px))` }}>{percentage(value)}</span>}
      {gap > 0 && <span className="ii-eribar-gap" style={{ left: `${now}%`, width: `${gap}%` }}/>}
      {now != null && <span className="ii-eribar-fill" style={{ width: `max(6px, ${now}%)` }}/>}
      {!compact && finite(previous) && <span className="ii-eribar-prev" style={{ left: `${pos(previous)}%` }}/>}
      <span className="ii-eribar-meta" style={{ left: `${pos(meta)}%` }}/>
    </div>
    {!compact && <div className="ii-eribar-axis">
      <span>0 %</span>
      <span data-meta style={{ right: `${100 - pos(meta)}%` }}>Meta {percentage(meta, 0)}</span>
    </div>}
  </div>;
}

// Barra segmentada de una sola pieza: partes proporcionales, una parte en cero no se dibuja.
export function Parts({ parts, label }) {
  const total = parts.reduce((sum, part) => sum + (part.value || 0), 0);
  return <div className="ii-parts" role="img" aria-label={label}>
    {total > 0 ? parts.filter(part => part.value > 0).map(part => <span key={part.key}
      style={{ flexGrow: part.value, '--c': part.color }}/>) : <span className="ii-parts-empty"/>}
  </div>;
}

export function Meter({ value, label }) {
  const width = finite(value) && value > 0 ? `max(3px, ${Math.min(100, value)}%)` : '0';
  return <div className="ii-meter" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100}
    aria-valuenow={finite(value) ? Number(value) : undefined}><span style={{ width }}/></div>;
}

const Key = ({ color, ring, kind, children }) => <span className="ii-kpi-key"><i data-ring={ring || undefined} data-kind={kind}
  style={color ? { background: color } : undefined}/>{children}</span>;

export function OverviewKpis({ view, rules, totalWarehouses }) {
  const { eri, counts, kpis, deviation, currency, scopeLine, openAudits } = view;
  const totals = deviation.totals || {};
  const stock = kpis.stock || {};
  const pct = (part, whole) => whole ? share(part / whole * 100) : '—';
  const stockShare = finite(totals.absolute) && finite(stock.value) && stock.value > 0 ? totals.absolute / stock.value * 100 : null;
  const tone = eri.tone;
  const stale = openAudits.filter(item => item.stale);
  const differences = counts.short + counts.over;
  const change = item => finite(item.change) ? <Delta value={item.change} better="down" text={`${signedPercent(item.change)} vs anterior`}
    title="Mismas ubicaciones frente a su cierre anterior"/> : <span className="ii-kpi-muted">Sin cierre anterior</span>;

  return <section className="ii-kpis" aria-label="Indicadores principales">
    <Kpi className="ii-kpi-hero" title="Exactitud de registros (ERI)" value={percentage(eri.current)} tone={tone}
      chip={<span className="ii-kpi-chip" data-tone={tone}><ToneIcon tone={tone === 'none' ? 'info' : tone} size={14}/>{toneLabel[tone]}</span>}
      visual={<EriBar value={eri.current} previous={eri.previous} meta={rules.meta} tone={tone}/>}
      foot={<>
        {finite(eri.variation) ? <Delta value={eri.variation} text={`${pp(eri.variation)} vs cierre anterior`}/> : <span className="ii-kpi-muted">Sin cierre anterior para comparar</span>}
        <span className="ii-kpi-legend" data-tone={tone}>
          <Key kind="now">Actual</Key>
          {finite(eri.gap) && eri.gap > 0 && <Key kind="gap">Faltan {pp(eri.gap).replace('+', '')} para la meta</Key>}
          {finite(eri.previous) && <Key ring color="#fff">Cierre anterior {percentage(eri.previous)}</Key>}
        </span>
      </>}
      info={{ rows: [['Registros exactos', integer(counts.exact)], ['Registros contados', integer(counts.counted)],
          ['Cierre anterior', percentage(eri.previous)], ['ERI tras conciliación', percentage(eri.reconciled)],
          ['Meta · alerta · crítico', `${percentage(rules.meta, 0)} · ${percentage(rules.alerta, 0)} · ${percentage(rules.critico, 0)}`]] }}/>

    <Kpi title="Resultado del conteo" value={integer(counts.counted)} unit="registros"
      visual={<Parts label={`${integer(counts.exact)} exactos, ${integer(counts.short)} con faltante y ${integer(counts.over)} con excedente`}
        parts={[{ key: 'exact', value: counts.exact, color: palette.eri }, { key: 'short', value: counts.short, color: palette.short },
          { key: 'over', value: counts.over, color: palette.over }]}/>}
      foot={<span className="ii-kpi-legend">
        <Key color={palette.eri}>{integer(counts.exact)} exactos</Key><Key color={palette.short}>{plural(counts.short, 'faltante', 'faltantes')}</Key>
        <Key color={palette.over}>{plural(counts.over, 'excedente', 'excedentes')}</Key></span>}
      info={{ rows: [['Exactos', `${integer(counts.exact)} · ${pct(counts.exact, counts.counted)}`], ['Con faltante', `${integer(counts.short)} · ${pct(counts.short, counts.counted)}`],
          ['Con excedente', `${integer(counts.over)} · ${pct(counts.over, counts.counted)}`], ['Pendientes de contar', integer(counts.pending)]] }}/>

    <Kpi title="Avance del conteo" value={share(counts.progress)}
      visual={<Meter value={counts.progress} label="Avance del conteo"/>}
      foot={<span className="ii-kpi-muted">{integer(counts.counted)} de {integer(counts.planned)} registros programados</span>}
      info={{ rows: [['Cobertura por valor', share(stock.coverage)], ['SKU contados', integer(scopeLine.skus)],
          ['Almacenes con auditoría', totalWarehouses && !view.byLocation ? `${integer(scopeLine.warehouses)} de ${integer(totalWarehouses)}` : integer(scopeLine.warehouses)],
          ['Registros pendientes', integer(counts.pending)]] }}/>

    <Kpi title="Faltantes" value={compactMoney(totals.short, currency)} tone={totals.short > 0 ? 'bad' : undefined}
      foot={<>{change(kpis.short)}<span className="ii-kpi-muted">{plural(counts.short, 'registro', 'registros')}</span></>}
      info={{ rows: [['Monto exacto', money(totals.short, currency)], ['Registros con faltante', integer(counts.short)],
          ['Cierre anterior', money(kpis.short.previous, currency)], ['% de la desviación absoluta', pct(totals.short, totals.absolute)]] }}/>

    <Kpi title="Excedentes" value={compactMoney(totals.over, currency)}
      foot={<>{change(kpis.over)}<span className="ii-kpi-muted">{plural(counts.over, 'registro', 'registros')}</span></>}
      info={{ rows: [['Monto exacto', money(totals.over, currency)], ['Registros con excedente', integer(counts.over)],
          ['Cierre anterior', money(kpis.over.previous, currency)], ['% de la desviación absoluta', pct(totals.over, totals.absolute)]] }}/>

    <Kpi title="Desviación neta" value={compactSigned(totals.net, currency)} tone={totals.net < 0 ? 'bad' : undefined}
      visual={<Parts label={`Faltantes ${money(totals.short, currency)} y excedentes ${money(totals.over, currency)}`}
        parts={[{ key: 'short', value: totals.short, color: palette.short }, { key: 'over', value: totals.over, color: palette.over }]}/>}
      foot={<span className="ii-kpi-muted">Absoluta {compactMoney(totals.absolute, currency)}{finite(stockShare) ? ` · ${share(stockShare)} del stock` : ''}</span>}
      info={{ rows: [['Neta', signedMoney(totals.net, currency)], ['Absoluta', money(totals.absolute, currency)],
          ['Stock vigente', money(stock.value, currency)], ['Absoluta sobre stock', share(stockShare)]] }}/>

    <Kpi title="Auditorías en curso" value={integer(scopeLine.open)}
      tone={stale.length ? 'warn' : undefined}
      foot={<span className="ii-kpi-muted">{stale.length ? `${integer(stale.length)} sin avance hace ${rules.stale}+ días` : 'Todas con avance reciente'}</span>}
      info={{ rows: openAudits.slice(0, 4).map(item => [item.number, `${item.stageLabel} · ${item.idleDays} d sin avance`]),
        note: openAudits.length > 4 ? `${integer(openAudits.length - 4)} más` : openAudits.length ? null : 'Sin auditorías abiertas' }}/>
  </section>;
}


// Alertas priorizadas, redactadas como decisiones. Un clic aplica su filtro.
export function DecisionList({ alerts = [], onFilter, limit = 5, className = '' }) {
  const shown = alerts.slice(0, limit);
  return <section className={`ii-card ii-decisions ${className}`} aria-labelledby="ii-decisions-title">
    <header className="ii-card-head"><div><h3 id="ii-decisions-title">Decisiones pendientes</h3></div></header>
    {!shown.length ? <p className="ii-empty">Sin alertas para esta selección.</p> : <ul>
      {shown.map(alert => {
        const tone = severity[alert.severity]?.tone || 'info';
        const body = <><ToneIcon tone={tone} size={20}/><span><b>{alert.title}</b><small>{alert.detail}</small></span></>;
        return <li key={alert.id}>
          {alert.filter && onFilter
            ? <button type="button" onClick={() => onFilter(alert.filter)} title="Filtrar el dashboard por esta alerta">{body}</button>
            : <div>{body}</div>}
        </li>;
      })}
    </ul>}
    {alerts.length > limit && <p className="ii-decisions-more">{integer(alerts.length - limit)} alertas más en el reporte exportado</p>}
  </section>;
}

