// Plantilla de etiqueta de bulto desacoplada de la lógica RQ.
// Recibe el contrato de datos que entrega la API (label_payload) y una configuración de dimensiones.
// El diseño gráfico definitivo se definirá después: basta con reemplazar `draw` o agregar otra plantilla.
import { dateTime } from './rqModel';

const CONFIG_KEY = 'isamisa:rq:label-config';

export const LABEL_TEMPLATES = {
  estandar: { name: 'Estándar (destino destacado)', draw: drawStandard },
  compacta: { name: 'Compacta (térmica pequeña)', draw: drawCompact },
};

// Medidas admitidas de la etiqueta de bulto, en mm.
export const RQ_LABEL_LIMITS = { width: [40, 300], height: [30, 300] };
const inRange = (value, [min, max]) => Number.isFinite(value) && value >= min && value <= max;
export const isValidRqLabelSize = (width, height) => inRange(width, RQ_LABEL_LIMITS.width) && inRange(height, RQ_LABEL_LIMITS.height);

export function labelConfig(settings = {}) {
  const saved = (() => { try { return JSON.parse(localStorage.getItem(CONFIG_KEY) || '{}'); } catch { return {}; } })();
  // Una medida guardada fuera de rango no se usa: la etiqueta saldría deformada o cortada.
  const pick = (value, fallback, limits) => inRange(Number(value), limits) ? Number(value) : fallback;
  const width = pick(settings.label_width_mm, 100, RQ_LABEL_LIMITS.width);
  const height = pick(settings.label_height_mm, 70, RQ_LABEL_LIMITS.height);
  const savedValid = isValidRqLabelSize(Number(saved.width), Number(saved.height));
  return {
    width: savedValid ? Number(saved.width) : width,
    height: savedValid ? Number(saved.height) : height,
    template: saved.template || 'estandar',
    printer: saved.printer || settings.label_printer || 'Navegador (PDF)',
  };
}
export function saveLabelConfig(config) {
  localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
}

let logoPromise = null;
function loadLogo() {
  logoPromise ||= fetch('/grupo-isamisa-logo.png').then(response => {
    if (!response.ok) throw new Error('logo');
    return response.blob();
  }).then(blob => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  })).catch(() => null);
  return logoPromise;
}

export async function buildLabelsPdf(labels, config) {
  const [{ jsPDF }, { default: QRCode }, logo] = await Promise.all([import('jspdf'), import('qrcode'), loadLogo()]);
  const { width, height } = config;
  const orientation = width >= height ? 'landscape' : 'portrait';
  const doc = new jsPDF({ unit: 'mm', format: [width, height], orientation });
  // La página del PDF mide exactamente la etiqueta; se pide al visor imprimirla al 100 %, sin «ajustar a la página».
  doc.viewerPreferences({ PrintScaling: 'None' });
  const template = LABEL_TEMPLATES[config.template] || LABEL_TEMPLATES.estandar;
  for (const [index, label] of labels.entries()) {
    if (index) doc.addPage([width, height], orientation);
    const qr = await QRCode.toDataURL(label.qr, { errorCorrectionLevel: 'M', margin: 0, width: 360 });
    template.draw(doc, label, { qr, logo, width, height });
  }
  return doc;
}

function fit(doc, text, maxWidth, size, minSize = 6) {
  let current = size;
  doc.setFontSize(current);
  while (current > minSize && doc.getTextWidth(String(text)) > maxWidth) {
    current -= 0.5;
    doc.setFontSize(current);
  }
  return current;
}

