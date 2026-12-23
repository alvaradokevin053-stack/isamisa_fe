import { api } from './api';
import { formatAuditDate, reconciliationReasonLabel } from './auditReport';
import { downloadBlob } from './dashboardExport';

// Exportación del inventario general de un plan por líneas (Excel y PDF).

const LINE_STATUS = {
  PENDIENTE: 'Pendiente', EN_CONTEO: 'En conteo', CERRADA: 'Cerrada', INCONCLUSA: 'Inconclusa', NO_CONTADA: 'No contada', SIN_STOCK: 'Sin stock'
};
const PLAN_STATUS = { ABIERTO: 'En curso', EVALUACION: 'Evaluación final', CERRADO: 'Cerrado', CERRADO_PARCIAL: 'Cierre parcial', ANULADO: 'Anulado' };
const num = value => value == null || !Number.isFinite(Number(value)) ? null : Number(value);
const pct = value => value == null ? '—' : `${Number(value).toLocaleString('es-PE', { maximumFractionDigits: 2 })} %`;
const qty = value => value == null ? '—' : Number(value).toLocaleString('es-PE', { maximumFractionDigits: 4 });
const amount = (value, code) => value == null ? '—'
  : `${code} ${Number(value).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export function scopeLabel(report) {
  const { scope, plan } = report;
  const done = `${scope.lines_closed} de ${scope.lines_total} ${scope.lines_total === 1 ? 'línea' : 'líneas'}`;
  if (scope.complete) return `Completo · ${done}`;
  if (plan.status === 'ANULADO') return `Anulado · ${done}`;
  // En evaluación, cerrado o vencido ya no quedan líneas por contar.
  if (['CERRADO_PARCIAL', 'CERRADO', 'EVALUACION'].includes(plan.status) || plan.expired) return `Parcial · ${done}`;
  return `En curso · ${done}`;
}

export const lineStatusLabel = status => LINE_STATUS[status] || status;

export function fileBase(report) {
  return `${report.plan.number}_inventario_general`;
}

export async function loadPlanReport(planId, items = false) {
  return api(`/api/inventory-plans/${planId}/consolidated${items ? '?items=true' : ''}`);
}

const moneyOf = (metrics, currency, field) => metrics?.money?.find(row => row.currency === currency)?.[field] ?? null;
const currenciesOf = report => [...new Set([...report.totals.money.map(row => row.currency), ...report.scope.values.map(row => row.currency)])];

// Excel del inventario general: Resumen, Líneas, Diferencias y Detalle SKU, con encabezados fijos, filtros y
// formatos de número reales (montos, porcentajes y fechas que se pueden ordenar y sumar).
const NAVY = 'FF0B2E4D';
const FORMAT = {
  money: '#,##0.00;[Red]-#,##0.00', cost: '#,##0.00##', pct: '0.00%', int: '#,##0', qty: '#,##0.####',
  date: 'dd/mm/yyyy hh:mm', day: 'dd/mm/yyyy'
};
const LIMA_OFFSET = 5 * 3600 * 1000; // Perú: UTC-5 todo el año
// Excel no guarda zona horaria: la fecha se escribe con la hora de Lima, igual que en la pantalla y el PDF.
const limaDate = value => {
  if (!value) return null;
  const time = Date.parse(/[zZ]|[+-]\d{2}:\d{2}$/.test(value) ? value : `${value}Z`);
  return Number.isNaN(time) ? null : new Date(time - LIMA_OFFSET);
};
const dayText = value => value ? value.split('-').reverse().join('/') : '—';
const ratio = value => value == null ? null : Number(value) / 100;
const negative = value => value == null ? null : value ? -value : 0; // los faltantes restan, como en la pantalla
const ORIGIN = { PLAN: 'Plan', AGREGADA: 'Agregada', ARRASTRE: 'Arrastre' };
const resultOf = difference => difference == null ? 'Pendiente' : difference < 0 ? 'Faltante' : difference > 0 ? 'Sobrante' : 'Exacto';
const times = (qty, cost) => qty == null || cost == null ? null : Math.round(qty * cost * 100) / 100;

function styleHeader(row) {
  row.height = 30;
  row.eachCell(cell => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
    cell.font = { color: { argb: 'FFFFFFFF' }, bold: true };
    cell.alignment = { vertical: 'middle', wrapText: true };
  });
}

// Hoja de tabla: encabezado fijo (y columnas fijas), filtro y formato por columna.
function addTable(workbook, name, columns, rows, freezeColumns = 0) {
  const sheet = workbook.addWorksheet(name, { views: [{ state: 'frozen', xSplit: freezeColumns, ySplit: 1 }] });
  sheet.columns = columns.map(([header, width, format]) => ({
    header, width, style: format && format !== 'qty' ? { numFmt: FORMAT[format] } : {}
  }));
  styleHeader(sheet.getRow(1));
  if (!rows.length) {
    sheet.addRow(['Sin información registrada.']).font = { italic: true, color: { argb: 'FF6B7280' } };
    return sheet;
  }
  sheet.addRows(rows);
  // Cantidades: enteras sin decimales; fraccionarias con los decimales que tengan.
  columns.forEach(([, , format], index) => {
    if (format !== 'qty') return;
    sheet.getColumn(index + 1).eachCell({ includeEmpty: false }, (cell, rowNumber) => {
      if (rowNumber > 1 && typeof cell.value === 'number') cell.numFmt = Number.isInteger(cell.value) ? FORMAT.int : FORMAT.qty;
    });
  });
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: rows.length + 1, column: columns.length } };
  return sheet;
}

function addSummary(workbook, report, location, logo, currencies) {
  const { plan, scope, totals } = report;
  const sheet = workbook.addWorksheet('Resumen');
  sheet.columns = [34, 20, 20, 14, 20, 18, 16, 16, 18, 14].map(width => ({ width }));
  if (logo) sheet.addImage(workbook.addImage({ base64: logo, extension: 'png' }), { tl: { col: 0, row: 0 }, ext: { width: 180, height: 58 } });
  let row = 5;
  const put = (values, format) => {
    const line = sheet.getRow(row++);
    line.values = values;
    if (format) values.forEach((value, index) => { if (index && format[index]) line.getCell(index + 1).numFmt = FORMAT[format[index]]; });
    return line;
  };
  const title = put(['Inventario general por líneas']);
  title.font = { bold: true, size: 16, color: { argb: NAVY } };
  if (!scope.complete) {
    put([`Resultado parcial: incluye solo las líneas cerradas (${scope.lines_closed} de ${scope.lines_total}).`])
      .font = { italic: true, color: { argb: 'FF8A6A0E' } };
  }
  row += 1;
  const sameCut = scope.first_cutoff === scope.last_cutoff;
  const info = [
    ['Plan', plan.number], ['Ubicación', location], ['Alcance', scopeLabel(report)],
    ['Plazo', `${dayText(plan.start_date)} a ${dayText(plan.end_date)}`], ['Responsable', plan.responsible],
    ['Estado del plan', PLAN_STATUS[plan.status] || plan.status],
    ['Cierre del plan', limaDate(plan.closed_at) || '—'],
    ['Cortes de stock', !scope.first_cutoff ? '—'
      : sameCut ? formatAuditDate(scope.first_cutoff) : `${formatAuditDate(scope.first_cutoff)} a ${formatAuditDate(scope.last_cutoff)}`],
    ['Evaluación del almacén', plan.evaluation ? ratio(plan.evaluation.score_percent) : '—'],
    ...(plan.close_reason ? [['Motivo del cierre', plan.close_reason]] : []),
    ['Generado', limaDate(report.generated_at)]
  ];
  for (const [label, value] of info) {
    const line = put([label, value]);
    line.getCell(1).font = { bold: true };
    if (value instanceof Date) line.getCell(2).numFmt = FORMAT.date;
    else if (typeof value === 'number') line.getCell(2).numFmt = FORMAT.pct;
    line.getCell(2).alignment = { horizontal: 'left' };
  }
  row += 1;
  styleHeader(put(['Indicador', 'Valor']));
  const indicators = [
    ['ERI general (líneas cerradas)', ratio(totals.eri), 'pct'], ['SKU contados', totals.counted, 'int'],
    ['Exactos', totals.exact, 'int'], ['Faltantes', totals.short, 'int'], ['Sobrantes', totals.over, 'int'],
    ['SKU del plan', scope.sku_planned, 'int'], ['SKU en líneas cerradas', scope.sku_closed, 'int'],
    ['Cobertura de SKU', ratio(scope.sku_pct), 'pct'], ['Líneas cerradas', scope.lines_closed, 'int'],
    ['Líneas en conteo', scope.lines_counting, 'int'], ['Líneas sin contar', scope.lines_missing, 'int'],
    ['Líneas sin stock', scope.lines_without_stock, 'int']
  ];
  for (const [label, value, format] of indicators) put([label, value ?? '—'], [null, format]);
  row += 1;
  styleHeader(put(['Moneda', 'Valor programado del plan', 'Valor en líneas cerradas', 'Cobertura', 'Valor sistema contado',
    'Valor físico', 'Faltantes', 'Sobrantes', 'Diferencia neta', 'SKU con diferencia']));
  const groups = new Map(report.differences.map(group => [group.currency, group]));
  for (const code of currencies) {
    const coverage = scope.values.find(item => item.currency === code);
    put([code, num(coverage?.planned), num(coverage?.closed), ratio(coverage?.pct), num(moneyOf(totals, code, 'system')),
      num(moneyOf(totals, code, 'physical')), negative(num(moneyOf(totals, code, 'shortage'))),
      num(moneyOf(totals, code, 'surplus')), num(moneyOf(totals, code, 'net')), groups.get(code)?.total ?? 0],
    [null, 'money', 'money', 'pct', 'money', 'money', 'money', 'money', 'money', 'int']);
  }
  const unvalued = groups.get(null);
  if (unvalued) {
    put([`Sin costo: ${unvalued.total} SKU con diferencia sin costo para valorizar `
      + `(${plural(unvalued.shortages, 'faltante', 'faltantes')} · ${plural(unvalued.surpluses, 'sobrante', 'sobrantes')}). Ver la hoja Diferencias.`])
      .font = { italic: true, color: { argb: 'FF6B7280' } };
  }
  put([]);
  put(['Los montos de cada moneda se suman por separado; las monedas no se mezclan entre sí.']).font = { italic: true, color: { argb: 'FF6B7280' } };
}

export async function downloadPlanExcel(planId, location) {
  const [{ default: ExcelJS }, logo, report] = await Promise.all([import('exceljs'), loadLogo(), loadPlanReport(planId, true)]);
  const currencies = currenciesOf(report);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Grupo ISAMISA';
  workbook.created = new Date();
  addSummary(workbook, report, location, logo, currencies);

  addTable(workbook, 'Líneas', [
    ['#', 5, 'int'], ['Línea', 28], ['Origen', 11], ['Estado', 13], ['En el resultado', 11], ['Toma', 18], ['Gestor', 22],
    ['Corte de stock', 17, 'date'], ['Cierre', 17, 'date'], ['SKU', 8, 'int'], ['Contados', 10, 'int'], ['Exactos', 9, 'int'],
    ['Faltantes', 10, 'int'], ['Sobrantes', 10, 'int'], ['ERI', 9, 'pct'],
    ...currencies.flatMap(code => [[`Faltante ${code}`, 15, 'money'], [`Sobrante ${code}`, 15, 'money'], [`Neto ${code}`, 15, 'money']])
  ], report.lines.map(line => [line.position, line.family, ORIGIN[line.origin] || line.origin || '', lineStatusLabel(line.status),
    line.official ? 'Sí' : 'No', line.audit_number || '', line.gestor || '', limaDate(line.cutoff), limaDate(line.closed_at),
    line.sku_count, line.metrics?.counted ?? null, line.metrics?.exact ?? null, line.metrics?.short ?? null,
    line.metrics?.over ?? null, ratio(line.metrics?.eri),
    ...currencies.flatMap(code => [negative(num(moneyOf(line.metrics, code, 'shortage'))),
      num(moneyOf(line.metrics, code, 'surplus')), num(moneyOf(line.metrics, code, 'net'))])]), 2);

  const itemColumns = [
    ['Código', 14], ['Descripción', 40], ['Familia', 20], ['Línea del plan', 24], ['Toma', 17], ['Ubicación', 13], ['Unidad', 9],
    ['Sistema', 11, 'qty'], ['Físico', 11, 'qty'], ['Diferencia', 11, 'qty'], ['Resultado', 11], ['Condición', 10],
    ['Motivo', 24], ['Moneda', 9], ['Costo unitario', 14, 'cost'], ['Valor sistema', 15, 'money'], ['Valor físico', 15, 'money'],
    ['Diferencia valorizada', 17, 'money']
  ];
  const itemRow = item => {
    // Pendiente: el costo de la base, si es válido; contado: el mismo costo con el que se valorizó.
    const raw = num(item.unit_cost);
    const cost = item.difference == null ? (raw != null && raw >= 0 ? raw : null) : item.value == null ? null : raw;
    return [item.code, item.description, item.family, `${item.line_position}. ${item.line_family}`, item.audit_number || '',
      item.location, item.unit, num(item.system), num(item.physical), num(item.difference), resultOf(item.difference),
      item.difference == null ? '' : item.condition === 'FALLADO' ? 'Fallado' : 'Normal',
      item.difference ? reconciliationReasonLabel(item.reason) : '', item.currency || '', cost,
      item.difference == null ? null : times(num(item.system), cost), times(num(item.physical), cost), num(item.value)];
  };
  const items = report.items || [];
  // Agrupadas por moneda (en el orden del resumen) y, dentro de cada una, de mayor a menor valor; sin costo al final.
  const order = new Map(report.differences.map((group, index) => [group.currency, index]));
  const groupOf = item => order.get(item.value == null ? null : item.currency) ?? order.size;
  const differences = items.filter(item => item.difference)
    .sort((a, b) => groupOf(a) - groupOf(b) || Math.abs(b.value || 0) - Math.abs(a.value || 0) || Math.abs(b.difference) - Math.abs(a.difference));
  addTable(workbook, 'Diferencias', itemColumns, differences.map(itemRow), 2);
  addTable(workbook, 'Detalle SKU', itemColumns, items.map(itemRow), 2);

  const buffer = await workbook.xlsx.writeBuffer();
  downloadBlob(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${fileBase(report)}.xlsx`);
}

