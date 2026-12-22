import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { CalendarRange, Check, ChevronDown, ChevronRight, MapPin, Search, SlidersHorizontal, Tag, X } from 'lucide-react';
import { auditStatus, currencySymbol, defaultFilters, filterLabels, integer, monthShort, outcomeLabels, percentage, periodPresets } from './dashboardData';
import { toneLabel } from './dashboardTheme';
import { ToneIcon } from './dashboardUi';
import { Choice, SkuField, chipValue, placeNamer, useDismiss, usePeriod } from './dashboardFilters';
import { statusGroup } from './dashboardControl';

// Filtros del dashboard: ubicación (árbol con buscador), periodo, familia, moneda y más filtros, en una sola fila.

const SECONDARY = ['audit_id', 'responsible', 'status', 'category', 'sku', 'outcome'];
const LISTS = ['warehouses', 'subwarehouses', 'periods', 'audits', 'families', 'categories', 'skus', 'responsible', 'statuses'];
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const currencyNames = { PEN: 'soles', USD: 'dólares' };
const filled = value => value != null && value !== '';
const labelOf = key => key === 'sku' ? 'SKU' : filterLabels[key] || key;
const choices = list => list.filter(filled).map(value => ({ value: String(value), label: String(value) }));
const fold = text => String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const GROUPS = [
  { id: 'critical', label: 'Críticos', tone: 'critical' },
  { id: 'serious', label: 'En alerta', tone: 'serious' },
  { id: 'warning', label: 'Bajo meta', tone: 'warning' },
  { id: 'good', label: 'En meta', tone: 'good' },
  { id: 'early', label: 'En curso', tone: 'info' },
  { id: 'none', label: 'Sin auditoría', tone: 'info' },
];
const RANK = Object.fromEntries(GROUPS.map((group, index) => [group.id, index]));

// Mueve el foco entre las opciones del panel con las flechas.
function arrowKeys(event) {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
  const items = [...event.currentTarget.querySelectorAll('[data-option], input[type="search"]')];
  const index = items.indexOf(document.activeElement);
  const next = items[Math.max(0, Math.min(items.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)))];
  if (next) { event.preventDefault(); next.focus(); }
}

// Base de los desplegables: etiqueta, botón con el valor actual y panel flotante.
function Dropdown({ label, icon, value, aside, open, setOpen, className = '', panelClass = '', children }) {
  const wrapper = useRef(null);
  const trigger = useRef(null);
  const id = useId();
  useDismiss(open, wrapper, trigger, () => setOpen(false));
  return <div className={`ii-dd ${className}`} ref={wrapper}>
    <span className="ii-dd-label" id={`${id}-label`}>{label}</span>
    <button ref={trigger} type="button" className="ii-dd-trigger" aria-expanded={open} aria-haspopup="dialog"
      aria-labelledby={`${id}-label ${id}-value`} onClick={() => setOpen(!open)}>
      {icon}<span className="ii-dd-value" id={`${id}-value`}>{value}</span>{aside}<ChevronDown className="ii-dd-chevron" size={16} aria-hidden="true"/>
    </button>
    {open && <div className={`ii-dd-panel ${panelClass}`} role="dialog" aria-label={label} onKeyDown={arrowKeys}>{children}</div>}
  </div>;
}

function SearchBox({ value, onChange, placeholder }) {
  const input = useRef(null);
  useEffect(() => { input.current?.focus(); }, []);
  return <label className="ii-dd-search">
    <Search size={16} aria-hidden="true"/>
    <input ref={input} type="search" value={value} placeholder={placeholder} autoComplete="off" spellCheck={false}
      onChange={event => onChange(event.target.value)}/>
    {value && <button type="button" aria-label="Borrar búsqueda" onClick={() => { onChange(''); input.current?.focus(); }}><X size={14} aria-hidden="true"/></button>}
  </label>;
}

// ---------- Ubicación ----------

const statusText = row => row.eri == null ? (row.audited ? 'Sin conteo' : 'Sin auditoría') : row.early ? 'En curso' : toneLabel[row.tone];
const sameFilter = (row, filters) => String(row.filter.warehouse_id) === String(filters.warehouse_id || '')
  && String(row.filter.subwarehouse_id) === String(filters.subwarehouse_id ?? '');

