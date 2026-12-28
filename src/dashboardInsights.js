// Alertas, lectura del periodo y notas de calidad de datos del dashboard 360°.
// Módulo puro: recibe la vista de dashboardModel, pero no lo importa (dashboardModel usa buildHeatReading).
import { closed, currencySymbol, currencyValue, decimal, defaults, integer, joinNames, locationKey, money, percentage, plural,
  pointChange } from './dashboardData';
import { eriTone, severity } from './dashboardTheme';

const capitalize = text => text ? text[0].toUpperCase() + text.slice(1) : '';
const points = value => `${decimal(Math.abs(value))} pp`;
// Meta sin decimales sobrantes: 98 %, 97.5 %.
const metaText = meta => `${Number.isInteger(meta) ? integer(meta) : decimal(meta, String(meta).split('.')[1]?.length > 1 ? 2 : 1)} %`;
// Participación entera, salvo que redondear a 100 % exagere el dato.
const shareText = value => Math.round(value) === 100 && value < 100 - 1e-9 ? `${decimal(Math.floor(value * 10) / 10)} %` : `${integer(value)} %`;
// Una caída visible a un decimal (las de 0.0 pp no se reportan).
const visibleDrop = variation => variation != null && variation < 0 && decimal(Math.abs(variation)) !== '0.0' ? Math.abs(variation) : null;

const units = {
  warehouse: { many: 'almacenes', none: 'ningún almacén', all: 'todos los almacenes', the: 'Los', each: 'cada uno' },
  location: { many: 'ubicaciones', none: 'ninguna ubicación', all: 'todas las ubicaciones', the: 'Las', each: 'cada una' },
};
const unitOf = view => view?.byLocation ? units.location : units.warehouse;

// Máximo de alertas individuales por tipo de SKU; el resto se resume en una sola.
const SKU_ALERTS = 3;

