import {
  Ban, CircleCheck, CircleDashed, Clock, Hourglass, PackageCheck, PackageOpen, ShoppingCart, Truck,
} from 'lucide-react';

// Estados y categorías del MRP. El color nunca va solo: siempre acompaña a un texto.
export const STATUS = {
  PENDIENTE: { label: 'Pendiente de aprobación', color: '#B45309', icon: Hourglass },
  APROBADO: { label: 'Aprobado', color: '#2563EB', icon: CircleCheck },
  EN_PROCESAMIENTO: { label: 'En procesamiento', color: '#7C3AED', icon: Clock },
  PARCIAL: { label: 'Atendido parcial', color: '#EA580C', icon: PackageOpen },
  ATENDIDO: { label: 'Atendido', color: '#16A34A', icon: PackageCheck },
  ANULADO: { label: 'Anulado', color: '#64748B', icon: Ban },
};
export const COVERAGE = {
  TOTAL: { label: 'Cobertura total', color: '#16A34A' },
  PARCIAL: { label: 'Cobertura parcial', color: '#EA580C' },
  NINGUNA: { label: 'Sin cobertura', color: '#DC2626' },
};
export const DAYS = {
  CRITICO: { label: 'Crítico', color: '#DC2626' },
  PREVENTIVO: { label: 'Preventivo', color: '#EA580C' },
  ADECUADO: { label: 'Adecuado', color: '#16A34A' },
  ALTA: { label: 'Cobertura alta', color: '#2563EB' },
};
export const ROTATION = {
  ALTA: { label: 'Alta rotación', color: '#16A34A' },
  MEDIA: { label: 'Media rotación', color: '#2563EB' },
  BAJA: { label: 'Baja rotación', color: '#EA580C' },
  SIN_MOVIMIENTO: { label: 'Sin movimiento', color: '#64748B' },
};
export const ACTION = {
  COMPRAR: { label: 'Gestionar compra', color: '#DC2626' },
  TRANSFERIR: { label: 'Realizar transferencia', color: '#7C3AED' },
  ESPERAR: { label: 'Esperar recepción programada', color: '#0D9488' },
  REPONER: { label: 'Reposición preventiva', color: '#EA580C' },
  ATENDER: { label: 'Atender con stock', color: '#16A34A' },
  SOBRESTOCK: { label: 'Evaluar sobrestock', color: '#2563EB' },
};
export const PURCHASE = {
  NECESIDAD_IDENTIFICADA: { label: 'Necesidad identificada', color: '#DC2626', icon: CircleDashed },
  PENDIENTE_DERIVACION: { label: 'Pendiente de derivación', color: '#B45309', icon: Hourglass },
  DERIVADO: { label: 'Derivado a Compras', color: '#2563EB', icon: ShoppingCart },
  EN_GESTION: { label: 'En gestión de compra', color: '#7C3AED', icon: Clock },
  OC_EMITIDA: { label: 'OC emitida', color: '#0D9488', icon: CircleCheck },
  PENDIENTE_RECEPCION: { label: 'Pendiente de recepción', color: '#0D9488', icon: Truck },
  RECEPCION_PARCIAL: { label: 'Recepción parcial', color: '#EA580C', icon: PackageOpen },
  RECEPCION_TOTAL: { label: 'Recepción total', color: '#16A34A', icon: PackageCheck },
  CERRADO: { label: 'Cerrado', color: '#123451', icon: CircleCheck },
  ANULADO: { label: 'Anulado', color: '#64748B', icon: Ban },
};
export const TRANSFER = {
  SOLICITADA: { label: 'Solicitada', color: '#B45309' },
  APROBADA: { label: 'Aprobada', color: '#2563EB' },
  EN_TRANSITO: { label: 'En tránsito', color: '#EA580C' },
  RECIBIDA: { label: 'Recibida', color: '#16A34A' },
  ANULADA: { label: 'Anulada', color: '#64748B' },
};
export const ABC = {
  A: { label: 'A', color: '#0B2E4D' }, B: { label: 'B', color: '#2F74C0' }, C: { label: 'C', color: '#8FA9C4' },
};
export const MOVES = {
  SALDO_BASE: 'Saldo del ERP', ATENCION: 'Salida por RQ', DEVOLUCION: 'Devolución de RQ', RECEPCION: 'Recepción de compra', TRANSFER_SALIDA: 'Salida por transferencia',
  TRANSFER_ENTRADA: 'Ingreso por transferencia', AJUSTE: 'Ajuste', REVERSION: 'Reversión',
};
export const LOGS = {
  REGISTRO_RQ: 'Registro del RQ', MODIFICACION_RQ: 'Modificación del RQ', APROBACION: 'Aprobación', CANTIDAD_APROBADA: 'Cantidad aprobada', ANULACION: 'Anulación',
  SALDO_ANULADO: 'Saldo anulado', PROCESAMIENTO: 'Procesamiento', RESERVA: 'Reserva', RESERVA_LIBERADA: 'Reserva liberada', AUTORIZACION_PARCIAL: 'Atención parcial autorizada',
  ORDEN_RQ: 'Orden enviada al módulo RQ', DESCUENTO: 'Stock descontado', ATENCION: 'Atención (salida del almacén)', CAMBIO_ESTADO: 'Cambio de estado', REVERSION: 'Reversión', AJUSTE: 'Ajuste de stock', BLOQUEO: 'Bloqueo de stock', BLOQUEO_LIBERADO: 'Bloqueo liberado',
  PRIORIDAD: 'Cambio de prioridad', FECHA_REQUERIDA: 'Cambio de fecha requerida', ALMACEN_QUE_ATIENDE: 'Cambio de almacén que atiende', NECESIDAD_DE_COMPRA: 'Necesidad de compra',
  TRANSFERENCIA_SOLICITADA: 'Transferencia solicitada', TRANSFER_SALIDA: 'Despacho de transferencia', TRANSFER_ENTRADA: 'Recepción de transferencia', TRANSFER_DIFERENCIA: 'Diferencia en transferencia',
  PARAMETROS: 'Parámetros del SKU', EQUIVALENCIA: 'Equivalencia registrada', EQUIVALENCIA_RETIRADA: 'Equivalencia retirada', CONFIGURACION: 'Configuración',
  CARGA_RQ: 'Carga de RQ', CARGA_EXISTENCIAS: 'Carga de existencias', CARGA_CONSUMOS: 'Carga de consumos', CARGA_PARAMETROS: 'Carga de parámetros',
};

