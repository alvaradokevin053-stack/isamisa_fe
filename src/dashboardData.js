// Formatos, reglas, filtros y agregaciones del dashboard 360°. Módulo puro: sin React ni DOM.
// Las funciones que dependen de "hoy" reciben `now` para poder probarlas con una fecha fija.

const LIMA = 'America/Lima';
const MINUS = '−';
const DASH = '—';

// ---------- Formatos (es-PE) ----------

const formats = new Map();
function numberFormat(min, max) {
  const key = `${min}:${max}`;
  if (!formats.has(key)) formats.set(key, new Intl.NumberFormat('es-PE', { minimumFractionDigits: min, maximumFractionDigits: max }));
  return formats.get(key);
}

const toNumber = value => {
  if (value == null || value === '' || typeof value === 'boolean') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

// Signo según lo que se ve: un valor que redondea a cero no lleva signo. El negativo usa el signo menos real.
function signed(value, min, max, plus) {
  const number = toNumber(value);
  if (number == null) return null;
  const text = numberFormat(min, max).format(Math.abs(number));
  const visible = /[1-9]/.test(text);
  return `${visible && number < 0 ? MINUS : visible && number > 0 && plus ? '+' : ''}${text}`;
}

const withUnit = (text, unit) => text == null ? DASH : `${text} ${unit}`;

export const integer = value => signed(value, 0, 0, false) ?? DASH;
export const decimal = (value, digits = 1) => signed(value, digits, digits, false) ?? DASH;
export const percentage = (value, digits = 1) => withUnit(signed(value, digits, digits, false), '%');
// Porcentaje que no se redondea a engaño: 0.52 % no pasa a «1 %» ni 0.004 % a «0 %».
export function share(value) {
  const number = toNumber(value);
  if (number == null) return DASH;
  const abs = Math.abs(number);
  if (abs > 0 && abs < 0.01) return `< 0.01 %`;
  return percentage(number, abs > 0 && abs < 1 ? 2 : 1);
}
export const pp = (value, digits = 1) => withUnit(signed(value, digits, digits, true), 'pp');
export const signedPercent = (value, digits = 1) => withUnit(signed(value, digits, digits, true), '%');
export const pointChange = (current, previous) => current == null || previous == null ? null : Math.round((current - previous) * 100) / 100;
export const round2 = value => toNumber(value) == null ? null : Math.round(Number(value) * 100) / 100;

export const currencySymbol = code => ({ PEN: 'S/', USD: 'US$' }[code] || code || '');

function moneyText(value, currency, text, plus) {
  const number = toNumber(value);
  if (number == null) return DASH;
  const visible = /[1-9]/.test(text);
  const sign = visible && number < 0 ? MINUS : visible && number > 0 && plus ? '+' : '';
  return `${sign}${[currencySymbol(currency), text].filter(Boolean).join(' ')}`;
}
const absText = (value, min, max) => numberFormat(min, max).format(Math.abs(toNumber(value) ?? 0));

export const money = (value, currency) => moneyText(value, currency, absText(value, 2, 2), false);
export const signedMoney = (value, currency) => moneyText(value, currency, absText(value, 2, 2), true);

// Montos cortos para ejes y etiquetas: S/ 950, S/ 18.4 mil, S/ 1.2 M.
export function compactMoney(value, currency) {
  const number = toNumber(value);
  if (number == null) return DASH;
  const abs = Math.abs(number);
  let text;
  if (Math.round(abs) < 1000) text = numberFormat(0, 0).format(abs);
  else if (Math.round(abs / 100) / 10 < 1000) text = `${numberFormat(0, 1).format(abs / 1000)} mil`;
  else text = `${numberFormat(0, 1).format(abs / 1e6)} M`;
  return moneyText(number, currency, text, false);
}

export const monetaryList = (rows, field = 'value') => (rows || []).filter(row => row[field] != null)
  .map(row => money(row[field], row.currency)).join(' · ') || DASH;

export const plural = (n, one, many) => `${integer(n)} ${toNumber(n) === 1 ? one : many}`;

// "y" pasa a "e" ante una palabra que empieza con sonido de i (Piura e Ica), salvo diptongo (hielo).
const andBefore = word => /^h?[ií](?![aeiouáéíóú])/i.test(String(word).trim()) ? 'e' : 'y';
export function joinNames(names) {
  const list = (names || []).filter(name => name != null && name !== '').map(String);
  if (list.length < 2) return list[0] || '';
  const last = list[list.length - 1];
  return `${list.slice(0, -1).join(', ')} ${andBefore(last)} ${last}`;
}

const capitalize = text => text ? text[0].toUpperCase() + text.slice(1) : '';

// ---------- Dominio ----------

const statusLabels = { EN_PROCESO: 'En proceso', EVALUACION: 'Evaluación', CONCILIACION: 'Conciliación', CIERRE: 'En cierre',
  CERRADO: 'Cerrada', CERRADA: 'Cerrada', PROGRAMADA: 'Programada' };
export const auditStatus = status => statusLabels[status] || status || DASH;
export const closed = status => status === 'CERRADO' || status === 'CERRADA';
export const OPEN_STATUSES = ['EN_PROCESO', 'EVALUACION', 'CONCILIACION', 'CIERRE'];
const stageLabels = { EN_PROCESO: 'Conteo', EVALUACION: 'Evaluación', CONCILIACION: 'Conciliación', CIERRE: 'Cierre' };
export function stageOf(status) {
  const index = OPEN_STATUSES.indexOf(status);
  return index < 0 ? null : { stage: index + 1, label: stageLabels[status] };
}
export const locationKey = row => `${row.warehouse_id}:${row.subwarehouse_id || ''}`;
export const currencyValue = (rows, currency, field = 'value') => rows?.find(row => row.currency === currency)?.[field] ?? null;

// ---------- Reglas ----------

const RULES_KEY = 'isamisa-dashboard-rules';
export const defaults = { meta: 98, alerta: 95, critico: 90, progress: 50, recurrence: 2, highValue: 1000, stale: 7 };
const legacyRules = { excellent: 'meta', good: 'alerta', fair: 'critico' };
const ruleNames = { meta: 'la meta de ERI', alerta: 'el umbral de alerta', critico: 'el umbral crítico',
  progress: 'el avance mínimo esperado', recurrence: 'las auditorías para considerar reincidencia',
  highValue: 'la desviación alta por SKU', stale: 'los días sin avance' };

function storage() {
  try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; }
}

