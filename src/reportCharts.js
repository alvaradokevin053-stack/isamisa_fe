// Gráficos del reporte de diferencias valorizadas (solo para exportar: PDF, imagen del resumen y correo).
// Se dibujan con renderChartImage, por moneda, para no sumar soles con dólares en el mismo eje.
import { compactMoney, currencySymbol, money } from './dashboardData';
import { palette } from './dashboardTheme';

const font = 'Montserrat, system-ui, sans-serif';
const grid = { left: 8, right: 24, top: 8, bottom: 8, outerBoundsMode: 'same', outerBoundsContain: 'axisLabel' };
const quiet = { axisTick: { show: false }, axisLine: { show: false } };
const valueAxis = currency => ({
  type: 'value', min: 0, splitNumber: 4, splitLine: { lineStyle: { color: '#eef2f6' } }, ...quiet,
  axisLabel: { color: palette.muted, fontFamily: font, fontSize: 11, showMaxLabel: false, hideOverlap: true, formatter: value => compactMoney(value, currency) },
});
const categoryAxis = names => ({
  type: 'category', inverse: true, data: names, ...quiet,
  axisLabel: { color: palette.ink, fontFamily: font, fontSize: 12, width: 210, overflow: 'truncate', margin: 12 },
});
const barLabel = currency => ({
  show: true, position: 'right', distance: 6, color: palette.ink, fontFamily: font, fontSize: 11, fontWeight: 600,
  formatter: params => (params.value > 0 ? compactMoney(params.value, currency) : ''),
});
const heightFor = rows => Math.max(200, rows * 34 + 40);
const productName = item => `${item.code} · ${item.description || ''}`.trim();
const suffix = (currency, many) => (many ? ` (${currency})` : '');

// Diez productos con mayor diferencia (faltante o sobrante) en una moneda.
function productChart(kind, items, currency, many) {
  const shortage = kind === 'shortage';
  const color = shortage ? palette.short : palette.over;
  const largest = Math.max(1, ...items.map(item => Number(item.value) || 0));
  return {
    title: `${shortage ? 'Productos con mayor faltante' : 'Productos con mayor sobrante'}${suffix(currency, many)}`,
    subtitle: `Valor de la diferencia en ${currencySymbol(currency)}, de mayor a menor. Total de estos ${items.length}: ${money(items.reduce((sum, item) => sum + (Number(item.value) || 0), 0), currency)}.`,
    legend: [{ label: shortage ? 'Faltante valorizado' : 'Sobrante valorizado', color }],
    half: true,
    height: heightFor(items.length),
    option: {
      grid,
      xAxis: { ...valueAxis(currency), max: largest * 1.18 },
      yAxis: categoryAxis(items.map(productName)),
      series: [{ type: 'bar', barMaxWidth: 16, label: barLabel(currency), itemStyle: { color, borderRadius: [0, 6, 6, 0] },
        data: items.map(item => Number(item.value) || 0) }],
    },
  };
}

// Faltante y sobrante por familia, en barras agrupadas.
function familyChart(rows, currency, many) {
  const largest = Math.max(1, ...rows.map(row => Math.max(Number(row.shortage_value) || 0, Number(row.surplus_value) || 0)));
  const bar = (name, color, field) => ({
    name, type: 'bar', barMaxWidth: 12, barGap: '30%', barCategoryGap: '38%', label: barLabel(currency),
    itemStyle: { color, borderRadius: [0, 6, 6, 0] }, data: rows.map(row => Number(row[field]) || 0),
  });
  return {
    title: `Diferencias por familia${suffix(currency, many)}`,
    subtitle: `Faltantes y sobrantes en ${currencySymbol(currency)} de las familias con más diferencia.`,
    legend: [{ label: 'Faltantes', color: palette.short }, { label: 'Sobrantes', color: palette.over }],
    height: Math.max(220, rows.length * 48 + 40),
    option: {
      grid,
      xAxis: { ...valueAxis(currency), max: largest * 1.18 },
      yAxis: categoryAxis(rows.map(row => row.family || 'Sin familia')),
      series: [bar('Faltantes', palette.short, 'shortage_value'), bar('Sobrantes', palette.over, 'surplus_value')],
    },
  };
}

// Todos los gráficos con datos, agrupados por moneda (la de mayor diferencia primero).
export function reportCharts(data, currencies) {
  const many = currencies.length > 1;
  const charts = [];
  for (const currency of currencies) {
    const pick = list => (list || []).filter(item => (item.currency || 'PEN') === currency && Number(item.value) > 0);
    const shortages = pick(data.top_shortages);
    const surpluses = pick(data.top_surpluses);
    const families = (data.family_summary || []).filter(row => (row.currency || 'PEN') === currency
      && (Number(row.shortage_value) > 0 || Number(row.surplus_value) > 0));
    if (families.length) charts.push(familyChart(families, currency, many));
    if (shortages.length) charts.push(productChart('shortage', shortages, currency, many));
    if (surpluses.length) charts.push(productChart('surplus', surpluses, currency, many));
  }
  return charts;
}
