// Modelo del reporte de diferencias valorizadas: PDF con gráficos, imagen del resumen, correo y Excel.
import { renderChartImage } from './dashboardCharts';
import { money as currencyMoney, monthLabel, percentage, signedMoney } from './dashboardData';
import { reportCharts } from './reportCharts';

const number = (value, digits = 2) => Number(value || 0).toLocaleString('es-PE', { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const amount = value => number(value);
export const units = value => number(value, Number.isInteger(Number(value || 0)) ? 0 : 2);
const currencyOf = item => (item?.currency || 'PEN').toUpperCase();
const sumBy = (list, field) => (list || []).reduce((sum, item) => sum + (Number(item[field]) || 0), 0);

// Monedas con líneas contadas, de mayor a menor diferencia (la primera es la principal del reporte).
export function currenciesOf(data) {
  const rows = (data?.valuation_by_currency || []).filter(row => Number(row.counted_lines) > 0);
  const sorted = [...rows].sort((a, b) => (b.shortage_value + b.surplus_value) - (a.shortage_value + a.surplus_value));
  return sorted.length ? sorted : [{ currency: 'PEN', shortage_value: 0, surplus_value: 0, difference_value: 0, system_value: 0, physical_value: 0, counted_lines: 0, unvalued_lines: 0 }];
}
// Montos por moneda en una sola línea: «S/ 1,250.00 · US$ 80.00».
export const perCurrency = (rows, field, format = currencyMoney) => rows.map(row => format(row[field], row.currency)).join(' · ');

function scopeOf(applied, warehouses) {
  const store = warehouses.find(w => String(w.id) === String(applied.warehouse));
  return {
    warehouse: store ? `${store.code} · ${store.name}` : 'Todos los almacenes',
    period: applied.period ? monthLabel(applied.period) : 'Todos los periodos',
  };
}

// Modelo del reporte para el PDF, la imagen del resumen y el correo.
export async function buildReport(data, applied, warehouses) {
  const valuations = currenciesOf(data);
  const codes = valuations.map(row => row.currency);
  const many = codes.length > 1;
  const main = valuations[0];
  const scope = scopeOf(applied, warehouses);
  const shortages = data.top_shortages || [];
  const surpluses = data.top_surpluses || [];
  const families = data.family_summary || [];
  const failures = data.factory_failures || [];
  const unvalued = sumBy(valuations, 'unvalued_lines');
  const counted = Number(data.counted_lines || 0);

  const cards = [
    { label: 'Registros contados', value: units(counted), tone: 'brand', foot: unvalued ? `${units(unvalued)} sin costo registrado` : 'Todos con costo registrado' },
    { label: 'Faltantes valorizados', value: perCurrency(valuations, 'shortage_value'), tone: 'critical', foot: 'Total del filtro' },
    { label: 'Sobrantes valorizados', value: perCurrency(valuations, 'surplus_value'), tone: 'over', foot: 'Total del filtro' },
    { label: 'Diferencia neta', value: perCurrency(valuations, 'difference_value', signedMoney), tone: 'brand',
      foot: `Sistema ${perCurrency(valuations, 'system_value')}` },
  ];

  // Lectura del periodo en la moneda principal.
  const mainShort = shortages.filter(item => currencyOf(item) === main.currency);
  const mainFamilies = families.filter(row => currencyOf(row) === main.currency && Number(row.shortage_value) > 0)
    .sort((a, b) => b.shortage_value - a.shortage_value);
  const reading = [
    `Se contaron ${units(counted)} registros en ${applied.warehouse ? `el almacén ${scope.warehouse}` : 'todos los almacenes'}`
      + ` (${scope.period.toLocaleLowerCase('es-PE')}).`,
    `Faltantes por ${currencyMoney(main.shortage_value, main.currency)} y sobrantes por ${currencyMoney(main.surplus_value, main.currency)}:`
      + ` diferencia neta de ${signedMoney(main.difference_value, main.currency)}.`,
    mainFamilies[0] && main.shortage_value > 0
      ? `La línea ${mainFamilies[0].family} concentra el ${percentage(mainFamilies[0].shortage_value / main.shortage_value * 100)} del faltante.` : '',
    mainShort[0] ? `El mayor faltante es ${mainShort[0].code} · ${mainShort[0].description} (${currencyMoney(mainShort[0].value, main.currency)}).` : '',
    many ? `También hay diferencias en ${codes.slice(1).join(', ')}: se muestran por separado.` : '',
  ].filter(Boolean).join(' ');

  const alerts = [];
  if (!sumBy(valuations, 'shortage_value') && !sumBy(valuations, 'surplus_value')) {
    alerts.push({ tone: 'good', level: 'Informativa', title: 'Sin diferencias valorizadas', detail: 'El conteo coincide en valor con el sistema para este filtro.' });
  }
  for (const valuation of valuations) {
    const top = shortages.find(item => currencyOf(item) === valuation.currency);
    if (!top || !valuation.shortage_value) continue;
    const share = top.value / valuation.shortage_value * 100;
    alerts.push({ tone: share >= 30 ? 'critical' : 'serious', level: share >= 30 ? 'Crítica' : 'Alta',
      title: `${top.code} explica el ${percentage(share)} del faltante${many ? ` en ${valuation.currency}` : ''}`,
      detail: `${top.description}: ${units(top.units)} unidades por ${currencyMoney(top.value, valuation.currency)}. Priorizar reconteo y causa.` });
  }
  if (unvalued) alerts.push({ tone: 'warning', level: 'Media', title: `${units(unvalued)} registros sin costo`,
    detail: 'No suman en la valorización: revisa los costos en la base de stock vigente.' });
  if (failures.length) alerts.push({ tone: 'warning', level: 'Media', title: `${failures.length} ${failures.length === 1 ? "producto" : "productos"} con falla de fábrica`,
    detail: failures.slice(0, 3).map(item => `${item.code} (${units(item.lines)} registros)`).join(' · ') });

  const charts = await Promise.all(reportCharts(data, codes).map(async chart => ({
    title: chart.title, subtitle: chart.subtitle, half: chart.half,
    // Los gráficos que van de a dos se dibujan más angostos para que el texto se lea igual al reducirlos.
    image: await renderChartImage(chart, chart.half ? { width: 640 } : undefined).catch(() => null),
  })));

  const withCurrency = (head, at) => many ? [...head.slice(0, at), 'Moneda', ...head.slice(at)] : head;
  const itemRow = item => [item.code, item.description, item.family, ...(many ? [currencyOf(item)] : []), units(item.units), amount(item.value)];
  return {
    title: 'Reporte de diferencias valorizadas', filename: 'ISAMISA_Diferencias_valorizadas', issued: new Date(),
    period: scope.period, subtitle: `${scope.warehouse} · ${scope.period}`,
    cards, reading, alerts, charts,
    tables: [
      { title: 'Productos con mayor faltante', head: withCurrency(['Código', 'Descripción', 'Línea', 'Unidades', 'Valor'], 3), body: shortages.map(itemRow) },
      { title: 'Productos con mayor sobrante', head: withCurrency(['Código', 'Descripción', 'Línea', 'Unidades', 'Valor'], 3), body: surpluses.map(itemRow) },
      { title: 'Resumen por línea', head: withCurrency(['Línea', 'Faltante unidades', 'Faltante valor', 'Sobrante unidades', 'Sobrante valor'], 1),
        body: families.map(row => [row.family, ...(many ? [currencyOf(row)] : []), units(row.shortage_units), amount(row.shortage_value), units(row.surplus_units), amount(row.surplus_value)]) },
      ...(failures.length ? [{ title: 'Fallas de fábrica', head: withCurrency(['Código', 'Descripción', 'Línea', 'Registros', 'Valor'], 3),
        body: failures.map(item => [item.code, item.description, item.family, ...(many ? [currencyOf(item)] : []), units(item.lines), amount(item.value)]) }] : []),
      { title: 'Alcance del reporte', head: ['Filtro', 'Selección'], body: [['Almacén', scope.warehouse], ['Periodo', scope.period], ['Monedas', codes.join(', ')]] },
    ].filter(table => table.body.length),
  };
}

export async function exportExcel(data, applied, warehouses) {
  const { exportWorkbook } = await import('./dashboardExport');
  const scope = scopeOf(applied, warehouses);
  const item = item => [item.code, item.description, item.family, currencyOf(item), Number(item.units) || 0, Number(item.value) || 0];
  const head = ['Código', 'Descripción', 'Línea', 'Moneda', 'Unidades', 'Valor'];
  await exportWorkbook('ISAMISA_Diferencias_valorizadas', [['Almacén', scope.warehouse], ['Periodo', scope.period], ['Emitido', new Date().toLocaleString('es-PE')]], [
    ['Resumen por moneda', [['Moneda', 'Registros contados', 'Valor sistema', 'Valor físico', 'Faltante valor', 'Sobrante valor', 'Diferencia neta'],
      ...currenciesOf(data).map(row => [row.currency, row.counted_lines, row.system_value, row.physical_value, row.shortage_value, row.surplus_value, row.difference_value])]],
    ['Faltantes', [head, ...(data.top_shortages || []).map(item)]],
    ['Sobrantes', [head, ...(data.top_surpluses || []).map(item)]],
    ['Líneas', [['Línea', 'Moneda', 'Faltante unidades', 'Faltante valor', 'Sobrante unidades', 'Sobrante valor'],
      ...(data.family_summary || []).map(row => [row.family, currencyOf(row), row.shortage_units, row.shortage_value, row.surplus_units, row.surplus_value])]],
    ['Fallas de fábrica', [['Código', 'Descripción', 'Línea', 'Moneda', 'Registros', 'Valor'], ...(data.factory_failures || []).map(row => [row.code, row.description, row.family, currencyOf(row), row.lines, row.value])]],
  ]);
}