function LocationRow({ row, level, selected, expanded, onToggle, onPick, meta }) {
  const group = statusGroup(row);
  const hasChildren = row.children?.length > 0;
  return <div className="ii-loc-row" data-level={level} data-selected={selected || undefined}>
    {level === 0 && (hasChildren
      ? <button type="button" className="ii-loc-toggle" aria-expanded={expanded} onClick={onToggle}
        aria-label={`${expanded ? 'Ocultar' : 'Ver'} ubicaciones de ${row.name}`}><ChevronRight size={15} aria-hidden="true"/></button>
      : <span className="ii-loc-toggle" aria-hidden="true"/>)}
    <button type="button" className="ii-loc-option" data-option aria-current={selected || undefined} onClick={() => onPick(row.filter)}>
      <span className="ii-loc-name"><b>{row.name}</b>{row.detail && <small>{row.detail}</small>}</span>
      <span className="ii-loc-eri" data-empty={row.eri == null || undefined}>{row.eri == null ? '—' : percentage(row.eri)}</span>
      {row.eri != null ? <span className="ii-loc-bar" aria-hidden="true">
        <span data-tone={group} style={{ width: `${Math.max(2, Math.min(100, row.eri))}%` }}/>
        <i style={{ left: `${meta}%` }}/>
      </span> : <span aria-hidden="true"/>}
      <span className="ii-loc-status"><ToneIcon tone={group === 'early' || group === 'none' ? 'info' : group} size={14}/>{statusText(row)}</span>
      <span className="ii-loc-check" aria-hidden="true">{selected && <Check size={16} strokeWidth={2.6}/>}</span>
    </button>
  </div>;
}

function LocationPicker({ tree, filters, summary, rules, onChange }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [expanded, setExpanded] = useState(() => new Set());
  const warehouses = useMemo(() => tree?.warehouses || [], [tree]);

  function toggleOpen(next) {
    setOpen(next);
    if (next) {
      setQuery('');
      setStatus('all');
      setExpanded(new Set(filters.warehouse_id ? [String(filters.warehouse_id)] : []));
    }
  }
  const pick = filter => { onChange(filter); setOpen(false); };
  const toggle = key => setExpanded(current => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });

  const counts = useMemo(() => warehouses.reduce((total, row) => {
    const group = statusGroup(row);
    total[group] = (total[group] || 0) + 1;
    return total;
  }, {}), [warehouses]);
  const term = fold(query.trim());
  const visible = warehouses
    .filter(row => status === 'all' || statusGroup(row) === status)
    .map(row => {
      if (!term) return { row, children: expanded.has(row.key) ? row.children : [], open: expanded.has(row.key) };
      const own = fold(row.name).includes(term);
      const children = row.children.filter(child => fold(child.name).includes(term));
      return own || children.length ? { row, children, open: children.length > 0 } : null;
    })
    .filter(Boolean)
    .sort((a, b) => RANK[statusGroup(a.row)] - RANK[statusGroup(b.row)] || String(a.row.name).localeCompare(String(b.row.name), 'es'));

  return <Dropdown className="ii-dd-location" panelClass="ii-loc-panel" label="Ubicación" open={open} setOpen={toggleOpen}
    icon={<MapPin size={16} aria-hidden="true"/>}
    value={summary.path.map((part, index) => <span key={index} className="ii-dd-path">{index > 0 && <ChevronRight size={13} aria-hidden="true"/>}{part}</span>)}
    aside={summary.eri != null && <span className="ii-dd-badge" data-tone={summary.tone}>{percentage(summary.eri)}</span>}>
    <SearchBox value={query} onChange={setQuery} placeholder="Buscar almacén o ubicación"/>
    <div className="ii-loc-groups" role="group" aria-label="Estado">
      <button type="button" aria-pressed={status === 'all'} onClick={() => setStatus('all')}>Todos <b>{integer(warehouses.length)}</b></button>
      {GROUPS.filter(group => counts[group.id]).map(group => <button key={group.id} type="button" aria-pressed={status === group.id}
        onClick={() => setStatus(status === group.id ? 'all' : group.id)}>
        <ToneIcon tone={group.tone} size={13}/>{group.label} <b>{integer(counts[group.id])}</b>
      </button>)}
    </div>
    <div className="ii-loc-head" aria-hidden="true"><span>Almacén</span><span>ERI</span><span/><span>Estado</span></div>
    <div className="ii-loc-list">
      {tree?.general && !term && status === 'all' && <div className="ii-loc-group">
        <LocationRow row={{ ...tree.general, children: [] }} level={0} meta={rules.meta}
          selected={!filters.warehouse_id && !filled(filters.subwarehouse_id)} onPick={pick}/>
      </div>}
      {visible.map(({ row, children, open: isOpen }) => <div key={row.key} className="ii-loc-group">
        <LocationRow row={row} level={0} meta={rules.meta} expanded={isOpen} onToggle={() => toggle(row.key)}
          selected={sameFilter(row, filters)} onPick={pick}/>
        {children.map(child => <LocationRow key={child.key} row={child} level={1} meta={rules.meta}
          selected={sameFilter(child, filters)} onPick={pick}/>)}
      </div>)}
      {!visible.length && <p className="ii-dd-empty">Sin coincidencias</p>}
    </div>
  </Dropdown>;
}

