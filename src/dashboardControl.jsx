import { useState } from 'react';
import { ArrowDown, ArrowUp, ChevronRight } from 'lucide-react';
import { closed, compactMoney, currencyValue, integer, money, percentage, pp, share, signedMoney } from './dashboardData';
import { eriTone } from './dashboardTheme';
import { Delta, ScrollHint, ToneIcon } from './dashboardUi';
import { EriBar } from './dashboardOverview';

// Tabla de control por almacén: del total general a cada almacén y, dentro de un almacén, a cada ubicación.
// `controlRows` es puro (sin DOM): también lo usa la barra de alcance para sus tarjetas.

const sameId = (a, b) => String(a ?? '') === String(b ?? '');
const subOf = row => Number(row?.subwarehouse_id || 0);
const latest = rows => [...rows].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || b.id - a.id)[0] || null;

function entityRow({ key, name, detail, metrics, previous, delta, locations, stock, filter, currency, rules }) {
  const money = field => currencyValue(metrics?.money, currency, field);
  const eri = metrics?.counted ? metrics.eri ?? null : null;
  const last = latest(locations);
  const open = locations.some(row => !closed(row.status));
  // Con menos avance que el mínimo esperado, el ERI de una auditoría abierta todavía no dice nada.
  const early = open && eri != null && (metrics?.progress ?? 0) < rules.progress;
  return {
    key, name, detail, filter, eri, previous: previous ?? null, delta: delta ?? null, early,
    tone: early ? 'none' : eriTone(eri, rules), preliminary: open && eri != null,
    counted: metrics?.counted ?? 0, planned: metrics?.planned ?? 0, exact: metrics?.exact ?? 0,
    progress: metrics?.progress ?? null,
    short: money('shortage'), over: money('surplus'), net: money('net'), absolute: money('absolute'),
    stock, audited: locations.length > 0, lastAudit: last, open,
  };
}

// Filas de la tabla y de la barra de alcance según el nivel elegido. Devuelve { level, total, rows }.
export function controlRows(data, view, rules) {
  if (!data || !view) return { level: 'general', total: null, rows: [] };
  const { currency, filters } = view;
  const options = data.options || {};
  const subwarehouses = options.subwarehouses || [];
  const locations = data.locations || [];
  const previousOf = new Map(view.warehouses.map(row => [row.key, row]));
  const stockOf = (rows, match) => currencyValue(rows?.find(match)?.money, currency);
  const total = {
    key: '__total', eri: view.eri.current, previous: view.eri.previous, delta: view.eri.variation, tone: view.eri.tone,
    counted: view.counts.counted, planned: view.counts.planned, exact: view.counts.exact, progress: view.counts.progress,
    short: view.deviation.totals.short, over: view.deviation.totals.over, net: view.deviation.totals.net,
    absolute: view.deviation.totals.absolute, stock: view.kpis.stock.value, open: view.openAudits.length > 0,
    preliminary: locations.some(row => !closed(row.status)) && view.eri.current != null,
  };

  if (!view.byLocation) {
    const rows = (options.warehouses || []).map(warehouse => {
      const id = warehouse.id;
      const metrics = (data.warehouse_metrics || []).find(entry => sameId(entry.warehouse_id, id))?.metrics;
      const own = locations.filter(row => sameId(row.warehouse_id, id));
      const subs = subwarehouses.filter(sub => sameId(sub.warehouse_id, id)).length;
      const compared = previousOf.get(String(id));
      return entityRow({ key: String(id), name: warehouse.name, currency, rules,
        detail: subs ? `${integer(subs + 1)} ubicaciones` : 'Ubicación única',
        metrics, previous: compared?.previous, delta: compared?.delta, locations: own,
        stock: stockOf(data.stock?.warehouses, row => sameId(row.warehouse_id, id)),
        filter: { warehouse_id: String(id), subwarehouse_id: '' } });
    });
    return { level: 'general', total: { ...total, name: 'General', detail: `${integer(rows.length)} almacenes` }, rows };
  }

  // Dentro de un almacén: almacén principal y cada subalmacén, tengan o no auditoría en el periodo.
  const warehouseId = filters.warehouse_id || String(subwarehouses.find(sub => sameId(sub.id, filters.subwarehouse_id))?.warehouse_id ?? '');
  const subs = subwarehouses.filter(sub => sameId(sub.warehouse_id, warehouseId));
  const places = subs.length ? [{ id: 0, name: 'Almacén principal' }, ...subs] : [{ id: 0, name: view.scope.parents.get(Number(warehouseId)) || 'Almacén' }];
  const rows = places.map(place => {
    const own = locations.filter(row => sameId(row.warehouse_id, warehouseId) && subOf(row) === Number(place.id));
    const row = latest(own);
    const key = `${warehouseId}:${place.id || ''}`;
    const compared = previousOf.get(key);
    const known = !filters.subwarehouse_id || sameId(filters.subwarehouse_id, place.id);
    return { ...entityRow({ key, name: place.name, currency, rules, detail: row ? (row.plan ? `${row.plan.number} · ${row.plan.lines_closed} de ${row.plan.lines_total} líneas` : row.number) : 'Sin auditoría en el periodo',
      metrics: row?.metrics, previous: compared?.previous ?? row?.previous?.eri, delta: compared?.delta, locations: own,
      stock: stockOf(data.stock?.locations, entry => sameId(entry.warehouse_id, warehouseId) && subOf(entry) === Number(place.id)),
      filter: { warehouse_id: String(warehouseId), subwarehouse_id: String(place.id) } }), known };
  });
  const name = view.scope.parents.get(Number(warehouseId)) || `Almacén ${warehouseId}`;
  return { level: filters.subwarehouse_id ? 'location' : 'warehouse', warehouseId: String(warehouseId),
    total: { ...total, name: filters.subwarehouse_id ? view.locationLabel : name, detail: 'Total de la selección' },
    rows: filters.subwarehouse_id ? rows.filter(row => row.known) : rows };
}