export function rulesError(rules) {
  const value = key => toNumber(rules?.[key]);
  const missing = Object.keys(defaults).find(key => value(key) == null);
  if (missing) return `Escribe un número válido para ${ruleNames[missing]}.`;
  const [meta, alerta, critico] = [value('meta'), value('alerta'), value('critico')];
  if (meta > 100) return 'La meta de ERI no puede ser mayor que 100 %.';
  if (critico <= 0) return 'El umbral crítico debe ser mayor que 0 %.';
  if (!(critico < alerta && alerta < meta)) return 'La meta debe ser mayor que el umbral de alerta, y este mayor que el crítico.';
  const progress = value('progress');
  if (progress <= 0 || progress > 100) return 'El avance mínimo esperado debe ser mayor que 0 % y no superar el 100 %.';
  if (value('recurrence') < 2) return 'La reincidencia necesita al menos 2 auditorías con diferencias.';
  if (value('highValue') < 0) return 'La desviación alta por SKU no puede ser negativa.';
  if (value('stale') < 1) return 'Los días sin avance para alertar deben ser al menos 1.';
  return '';
}

export function readRules() {
  try {
    const saved = JSON.parse(storage()?.getItem(RULES_KEY) || '{}');
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return { ...defaults };
    const source = { ...saved };
    for (const [legacy, key] of Object.entries(legacyRules)) {
      if (toNumber(source[key]) == null && source[legacy] != null) source[key] = source[legacy];
    }
    const rules = Object.fromEntries(Object.entries(defaults).map(([key, value]) => [key, toNumber(source[key]) ?? value]));
    return rulesError(rules) ? { ...defaults } : rules;
  } catch {
    return { ...defaults };
  }
}