async function loadLogo() {
  try {
    const response = await fetch('/grupo-isamisa-logo.png');
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = () => resolve(reader.result);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export async function createPlanPdf(planId, location) {
  const [{ jsPDF }, { default: autoTable }, logo, report] = await Promise.all([
    import('jspdf'), import('jspdf-autotable'), loadLogo(), loadPlanReport(planId)]);
  const { plan, scope, totals } = report;
  const currencies = currenciesOf(report);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const margin = { top: 36, right: 12, bottom: 18, left: 12 };
  const table = (head, body, startY, options = {}) => {
    autoTable(doc, {
      head: [head], body: body.length ? body : [head.map((_, index) => index === 0 ? 'Sin información registrada.' : '')],
      startY, margin, styles: { font: 'helvetica', fontSize: 8, cellPadding: 2, overflow: 'linebreak', valign: 'middle' },
      headStyles: { fillColor: [25, 76, 110], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [245, 248, 251] }, ...options
    });
    return doc.lastAutoTable.finalY;
  };
  const title = (text, y = 39) => {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(25, 76, 110); doc.text(text, 12, y);
  };

  title('INVENTARIO GENERAL POR LÍNEAS');
  let y = table(['Dato', 'Detalle'], [
    ['Plan', plan.number], ['Ubicación', location], ['Alcance', scopeLabel(report)],
    ['Plazo', `${plan.start_date.split('-').reverse().join('/')} – ${plan.end_date.split('-').reverse().join('/')}`],
    ['Responsable', plan.responsible], ['Cierre del plan', plan.closed_at ? formatAuditDate(plan.closed_at) : 'Plan en curso'],
    ['Cortes de stock', scope.first_cutoff ? `${formatAuditDate(scope.first_cutoff)} a ${formatAuditDate(scope.last_cutoff)}` : '—'],
    ['Evaluación del almacén', plan.evaluation ? `${Number(plan.evaluation.score_percent).toFixed(1)} %` : 'Sin evaluación registrada'],
    ...(plan.close_reason ? [['Motivo del cierre', plan.close_reason]] : [])
  ], 44, { columnStyles: { 0: { cellWidth: 45 } } });
  if (!scope.complete) {
    doc.setFont('helvetica', 'italic'); doc.setFontSize(8); doc.setTextColor(111, 86, 14);
    doc.text(`Resultado parcial: incluye solo las líneas cerradas (${scope.lines_closed} de ${scope.lines_total}); cobertura de SKU ${pct(scope.sku_pct)}.`, 12, y + 5);
    y += 4;
  }
  y = table(['Indicador', 'Resultado'], [
    ['ERI general', pct(totals.eri)], ['SKU contados', `${totals.counted} de ${scope.sku_planned} del plan`],
    ['Cobertura de SKU', pct(scope.sku_pct)], ['Exactos', String(totals.exact)], ['Faltantes', String(totals.short)],
    ['Sobrantes', String(totals.over)],
    ['Líneas', `${scope.lines_closed} cerradas · ${scope.lines_counting} en conteo · ${scope.lines_missing} sin contar · ${scope.lines_without_stock} sin stock`]
  ], y + 6, { columnStyles: { 0: { cellWidth: 45 } } });
  table(['Moneda', 'Programado', 'Cobertura', 'Sistema contado', 'Físico', 'Faltantes', 'Sobrantes', 'Neto'],
    currencies.map(code => {
      const coverage = scope.values.find(row => row.currency === code);
      return [code, amount(coverage?.planned, code), pct(coverage?.pct), amount(moneyOf(totals, code, 'system'), code),
        amount(moneyOf(totals, code, 'physical'), code), amount(negative(moneyOf(totals, code, 'shortage')), code),
        amount(moneyOf(totals, code, 'surplus'), code), amount(moneyOf(totals, code, 'net'), code)];
    }), y + 6, { styles: { fontSize: 7, cellPadding: 1.6 } });

  doc.addPage('a4', 'landscape');
  title('DETALLE POR LÍNEA');
  table(['#', 'Línea', 'Estado', 'Toma / gestor', 'Corte', 'Cierre', 'Contados', 'ERI', ...currencies.map(code => `Neto ${code}`)],
    report.lines.map(line => [line.position, line.family, lineStatusLabel(line.status),
      line.audit_number ? `${line.audit_number}\n${line.gestor}` : '—', line.cutoff ? formatAuditDate(line.cutoff) : '—',
      line.closed_at ? formatAuditDate(line.closed_at) : '—',
      line.metrics ? `${line.metrics.counted} / ${line.metrics.planned}` : `0 / ${line.sku_count}`,
      line.official ? pct(line.metrics?.eri) : '—',
      ...currencies.map(code => line.official ? amount(moneyOf(line.metrics, code, 'net'), code) : '—')]),
    44, { styles: { fontSize: 7.5 } });

  doc.addPage('a4', 'landscape');
  title(`PRINCIPALES DIFERENCIAS POR MONEDA (${report.differences_total})`);
  // Una tabla por moneda: los montos de monedas distintas no se comparan entre sí.
  let diffY = 44;
  if (!report.differences.length) table(['Diferencias'], [], diffY);
  for (const group of report.differences) {
    const label = group.currency || 'Sin costo';
    const summary = group.currency
      ? `${label}: ${plural(group.total, 'diferencia', 'diferencias')} · faltantes ${amount(group.shortage ? -group.shortage : 0, label)} · sobrantes ${amount(group.surplus, label)} · neto ${amount(group.net, label)}`
      : `Sin costo: ${plural(group.total, 'diferencia', 'diferencias')} (${plural(group.shortages, 'faltante', 'faltantes')} · ${plural(group.surpluses, 'sobrante', 'sobrantes')}) sin costo para valorizar`;
    if (diffY > doc.internal.pageSize.getHeight() - 50) { doc.addPage('a4', 'landscape'); diffY = 44; }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(25, 76, 110);
    doc.text(`${summary}${group.total > group.items.length ? ` (se muestran ${group.items.length})` : ''}`, 12, diffY);
    diffY = table(['Código', 'Descripción', 'Línea', 'Ubicación', 'Sistema', 'Físico', 'Diferencia', 'Costo unit.', 'Valorizado'],
      group.items.map(item => [item.code, item.description, `${item.line_position}. ${item.line_family}`, item.location || '—',
        qty(item.system), qty(item.physical), qty(item.difference), amount(item.unit_cost, item.currency), amount(item.value, item.currency)]),
      diffY + 3, { styles: { fontSize: 7.5 }, columnStyles: { 1: { cellWidth: 70 } } }) + 10;
  }

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    const width = doc.internal.pageSize.getWidth();
    if (logo) doc.addImage(logo, 'PNG', 12, 7, 40, 16);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(25, 76, 110);
    doc.text('INVENTARIO GENERAL', 55, 13);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(80, 95, 110);
    doc.text(`${plan.number} | ${location} | ${scopeLabel(report)}`, 55, 19);
    doc.setDrawColor(210, 220, 228); doc.line(12, 27, width - 12, 27);
    doc.text(`Página ${page} de ${pages}`, width - 12, doc.internal.pageSize.getHeight() - 8, { align: 'right' });
  }
  return { doc, report };
}
