import {
  AlertTriangle, Ban, CalendarClock, CircleCheck, ClipboardCheck, Inbox, Lock, Package, PackageCheck, Pause, ScanLine, Truck,
} from 'lucide-react';
import { apiUrl, SESSION_EXPIRED_EVENT } from '../api';

// Paleta funcional del módulo RQ (sección 18). El color nunca va solo: siempre acompaña texto e icono.
export const STATUS = {
  EMITIDO: { label: 'En cola', color: '#64748B', icon: Inbox },
  EN_PICKING: { label: 'En picking', color: '#2563EB', icon: ScanLine },
  PICKING_PAUSADO: { label: 'Picking pausado', color: '#2563EB', icon: Pause },
  PICKING_FINALIZADO: { label: 'Picking finalizado', color: '#2563EB', icon: ClipboardCheck },
  EN_PACKING: { label: 'En packing', color: '#7C3AED', icon: Package },
  PACKING_PAUSADO: { label: 'Packing pausado', color: '#7C3AED', icon: Pause },
  EMBALADO: { label: 'Embalado', color: '#0D9488', icon: PackageCheck },
  DESPACHO_PROGRAMADO: { label: 'Despacho programado', color: '#CA8A04', icon: CalendarClock },
  EN_RUTA: { label: 'En ruta', color: '#EA580C', icon: Truck },
  ENTREGADO: { label: 'Entregado', color: '#16A34A', icon: CircleCheck },
  OBSERVADO: { label: 'Observado', color: '#DC2626', icon: AlertTriangle },
  CERRADO: { label: 'Cerrado', color: '#123451', icon: Lock },
  ANULADO: { label: 'Anulado', color: '#94A3B8', icon: Ban },
};

export const PRIORITY = {
  CRITICA: { label: 'Crítica', color: '#DC2626', hint: 'Riesgo de paralización de operaciones' },
  ALTA: { label: 'Alta', color: '#EA580C', hint: 'Atención urgente' },
  NORMAL: { label: 'Normal', color: '#2563EB', hint: 'Flujo regular' },
  BAJA: { label: 'Baja', color: '#64748B', hint: 'Atención planificada' },
};

export const ATTENTION = {
  SIN_ATENDER: 'Sin atender', PARCIAL: 'Parcial', COMPLETA: 'Completa', SALDO_ANULADO: 'Saldo anulado',
};

export const LINE_STATE = {
  SIN_VALIDAR: { label: 'Sin validar', color: '#64748B' },
  CONFORME: { label: 'Conforme', color: '#16A34A' },
  PARCIAL: { label: 'Parcial', color: '#CA8A04' },
  FALTANTE: { label: 'Faltante', color: '#DC2626' },
};

export const PENDING_STATE = {
  ABIERTO: { label: 'Abierto', color: '#DC2626' },
  EN_PREPARACION: { label: 'En preparación', color: '#2563EB' },
  ATENDIDO: { label: 'Atendido', color: '#16A34A' },
  ANULADO: { label: 'Anulado', color: '#94A3B8' },
  REVERTIDO: { label: 'Revertido', color: '#94A3B8' },
};

// Etapas del flujo principal para el indicador de avance.
export const FLOW = [
  ['Registro', ['EMITIDO']],
  ['Picking', ['EN_PICKING', 'PICKING_PAUSADO', 'PICKING_FINALIZADO']],
  ['Packing', ['EN_PACKING', 'PACKING_PAUSADO']],
  ['Embalado', ['EMBALADO']],
  ['Programado', ['DESPACHO_PROGRAMADO']],
  ['En ruta', ['EN_RUTA']],
  ['Entregado', ['ENTREGADO', 'OBSERVADO']],
  ['Cerrado', ['CERRADO']],
];
export const flowIndex = status => Math.max(0, FLOW.findIndex(([, statuses]) => statuses.includes(status)));

export const EVENT_LABELS = {
  REGISTRO: 'Registro del RQ', VINCULO_DOCUMENTO: 'Documento vinculado', DOCUMENTO: 'Documento adjuntado',
  PICKING_INICIO: 'Inicio de picking', PICKING_AVANCE: 'Avance de picking guardado', PICKING_PAUSA: 'Pausa de picking',
  PICKING_REANUDACION: 'Reanudación de picking', PICKING_FIN: 'Fin de picking', AUTORIZACION_SOLICITADA: 'Autorización solicitada',
  AUTORIZACION_PARCIAL: 'Atención parcial autorizada', PACKING_INICIO: 'Inicio de packing', PACKING_AVANCE: 'Avance de packing',
  PACKING_PAUSA: 'Pausa de packing', PACKING_REANUDACION: 'Reanudación de packing', PACKING_FIN: 'Fin de packing',
  ETIQUETAS_GENERADAS: 'Etiquetas generadas', ETIQUETA_IMPRESION: 'Impresión de etiqueta', ETIQUETA_REIMPRESION: 'Reimpresión de etiqueta',
  PROGRAMACION: 'Despacho programado', REPROGRAMACION: 'Reprogramación', PROGRAMACION_ANULADA: 'Programación anulada',
  BULTO_VALIDADO: 'Bulto validado en carga', SALIDA: 'Salida real', RECEPCION: 'Recepción en destino',
  CAMBIO_ESTADO: 'Cambio de estado', CIERRE: 'Cierre del RQ', ANULACION: 'Anulación', PRIORIDAD: 'Cambio de prioridad', FECHA_REQUERIDA: 'Cambio de fecha requerida',
  ORDEN_COLA: 'Orden de cola', REASIGNACION: 'Reasignación de gestor', REAPERTURA: 'Reapertura', INCIDENCIA: 'Incidencia',
  EVIDENCIA: 'Evidencia registrada', SALDO_ANULADO: 'Saldo anulado', REGULARIZACION_INICIO: 'Regularización iniciada',
  PENDIENTE_PLAN: 'Planificación de pendiente',
};

