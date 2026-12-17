// Modelo de vista del dashboard 360°: convierte la respuesta de /api/dashboard/management en lo que
// dibujan el resumen, los gráficos y las tablas. Módulo puro: sin React ni DOM.
import { aggregateHistory, closed, currencySymbol, currencyValue, daysBetween, defaults, emptyFilters, limaDate, locationKey,
  locationLabel, monthLabel, monthShort, monthsBetween, OPEN_STATUSES, periodLabel, pointChange, rangeLabel, round2,
  scopedRows, stageOf } from './dashboardData';
import { eriTone } from './dashboardTheme';
import { buildHeatReading } from './dashboardInsights';

// Monedas con montos en el stock, en la selección actual o en el histórico, ordenadas.
export function availableCurrencies(data) {
  const found = new Set();
  const add = rows => { for (const row of rows || []) if (row?.currency) found.add(row.currency); };
  add(data?.stock?.money);
  add(data?.current?.money);
  for (const audit of data?.history || []) add(audit.metrics?.money);
  return [...found].sort();
}

export function pickCurrency(currencies, chosen) {
  const list = currencies || [];
  if (chosen && list.includes(chosen)) return chosen;
  if (list.includes('PEN')) return 'PEN';
  return list[0] || 'PEN';
}

const sum = (rows, pick) => rows.reduce((total, row) => total + (Number(pick(row)) || 0), 0);
const ratio = (top, bottom) => bottom ? round2(top / bottom * 100) : null;
const byName = (a, b) => String(a.name).localeCompare(String(b.name), 'es', { numeric: true, sensitivity: 'base' });
const byCode = (a, b) => String(a).localeCompare(String(b), 'es', { numeric: true });

// Inicio de la escala del bullet: 85, o menos en pasos de 5 para que entren el actual, el anterior y la banda crítica.
function scaleStart(values, critico) {
  const lowest = Math.min(...values.filter(value => value != null && Number.isFinite(value)), Infinity);
  let start = 85;
  while (start > 0 && (lowest < start || critico <= start)) start -= 5;
  return Math.max(start, 0);
}