export function storeRules(rules) {
  const clean = Object.fromEntries(Object.entries(defaults).map(([key, value]) => [key, toNumber(rules?.[key]) ?? value]));
  try { storage()?.setItem(RULES_KEY, JSON.stringify(clean)); } catch { /* Sin almacenamiento: las reglas valen solo en esta sesión. */ }
  return clean;
}

// ---------- Filtros y periodos ----------

export const emptyFilters = { warehouse_id: '', subwarehouse_id: '', period: '', period_from: '', period_to: '', start: '', end: '',
  audit_id: '', category: '', family: '', sku: '', responsible: '', status: '', outcome: '' };
export const filterLabels = { warehouse_id: 'Ubicación', subwarehouse_id: 'Subalmacén', period: 'Periodo', period_from: 'Periodo desde',
  period_to: 'Periodo hasta', start: 'Desde', end: 'Hasta', audit_id: 'Auditoría', category: 'Categoría', family: 'Familia',
  sku: 'Código SKU', responsible: 'Auditor', status: 'Estado', outcome: 'Resultado' };
export const outcomeLabels = { exact: 'Exactas', short: 'Faltantes', over: 'Excedentes', pending: 'Pendientes' };

const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Setiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const MONTHS_SHORT = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'];

function parseMonth(key) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(key ?? ''));
  const month = match ? Number(match[2]) : 0;
  return month >= 1 && month <= 12 ? { year: Number(match[1]), month } : null;
}
const monthKey = (year, month) => `${year}-${String(month).padStart(2, '0')}`;
const monthIndex = ({ year, month }) => year * 12 + month - 1;
const fromIndex = index => monthKey(Math.floor(index / 12), index % 12 + 1);
const monthWords = parsed => `${MONTHS[parsed.month - 1].toLowerCase()} de ${parsed.year}`;

let limaFormat;
// Fecha de calendario en Lima de un instante: {year, month, day}.
function limaParts(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  try {
    limaFormat ||= new Intl.DateTimeFormat('en-US', { timeZone: LIMA, year: 'numeric', month: '2-digit', day: '2-digit' });
    const parts = Object.fromEntries(limaFormat.formatToParts(date).map(part => [part.type, part.value]));
    return { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day) };
  } catch {
    const shifted = new Date(date.getTime() - 5 * 3600 * 1000); // Lima: UTC−5 todo el año.
    return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1, day: shifted.getUTCDate() };
  }
}

export function limaMonth(now = new Date()) {
  const parts = limaParts(now);
  return parts ? monthKey(parts.year, parts.month) : '';
}

// 'YYYY-MM-DD' en Lima. Una fecha sin hora ('2026-12-01') ya es de calendario y se devuelve tal cual.
export function limaDate(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const parts = limaParts(value);
  return parts ? `${monthKey(parts.year, parts.month)}-${String(parts.day).padStart(2, '0')}` : null;
}

// Días de calendario entre dos fechas 'YYYY-MM-DD' (to − from), o null si alguna no es válida.
export function daysBetween(from, to) {
  const utc = text => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(text ?? ''));
    return match ? Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : null;
  };
  const [start, end] = [utc(from), utc(to)];
  return start == null || end == null ? null : Math.round((end - start) / 86400000);
}

export function shiftMonth(key, n = 0) {
  const parsed = parseMonth(key);
  return parsed ? fromIndex(monthIndex(parsed) + Math.trunc(Number(n) || 0)) : '';
}

// Meses entre dos claves, ambos incluidos y del más antiguo al más reciente (como máximo los 120 últimos).
export function monthsBetween(from, to) {
  const [start, end] = [parseMonth(from), parseMonth(to)].map(parsed => parsed && monthIndex(parsed));
  if (start == null || end == null || start > end) return [];
  const first = Math.max(start, end - 119);
  return Array.from({ length: end - first + 1 }, (_, index) => fromIndex(first + index));
}