// ---------- Periodo ----------

function PeriodPicker({ filters, presets, onChange }) {
  const [open, setOpen] = useState(false);
  const period = usePeriod(filters, presets, onChange);
  const summary = period.custom && period.from && period.to ? `${monthShort(period.from, true)} – ${monthShort(period.to, true)}` : period.active.label;
  return <Dropdown className="ii-dd-period" panelClass="ii-period-panel" label="Periodo" open={open} setOpen={setOpen}
    icon={<CalendarRange size={16} aria-hidden="true"/>} value={summary}>
    <ul className="ii-dd-list">
      {presets.filter(preset => preset.id !== 'custom').map(preset => <li key={preset.id}>
        <button type="button" data-option aria-current={period.value === preset.id || undefined}
          onClick={() => { period.choose(preset.id); setOpen(false); }}>
          <span>{preset.label}</span>{period.value === preset.id && <Check size={16} strokeWidth={2.6} aria-hidden="true"/>}
        </button>
      </li>)}
    </ul>
    <div className="ii-period-custom">
      <button type="button" data-option aria-current={period.custom || undefined} onClick={() => period.choose('custom')}>
        <span>Rango personalizado</span>{period.custom && <Check size={16} strokeWidth={2.6} aria-hidden="true"/>}
      </button>
      {period.custom && <div className="ii-period-range">
        {['from', 'to'].map(field => <label key={field} className="ii-field">
          <span>{field === 'from' ? 'Desde' : 'Hasta'}</span>
          <input type="month" value={period[field]} placeholder="AAAA-MM"
            min={field === 'to' && MONTH.test(period.from) ? period.from : undefined}
            max={field === 'from' && MONTH.test(period.to) ? period.to : undefined}
            aria-invalid={period.error ? true : undefined} onChange={event => period.edit(field, event.target.value)}/>
        </label>)}
        {period.error && <p className="ii-filters-error" role="alert">{period.error}</p>}
      </div>}
    </div>
  </Dropdown>;
}

// ---------- Familia ----------

const FAMILY_LIMIT = 150;

function FamilyPicker({ value, families, onChange }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const term = fold(query.trim());
  const matches = term ? families.filter(name => fold(name).includes(term)) : families;
  const shown = matches.slice(0, FAMILY_LIMIT);
  const pick = next => { onChange(next); setOpen(false); };
  return <Dropdown className="ii-dd-family" panelClass="ii-family-panel" label="Familia" open={open}
    setOpen={next => { setOpen(next); if (next) setQuery(''); }} icon={<Tag size={16} aria-hidden="true"/>}
    value={filled(value) ? value : 'Todas las familias'}>
    <SearchBox value={query} onChange={setQuery} placeholder="Buscar familia"/>
    <ul className="ii-dd-list ii-dd-scroll">
      {!term && <li><button type="button" data-option aria-current={!filled(value) || undefined} onClick={() => pick('')}>
        <span>Todas las familias</span>{!filled(value) && <Check size={16} strokeWidth={2.6} aria-hidden="true"/>}</button></li>}
      {shown.map(name => <li key={name}><button type="button" data-option aria-current={name === value || undefined} onClick={() => pick(name)}>
        <span>{name}</span>{name === value && <Check size={16} strokeWidth={2.6} aria-hidden="true"/>}</button></li>)}
      {!matches.length && <li className="ii-dd-empty">Sin coincidencias</li>}
    </ul>
    {matches.length > FAMILY_LIMIT && <p className="ii-dd-foot">{integer(FAMILY_LIMIT)} de {integer(matches.length)}</p>}
  </Dropdown>;
}

// ---------- Barra completa ----------