export function buildAlerts(data, view, rules, currency) {
  if (!data || !view) return [];
  rules = { ...defaults, ...rules };
  const alerts = [];
  const add = (alert, group, weight = 0) => alerts.push({ ...alert, group, weight });

  // Exactitud por ubicación; una caída se suma a la alerta de exactitud de la misma ubicación.
  for (const row of view.scope.matrix) {
    const eri = row.metrics?.eri ?? null;
    const tone = eriTone(eri, rules);
    const filter = view.scope.route(row);
    const drop = visibleDrop(row.variation);
    if (tone === 'critical' || tone === 'serious') {
      let detail = `${percentage(eri)} en la auditoría ${row.number}${closed(row.status) ? '' : ' (en curso)'}, ${decimal(rules.meta - eri)} pp bajo la meta.`;
      if (drop != null) detail += ` Bajó ${points(drop)} frente a su cierre anterior.`;
      add({ id: `eri:${locationKey(row)}`, severity: tone === 'critical' ? 'critical' : 'high',
        title: tone === 'critical' ? `Exactitud crítica en ${row.name}` : `Exactitud en alerta en ${row.name}`, detail, filter }, 0, rules.meta - eri);
    } else if (drop != null) {
      add({ id: `drop:${locationKey(row)}`, severity: row.variation <= -2 ? 'high' : 'medium', title: `${row.name} bajó ${points(drop)}`,
        detail: `Pasó de ${percentage(row.previous?.eri)} a ${percentage(eri)} frente a su cierre anterior.`, filter }, 1, drop);
    }
  }

  // Auditorías abiertas sin avance o con conteo lento.
  for (const item of view.openAudits) {
    if (item.stale) {
      add({ id: `stale:${item.id}`, severity: 'high', title: `${item.number} sin avance hace ${plural(item.idleDays, 'día', 'días')}`,
        detail: `${item.name} · etapa de ${item.stageLabel.toLowerCase()}`, filter: item.filter }, 2, item.idleDays);
    } else if (item.status === 'EN_PROCESO' && item.progress != null && item.progress < rules.progress && item.daysOpen >= rules.stale) {
      add({ id: `slow:${item.id}`, severity: 'medium', title: `${item.number} avanza lento`,
        detail: `${item.name} · ${percentage(item.progress)} contado en ${plural(item.daysOpen, 'día', 'días')}`, filter: item.filter }, 3, item.daysOpen);
    }
  }

  // SKU con desviación alta en la moneda visible; si además es reincidente, se dice en la misma alerta.
  const products = new Map((data.products || []).map(product => [product.code, product]));
  const differencesOf = product => product.differences ?? Math.max(product.shortages || 0, product.surpluses || 0);
  const covered = new Set();
  const high = view.skus.rows.filter(row => row.absolute > 0 && row.absolute >= rules.highValue);
  const shown = high.length > SKU_ALERTS + 1 ? high.slice(0, SKU_ALERTS) : high;
  for (const row of shown) {
    const product = products.get(row.code);
    let detail = capitalize([row.description, row.type === 'short' ? 'faltante' : 'excedente'].filter(Boolean).join(' · '));
    if (product && differencesOf(product) >= rules.recurrence) {
      covered.add(row.code);
      detail += ` · con diferencias en ${integer(differencesOf(product))} de ${plural(product.audits, 'auditoría cerrada', 'auditorías cerradas')}`;
    }
    add({ id: `sku:${row.code}`, severity: 'high', title: `Desviación de ${money(row.absolute, currency)} en ${row.code}`, detail, filter: row.filter }, 4, row.absolute);
  }
  if (high.length > shown.length) {
    const rest = high.slice(shown.length);
    add({ id: 'sku:others', severity: 'high', title: `Otros ${integer(rest.length)} SKU superan ${money(rules.highValue, currency)} de desviación`,
      detail: `En conjunto suman ${money(rest.reduce((total, row) => total + row.absolute, 0), currency)}; revísalos en la tabla de SKU.`, filter: null }, 5);
  }

  // SKU reincidentes en auditorías cerradas: faltantes primero; un SKU genera una sola alerta.
  const shortValue = product => currencyValue(product.shortage, currency) ?? 0;
  const recurrent = { short: [], over: [] };
  for (const product of data.products || []) {
    if (covered.has(product.code)) continue;
    if (product.shortages >= rules.recurrence) recurrent.short.push(product);
    else if (product.surpluses >= rules.recurrence) recurrent.over.push(product);
  }
  for (const [kind, field, word, level] of [['short', 'shortages', 'faltantes', 'high'], ['over', 'surpluses', 'excedentes', 'medium']]) {
    const list = recurrent[kind].sort((a, b) => b[field] - a[field] || shortValue(b) - shortValue(a) || String(a.code).localeCompare(String(b.code), 'es', { numeric: true }));
    const visible = list.length > SKU_ALERTS + 1 ? list.slice(0, SKU_ALERTS) : list;
    for (const product of visible) {
      add({ id: `recurrent:${product.code}`, severity: level, title: `${product.code} con ${word} en ${plural(product[field], 'auditoría', 'auditorías')}`,
        detail: [product.description, product.family].filter(Boolean).join(' · '), filter: { sku: product.code } }, 6, product[field]);
    }
    if (list.length > visible.length) {
      add({ id: `recurrent:${kind}:others`, severity: level, title: `Otros ${integer(list.length - visible.length)} SKU con ${word} reincidentes`,
        detail: `Tuvieron ${word} en ${integer(rules.recurrence)} o más auditorías cerradas del periodo.`, filter: null }, 7);
    }
  }

  // Almacenes activos sin ninguna auditoría.
  for (const id of data.no_audits || []) {
    add({ id: `none:${id}`, severity: 'info', title: `${view.scope.parents.get(id) ?? `Almacén ${id}`} sin auditorías registradas`,
      detail: 'Todavía no tiene conteos en el sistema.', filter: { warehouse_id: String(id), subwarehouse_id: '' } }, 8);
  }

  // Mejora sostenida: los tres últimos cierres del mismo tipo subieron uno tras otro.
  for (const row of view.scope.matrix) {
    const last = (data.history || []).filter(item => item.warehouse_id === row.warehouse_id && (item.subwarehouse_id || null) === (row.subwarehouse_id || null)
      && item.type === row.type && closed(item.status) && item.metrics?.eri != null).slice(-3);
    if (last.length === 3 && last[0].metrics.eri < last[1].metrics.eri && last[1].metrics.eri < last[2].metrics.eri) {
      const rise = pointChange(last[2].metrics.eri, last[0].metrics.eri);
      add({ id: `up:${locationKey(row)}`, severity: 'info', title: `${row.name} mejoró en sus tres últimos cierres`,
        detail: `Subió ${points(rise)} desde ${percentage(last[0].metrics.eri)}.`, filter: view.scope.route(row) }, 9, rise);
    }
  }

  const order = alert => severity[alert.severity]?.order ?? 9;
  return alerts.sort((a, b) => order(a) - order(b) || a.group - b.group || b.weight - a.weight || a.title.localeCompare(b.title, 'es'))
    .map(({ id, severity: level, title, detail, filter }) => ({ id, severity: level, title, detail, filter }));
}