// Árbol del selector de ubicación: General, cada almacén y sus ubicaciones, con ERI y estado.
// Usa siempre datos de toda la empresa (sin filtro de ubicación) para que todas las filas tengan cifras.
export function locationTree(data, rules, currency) {
  if (!data) return null;
  const options = data.options || {};
  const subwarehouses = options.subwarehouses || [];
  const locations = data.locations || [];
  const current = data.current || {};
  const general = { key: '', name: 'General', detail: 'Todos los almacenes', eri: current.counted ? current.eri ?? null : null,
    tone: eriTone(current.counted ? current.eri : null, rules), filter: { warehouse_id: '', subwarehouse_id: '' }, audited: locations.length > 0 };
  const warehouses = (options.warehouses || []).map(warehouse => {
    const id = warehouse.id;
    const own = locations.filter(row => sameId(row.warehouse_id, id));
    const metrics = (data.warehouse_metrics || []).find(entry => sameId(entry.warehouse_id, id))?.metrics;
    const subs = subwarehouses.filter(sub => sameId(sub.warehouse_id, id));
    const children = subs.length ? [{ id: 0, name: 'Almacén principal' }, ...subs].map(place => {
      const mine = own.filter(row => subOf(row) === Number(place.id));
      return entityRow({ key: `${id}:${place.id}`, name: place.name, detail: '', metrics: latest(mine)?.metrics, locations: mine,
        filter: { warehouse_id: String(id), subwarehouse_id: String(place.id) }, currency, rules });
    }) : [];
    return { ...entityRow({ key: String(id), name: warehouse.name, detail: subs.length ? `${integer(subs.length + 1)} ubicaciones` : '',
      metrics, locations: own, filter: { warehouse_id: String(id), subwarehouse_id: '' }, currency, rules }), children,
      inactive: warehouse.active === false };
  });
  return { general, warehouses };
}

// Grupo de estado de una fila, para los contadores y el orden del selector.
export function statusGroup(row) {
  if (row.eri == null) return 'none';
  if (row.early) return 'early';
  return row.tone;
}

// ---------- Tabla de control ----------

const longFmt = new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const toDate = value => {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ''));
  return match ? new Date(Date.UTC(+match[1], +match[2] - 1, +match[3])) : null;
};
const longDate = value => { const date = toDate(value); return date ? longFmt.format(date) : ''; };
const signedCompact = (value, currency) => value == null ? null
  : `${value < 0 ? '−' : value > 0 ? '+' : ''}${compactMoney(Math.abs(value), currency)}`;

const STATES = {
  critical: { label: 'Crítico', tone: 'critical' },
  serious: { label: 'En alerta', tone: 'serious' },
  warning: { label: 'Bajo meta', tone: 'warning' },
  good: { label: 'En meta', tone: 'good' },
  early: { label: 'En curso', tone: 'info' },
  none: { label: 'Sin conteo', tone: 'info' },
};