export function ScopeFilters({ filters = {}, options, names = {}, tree, view, rules, onChange, onReset, currency = 'PEN', currencies = [], onCurrency, now }) {
  const opts = useMemo(() => ({ ...options,
    ...Object.fromEntries(LISTS.map(key => [key, Array.isArray(options?.[key]) ? options[key] : []])) }), [options]);
  const presets = periodPresets(opts, now);
  const place = useMemo(() => placeNamer(opts), [opts]);
  const families = useMemo(() => choices(opts.families).map(item => item.value), [opts.families]);
  const [more, setMore] = useState(false);
  const id = useId();
  const set = key => value => onChange({ [key]: value });
  const chips = SECONDARY.filter(key => filled(filters[key]));
  const base = defaultFilters(now);
  const changed = Object.keys({ ...base, ...filters }).some(key => String(filters[key] ?? '') !== String(base[key] ?? ''));
  const money = (currencies || []).filter(filled);

  const warehouseName = opts.warehouses.find(row => String(row.id) === String(filters.warehouse_id))?.name;
  const subName = filled(filters.subwarehouse_id)
    ? (Number(filters.subwarehouse_id) === 0 ? 'Almacén principal' : opts.subwarehouses.find(row => String(row.id) === String(filters.subwarehouse_id))?.name)
    : '';
  const summary = {
    path: filters.warehouse_id ? [warehouseName || `Almacén ${filters.warehouse_id}`, ...(subName ? [subName] : [])] : ['General'],
    eri: view?.eri.current ?? null, tone: view?.eri.tone,
  };

  return <section className="ii-card ii-scope" aria-label="Filtros del dashboard">
    <div className="ii-scope-row">
      <LocationPicker tree={tree} filters={filters} summary={summary} rules={rules} onChange={onChange}/>
      <PeriodPicker filters={filters} presets={presets} onChange={onChange}/>
      <FamilyPicker value={filled(filters.family) ? String(filters.family) : ''} families={families} onChange={set('family')}/>
      {money.length > 1 && <label className="ii-field ii-scope-currency"><span>Moneda</span>
        <select value={currency} onChange={event => onCurrency?.(event.target.value)}>
          {money.map(code => <option key={code} value={code}>{currencySymbol(code)} · {currencyNames[code] || code}</option>)}
        </select>
      </label>}
      <button type="button" className="ii-button ii-filters-more" aria-expanded={more} aria-controls={`${id}-more`} onClick={() => setMore(!more)}>
        <SlidersHorizontal size={16} aria-hidden="true"/><span>Más filtros</span>
        {chips.length > 0 && <span className="ii-filters-count">{chips.length}</span>}
      </button>
    </div>

    <div className="ii-filters-panel" id={`${id}-more`} role="group" aria-label="Más filtros" hidden={!more}>
      <Choice label={labelOf('audit_id')} value={filters.audit_id} onChange={set('audit_id')} placeholder="Todas"
        options={opts.audits.map(audit => ({ value: String(audit.id), label: `${audit.number} · ${place(audit)}` }))} fallback={names?.audit_id}/>
      <Choice label={labelOf('responsible')} value={filters.responsible} onChange={set('responsible')} placeholder="Todos" options={choices(opts.responsible)}/>
      <Choice label={labelOf('status')} value={filters.status} onChange={set('status')} placeholder="Todos"
        options={opts.statuses.filter(filled).map(status => ({ value: String(status), label: auditStatus(status) }))}
        fallback={filled(filters.status) ? auditStatus(filters.status) : ''}/>
      <Choice label={labelOf('category')} value={filters.category} onChange={set('category')} placeholder="Todas las categorías" options={choices(opts.categories)}/>
      <SkuField id={id} value={filled(filters.sku) ? String(filters.sku) : ''} skus={opts.skus} onChange={set('sku')}/>
      <Choice label={labelOf('outcome')} value={filters.outcome} onChange={set('outcome')} placeholder="Todos"
        options={Object.entries(outcomeLabels).map(([value, label]) => ({ value, label }))}/>
    </div>

    {(chips.length > 0 || changed) && <div className="ii-filters-active">
      {chips.length > 0 && <ul className="ii-filters-chips" aria-label="Filtros adicionales aplicados">
        {chips.map(key => <li key={key} className="ii-filters-chip">
          <span>{labelOf(key)}: {chipValue(key, filters, names)}</span>
          <button type="button" aria-label={`Quitar filtro ${labelOf(key)}`} title={`Quitar filtro ${labelOf(key)}`}
            onClick={() => onChange({ [key]: '' })}><X size={14} strokeWidth={2.2} aria-hidden="true"/></button>
        </li>)}
      </ul>}
      {changed && <button type="button" className="ii-link ii-filters-reset" onClick={onReset}>Restablecer filtros</button>}
    </div>}
  </section>;
}