// ---------------------------------------------------------------- formatos (zona horaria de Perú)
const TZ = 'America/Lima';
export const ND = 'N/D';
export const nd = value => (value === null || value === undefined || value === '' ? ND : value);

export function dateTime(value, withSeconds = false) {
  if (!value) return ND;
  return new Intl.DateTimeFormat('es-PE', { timeZone: TZ, dateStyle: 'short', timeStyle: withSeconds ? 'medium' : 'short' }).format(new Date(value));
}
export function dateOnly(value) {
  if (!value) return ND;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split('-');
    return `${d}/${m}/${y}`;
  }
  return new Intl.DateTimeFormat('es-PE', { timeZone: TZ, dateStyle: 'short' }).format(new Date(value));
}
export function timeOnly(value) {
  if (!value) return ND;
  return new Intl.DateTimeFormat('es-PE', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(value));
}
export function limaToday(offsetDays = 0) {
  const date = new Date(Date.now() + offsetDays * 86400000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(date);
}
// Valor para <input type="datetime-local"> en hora de Lima y su conversión a ISO con zona.
export function limaInput(value = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(value)).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}
export const fromLimaInput = value => (value ? `${value}:00-05:00` : '');

export function duration(seconds) {
  if (seconds === null || seconds === undefined || Number.isNaN(Number(seconds))) return ND;
  const total = Math.max(0, Math.round(Number(seconds)));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (days) return `${days} d ${hours} h`;
  if (hours) return `${hours} h ${String(minutes).padStart(2, '0')} min`;
  if (minutes) return `${minutes} min`;
  return `${total % 60} s`;
}
export const clock = seconds => {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  return [Math.floor(total / 3600), Math.floor((total % 3600) / 60), total % 60].map(v => String(v).padStart(2, '0')).join(':');
};

export function num(value, decimals = 0) {
  if (value === null || value === undefined || value === '' || Number.isNaN(Number(value))) return ND;
  return Number(value).toLocaleString('es-PE', { minimumFractionDigits: 0, maximumFractionDigits: decimals });
}
export const qty = value => num(value, 3);
export const pct = (value, decimals = 1) => (value === null || value === undefined ? ND : `${num(value, decimals)} %`);
export const minutes = value => (value === null || value === undefined ? ND : `${num(value, 1)} min`);
export const hours = value => (value === null || value === undefined ? ND : `${num(value, 1)} h`);

export const docLabel = rq => rq ? [rq.gr_number && `GR ${rq.gr_number}`, rq.nt_number && `NT ${rq.nt_number}`].filter(Boolean).join(' · ') || rq.doc_label : '';

// ---------------------------------------------------------------- API que conserva el detalle de los errores

export async function rq(path, options = {}) {
  const isForm = options.body instanceof FormData;
  const response = await fetch(apiUrl(path), {
    credentials: 'include', ...options,
    headers: isForm ? (options.headers || {}) : { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  if (!response.ok) {
    if (response.status === 401) window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
    const body = await response.json().catch(() => null);
    const detail = body?.detail;
    const message = typeof detail === 'string' ? detail : detail?.message
      || (Array.isArray(detail) ? `Revisa los datos: ${[...new Set(detail.map(item => item?.loc?.at(-1)).filter(Boolean))].join(', ')}.` : `Error ${response.status}`);
    const error = new Error(message);
    error.status = response.status;
    error.detail = detail;
    throw error;
  }
  return response.status === 204 ? null : response.json();
}
export const post = (path, body) => rq(path, { method: 'POST', body: body instanceof FormData ? body : JSON.stringify(body ?? {}) });
export const put = (path, body) => rq(path, { method: 'PUT', body: JSON.stringify(body ?? {}) });
export const patch = (path, body) => rq(path, { method: 'PATCH', body: JSON.stringify(body ?? {}) });

export function uploadEvidence({ rqId, stage, operationId, lineId, packageId, incidentId, description, file }) {
  const form = new FormData();
  form.append('rq_id', rqId);
  form.append('stage', stage);
  if (operationId) form.append('operation_id', operationId);
  if (lineId) form.append('rq_line_id', lineId);
  if (packageId) form.append('package_id', packageId);
  if (incidentId) form.append('incident_id', incidentId);
  form.append('description', description || '');
  form.append('file', file);
  return post('/api/rq/evidences', form);
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function exportRows(filename, sheet, headers, rows) {
  const XLSX = await import('xlsx');
  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  ws['!cols'] = headers.map(header => ({ wch: Math.max(10, String(header).length + 2) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheet.slice(0, 31));
  XLSX.writeFile(wb, filename);
}