// ERI: cifra, barra de 0 a 100 % con la meta marcada y estado, en una sola celda.
function EriCell({ row, meta }) {
  const group = statusGroup(row);
  const state = STATES[group];
  if (row.eri == null) return <span className="ii-ctl-muted">Sin registros contados</span>;
  return <div className="ii-ctl-eri" data-group={group}>
    <strong>{percentage(row.eri)}</strong>
    <EriBar value={row.eri} meta={meta} tone={group} compact/>
    <span className="ii-ctl-chip" data-tone={state.tone}><ToneIcon tone={state.tone} size={13}/>{state.label}</span>
  </div>;
}

function DeltaCell({ row }) {
  if (row.delta == null) return <span className="ii-ctl-muted">—</span>;
  return <span title={row.previous != null ? `Cierre anterior ${percentage(row.previous)}` : undefined}>
    <Delta value={row.delta} text={pp(row.delta)}/></span>;
}

function ProgressCell({ row }) {
  if (!row.planned) return <span className="ii-ctl-muted">—</span>;
  const value = Math.max(0, Math.min(100, row.progress ?? 0));
  return <div className="ii-ctl-progress" title={`${integer(row.counted)} de ${integer(row.planned)} registros contados`}>
    <span className="ii-ctl-mini" aria-hidden="true"><span style={{ width: value > 0 ? `max(4px, ${value}%)` : 0 }}/></span>
    <b>{share(row.progress)}</b>
  </div>;
}

function MoneyCell({ value, currency, tone, signed, title }) {
  if (value == null) return <span className="ii-ctl-muted">—</span>;
  const text = signed ? signedCompact(value, currency) : compactMoney(value, currency);
  return <span className="ii-ctl-money" data-tone={value !== 0 ? tone : undefined} data-zero={value === 0 || undefined}
    title={title || (signed ? signedMoney(value, currency) : money(value, currency))}>{text}</span>;
}

const SORTS = {
  eri: { label: 'ERI', get: row => row.eri },
  short: { label: 'faltantes', get: row => row.short, desc: true },
  net: { label: 'neto', get: row => row.net },
};

function SortHeader({ id, sort, onSort, children, numeric }) {
  const active = sort.key === id;
  return <th scope="col" className={numeric ? 'ii-num' : undefined} aria-sort={active ? (sort.desc ? 'descending' : 'ascending') : undefined}>
    <button type="button" className="ii-ctl-sort" data-active={active || undefined} onClick={() => onSort(id)}>
      {children}{active ? (sort.desc ? <ArrowDown size={12} aria-hidden="true"/> : <ArrowUp size={12} aria-hidden="true"/>)
        : <ArrowUp size={12} aria-hidden="true" className="ii-ctl-sort-idle"/>}
    </button>
  </th>;
}

