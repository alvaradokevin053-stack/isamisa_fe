import { useEffect, useEffectEvent, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, Download, LoaderCircle, Settings2, SlidersHorizontal, X } from 'lucide-react';
import { activePeriod, auditStatus, currencySymbol, defaultFilters, defaults, filterLabels, locationGroups, locationLabel,
  locationPatch, locationValue, outcomeLabels, periodPresets, rulesError, storeRules } from './dashboardData';
import { Segmented } from './dashboardUi';

// Barra de filtros, reglas de la vista y menú de exportación del dashboard 360°.

const SECONDARY = ['audit_id', 'responsible', 'status', 'category', 'sku', 'outcome'];
const LEGACY = ['start', 'end'];   // la API todavía los acepta; ya no tienen control propio, solo se pueden quitar
const LISTS = ['warehouses', 'subwarehouses', 'periods', 'audits', 'families', 'categories', 'skus', 'responsible', 'statuses'];
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const currencyNames = { PEN: 'soles', USD: 'dólares' };
const filled = value => value != null && value !== '';
const labelOf = key => key === 'sku' ? 'SKU' : filterLabels[key] || key;
const choices = list => list.filter(filled).map(value => ({ value: String(value), label: String(value) }));

const RULES = [
  ['Exactitud (ERI)', [
    { key: 'meta', label: 'Meta de ERI (%)', min: 1, max: 100 },
    { key: 'alerta', label: 'Umbral de alerta (%)', min: 1, max: 100 },
    { key: 'critico', label: 'Umbral crítico (%)', min: 1, max: 100 },
  ]],
  ['Alertas', [
    { key: 'progress', label: 'Avance mínimo esperado (%)', min: 1, max: 100 },
    { key: 'recurrence', label: 'Auditorías para considerar reincidencia', min: 2, step: 1, whole: true },
    { key: 'highValue', label: 'Desviación alta por SKU (moneda visible)', min: 0 },
    { key: 'stale', label: 'Días sin avance para alertar', min: 1, step: 1, whole: true },
  ]],
];
const RULE_FIELDS = RULES.flatMap(([, fields]) => fields);
const toDraft = rules => Object.fromEntries(RULE_FIELDS.map(({ key }) => [key, String(rules?.[key] ?? defaults[key] ?? '')]));

// Cierra un panel flotante con Escape o con un clic fuera. Con Escape el foco vuelve al botón; tras un clic fuera,
// solo si el foco quedó en el vacío, para no quitárselo al control que se acaba de pulsar.
export function useDismiss(open, wrapper, trigger, onClose) {
  const dismiss = useEffectEvent(escape => {
    const focused = document.activeElement;
    onClose();
    if (escape) {
      if (!focused || focused === document.body || wrapper.current?.contains(focused)) trigger.current?.focus();
      return;
    }
    setTimeout(() => {
      const now = document.activeElement;
      if (!now || now === document.body) trigger.current?.focus({ preventScroll: true });
    }, 0);
  });
  useEffect(() => {
    if (!open) return undefined;
    const pointer = event => { if (!wrapper.current?.contains(event.target)) dismiss(false); };
    const key = event => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      dismiss(true);
    };
    document.addEventListener('pointerdown', pointer, true);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', pointer, true);
      document.removeEventListener('keydown', key);
    };
  }, [open, wrapper]);
}

// null: rango válido; '': un mes a medio escribir (se espera sin avisar); texto: problema que se muestra.
function rangeError(from, to) {
  for (const value of [from, to]) {
    if (!value) continue;
    if (!MONTH.test(value)) return 'Escribe cada mes con el formato AAAA-MM, por ejemplo 2026-03.';
    if (Number(value.slice(0, 4)) < 2000) return '';
  }
  return from && to && from > to ? 'El mes inicial debe ser anterior o igual al final.' : null;
}

const periodKey = values => `${values.period || ''}|${values.period_from || ''}|${values.period_to || ''}`;