// Alertas: cómo se resumen en la portada y a dónde llevan.
export const ALERTS = {
  overdue: { short: 'Fuera de tiempo', text: ['requerimiento está fuera de tiempo', 'requerimientos están fuera de tiempo'], rank: 1, urgent: true },
  stockout: { short: 'Por agotarse', text: ['producto se agota antes de poder reponerlo', 'productos se agotan antes de poder reponerlos'], rank: 2, urgent: true },
  purchase_late: { short: 'OC vencida', text: ['orden de compra no llegó en su fecha', 'órdenes de compra no llegaron en su fecha'], rank: 3, urgent: true },
  negative: { short: 'Stock negativo', text: ['producto tiene stock negativo por revisar', 'productos tienen stock negativo por revisar'], rank: 4, tab: 'stock', filter: { filter: 'negative' } },
  expiry: { short: 'Por vencer', text: ['lote vencido o próximo a vencer', 'lotes vencidos o próximos a vencer'], rank: 5 },
  transfer_late: { short: 'Transferencia tardía', text: ['transferencia no llegó a tiempo', 'transferencias no llegaron a tiempo'], rank: 6 },
  gap: { short: 'Sede sin cobertura', text: ['producto queda sin cobertura en su sede entre envíos', 'productos quedan sin cobertura en su sede entre envíos'], rank: 7 },
  stale_stock: { short: 'Stock desactualizado', text: ['almacén tiene el stock desactualizado', 'almacenes tienen el stock desactualizado'], rank: 8, tab: 'stock', filter: { open: 'import' } },
};

export const ND = '—';
const missing = value => value === null || value === undefined || value === '' || Number.isNaN(value);
export const num = (value, digits = 2) => (missing(value) ? ND : Number(value).toLocaleString('es-PE', { maximumFractionDigits: digits }));
export const pct = value => (missing(value) ? ND : `${num(value, 1)} %`);
export const money = value => (missing(value) ? ND : `S/ ${Number(value).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
export const compact = value => {
  if (missing(value)) return ND;
  const size = Math.abs(value);
  if (size >= 1e6) return `S/ ${num(value / 1e6, 2)} M`;
  if (size >= 1e4) return `S/ ${num(value / 1e3, 1)} mil`;
  return `S/ ${num(value, 0)}`;
};
export const days = value => (missing(value) ? ND : `${num(value, 1)} ${Number(value) === 1 ? 'día' : 'días'}`);
export const date = iso => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : ND);
export const dateTime = iso => (iso ? new Date(iso).toLocaleString('es-PE', { timeZone: 'America/Lima', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : ND);
export const query = params => {
  const text = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== '' && value !== null && value !== undefined && value !== false)).toString();
  return text ? `?${text}` : '';
};
export const plain = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export async function exportSheet(name, columns, rows) {
  const { utils, writeFile } = await import('xlsx');
  const data = rows.map(row => Object.fromEntries(columns.map(column => {
    const value = column.value ? column.value(row) : row[column.key];
    return [column.label, value ?? ''];
  })));
  const sheet = utils.json_to_sheet(data, { header: columns.map(column => column.label) });
  sheet['!cols'] = columns.map(column => ({ wch: Math.max(12, column.label.length + 2) }));
  const book = utils.book_new();
  utils.book_append_sheet(book, sheet, 'Datos');
  writeFile(book, `${name}_${new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Lima' })}.xlsx`);
}
