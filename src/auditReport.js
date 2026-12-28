import { api, apiUrl } from './api';
import { isEvidencePhoto, prepareEvidencePhoto } from './evidenceImages';

function currency(value, code) {
  return `${code} ${Number(value || 0).toLocaleString('es-PE', {minimumFractionDigits:2, maximumFractionDigits:2})}`;
}

function reportValue(value) {
  return value == null || value === '' ? '-' : String(value);
}

function reportQuantity(value) {
  return value == null ? '-' : Number(value).toLocaleString('es-PE', {maximumFractionDigits:4});
}

async function loadAuditLogo() {
  const response = await fetch('/grupo-isamisa-logo.png');
  if (!response.ok) throw new Error('No se pudo cargar el logo para el informe.');
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer el logo para el informe.'));
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(blob);
  });
}

// La clave es el código que se guarda en la base y que valida el servidor: no se cambia; solo se corrige el texto visible.
const REASON_LABELS = {
  FALTANTE: 'Faltante de stock',
  SOBRANTE: 'Excedente de stock',
  'CRUCE DE STOCK': 'Cruce de stock',
  'INCORRECTO ALMACENAJE': 'Almacenaje incorrecto',
  'ERROR DE RECEPCIÓN': 'Error de recepción',
  'ERROR DE DESPACHO': 'Error de despacho',
  'ERROR DE TRANSFERENCIA': 'Error de transferencia',
  'ERROR DE REGISTRO': 'Error de registro',
  'PRODUCTO DETERIORADO': 'Producto deteriorado',
  'FALLA DE FABRICA': 'Falla de fábrica',
  'FALLA DE FÁBRICA': 'Falla de fábrica',
  VENCIDO: 'Producto vencido',
  'ERROR SISTEMA': 'Error del sistema',
  OTROS: 'Otros'
};

export function reconciliationReasonLabel(reason) {
  const text = String(reason ?? '').trim();
  if (!text) return 'Sin clasificación';
  if (text.startsWith('OTROS:')) return `Otros: ${text.slice(6).trim()}`;
  return REASON_LABELS[text.toUpperCase()] || text;
}

// La trazabilidad guarda el código del motivo dentro del detalle; aquí se muestra con su texto corregido.
export function auditEventDetails(details) {
  const label = code => code.trim() ? reconciliationReasonLabel(code) : 'ninguno';
  return String(details ?? '')
    .replace(/; motivo (.*?); conformidad (?=sí|no)/, (_, reason) => `; motivo ${label(reason)}; conformidad `)
    .replace(/: resultado (.*?) → (.*?); condición /, (_, before, after) => `: resultado ${label(before)} → ${label(after)}; condición `);
}

export function isClosedAudit(audit) {
  return audit?.status === 'CERRADO' || audit?.status === 'CERRADA';
}

export function isAnnulledAudit(audit) {
  return audit?.status === 'ANULADO';
}

export function formatAuditDate(value) {
  if (!value) return '—';
  const date = new Date(/[zZ]|[+-]\d{2}:\d{2}$/.test(value) ? value : value + 'Z');
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('es-PE', {timeZone:'America/Lima'});
}

export async function loadAuditDocuments(auditId) {
  const [lines, summary, evaluations, findings, plans, events, evidence] = await Promise.all([
    api(`/api/audits/${auditId}/lines`),
    api(`/api/audits/${auditId}/summary`),
    api('/api/warehouse-evaluations'),
    api('/api/audit-findings'),
    api('/api/audit-action-plans'),
    api(`/api/audits/${auditId}/history`),
    api('/api/audit-evidence')
  ]);
  const evaluation = evaluations.find(item => Number(item.audit_id) === Number(auditId) && item.status === 'FINALIZADA');
  const linkedFindings = findings.filter(item => Number(item.audit_id) === Number(auditId)
    || (evaluation && Number(item.evaluation_id) === Number(evaluation.id)));
  const findingIds = new Set(linkedFindings.map(item => Number(item.id)));
  const lineIds = new Set(lines.map(line => Number(line.id)));
  return {
    lines, summary, evaluation, events, findings: linkedFindings,
    plans: plans.filter(item => findingIds.has(Number(item.finding_id))),
    evidence: evidence.filter(item => Number(item.audit_id) === Number(auditId)
      || lineIds.has(Number(item.audit_line_id)) || findingIds.has(Number(item.finding_id)))
  };
}