// Periodo: presets, mes único (solo se muestra) y rango personalizado que se valida antes de aplicarse.
// La elección local (rango en edición o preset elegido) vale mientras el periodo no cambie por otra vía; así,
// si dos presets dan el mismo rango (en diciembre, «Año» y «Últimos 12 meses»), se ve el que eligió la persona.
export function usePeriod(filters, presets, onChange) {
  const active = activePeriod(filters, presets) || { id: 'all', label: '' };
  const key = periodKey(filters);
  const [draft, setDraft] = useState(null);   // {key, id: preset | 'custom', from, to, error}
  const local = draft?.key === key ? draft : null;
  const editing = local?.id === 'custom';
  const from = editing ? local.from : filters.period_from || filters.period || '';
  const to = editing ? local.to : filters.period_to || filters.period || '';

  function choose(id) {
    if (id === 'custom') return setDraft({ key, id, from, to, error: '' });
    const preset = presets.find(item => item.id === id);
    if (!preset?.patch) return;
    setDraft({ key: periodKey(preset.patch), id });
    onChange(preset.patch);
  }

  function edit(field, value) {
    const next = { from, to, [field]: value };
    const error = rangeError(next.from, next.to);
    if (error != null) return setDraft({ key, id: 'custom', ...next, error });
    setDraft({ key: periodKey({ period_from: next.from, period_to: next.to }), id: 'custom', ...next, error: '' });
    onChange({ period: '', period_from: next.from, period_to: next.to });
  }

  const value = local && (editing || presets.some(item => item.id === local.id)) ? local.id : active.id;
  return { active, value, custom: editing || (!local && active.id === 'custom'), from, to,
    error: editing ? local.error : '', choose, edit };
}

// Nombre de la ubicación de una auditoría, igual que en el selector de ubicación.
export function placeNamer(options) {
  const warehouses = new Map(options.warehouses.map(row => [String(row.id), row.name]));
  const subwarehouses = new Map(options.subwarehouses.map(row => [String(row.id), row.name]));
  const split = new Set(options.subwarehouses.map(row => String(row.warehouse_id)));
  return audit => {
    const name = warehouses.get(String(audit.warehouse_id)) || 'Almacén sin nombre';
    if (filled(audit.subwarehouse_id) && Number(audit.subwarehouse_id) !== 0) {
      return `${name} · ${subwarehouses.get(String(audit.subwarehouse_id)) || 'Subalmacén'}`;
    }
    return split.has(String(audit.warehouse_id)) ? `${name} · Almacén principal` : name;
  };
}

export function chipValue(key, filters, names) {
  if (filled(names?.[key])) return names[key];
  const value = filters[key];
  if (key === 'status') return auditStatus(value);
  if (key === 'outcome') return outcomeLabels[value] || value;
  return value;
}

// Lista desplegable que conserva el valor actual aunque ya no venga en las opciones.
export function Choice({ label, value, onChange, options, placeholder, fallback, className = '' }) {
  const current = filled(value) ? String(value) : '';
  const missing = current && !options.some(option => option.value === current);
  return <label className={`ii-field ${className}`.trim()}><span>{label}</span>
    <select value={current} onChange={event => onChange(event.target.value)}>
      <option value="">{placeholder}</option>
      {missing && <option value={current}>{fallback || current}</option>}
      {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  </label>;
}

// El backend filtra por código exacto: el texto se aplica al elegir un código de la lista, con Enter o al salir del campo.
export function SkuField({ id, value, skus, onChange }) {
  const [draft, setDraft] = useState(null);
  const text = draft?.base === value ? draft.text : value;
  const suggestions = useMemo(() => {
    const term = text.trim().toLowerCase();
    return (term ? skus.filter(code => String(code).toLowerCase().includes(term)) : skus).slice(0, 120);
  }, [skus, text]);

  function commit(next) {
    const clean = next.trim();
    setDraft(null);
    if (clean !== value) onChange(clean);
  }

  function type(next) {
    const term = next.trim().toLowerCase();
    if (!term) return commit('');
    const match = skus.find(code => String(code).toLowerCase() === term);
    if (match != null) return commit(String(match));
    setDraft({ base: value, text: next });
  }

  return <label className="ii-field"><span>SKU</span>
    <input type="search" list={`${id}-skus`} maxLength={60} autoComplete="off" spellCheck={false}
      placeholder="Escribe o elige un código" value={text} onChange={event => type(event.target.value)}
      onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); commit(text); } }}
      onBlur={() => { if (draft?.base === value) commit(text); }}/>
    <datalist id={`${id}-skus`}>{suggestions.map(code => <option key={code} value={code}/>)}</datalist>
  </label>;
}