export function ControlTable({ control, view, rules, onFilter }) {
  const [sort, setSort] = useState({ key: 'eri', desc: false });
  const [showIdle, setShowIdle] = useState(false);
  if (!control?.total) return null;
  const { currency } = view;
  const drillable = control.level !== 'location';
  const noun = control.level === 'general' ? 'almacenes' : 'ubicaciones';
  const toggle = key => setSort(current => current.key === key ? { key, desc: !current.desc } : { key, desc: Boolean(SORTS[key].desc) });
  const order = SORTS[sort.key];
  const compare = (a, b) => {
    const av = order.get(a), bv = order.get(b);
    if (av == null || bv == null) return (av == null) - (bv == null);
    return (sort.desc ? bv - av : av - bv) || String(a.name).localeCompare(String(b.name), 'es');
  };
  const active = control.rows.filter(row => row.audited).sort(compare);
  const idle = control.rows.filter(row => !row.audited).sort((a, b) => (b.stock ?? -1) - (a.stock ?? -1) || String(a.name).localeCompare(String(b.name), 'es'));
  const idleStock = idle.reduce((sum, row) => sum + (row.stock || 0), 0);
  const counts = control.rows.reduce((total, row) => {
    const group = row.audited ? statusGroup(row) : 'idle';
    total[group] = (total[group] || 0) + 1;
    return total;
  }, {});
  const summary = [...['critical', 'serious', 'warning', 'good', 'early'].filter(key => counts[key])
    .map(key => ({ key, tone: STATES[key].tone, text: `${integer(counts[key])} ${STATES[key].label.toLowerCase()}` })),
    ...(counts.idle ? [{ key: 'idle', tone: 'info', text: `${integer(counts.idle)} sin auditoría` }] : [])];
  const title = control.level === 'general' ? 'Control por almacén' : `Control de ${control.total.name}`;
  const open = row => drillable && row.filter && onFilter(row.filter);

  const nameCell = (row, total) => <th scope="row">
    {total ? <span className="ii-ctl-name">{control.level === 'general' ? 'Total general' : 'Total del almacén'}</span>
      : drillable ? <button type="button" className="ii-ctl-name" onClick={event => { event.stopPropagation(); open(row); }}
        title={row.lastAudit ? `Última auditoría ${row.lastAudit.number} del ${longDate(row.lastAudit.date)}` : `Ver ${row.name}`}>
        {row.name}<ChevronRight size={14} aria-hidden="true"/></button>
        : <span className="ii-ctl-name">{row.name}</span>}
  </th>;

  const line = (row, total = false) => <tr key={row.key} className={total ? 'ii-ctl-total' : drillable ? 'ii-ctl-link' : undefined}
    onClick={total ? undefined : () => open(row)}>
    {nameCell(row, total)}
    <td><EriCell row={row} meta={rules.meta}/></td>
    <td className="ii-num"><DeltaCell row={row}/></td>
    <td><ProgressCell row={row}/></td>
    <td className="ii-num"><MoneyCell value={row.short} currency={currency} tone="bad"/></td>
    <td className="ii-num"><MoneyCell value={row.net} currency={currency} tone={row.net < 0 ? 'bad' : 'good'} signed
      title={row.net == null ? undefined : [`Neto ${signedMoney(row.net, currency)}`, `Excedentes ${money(row.over, currency)}`,
        row.stock != null ? `Stock ${money(row.stock, currency)}` : null].filter(Boolean).join(' · ')}/></td>
  </tr>;

  return <section className="ii-card ii-ctl" aria-labelledby="ii-ctl-title">
    <header className="ii-ctl-head">
      <div>
        <h3 id="ii-ctl-title">{title}</h3>
        <p>{integer(active.length)} de {integer(control.rows.length)} {noun} con auditoría en el periodo</p>
      </div>
      {summary.length > 0 && <ul className="ii-ctl-summary" aria-label="Estado de los almacenes">
        {summary.map(item => <li key={item.key}><ToneIcon tone={item.tone} size={14}/>{item.text}</li>)}
      </ul>}
    </header>
    <ScrollHint/>
    <div className="ii-table-scroll ii-ctl-scroll">
      <table className="ii-table ii-ctl-table">
        <colgroup><col className="ii-ctl-c-name"/><col className="ii-ctl-c-eri"/><col className="ii-ctl-c-delta"/><col className="ii-ctl-c-progress"/>
          <col className="ii-ctl-c-money"/><col className="ii-ctl-c-money"/></colgroup>
        <thead>
          <tr>
            <th scope="col">{control.level === 'general' ? 'Almacén' : 'Ubicación'}</th>
            <SortHeader id="eri" sort={sort} onSort={toggle}>ERI</SortHeader>
            <th scope="col" className="ii-num">Variación</th>
            <th scope="col">Avance</th>
            <SortHeader id="short" sort={sort} onSort={toggle} numeric>Faltantes</SortHeader>
            <SortHeader id="net" sort={sort} onSort={toggle} numeric>Neto</SortHeader>
          </tr>
        </thead>
        <tbody>
          {active.map(row => line(row))}
          {!active.length && <tr><td colSpan={6} className="ii-ctl-empty">Ningún {control.level === 'general' ? 'almacén' : 'lugar'} tiene auditoría en el periodo</td></tr>}
        </tbody>
        {idle.length > 0 && <tbody className="ii-ctl-idle">
          <tr className="ii-ctl-idle-head">
            <td colSpan={6}>
              <button type="button" aria-expanded={showIdle} onClick={() => setShowIdle(!showIdle)}>
                <ChevronRight size={15} aria-hidden="true"/>
                <span>Sin auditoría en el periodo</span>
                <b>{integer(idle.length)} {idle.length === 1 ? (control.level === 'general' ? 'almacén' : 'ubicación') : noun}</b>
                {idleStock > 0 && <span className="ii-ctl-muted">Stock sin auditar {compactMoney(idleStock, currency)}</span>}
              </button>
            </td>
          </tr>
          {showIdle && idle.map(row => <tr key={row.key} className={drillable ? 'ii-ctl-link' : undefined} onClick={() => open(row)}>
            {nameCell(row, false)}
            <td colSpan={5}>{row.stock != null && <span className="ii-ctl-muted">Stock {compactMoney(row.stock, currency)}</span>}</td>
          </tr>)}
        </tbody>}
        <tfoot>{line(control.total, true)}</tfoot>
      </table>
    </div>
  </section>;
}