function accuracySentence(view) {
  const { current, variation, meta, previous } = view.eri;
  const trend = variation == null ? 'none' : variation > 0.05 ? 'up' : variation < -0.05 ? 'down' : 'flat';
  const head = { up: `La exactitud subió ${points(variation ?? 0)}`, down: `La exactitud bajó ${points(variation ?? 0)}`,
    flat: 'La exactitud se mantuvo estable', none: `La exactitud es de ${percentage(current)}` }[trend];
  const unit = unitOf(view);
  const rows = view.warehouses.filter(row => row.current != null);
  const compliance = rows.length > 1;
  const meeting = rows.filter(row => row.current >= meta);
  const [k, n] = [meeting.length, rows.length];
  if (current >= meta) {
    const verb = { up: previous != null && previous >= meta ? 'sigue cumpliendo' : 'ya cumple', down: 'aún cumple', flat: 'cumple', none: 'cumple' }[trend];
    let text = `${head}${trend === 'down' ? ', pero' : ' y'} ${verb} la meta de ${metaText(meta)}`;
    if (compliance && k === n) text += ` en ${unit.all}`;
    else if (compliance) {
      const who = k === 0 ? `${unit.none} la cumple` : k === 1 ? `solo ${meeting[0].name} la cumple` : `solo ${k} de ${n} ${unit.many} la cumplen`;
      text += trend === 'down' ? ` y ${who} por separado` : `, aunque ${who} por separado`;
    }
    return `${text}.`;
  }
  const gap = decimal(meta - current) === '0.0' ? 'apenas bajo la meta' : `${decimal(meta - current)} pp bajo la meta`;
  let text = trend === 'up' || trend === 'flat' ? `${head}, pero sigue ${gap}` : `${head} y queda ${gap}`;
  if (compliance) {
    const who = k === 0 ? `${unit.none} la cumple` : k === n ? `aun así, ${unit.all} la cumplen por separado`
      : k === 1 ? `solo ${meeting[0].name} la cumple` : `solo ${k} de ${n} ${unit.many} la cumplen`;
    text += `; ${who}`;
  }
  return `${text}.`;
}

function economySentence(view) {
  const rows = view.deviation.byWarehouse;
  if (!rows.length && view.deviation.totals.short == null) return '';
  const total = rows.reduce((value, row) => value + (row.short || 0), 0);
  if (!(total > 0)) return `No hay faltantes valorizados en ${view.symbol}.`;
  if (rows.length === 1) return `Los faltantes valorizados suman ${money(total, view.currency)}.`;
  const withShort = rows.filter(row => row.short > 0);
  // Con solo dos filas, nombrar a ambas diría lo obvio (100 %): se nombra la mayor.
  const top = withShort.slice(0, withShort.length >= 2 && rows.length > 2 ? 2 : 1);
  const share = shareText(top.reduce((value, row) => value + row.short, 0) / total * 100);
  return `${joinNames(top.map(row => row.name))} ${top.length > 1 ? 'concentran' : 'concentra'} el ${share} de los faltantes valorizados en ${view.symbol}.`;
}

function followUpSentence(view, rules) {
  const open = view.openAudits;
  const stale = open.filter(item => item.stale).length;
  if (!stale) return '';
  const days = `al menos ${plural(rules.stale, 'día', 'días')} sin avance`;
  if (open.length === 1) return `La única auditoría en curso lleva ${days}.`;
  if (stale === open.length) return `Las ${integer(open.length)} auditorías en curso llevan ${days}.`;
  return `${integer(stale)} de las ${integer(open.length)} auditorías en curso ${stale === 1 ? 'lleva' : 'llevan'} ${days}.`;
}

// Lectura del periodo: de una a tres frases en texto plano.
export function buildReading(data, view, rules, currency) {
  if (!view) return '';
  rules = { ...defaults, ...rules };
  const sentences = [view.eri.current == null ? 'Todavía no hay registros contados para esta selección.' : accuracySentence(view)];
  if (view.eri.current != null) sentences.push(economySentence(view));
  sentences.push(followUpSentence(view, rules));
  return sentences.filter(Boolean).join(' ');
}