export function FilterBar({ filters = {}, options, names = {}, onChange, onReset, currency = 'PEN', currencies = [], onCurrency, now }) {
  const opts = useMemo(() => ({ ...options,
    ...Object.fromEntries(LISTS.map(key => [key, Array.isArray(options?.[key]) ? options[key] : []])) }), [options]);
  const presets = periodPresets(opts, now);
  const period = usePeriod(filters, presets, onChange);
  const groups = useMemo(() => locationGroups(opts), [opts]);
  const place = useMemo(() => placeNamer(opts), [opts]);
  const [more, setMore] = useState(false);
  const id = useId();
  const activeRef = useRef(null);
  const moreRef = useRef(null);
  const refocus = useRef(null);
  const set = key => value => onChange({ [key]: value });

  const chips = [...SECONDARY, ...LEGACY].filter(key => filled(filters[key]));
  const count = SECONDARY.filter(key => filled(filters[key])).length;
  const base = defaultFilters(now);
  const changed = Object.keys({ ...base, ...filters }).some(key => String(filters[key] ?? '') !== String(base[key] ?? ''));
  const location = locationValue(filters);
  const listed = groups.some(group => group.options.some(option => option.value === location));
  const money = (currencies || []).filter(filled);

  // Al quitar un chip o limpiar los filtros, el foco pasa al control siguiente en lugar de perderse.
  useEffect(() => {
    if (refocus.current == null) return;
    const index = refocus.current;
    refocus.current = null;
    const buttons = [...(activeRef.current?.querySelectorAll('button') || [])];
    (index >= 0 && buttons.length ? buttons[Math.min(index, buttons.length - 1)] : moreRef.current)?.focus();
  });

  function remove(key, index) {
    refocus.current = index;
    onChange({ [key]: '' });
  }

  function reset() {
    refocus.current = -1;
    onReset?.();
  }

  const optionTag = item => <option key={item.value} value={item.value}>{item.label}</option>;

  return <section className="ii-card ii-filters" aria-label="Filtros del dashboard">
    <div className="ii-filters-row">
      <label className="ii-field ii-filters-field"><span>Periodo</span>
        <select value={period.value} onChange={event => period.choose(event.target.value)}>
          {period.value === 'single' && <option value="single" disabled>{period.active.label}</option>}
          {presets.map(preset => <option key={preset.id} value={preset.id}>{preset.label}</option>)}
        </select>
      </label>
      {period.custom && ['from', 'to'].map(field => <label key={field} className="ii-field ii-filters-field ii-filters-month">
        <span>{field === 'from' ? 'Desde' : 'Hasta'}</span>
        <input type="month" value={period[field]} placeholder="AAAA-MM"
          min={field === 'to' && MONTH.test(period.from) ? period.from : undefined}
          max={field === 'from' && MONTH.test(period.to) ? period.to : undefined}
          aria-invalid={period.error ? true : undefined} aria-describedby={period.error ? `${id}-range` : undefined}
          onChange={event => period.edit(field, event.target.value)}/>
      </label>)}
      <label className="ii-field ii-filters-field"><span>Ubicación</span>
        <select value={location} onChange={event => onChange(locationPatch(event.target.value))}>
          <option value="">Todas las ubicaciones</option>
          {location && !listed && <option value={location}>{locationLabel(filters, opts)}</option>}
          {groups.map((group, index) => group.options.length > 1
            ? <optgroup key={`${index}-${group.label}`} label={group.label}>{group.options.map(optionTag)}</optgroup>
            : group.options.map(optionTag))}
        </select>
      </label>
      <Choice className="ii-filters-field" label="Familia" value={filters.family} onChange={set('family')}
        placeholder="Todas las familias" options={choices(opts.families)} fallback={names?.family}/>
      <button ref={moreRef} type="button" className="ii-button ii-filters-more" aria-expanded={more}
        aria-controls={`${id}-more`} onClick={() => setMore(!more)}>
        <SlidersHorizontal size={16} aria-hidden="true"/><span>Más filtros</span>
        {count > 0 && <>
          <span className="ii-filters-count" aria-hidden="true">{count}</span>
          <span className="ii-sr-only">{count === 1 ? '(1 activo)' : `(${count} activos)`}</span>
        </>}
      </button>
      {money.length > 1
        ? <div className="ii-filters-currency"><span aria-hidden="true">Moneda</span>
          <Segmented label="Moneda de los montos" value={currency} onChange={code => onCurrency?.(code)}
            options={money.map(code => ({ value: code,
              title: currencyNames[code] ? `Montos en ${currencyNames[code]} (${code})` : `Montos en ${code}`,
              label: <><span aria-hidden="true">{currencySymbol(code)}</span><span className="ii-sr-only">{currencyNames[code] || code}</span></> }))}/>
        </div>
        : <p className="ii-filters-note">Montos en {currencySymbol(currency)}</p>}
    </div>
    {period.error && <p className="ii-filters-error" id={`${id}-range`} role="alert">{period.error}</p>}
    <div className="ii-filters-panel" id={`${id}-more`} role="group" aria-label="Más filtros" hidden={!more}>
      <Choice label={labelOf('audit_id')} value={filters.audit_id} onChange={set('audit_id')} placeholder="Todas"
        options={opts.audits.map(audit => ({ value: String(audit.id), label: `${audit.number} · ${place(audit)}` }))}
        fallback={names?.audit_id}/>
      <Choice label={labelOf('responsible')} value={filters.responsible} onChange={set('responsible')} placeholder="Todos"
        options={choices(opts.responsible)}/>
      <Choice label={labelOf('status')} value={filters.status} onChange={set('status')} placeholder="Todos"
        options={opts.statuses.filter(filled).map(status => ({ value: String(status), label: auditStatus(status) }))}
        fallback={filled(filters.status) ? auditStatus(filters.status) : ''}/>
      <Choice label={labelOf('category')} value={filters.category} onChange={set('category')} placeholder="Todas las categorías"
        options={choices(opts.categories)}/>
      <SkuField id={id} value={filled(filters.sku) ? String(filters.sku) : ''} skus={opts.skus} onChange={set('sku')}/>
      <Choice label={labelOf('outcome')} value={filters.outcome} onChange={set('outcome')} placeholder="Todos"
        options={Object.entries(outcomeLabels).map(([value, label]) => ({ value, label }))}/>
    </div>
    {(chips.length > 0 || changed) && <div className="ii-filters-active" ref={activeRef}>
      {chips.length > 0 && <ul className="ii-filters-chips" role="list" aria-label="Filtros adicionales aplicados">
        {chips.map((key, index) => <li key={key} className="ii-filters-chip">
          <span>{labelOf(key)}: {chipValue(key, filters, names)}</span>
          <button type="button" aria-label={`Quitar filtro ${labelOf(key)}`} title={`Quitar filtro ${labelOf(key)}`}
            onClick={() => remove(key, index)}><X size={14} strokeWidth={2.2} aria-hidden="true"/></button>
        </li>)}
      </ul>}
      {changed && <button type="button" className="ii-link ii-filters-reset" onClick={reset}>Limpiar filtros</button>}
    </div>}
  </section>;
}