function drawStandard(doc, label, { qr, logo, width: w, height: h }) {
  const s = Math.min(w / 100, h / 70);
  const m = 4 * s;
  doc.setDrawColor(18, 52, 81);
  doc.setLineWidth(0.4);
  doc.rect(1.5, 1.5, w - 3, h - 3);
  // Encabezado: logo, prioridad y numeración visible del bulto.
  if (logo) doc.addImage(logo, 'PNG', m, m - 1, 22 * s, 8.5 * s);
  doc.setTextColor(18, 52, 81);
  doc.setFont('helvetica', 'bold');
  fit(doc, label.visible_number, 40 * s, 15 * s);
  doc.text(label.visible_number, w - m, m + 5 * s, { align: 'right' });
  if (['CRITICA', 'ALTA'].includes(label.priority)) {
    doc.setFillColor(label.priority === 'CRITICA' ? 220 : 234, label.priority === 'CRITICA' ? 38 : 88, label.priority === 'CRITICA' ? 38 : 12);
    doc.roundedRect(w - m - 24 * s, m + 7 * s, 24 * s, 5 * s, 1, 1, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(7 * s);
    doc.text(`PRIORIDAD ${label.priority === 'CRITICA' ? 'CRÍTICA' : 'ALTA'}`, w - m - 12 * s, m + 10.5 * s, { align: 'center' });
  }
  // Destino: información principal.
  const qrSize = Math.min(28 * s, h * 0.42);
  const textWidth = w - 2 * m - qrSize - 3 * s;
  let y = m + 16 * s;
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5 * s);
  doc.text('DESTINO', m, y);
  y += 5.5 * s;
  doc.setTextColor(18, 52, 81);
  fit(doc, label.dest_warehouse || 'N/D', w - 2 * m, 13 * s, 8);
  doc.text(label.dest_warehouse || 'N/D', m, y);
  y += 4.5 * s;
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(30, 41, 59);
  doc.setFontSize(8 * s);
  const place = [label.dest_sede, label.dest_sub].filter(Boolean).join(' · ');
  if (place) { doc.text(place, m, y, { maxWidth: textWidth }); y += 3.8 * s; }
  const address = doc.splitTextToSize(label.dest_address || 'Dirección N/D', textWidth).slice(0, 2);
  doc.text(address, m, y);
  y += address.length * 3.6 * s + 1.5 * s;
  // Documentos y datos complementarios.
  doc.setFontSize(7.5 * s);
  const rows = [
    ['RQ', label.rq], ['GR', label.gr || 'N/D'], ['NT', label.nt || 'N/D'], ['Origen', label.origin_warehouse],
    ['Preparado', dateTime(label.prepared_at)], label.weight ? ['Peso', `${label.weight} kg`] : null,
    label.dest_responsible ? ['Recibe', `${label.dest_responsible}${label.dest_phone ? ` · ${label.dest_phone}` : ''}`] : null,
  ].filter(Boolean);
  for (const [key, value] of rows) {
    if (y > h - m - 2) break;
    doc.setFont('helvetica', 'bold');
    doc.text(`${key}:`, m, y);
    doc.setFont('helvetica', 'normal');
    doc.text(String(value || 'N/D'), m + 15 * s, y, { maxWidth: textWidth - 15 * s });
    y += 3.6 * s;
  }
  // QR e identificador único del bulto.
  const qx = w - m - qrSize;
  const qy = h - m - qrSize - 4 * s;
  doc.addImage(qr, 'PNG', qx, qy, qrSize, qrSize);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(18, 52, 81);
  fit(doc, label.package_code, qrSize + 6 * s, 7.5 * s);
  doc.text(label.package_code, qx + qrSize / 2, qy + qrSize + 3.5 * s, { align: 'center' });
  if (label.handling) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(6.5 * s);
    doc.setTextColor(180, 83, 9);
    doc.text(doc.splitTextToSize(`Manipulación: ${label.handling}`, textWidth).slice(0, 1), m, h - m);
  }
}

function drawCompact(doc, label, { qr, width: w, height: h }) {
  const m = 3;
  const qrSize = Math.min(h - 2 * m - 5, w * 0.4);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(0, 0, 0);
  doc.addImage(qr, 'PNG', m, m, qrSize, qrSize);
  doc.setFontSize(7);
  doc.text(label.package_code, m, m + qrSize + 4);
  const x = m * 2 + qrSize;
  const width = w - x - m;
  fit(doc, label.visible_number, width, 14);
  doc.text(label.visible_number, x, m + 6);
  fit(doc, label.dest_warehouse || 'N/D', width, 11, 6);
  doc.text(label.dest_warehouse || 'N/D', x, m + 13);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.text(doc.splitTextToSize(label.dest_address || '', width).slice(0, 2), x, m + 18);
  doc.text(`${label.rq} · GR ${label.gr || 'N/D'} · NT ${label.nt || 'N/D'}`, x, h - m, { maxWidth: width });
}

// Impresión por el navegador: abre el diálogo del sistema (impresoras térmicas o convencionales instaladas).
// No confirma la impresión física: solo se registró la solicitud en el servidor.
export function printPdf(doc) {
  const url = URL.createObjectURL(doc.output('blob'));
  const frame = document.createElement('iframe');
  frame.style.position = 'fixed';
  frame.style.width = '0';
  frame.style.height = '0';
  frame.style.border = '0';
  frame.src = url;
  frame.onload = () => {
    try { frame.contentWindow.focus(); frame.contentWindow.print(); } catch { window.open(url, '_blank'); }
    setTimeout(() => { frame.remove(); URL.revokeObjectURL(url); }, 60000);
  };
  document.body.appendChild(frame);
}