export function monthLabel(key) {
  const parsed = parseMonth(key);
  return parsed ? `${MONTHS[parsed.month - 1]} ${parsed.year}` : String(key ?? '');
}

export function monthShort(key, withYear = false) {
  const parsed = parseMonth(key);
  if (!parsed) return String(key ?? '');
  return withYear ? `${MONTHS_SHORT[parsed.month - 1]} ${String(parsed.year).slice(-2)}` : MONTHS_SHORT[parsed.month - 1];
}

// Rango en minúsculas para usarlo dentro de una frase: "de enero a diciembre de 2026".
export function rangeLabel(from, to) {
  const [start, end] = [parseMonth(from), parseMonth(to)];
  if (start && end) {
    if (monthIndex(start) === monthIndex(end)) return `de ${monthWords(start)}`;
    if (start.year === end.year) return `de ${MONTHS[start.month - 1].toLowerCase()} a ${monthWords(end)}`;
    return `de ${monthWords(start)} a ${monthWords(end)}`;
  }
  if (start) return `desde ${monthWords(start)}`;
  if (end) return `hasta ${monthWords(end)}`;
  return '';
}

export function defaultFilters(now = new Date()) {
  const current = limaMonth(now);
  return { ...emptyFilters, period_from: shiftMonth(current, -11), period_to: current };
}

export function periodPresets(options, now = new Date()) {
  const current = limaMonth(now);
  const year = current.slice(0, 4);
  const range = (from, to) => ({ period: '', period_from: from, period_to: to });
  const presets = [
    { id: '12m', label: 'Últimos 12 meses', patch: range(shiftMonth(current, -11), current) },
    { id: '3m', label: 'Últimos 3 meses', patch: range(shiftMonth(current, -2), current) },
    { id: 'month', label: 'Mes actual', patch: range(current, current) },
    { id: 'year', label: `Año ${year}`, patch: range(`${year}-01`, current) },
  ];
  const last = options?.periods?.[0];
  if (last) presets.push({ id: 'last', label: 'Último periodo auditado', patch: { period: last, period_from: '', period_to: '' } });
  presets.push({ id: 'all', label: 'Todo el historial', patch: range('', '') },
    { id: 'custom', label: 'Rango personalizado…', patch: null });
  return presets;
}

export function activePeriod(filters = {}, presets = []) {
  const pick = preset => ({ id: preset.id, label: preset.label });
  if (filters.period) {
    const last = presets.find(preset => preset.id === 'last');
    return last && last.patch.period === filters.period ? pick(last) : { id: 'single', label: monthLabel(filters.period) };
  }
  const from = filters.period_from || '', to = filters.period_to || '';
  if (!from && !to) return pick(presets.find(preset => preset.id === 'all') || { id: 'all', label: 'Todo el historial' });
  const match = presets.find(preset => preset.patch && !preset.patch.period && preset.patch.period_from === from && preset.patch.period_to === to);
  return match ? pick(match) : { id: 'custom', label: 'Rango personalizado' };
}

// Texto del periodo para títulos y exportaciones.
export function periodLabel(filters = {}, options, now = new Date()) {
  if (filters.period) return monthLabel(filters.period);
  const from = filters.period_from || '', to = filters.period_to || '';
  if (!from && !to) return 'Todo el historial';
  if (from && to) {
    if (from === to) return monthLabel(from);
    const preset = periodPresets(options, now)
      .find(row => ['12m', '3m', 'year'].includes(row.id) && row.patch.period_from === from && row.patch.period_to === to);
    if (preset) return preset.label;
  }
  return capitalize(rangeLabel(from, to).replace(/^de /, ''));
}

// ---------- Ubicación (almacén, almacén principal y subalmacenes) ----------

const sameId = (a, b) => a != null && b != null && a !== '' && b !== '' && String(a) === String(b);
const inactive = row => row?.active === false ? ' (inactivo)' : '';