export function RulesPopover({ rules, onSave }) {
  const [draft, setDraft] = useState(null);       // null: cerrado
  const [problem, setProblem] = useState(null);   // {message, keys}
  const wrapper = useRef(null);
  const trigger = useRef(null);
  const panel = useRef(null);
  const id = useId();
  const open = draft != null;
  const close = () => { setDraft(null); setProblem(null); };
  useDismiss(open, wrapper, trigger, close);
  useEffect(() => { if (open) panel.current?.focus(); }, [open]);

  function edit(key, value) {
    setDraft(current => ({ ...current, [key]: value }));
    setProblem(null);
  }

  function save(event) {
    event.preventDefault();
    const values = Object.fromEntries(RULE_FIELDS.map(({ key }) => {
      const raw = String(draft[key] ?? '').trim();
      return [key, raw === '' ? NaN : Number(raw)];
    }));
    const empty = RULE_FIELDS.filter(({ key }) => !Number.isFinite(values[key])).map(({ key }) => key);
    if (empty.length) return setProblem({ message: 'Completa todas las reglas con un número.', keys: empty });
    const fractional = RULE_FIELDS.filter(({ key, whole }) => whole && !Number.isInteger(values[key])).map(({ key }) => key);
    if (fractional.length) {
      return setProblem({ message: 'La reincidencia y los días sin avance deben ser números enteros.', keys: fractional });
    }
    const next = { ...rules, ...values };
    const message = rulesError(next);
    if (message) return setProblem({ message, keys: [] });
    storeRules(next);
    onSave?.(next);
    close();
    trigger.current?.focus();
  }

  return <div className="ii-rules" ref={wrapper}>
    <button ref={trigger} type="button" className="ii-button ii-rules-trigger" aria-haspopup="dialog" aria-expanded={open}
      aria-controls={open ? `${id}-panel` : undefined} onClick={() => open ? close() : setDraft(toDraft(rules))}>
      <Settings2 size={16} aria-hidden="true"/>Reglas
    </button>
    {open && <div ref={panel} className="ii-rules-panel" id={`${id}-panel`} role="dialog" tabIndex={-1}
      aria-labelledby={`${id}-title`} aria-describedby={`${id}-hint`}>
      <form noValidate onSubmit={save}>
        <div>
          <p className="ii-rules-title" id={`${id}-title`}>Reglas del dashboard</p>
          <p className="ii-rules-hint" id={`${id}-hint`}>Solo cambian la vista en este navegador.</p>
        </div>
        {RULES.map(([legend, fields]) => <fieldset key={legend}><legend>{legend}</legend>
          {fields.map(field => <label key={field.key} className="ii-rules-field"><span>{field.label}</span>
            <input name={field.key} type="number" inputMode={field.whole ? 'numeric' : 'decimal'} min={field.min} max={field.max}
              step={field.step || 'any'} value={draft[field.key]} aria-invalid={problem?.keys.includes(field.key) || undefined}
              aria-describedby={problem ? `${id}-error` : undefined} onChange={event => edit(field.key, event.target.value)}/>
          </label>)}
        </fieldset>)}
        {problem && <p className="ii-rules-error" id={`${id}-error`} role="alert">{problem.message}</p>}
        <div className="ii-rules-actions">
          <button type="button" className="ii-link" title="Vuelve a los valores predeterminados; se aplican al guardar."
            onClick={() => { setDraft(toDraft(defaults)); setProblem(null); }}>Restablecer</button>
          <span>
            <button type="button" className="ii-button" onClick={() => { close(); trigger.current?.focus(); }}>Cancelar</button>
            <button type="submit" className="ii-button ii-primary">Guardar</button>
          </span>
        </div>
      </form>
    </div>}
  </div>;
}