export function buildQuality(data, view, rules, currency, currencies) {
  if (!data || !view) return [];
  const items = [];
  const add = (id, text) => items.push({ id, text });
  const current = data.current || {};
  const list = currencies?.length ? currencies : [currency || view.currency];
  const symbol = currencySymbol(currency || view.currency);
  const count = value => Number(value) || 0;

  const coverage = currencyValue(current.money, currency || view.currency, 'coverage');
  if (coverage != null) add('coverage', `El conteo cubre el ${percentage(coverage)} del valor programado${list.length > 1 ? ` en ${symbol}` : ''}.`);
  const unvalued = count(current.unvalued);
  if (unvalued) add('unvalued', unvalued === 1 ? '1 registro auditado no tiene costo o moneda válidos y no suma a los montos.'
    : `${integer(unvalued)} registros auditados no tienen costo o moneda válidos y no suman a los montos.`);
  const stockUnvalued = count(data.stock?.unvalued);
  if (stockUnvalued) add('stock-unvalued', stockUnvalued === 1 ? '1 registro del stock vigente no tiene valorización.'
    : `${integer(stockUnvalued)} registros del stock vigente no tienen valorización.`);
  const noUnit = count(current.unknown_unit);
  if (noUnit) add('unknown-unit', noUnit === 1 ? '1 registro auditado no tiene unidad de medida.' : `${integer(noUnit)} registros auditados no tienen unidad de medida.`);

  const counted = count(current.counted), initialCounted = count(current.initial_counted);
  if (counted && current.initial_eri == null) {
    add('initial', initialCounted === 0 ? `El ERI inicial no está disponible: ninguno de los ${integer(counted)} registros contados tiene su primer conteo registrado.`
      : initialCounted < counted ? `El ERI inicial no está disponible: solo ${integer(initialCounted)} de ${integer(counted)} registros tienen su primer conteo registrado.`
        : 'El ERI inicial no está disponible para esta selección.');
  }

  const missing = (data.no_audits || []).map(id => view.scope.parents.get(id) ?? `Almacén ${id}`);
  if (missing.length === 1) add('no-audits', `${missing[0]} no tiene auditorías registradas.`);
  else if (missing.length > 1) add('no-audits', missing.length <= 5 ? `${joinNames(missing)} no tienen auditorías registradas.`
    : `${integer(missing.length)} almacenes activos no tienen auditorías registradas.`);

  // Subalmacenes activos del alcance sin una auditoría cerrada en la selección (no aplica a una sola auditoría).
  const filters = view.filters || {};
  if (!filters.audit_id) {
    const activeWarehouses = new Set((data.options?.warehouses || []).filter(row => row.active !== false).map(row => row.id));
    const subId = String(filters.subwarehouse_id ?? ''), warehouseId = String(filters.warehouse_id ?? '');
    const subs = (data.options?.subwarehouses || []).filter(sub => sub.active !== false && activeWarehouses.has(sub.warehouse_id)
      && (subId ? String(sub.id) === subId : !warehouseId || String(sub.warehouse_id) === warehouseId));
    const withClosed = new Set((data.history || []).filter(row => closed(row.status) && row.subwarehouse_id).map(row => row.subwarehouse_id));
    const without = subs.filter(sub => !withClosed.has(sub.id));
    if (without.length === 1 && subs.length === 1) add('subwarehouses', `${without[0].name} no tiene una auditoría cerrada en este periodo.`);
    else if (without.length === 1) add('subwarehouses', '1 subalmacén no tiene una auditoría cerrada en este periodo.');
    else if (without.length > 1) add('subwarehouses', `${integer(without.length)} subalmacenes no tienen una auditoría cerrada en este periodo.`);
  }

  const { compared, locations } = view.eri;
  if (compared < locations) {
    if (compared === 0) add('compared', locations === 1 ? 'Esta ubicación no tiene un cierre anterior del mismo tipo, así que no hay variación del ERI.'
      : `Ninguna de las ${integer(locations)} ubicaciones tiene un cierre anterior del mismo tipo, así que no hay variación del ERI.`);
    else add('compared', `La variación del ERI compara solo ${integer(compared)} de ${integer(locations)} ubicaciones: el resto no tiene un cierre anterior del mismo tipo.`);
  }

  add('currency', list.length > 1 ? `Hay montos en ${joinNames(list.map(currencySymbol))}; cada moneda se muestra por separado, sin conversión.`
    : 'Los montos se muestran en su moneda original, sin conversión.');
  return items;
}

// Frase del mapa de calor: quién estuvo más meses bajo la meta.
export function buildHeatReading(view, rules) {
  const rows = (view?.heatmap?.rows || []).filter(row => row.withData > 0);
  if (!rows.length) return null;
  const unit = unitOf(view);
  const most = Math.max(...rows.map(row => row.below));
  if (most === 0) {
    if (rows.length > 1) return `${capitalize(unit.all)} estuvieron en meta en los meses con auditoría.`;
    const [row] = rows;
    return row.withData === 1 ? `${row.name} estuvo en meta en su único mes con auditoría.` : `${row.name} estuvo en meta en los ${integer(row.withData)} meses con auditoría.`;
  }
  const top = rows.filter(row => row.below === most);
  if (top.length === 1) {
    const [row] = top;
    if (row.withData === most) return most === 1 ? `${row.name} estuvo bajo la meta en su único mes con auditoría.`
      : `${row.name} estuvo bajo la meta en los ${integer(most)} meses con auditoría.`;
    return `${row.name} estuvo bajo la meta en ${integer(most)} de los ${integer(row.withData)} meses con auditoría.`;
  }
  const months = plural(most, 'mes', 'meses');
  if (top.length === 2) return `${joinNames(top.map(row => row.name))} estuvieron bajo la meta en ${months} cada uno.`;
  const subject = top.length === rows.length ? `${unit.the} ${integer(top.length)} ${unit.many}` : `${integer(top.length)} ${unit.many}`;
  return `${subject} estuvieron bajo la meta en ${months} ${unit.each}.`;
}