export function locationGroups(options) {
  const subwarehouses = options?.subwarehouses || [];
  return (options?.warehouses || []).map(warehouse => {
    const name = `${warehouse.name}${inactive(warehouse)}`;
    const subs = subwarehouses.filter(sub => sameId(sub.warehouse_id, warehouse.id));
    if (!subs.length) return { label: name, options: [{ value: `w:${warehouse.id}`, label: name }] };
    return { label: name, options: [
      { value: `w:${warehouse.id}`, label: `${name} (todo el almacén)` },
      { value: `s:${warehouse.id}:0`, label: `${name} · Almacén principal` },
      ...subs.map(sub => ({ value: `s:${warehouse.id}:${sub.id}`, label: `${name} · ${sub.name}${inactive(sub)}` })),
    ] };
  });
}

// `options` es opcional: sirve para deducir el almacén si solo llega el subalmacén.
export function locationValue(filters = {}, options) {
  const warehouse = String(filters.warehouse_id ?? ''), sub = String(filters.subwarehouse_id ?? '');
  if (sub !== '') {
    const parent = warehouse || String(options?.subwarehouses?.find(row => sameId(row.id, sub))?.warehouse_id ?? '');
    return parent ? `s:${parent}:${sub}` : '';
  }
  return warehouse ? `w:${warehouse}` : '';
}

export function locationPatch(value) {
  const match = /^(?:w:(\d+)|s:(\d+):(\d+))$/.exec(String(value ?? ''));
  if (!match) return { warehouse_id: '', subwarehouse_id: '' };
  return match[1] ? { warehouse_id: match[1], subwarehouse_id: '' } : { warehouse_id: match[2], subwarehouse_id: match[3] };
}

export function locationLabel(filters = {}, options) {
  const warehouseId = String(filters.warehouse_id ?? ''), subId = String(filters.subwarehouse_id ?? '');
  if (!warehouseId && !subId) return 'Todas las ubicaciones';
  const sub = subId && Number(subId) !== 0 ? options?.subwarehouses?.find(row => sameId(row.id, subId)) : null;
  const parentId = warehouseId || String(sub?.warehouse_id ?? '');
  const name = options?.warehouses?.find(row => sameId(row.id, parentId))?.name || (parentId ? `Almacén ${parentId}` : '');
  if (!subId) return name;
  const place = Number(subId) === 0 ? 'Almacén principal' : sub?.name || `Subalmacén ${subId}`;
  return name ? `${name} · ${place}` : place;
}

// Texto visible de cada filtro con valor: { clave: texto }.
export function filterNames(options, filters) {
  const find = (rows, value) => (rows || []).find(row => sameId(row.id, value));
  return Object.fromEntries(Object.entries(filters || {}).filter(([, value]) => value != null && value !== '').map(([key, value]) => {
    let text = String(value);
    if (key === 'warehouse_id') text = find(options?.warehouses, value)?.name || text;
    if (key === 'subwarehouse_id') text = Number(value) === 0 ? 'Almacén principal' : find(options?.subwarehouses, value)?.name || text;
    if (key === 'audit_id') text = find(options?.audits, value)?.number || text;
    if (key === 'status') text = auditStatus(value);
    if (key === 'outcome') text = outcomeLabels[value] || text;
    if (['period', 'period_from', 'period_to'].includes(key)) text = monthLabel(value);
    return [key, text];
  }));
}

// ---------- Agregaciones ----------

function groupPeriod(row, granularity) {
  if (granularity === 'audit') return row.number;
  if (granularity === 'year') return row.period.slice(0, 4);
  if (granularity === 'quarter') return `${row.period.slice(0, 4)} · T${Math.ceil(Number(row.period.slice(5)) / 3)}`;
  return row.period;
}

export function groupHistory(history, granularity = 'month') {
  const buckets = new Map();
  for (const audit of history || []) {
    const key = groupPeriod(audit, granularity);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(audit);
  }
  return buckets;
}