// Opciones de exportación: reporte para correo (PDF, envío e imagen para el cuerpo) y datos en Excel.
export const EXPORT_OPTIONS = [
  { type: 'pdf', label: 'Reporte PDF con gráficos', hint: 'Resumen ejecutivo, gráficos y detalle' },
  { type: 'share', label: 'Enviar por correo', hint: 'Adjunta el PDF en tu correo' },
  { type: 'image', label: 'Copiar resumen como imagen', hint: 'Para pegar en el cuerpo del correo' },
  { type: 'xlsx', label: 'Excel con los datos filtrados', hint: 'Una hoja por sección' },
];
const BUSY_LABELS = { pdf: 'Preparando PDF…', share: 'Preparando envío…', image: 'Preparando imagen…', xlsx: 'Preparando Excel…' };

export function ExportMenu({ disabled = false, busy = '', onExport, options = EXPORT_OPTIONS }) {
  const [open, setOpen] = useState(false);
  const wrapper = useRef(null);
  const trigger = useRef(null);
  const menu = useRef(null);
  const start = useRef('first');
  const id = useId();
  const blocked = Boolean(disabled || busy);
  const label = BUSY_LABELS[busy] || (busy ? 'Preparando…' : 'Exportar');
  useDismiss(open, wrapper, trigger, () => setOpen(false));
  useEffect(() => {
    if (!open) return;
    const items = [...(menu.current?.querySelectorAll('[role="menuitem"]') || [])];
    (start.current === 'last' ? items.at(-1) : items[0])?.focus();
  }, [open]);

  function show(from = 'first') {
    if (blocked) return;
    start.current = from;
    setOpen(true);
  }

  function choose(type) {
    if (blocked) return;
    setOpen(false);
    trigger.current?.focus();
    onExport?.(type);
  }

  function triggerKey(event) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    show(event.key === 'ArrowUp' ? 'last' : 'first');
  }

  function menuKey(event) {
    if (event.key === 'Tab') return setOpen(false);
    const items = [...menu.current.querySelectorAll('[role="menuitem"]')];
    const index = items.indexOf(document.activeElement);
    const target = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: items.length - 1 }[event.key];
    if (target == null) return;
    event.preventDefault();
    items[(target + items.length) % items.length]?.focus();
  }

  return <div className="ii-export" ref={wrapper}>
    <button ref={trigger} id={`${id}-trigger`} type="button" className="ii-button ii-primary ii-export-trigger"
      aria-haspopup="menu" aria-expanded={open} aria-controls={open ? `${id}-menu` : undefined}
      aria-disabled={blocked || undefined} data-busy={busy ? 'true' : undefined}
      onClick={() => open ? setOpen(false) : show()} onKeyDown={triggerKey}>
      {busy ? <LoaderCircle className="ii-export-spin" size={16} aria-hidden="true"/> : <Download size={16} aria-hidden="true"/>}
      <span>{label}</span>
      {!busy && <ChevronDown size={14} aria-hidden="true"/>}
    </button>
    <span className="ii-sr-only" aria-live="polite">{busy ? label : ''}</span>
    {open && <div ref={menu} className="ii-export-menu" id={`${id}-menu`} role="menu" aria-labelledby={`${id}-trigger`}
      onKeyDown={menuKey}>
      {options.map(option => <button key={option.type} type="button" role="menuitem" tabIndex={-1} aria-disabled={blocked || undefined}
        className={option.type === 'xlsx' ? 'ii-export-separated' : undefined} onClick={() => choose(option.type)}>
        <span className="ii-export-label">{option.label}</span>{option.hint && <small>{option.hint}</small>}
      </button>)}
    </div>}
  </div>;
}
