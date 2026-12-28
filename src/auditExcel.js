import { formatAuditDate, isClosedAudit, reconciliationReasonLabel } from './auditReport';

const baseColumns = [
  ['SKU', 18], ['Descripción', 42], ['Línea', 20], ['Unidad', 12],
  ['Ubicación', 18], ['Lote', 17], ['Stock sistema', 15], ['Conteo físico', 15],
  ['Diferencia', 15], ['Resultado del conteo', 22], ['Conformidad confirmada', 23],
  ['Decisión de conciliación', 32], ['Condición', 14], ['Observación', 46],
  ['Moneda', 10], ['Costo unitario', 16], ['Valor sistema', 16], ['Valor físico', 16], ['Diferencia valorizada', 21]
];

function numberOrBlank(value) {
  return value == null || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);
}

export async function createAuditReconciliationWorkbook(audit, lines, warehouse, subwarehouse) {
  if (!isClosedAudit(audit)) throw new Error('Cierra el inventario para descargar el Excel conciliado.');
  const XLSX = await import('xlsx');
  const sorted = [...lines].sort((a, b) => String(a.snapshot_code).localeCompare(String(b.snapshot_code), 'es', { numeric: true }));
  // Las columnas de los dos conteos aparecen, al final, solo si la toma tuvo un segundo conteo.
  const verified = sorted.some(line => line.first_count_qty != null);
  const columns = verified ? [...baseColumns, ['Primer conteo', 15], ['Segundo conteo', 16]] : baseColumns;
  const rows = sorted.map(line => {
    const system = numberOrBlank(line.system_qty);
    const physical = numberOrBlank(line.physical_qty);
    const difference = system != null && physical != null ? physical - system : null;
    const cost = numberOrBlank(line.snapshot_unit_cost);
    const result = difference == null ? 'Pendiente' : difference < 0 ? 'Faltante' : difference > 0 ? 'Excedente' : 'Exacto';
    return [line.snapshot_code, line.snapshot_description, line.snapshot_family, line.snapshot_unit,
      line.location_code, line.lot, system, physical, difference, result, line.count_confirmed ? 'Sí' : 'No',
      reconciliationReasonLabel(line.reason), line.condition === 'FALLADO' ? 'Fallado' : 'Normal', line.notes,
      line.snapshot_currency, cost, cost != null && system != null ? system * cost : null,
      cost != null && physical != null ? physical * cost : null,
      cost != null && difference != null ? difference * cost : null,
      ...(verified ? [numberOrBlank(line.first_count_qty), numberOrBlank(line.second_count_qty)] : [])];
  });
  const header = [
    ['Productos conciliados'],
    [],
    ['Inventario', audit.number, null, null, 'Almacén', warehouse?.name || ''],
    ['Periodo', audit.period, null, null, 'Subalmacén', subwarehouse?.name || 'Principal'],
    ['Tipo de toma', audit.audit_type, null, null, 'Responsable', audit.responsible],
    ['Fecha de cierre', formatAuditDate(audit.closed_at), null, null, 'Productos', rows.length],
    []
  ];
  const tableHeader = header.length;
  const sheet = XLSX.utils.aoa_to_sheet([...header, columns.map(([label]) => label), ...rows]);
  sheet['!cols'] = columns.map(([, width]) => ({ wch: width }));
  sheet['!merges'] = ['A1:H1', 'B3:C3', 'B4:C4', 'B5:C5', 'B6:C6', 'F3:H3', 'F4:H4', 'F5:H5']
    .map(range => XLSX.utils.decode_range(range));
  sheet['!autofilter'] = { ref: XLSX.utils.encode_range({
    s: { r: tableHeader, c: 0 }, e: { r: tableHeader + rows.length, c: columns.length - 1 }
  }) };
  const formats = { 6: '#,##0.####', 7: '#,##0.####', 8: '#,##0.####', 15: '#,##0.00',
    16: '#,##0.00', 17: '#,##0.00', 18: '#,##0.00', 19: '#,##0.####', 20: '#,##0.####' };
  for (let row = tableHeader + 1; row <= tableHeader + rows.length; row += 1) {
    for (const [column, format] of Object.entries(formats)) {
      const cell = sheet[XLSX.utils.encode_cell({ r: row, c: Number(column) })];
      if (cell?.t === 'n') cell.z = format;
    }
  }
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, 'Productos conciliados');
  return { workbook, XLSX };
}

export async function downloadAuditReconciliation(audit, lines, warehouse, subwarehouse) {
  const { workbook, XLSX } = await createAuditReconciliationWorkbook(audit, lines, warehouse, subwarehouse);
  XLSX.writeFile(workbook, `${audit.number}_productos_conciliados.xlsx`);
}