function grouped(rows, keyOf) {
  const groups = new Map();
  for (const row of rows) {
    const key = keyOf(row);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return groups;
}

export function buildView(data, filters, rules, currency, now = new Date()) {
  if (!data) return null;
  filters = { ...emptyFilters, ...filters };
  rules = { ...defaults, ...rules };
  currency = currency || 'PEN';
  const options = data.options || {};
  const current = data.current || {}, previous = data.previous || {}, comparable = data.comparable || {};
  const locations = data.locations || [], history = data.history || [];
  const statuses = data.audit_statuses || {};
  const byLocation = Boolean(filters.warehouse_id || filters.subwarehouse_id);
  const scope = scopedRows(data, filters);
  const moneyOf = (metrics, field) => currencyValue(metrics?.money, currency, field);
  const warehouseName = id => scope.parents.get(id) ?? `Almacén ${id}`;

  // Exactitud general.
  const eriNow = current.eri ?? null, eriBefore = previous.eri ?? null;
  const eri = {
    current: eriNow, previous: eriBefore, comparable: comparable.eri ?? null,
    variation: pointChange(comparable.eri ?? null, eriBefore),
    compared: locations.filter(row => row.previous && row.metrics?.eri != null).length,
    locations: locations.filter(row => row.metrics?.eri != null).length,
    initial: current.initial_eri ?? null, reconciled: data.reconciled_eri ?? null,
    meta: rules.meta, gap: eriNow == null ? null : round2(rules.meta - eriNow),
    tone: eriTone(eriNow, rules),
    scaleMin: scaleStart([eriNow, eriBefore], rules.critico),
  };
  const counts = { planned: current.planned ?? 0, counted: current.counted ?? 0, exact: current.exact ?? 0, short: current.short ?? 0,
    over: current.over ?? 0, pending: current.pending ?? 0, progress: current.progress ?? null };
  const scopeLine = {
    warehouses: new Set(locations.map(row => row.warehouse_id)).size,
    closed: (statuses.CERRADO || 0) + (statuses.CERRADA || 0),
    open: OPEN_STATUSES.reduce((total, status) => total + (statuses[status] || 0), 0),
    skus: current.audited_skus ?? 0,
  };

  // Evolución mensual con las auditorías cerradas.
  const historyMonths = history.map(row => row.period).filter(Boolean).sort();
  const firstMonth = historyMonths[0], lastMonth = historyMonths[historyMonths.length - 1];
  let keys;
  if (filters.period) keys = [filters.period];
  else if (filters.period_from || filters.period_to) {
    keys = monthsBetween(filters.period_from || firstMonth || filters.period_to, filters.period_to || lastMonth || filters.period_from);
  } else keys = firstMonth ? monthsBetween(firstMonth, lastMonth) : [];
  const closedHistory = history.filter(row => closed(row.status));
  const closedByMonth = grouped(closedHistory, row => row.period);
  const monthTotals = new Map();
  const multiYear = keys.length > 0 && keys[0].slice(0, 4) !== keys[keys.length - 1].slice(0, 4);
  const months = keys.map(key => {
    const audits = closedByMonth.get(key) || [];
    const total = aggregateHistory(audits);
    monthTotals.set(key, total);
    return { key, label: monthLabel(key), short: monthShort(key, multiYear), eri: total.counted ? round2(total.eri) : null,
      initial: total.counted && total.initial != null ? round2(total.initial) : null, audits: audits.length, filter: { period: key } };
  });
  const evolution = { months, hasData: months.some(month => month.eri != null),
    rangeLabel: months.length ? rangeLabel(months[0].key, months[months.length - 1].key) : '' };

  // ERI por almacén (o por ubicación dentro del almacén elegido).
  let warehouses;
  if (!byLocation) {
    warehouses = [...grouped(locations, row => row.warehouse_id)].map(([id, rows]) => {
      const metrics = (data.warehouse_metrics || []).find(entry => entry.warehouse_id === id)?.metrics;
      const withPrevious = rows.filter(row => row.previous?.counted);
      // La variación compara las mismas ubicaciones: las que tienen cierre anterior y líneas contadas ahora.
      const paired = withPrevious.filter(row => row.metrics?.counted);
      const delta = paired.length ? pointChange(ratio(sum(paired, row => row.metrics.exact), sum(paired, row => row.metrics.counted)),
        ratio(sum(paired, row => row.previous.exact), sum(paired, row => row.previous.counted))) : null;
      return {
        key: String(id), name: warehouseName(id),
        current: metrics ? metrics.eri ?? null : ratio(sum(rows, row => row.metrics?.exact), sum(rows, row => row.metrics?.counted)),
        previous: ratio(sum(withPrevious, row => row.previous.exact), sum(withPrevious, row => row.previous.counted)),
        delta, partial: paired.length > 0 && paired.length < rows.length,
        audits: rows.length, counted: sum(rows, row => row.metrics?.counted), preliminary: rows.some(row => !closed(row.status)),
        filter: { warehouse_id: String(id), subwarehouse_id: '' },
      };
    });
  } else {
    warehouses = scope.matrix.map(row => ({
      key: locationKey(row), name: scope.place(row), current: row.metrics?.eri ?? null, previous: row.previous?.eri ?? null,
      delta: row.variation, partial: false, audits: 1, counted: row.metrics?.counted ?? 0, preliminary: !closed(row.status),
      filter: scope.route(row),
    }));
  }
  for (const row of warehouses) row.tone = eriTone(row.current, rules);
  warehouses.sort((a, b) => (a.current == null) - (b.current == null) || (a.current ?? 0) - (b.current ?? 0) || byName(a, b));

  // Mapa de calor: mismas filas que el ERI por almacén, una celda por mes con sus auditorías cerradas.
  const entityOf = row => byLocation ? locationKey(row) : String(row.warehouse_id);
  const cellAudits = grouped(closedHistory, row => `${entityOf(row)}|${row.period}`);
  const heatRows = warehouses.map(entity => {
    const cells = months.map(month => {
      const audits = cellAudits.get(`${entity.key}|${month.key}`) || [];
      const total = aggregateHistory(audits);
      const value = total.counted ? round2(total.eri) : null;
      return { key: month.key, eri: value, audits: audits.length, tone: eriTone(value, rules), filter: { ...entity.filter, period: month.key } };
    });
    return { key: entity.key, name: entity.name, filter: entity.filter, cells,
      below: cells.filter(cell => cell.eri != null && cell.eri < rules.meta).length, withData: cells.filter(cell => cell.eri != null).length };
  });
  const heatmap = { columns: months.map(({ key, label, short }) => ({ key, label, short })), rows: heatRows, reading: null };

  // Desviación valorizada por almacén y por familia, en la moneda visible.
  const deviationRow = (key, name, metrics, filter) => {
    const short = moneyOf(metrics, 'shortage'), over = moneyOf(metrics, 'surplus');
    const net = moneyOf(metrics, 'net') ?? (short == null && over == null ? null : (over ?? 0) - (short ?? 0));
    return { key, name, short, over, net, filter };
  };
  const byWarehouse = (byLocation
    ? scope.matrix.map(row => deviationRow(locationKey(row), scope.place(row), row.metrics, scope.route(row)))
    : (data.warehouse_metrics || []).map(entry => deviationRow(String(entry.warehouse_id), warehouseName(entry.warehouse_id), entry.metrics,
      { warehouse_id: String(entry.warehouse_id), subwarehouse_id: '' })))
    .filter(row => row.short != null || row.over != null)
    .sort((a, b) => (b.short ?? 0) - (a.short ?? 0) || (b.over ?? 0) - (a.over ?? 0) || byName(a, b));

  const concentration = (data.concentration || []).filter(row => row.currency === currency);
  const shortageOf = row => Number(row.shortage) || 0, surplusOf = row => Number(row.surplus) || 0;
  const families = new Map();
  for (const row of concentration) {
    const family = row.family || 'Sin familia';
    const item = families.get(family) || { key: family, name: family, short: 0, over: 0, filter: { family } };
    item.short += shortageOf(row);
    item.over += surplusOf(row);
    families.set(family, item);
  }
  const rankedFamilies = [...families.values()].sort((a, b) => b.short - a.short || b.over - a.over || byName(a, b));
  // Seis familias y el resto agrupado; si solo sobra una, se muestra con su nombre.
  const topFamilies = rankedFamilies.length <= 7 ? rankedFamilies : rankedFamilies.slice(0, 6);
  const otherFamilies = rankedFamilies.slice(topFamilies.length);
  const byFamily = topFamilies.map(row => ({ ...row }));
  if (otherFamilies.length) byFamily.push({ key: '__other', name: `Otras ${otherFamilies.length} familias`,
    short: sum(otherFamilies, row => row.short), over: sum(otherFamilies, row => row.over), filter: null });
  for (const row of byFamily) row.net = row.over - row.short;
  const deviation = { byWarehouse, byFamily, totals: { short: moneyOf(current, 'shortage'), over: moneyOf(current, 'surplus'),
    net: moneyOf(current, 'net'), absolute: moneyOf(current, 'absolute') } };

  // SKU que explican la desviación (misma base que los montos actuales).
  const products = new Map(), productsLower = new Map();
  for (const product of data.products || []) {
    if (!products.has(product.code)) products.set(product.code, product);
    const lower = String(product.code).toLowerCase();
    if (!productsLower.has(lower)) productsLower.set(lower, product);
  }
  const codes = new Map();
  for (const row of concentration) {
    const item = codes.get(row.code) || { code: row.code, description: row.description || '', family: row.family || 'Sin familia', short: 0, over: 0 };
    item.short += shortageOf(row);
    item.over += surplusOf(row);
    if (!item.description && row.description) item.description = row.description;
    codes.set(row.code, item);
  }
  const ranked = [...codes.values()].map(row => ({ ...row, absolute: row.short + row.over }))
    .sort((a, b) => b.absolute - a.absolute || byCode(a.code, b.code));
  const totalAbsolute = sum(ranked, row => row.absolute);
  let running = 0, count80 = null;
  const skuRows = ranked.map((row, index) => {
    running += row.absolute;
    const reached = totalAbsolute ? running / totalAbsolute * 100 : 0;
    if (count80 == null && totalAbsolute && reached >= 80 - 1e-9) count80 = index + 1;
    const product = products.get(row.code) || productsLower.get(String(row.code).toLowerCase());
    return {
      rank: index + 1, code: row.code, description: row.description || product?.description || '', family: row.family,
      short: row.short, over: row.over, absolute: row.absolute, type: row.short >= row.over ? 'short' : 'over',
      share: totalAbsolute ? round2(row.absolute / totalAbsolute * 100) : 0, cumulative: round2(reached),
      audits: product?.audits ?? null, differences: product?.differences ?? null, productId: product?.product_id ?? null,
      filter: { sku: row.code },
    };
  });
  const skus = { rows: skuRows, count80, total: skuRows.length, totalAbsolute };

  // Indicadores económicos frente al cierre anterior (mismas ubicaciones) y su tendencia mensual.
  const kpi = field => {
    const value = moneyOf(current, field), prior = moneyOf(previous, field), comp = moneyOf(comparable, field);
    const trend = months.map(month => currencyValue(monthTotals.get(month.key)?.money, currency, field));
    return { value, previous: prior, comparable: comp, history: trend };
  };
  const relative = item => ({ ...item, change: item.previous && item.comparable != null ? round2((item.comparable - item.previous) / item.previous * 100) : null });
  const netKpi = kpi('net');
  const kpis = {
    short: { ...relative(kpi('shortage')), lines: current.short ?? 0 },
    over: { ...relative(kpi('surplus')), lines: current.over ?? 0 },
    net: { ...netKpi, change: netKpi.previous != null && netKpi.comparable != null ? round2(netKpi.comparable - netKpi.previous) : null,
      lines: current.differences ?? 0 },
    stock: { value: currencyValue(data.stock?.money, currency), skus: data.stock?.sku_count ?? null,
      coverage: moneyOf(current, 'coverage'), lines: current.short ?? 0 },
  };

  // Auditorías en curso: días abiertos y días sin actividad, en calendario de Lima.
  const today = limaDate(now);
  const openAudits = history.filter(row => OPEN_STATUSES.includes(row.status)).map(row => {
    const stage = stageOf(row.status);
    const started = row.date || null;
    const daysOpen = Math.max(0, daysBetween(started, today) ?? 0);
    const lastActivity = row.last_activity || null;
    const idle = lastActivity ? daysBetween(limaDate(lastActivity), today) : null;
    const idleDays = idle == null ? daysOpen : Math.max(0, idle);
    const name = scope.name(row);
    return {
      id: row.id, number: row.number, name, responsible: row.responsible || '', status: row.status, stage: stage.stage,
      stageLabel: stage.label, progress: row.metrics?.progress ?? null, started, daysOpen, lastActivity, idleDays,
      stale: idleDays >= rules.stale, filter: { ...scope.route(row), audit_id: String(row.id) }, audit: { ...row, name },
    };
  }).sort((a, b) => Number(b.stale) - Number(a.stale) || b.idleDays - a.idleDays || byCode(a.number, b.number));

  const view = {
    filters, periodLabel: periodLabel(filters, options, now), locationLabel: locationLabel(filters, options), byLocation, scope,
    currency, symbol: currencySymbol(currency), eri, counts, scopeLine, evolution, warehouses, heatmap, deviation, skus, kpis, openAudits,
  };
  heatmap.reading = buildHeatReading(view, rules);
  return view;
}