export async function createAuditPdf(audit, warehouse, subwarehouse, documents) {
  if (!isClosedAudit(audit)) throw new Error('El informe final est? disponible cuando la toma est? cerrada.');
  const [{jsPDF}, {default:autoTable}, logo, data] = await Promise.all([
    import('jspdf'), import('jspdf-autotable'), loadAuditLogo().catch(() => null),
    documents ?? loadAuditDocuments(audit.id)
  ]);
  const {lines, summary, evaluation, events: historyRows, findings: linkedFindings,
    plans: linkedPlans, evidence: linkedEvidence} = data;
  const linesById = new Map(lines.map(line => [Number(line.id), line]));
  const evidenceScope = item => item.audit_line_id == null ? 'Auditoría' :
    (linesById.get(Number(item.audit_line_id))?.snapshot_code || 'Producto');
  const countedLines = lines.filter(line => line.physical_qty != null);
  const shortageLines = countedLines.filter(line => Number(line.physical_qty) < Number(line.system_qty));
  const surplusLines = countedLines.filter(line => Number(line.physical_qty) > Number(line.system_qty));
  const failedLines = countedLines.filter(line =>
    line.condition === 'FALLADO' ||
    ['FALLA DE FABRICA', 'FALLA DE FÁBRICA'].includes(String(line.reason || '').trim().toUpperCase())
  );
  const exactLines = countedLines.filter(line => Number(line.physical_qty) === Number(line.system_qty));
  const errorPct = count => countedLines.length ? count / countedLines.length * 100 : 0;
  const sortedLines = [...lines].sort((a, b) =>
    String(a.snapshot_code).localeCompare(String(b.snapshot_code), 'es', {numeric:true})
  );
  const doc = new jsPDF({orientation:'portrait', unit:'mm', format:'a4'});
  const pageMargin = {top:36, right:12, bottom:18, left:12};
  const addTable = (head, body, startY, options={}) => {
    autoTable(doc, {
      head:[head],
      body:body.length ? body : [[...head.map((_, index) =>
        index === 0 ? 'Sin información registrada.' : ''
      )]],
      startY,
      margin:pageMargin,
      styles:{font:'helvetica', fontSize:8, cellPadding:2, overflow:'linebreak', valign:'middle'},
      headStyles:{fillColor:[25, 76, 110], textColor:255, fontStyle:'bold'},
      alternateRowStyles:{fillColor:[245, 248, 251]},
      ...options
    });
    return doc.lastAutoTable.finalY;
  };
  const addSectionTitle = title => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(25, 76, 110);
    doc.text(title, 12, 39);
  };

  addSectionTitle('DASHBOARD 360');
  let y = addTable(['Dato de auditoría', 'Resultado'], [
    ['Auditoría', audit.number],
    ['Almacén', warehouse?.name || '-'],
    ['Subalmacén', subwarehouse?.name || 'Almacén principal'],
    ['Periodo', audit.period],
    ['Tipo', audit.audit_type || 'GENERAL'],
    ['Responsable', audit.responsible],
    ['Cierre', formatAuditDate(summary.closed_at || audit.closed_at)],
    ['Evaluación de almacén', evaluation ? `${Number(evaluation.score_percent || 0).toFixed(1)}%` : 'Pendiente'],
    ['Observaciones', reportValue(audit.observations)]
  ], 44, {columnStyles:{0:{cellWidth:43},1:{cellWidth:'auto'}}});
  y += 6;
  y = addTable(['Indicador 360', 'Resultado'], [
    ['ERI final', `${Number(summary.eri || 0).toFixed(2)}%`],
    ['Productos revisados', `${summary.counted || 0} / ${summary.lines || 0}`],
    ['Conteos exactos', `${exactLines.length} (${errorPct(exactLines.length).toFixed(1)}%)`],
    ['Faltantes de stock', `${shortageLines.length} (${errorPct(shortageLines.length).toFixed(1)}%)`],
    ['Unidades faltantes', reportQuantity(summary.shortage)],
    ['Excedentes de stock', `${surplusLines.length} (${errorPct(surplusLines.length).toFixed(1)}%)`],
    ['Unidades excedentes', reportQuantity(summary.surplus)],
    ['Fallas de fábrica', `${failedLines.length} (${errorPct(failedLines.length).toFixed(1)}%)`],
    ['Pendientes', reportValue(summary.pending)]
  ], y + 3, {columnStyles:{0:{cellWidth:72},1:{cellWidth:'auto'}}});
  y += 6;
  y = addTable(['Moneda', 'Valor sistema', 'Valor físico', 'Diferencia neta', 'Faltantes', 'Excedentes'],
    (summary.valuation?.by_currency || []).map(item => [
      item.currency,
      currency(item.system_value, item.currency),
      currency(item.physical_value, item.currency),
      currency(item.difference_value, item.currency),
      currency(item.shortage_value, item.currency),
      currency(item.surplus_value, item.currency)
    ]),
    y + 3,
    {styles:{fontSize:7, cellPadding:1.6}}
  );
  const reasonCounts = new Map();
  for (const line of countedLines) {
    const reason = reconciliationReasonLabel(line.reason);
    reasonCounts.set(reason, (reasonCounts.get(reason) || 0) + 1);
  }
  addTable(['Resultado clasificado', 'Productos'], [...reasonCounts.entries()].map(row => row), y + 9);

  // La evaluación se hace con el inventario ya cerrado: el informe la incluye cuando está finalizada.
  if (evaluation) {
    doc.addPage('a4', 'portrait');
    addSectionTitle('EVALUACIÓN DE ALMACENES');
    const scoreRows = evaluation.scores.map(item => [
      reportValue(item.criterion),
      reportValue(item.item),
      `${reportValue(item.score)} / ${reportValue(item.max || 5)}`
    ]);
    let evaluationY = addTable(
      ['Criterio', 'Punto evaluado', 'Puntaje'],
      scoreRows,
      44,
      {styles:{fontSize:7.5}, columnStyles:{0:{cellWidth:43},1:{cellWidth:'auto'},2:{cellWidth:24}}}
    );
    evaluationY += 7;
    addTable(['Resultado de evaluación', 'Detalle'], [
      ['Evaluador', reportValue(evaluation.auditor)],
      ['Puntaje total', `${Number(evaluation.score_percent || 0).toFixed(1)}%`],
      ['Observaciones', reportValue(evaluation.observations)]
    ], evaluationY, {columnStyles:{0:{cellWidth:43},1:{cellWidth:'auto'}}});
  }

  doc.addPage('a4', 'landscape');
  addSectionTitle('DETALLE DEL CONTEO FÍSICO');
  addTable(
    ['Código', 'Descripción', 'Ubicación', 'Lote', 'U.M.', 'Sistema', 'Físico', 'Diferencia', 'Conforme', 'Condición', 'Moneda', 'Costo unitario', 'Valor sistema', 'Valor físico'],
    sortedLines.map(line => [
      reportValue(line.snapshot_code),
      reportValue(line.snapshot_description),
      reportValue(line.location_code),
      reportValue(line.lot),
      reportValue(line.snapshot_unit),
      reportQuantity(line.system_qty),
      reportQuantity(line.physical_qty),
      reportQuantity(line.difference),
      line.count_confirmed ? 'Sí' : 'No',
      line.condition === 'FALLADO' ? 'Fallado' : 'Normal',
      reportValue(line.snapshot_currency),
      line.snapshot_unit_cost == null ? '-' : currency(line.snapshot_unit_cost, line.snapshot_currency),
      line.snapshot_unit_cost == null
        ? '-'
        : currency(Number(line.system_qty) * Number(line.snapshot_unit_cost), line.snapshot_currency),
      line.snapshot_unit_cost == null || line.physical_qty == null
        ? '-'
        : currency(Number(line.physical_qty) * Number(line.snapshot_unit_cost), line.snapshot_currency)
    ]),
    44,
    {
      styles:{fontSize:6, cellPadding:1.1},
      columnStyles:{
        0:{cellWidth:18},1:{cellWidth:'auto'},2:{cellWidth:20},3:{cellWidth:14},4:{cellWidth:12},
        5:{cellWidth:13},6:{cellWidth:13},7:{cellWidth:13},8:{cellWidth:16},9:{cellWidth:16},
        10:{cellWidth:14},11:{cellWidth:18},12:{cellWidth:22},13:{cellWidth:22}
      }
    }
  );

  const verifiedLines = sortedLines.filter(line => line.first_count_qty != null);
  if (verifiedLines.length) {
    doc.addPage('a4', 'landscape');
    addSectionTitle('SEGUNDO CONTEO DE DIFERENCIAS');
    addTable(
      ['Código', 'Descripción', 'Ubicación', 'U.M.', 'Sistema', 'Primer conteo', 'Segundo conteo', 'Diferencia del segundo', 'Resultado'],
      verifiedLines.map(line => {
        const difference = Number((Number(line.second_count_qty) - Number(line.system_qty)).toFixed(6));
        return [
          reportValue(line.snapshot_code), reportValue(line.snapshot_description), reportValue(line.location_code), reportValue(line.snapshot_unit),
          reportQuantity(line.system_qty), reportQuantity(line.first_count_qty), reportQuantity(line.second_count_qty), reportQuantity(difference),
          !difference ? 'Cuadra con el sistema' : line.second_count_qty === line.first_count_qty ? 'Confirma la diferencia' : 'Cambia la cantidad'
        ];
      }),
      44,
      {styles:{fontSize:7.5}, columnStyles:{0:{cellWidth:24},1:{cellWidth:'auto'},2:{cellWidth:28},3:{cellWidth:14},4:{cellWidth:20},5:{cellWidth:24},6:{cellWidth:26},7:{cellWidth:28},8:{cellWidth:38}}}
    );
  }

  doc.addPage('a4', 'portrait');
  addSectionTitle('EVIDENCIAS Y TRAZABILIDAD');
  let traceY = addTable(
    ['Archivo', 'Producto / alcance', 'Observación', 'Fecha'],
    linkedEvidence.map(item => [
      reportValue(item.filename),
      evidenceScope(item),
      reportValue(item.note),
      formatAuditDate(item.created_at)
    ]),
    44,
    {styles:{fontSize:7}}
  );
  traceY += 7;
  addTable(
    ['Fecha', 'Responsable', 'Acción', 'Detalle'],
    [...historyRows].reverse().map(item => [
      formatAuditDate(item.created_at),
      reportValue(item.actor || audit.responsible),
      reportValue(item.action),
      reportValue(auditEventDetails(item.details))
    ]),
    traceY,
    {styles:{fontSize:7}, columnStyles:{0:{cellWidth:35},1:{cellWidth:30},2:{cellWidth:34},3:{cellWidth:'auto'}}}
  );

  for (const item of linkedEvidence.filter(evidence => isEvidencePhoto(evidence.filename))) {
    doc.addPage('a4', 'portrait');
    addSectionTitle('EVIDENCIA FOTOGRÁFICA');
    const caption = addTable(['Dato', 'Detalle'], [
      ['Producto / alcance', evidenceScope(item)], ['Archivo', reportValue(item.filename)],
      ['Observación', reportValue(item.note)], ['Fecha', formatAuditDate(item.created_at)]
    ], 44, {columnStyles: {0: {cellWidth: 36}, 1: {cellWidth: 'auto'}}});
    try {
      const imagePath = `/api/audit-evidence/${Number(item.id)}/file`;
      const response = await fetch(apiUrl(imagePath), {credentials: 'include'});
      if (!response.ok) throw new Error('Foto no disponible.');
      const image = await prepareEvidencePhoto(await response.blob());
      let top = caption + 7;
      if (doc.internal.pageSize.getHeight() - top - pageMargin.bottom < 45) {
        doc.addPage('a4', 'portrait');
        addSectionTitle('EVIDENCIA FOTOGRÁFICA');
        top = 44;
      }
      const pageWidth = doc.internal.pageSize.getWidth();
      const availableWidth = pageWidth - pageMargin.left - pageMargin.right;
      const availableHeight = doc.internal.pageSize.getHeight() - top - pageMargin.bottom;
      const scale = Math.min(availableWidth / image.width, availableHeight / image.height);
      const width = image.width * scale;
      doc.addImage(new Uint8Array(await image.blob.arrayBuffer()), 'JPEG', (pageWidth - width) / 2,
        top, width, image.height * scale);
    } catch {
      addTable(['Foto'], [['La imagen no se pudo cargar. Consulta el archivo original en Inventariado.']], caption + 7);
    }
  }

  doc.addPage('a4', 'landscape');
  addSectionTitle('MEDIDAS TOMADAS');
  const decisionLines = sortedLines.filter(line =>
    Number(line.difference || 0) !== 0 || line.reason || line.condition === 'FALLADO' || line.notes
  );
  let measuresY = addTable(
    ['Código', 'Producto', 'Ubicación / lote', 'Diferencia', 'Resultado', 'Condición', 'Observación'],
    decisionLines.map(line => [
      reportValue(line.snapshot_code),
      reportValue(line.snapshot_description),
      [line.location_code, line.lot && `Lote ${line.lot}`].filter(Boolean).join(' / ') || '-',
      reportQuantity(line.difference),
      reconciliationReasonLabel(line.reason),
      line.condition === 'FALLADO' ? 'Fallado' : 'Normal',
      reportValue(line.notes)
    ]),
    44,
    {styles:{fontSize:7.5}, columnStyles:{0:{cellWidth:22},1:{cellWidth:45},2:{cellWidth:45},3:{cellWidth:20},4:{cellWidth:33},5:{cellWidth:23},6:{cellWidth:'auto'}}}
  );
  measuresY += 8;
  addTable(
    ['Hallazgo', 'Descripción', 'Severidad / estado', 'Responsable', 'Medida / plan de acción', 'Avance / fecha'],
    linkedFindings.flatMap(finding => {
      const plans = linkedPlans.filter(plan => Number(plan.finding_id) === Number(finding.id));
      if (!plans.length) return [[
        reportValue(finding.title), reportValue(finding.description),
        `${reportValue(finding.severity)} / ${reportValue(finding.status)}`,
        reportValue(finding.owner), 'Sin plan de acción registrado', reportValue(finding.due_date)
      ]];
      return plans.map(plan => [
        reportValue(finding.title), reportValue(finding.description),
        `${reportValue(finding.severity)} / ${reportValue(finding.status)}`,
        reportValue(plan.owner || finding.owner),
        `${reportValue(plan.action)}${plan.notes ? `\n${plan.notes}` : ''}`,
        `${reportValue(plan.progress)}% / ${reportValue(plan.due_date)}`
      ]);
    }),
    measuresY,
    {styles:{fontSize:7}}
  );

  const pageCount = doc.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    const pageWidth = doc.internal.pageSize.getWidth();
    if (logo) doc.addImage(logo, 'PNG', 12, 7, 40, 16);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(25, 76, 110);
    doc.text('AUDITORÍAS DE INVENTARIO', 55, 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(80, 95, 110);
    doc.text(`${audit.number} | ${warehouse?.name || 'Almacén'} | ${audit.period}`, 55, 19);
    doc.setDrawColor(210, 220, 228);
    doc.line(12, 27, pageWidth - 12, 27);
    doc.setFontSize(8);
    doc.text(`Página ${page} de ${pageCount}`, pageWidth - 12, doc.internal.pageSize.getHeight() - 8, {align:'right'});
  }
  return doc;
}