// Suma varias auditorías: ERI = exactas / contadas, y montos por moneda con su neto (excedentes − faltantes).
export function aggregateHistory(rows) {
  const total = { counted: 0, exact: 0, differences: 0, planned: 0, initialCounted: 0, initialExact: 0, study: new Map() };
  for (const { metrics } of rows || []) {
    if (!metrics) continue;
    total.counted += metrics.counted || 0;
    total.exact += metrics.exact || 0;
    total.differences += metrics.differences || 0;
    total.planned += metrics.planned || 0;
    if (metrics.initial_eri != null) {
      total.initialCounted += metrics.counted || 0;
      total.initialExact += Math.round(metrics.initial_eri * (metrics.counted || 0) / 100);
    }
    for (const entry of metrics.money || []) {
      const value = total.study.get(entry.currency) || { currency: entry.currency, shortage: 0, surplus: 0, absolute: 0, net: 0, valued: false };
      if (entry.shortage != null) {
        value.shortage += entry.shortage;
        value.surplus += entry.surplus ?? 0;
        value.absolute += entry.absolute ?? entry.shortage + (entry.surplus ?? 0);
        value.valued = true;
      }
      value.net = value.surplus - value.shortage;
      total.study.set(entry.currency, value);
    }
  }
  total.eri = total.counted ? total.exact / total.counted * 100 : null;
  total.progress = total.planned ? total.counted / total.planned * 100 : null;
  total.initial = total.counted && total.initialCounted === total.counted ? total.initialExact / total.counted * 100 : null;
  total.money = [...total.study.values()].filter(value => value.valued);
  return total;
}

// Filas por ubicación y nombres. `name` da "Central", "Central · Almacén principal" o "Central · Anexo 1";
// `place` da el nombre dentro del almacén ("Anexo 1", "Almacén principal" o el almacén si no tiene subalmacenes).
export function scopedRows(data, filters = {}) {
  const warehouses = data?.options?.warehouses || [], subwarehouses = data?.options?.subwarehouses || [];
  const parents = new Map(warehouses.map(row => [row.id, row.name]));
  const children = new Map(subwarehouses.map(row => [row.id, row.name]));
  const withSubs = new Set(subwarehouses.map(row => row.warehouse_id));
  const parentName = id => parents.get(id) ?? (id == null ? '' : `Almacén ${id}`);
  const place = row => row.subwarehouse_id ? children.get(row.subwarehouse_id) ?? `Subalmacén ${row.subwarehouse_id}`
    : withSubs.has(row.warehouse_id) ? 'Almacén principal' : parentName(row.warehouse_id);
  const name = row => row.subwarehouse_id || withSubs.has(row.warehouse_id) ? `${parentName(row.warehouse_id)} · ${place(row)}` : parentName(row.warehouse_id);
  const route = row => ({ warehouse_id: String(row.warehouse_id), subwarehouse_id: String(row.subwarehouse_id || 0) });
  const matrix = (data?.locations || []).map(row => ({ ...row, name: name(row), variation: pointChange(row.metrics?.eri, row.previous?.eri) }));
  const inLocation = Boolean(filters.warehouse_id || filters.subwarehouse_id);
  const scopes = inLocation
    ? matrix.map(row => ({ key: locationKey(row), name: place(row), metrics: row.metrics, filter: route(row) }))
    : warehouses.map(row => ({
      key: String(row.id), name: row.name, filter: { warehouse_id: String(row.id), subwarehouse_id: '' },
      metrics: (data?.warehouse_metrics || []).find(value => value.warehouse_id === row.id)?.metrics,
    }));
  if (inLocation && !filters.subwarehouse_id) {
    for (const sub of subwarehouses) {
      if (!sameId(sub.warehouse_id, filters.warehouse_id)) continue;
      if (!scopes.some(row => row.filter.subwarehouse_id === String(sub.id))) {
        scopes.push({ key: `${sub.warehouse_id}:${sub.id}`, name: sub.name, filter: { warehouse_id: String(sub.warehouse_id), subwarehouse_id: String(sub.id) } });
      }
    }
  }
  const context = row => inLocation ? locationKey(row) : String(row.warehouse_id);
  return { parents, children, name, place, route, matrix, scopes, context };
}
