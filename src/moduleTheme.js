import { ClipboardCheck, Database, FileChartColumn, LayoutDashboard, PackageCheck, QrCode, Settings, Warehouse } from 'lucide-react';

// Paleta sobria: cuatro tonos ligados a la marca, uno por familia de módulos.
// `accent` es el color principal, `accent2` un tono más claro del mismo color, `soft` el fondo suave e `ink` el texto sobre ese fondo.
const families = {
  analysis: { accent: '#1f4e8c', accent2: '#2c64a8', soft: '#ebf1f8', ink: '#163a68' },   // azul institucional
  masters: { accent: '#1d6670', accent2: '#287c86', soft: '#e8f2f3', ink: '#124a51' },    // petróleo
  operation: { accent: '#463f8f', accent2: '#5850a6', soft: '#efeef8', ink: '#2e2966' },  // índigo
  system: { accent: '#44526a', accent2: '#56657f', soft: '#eef1f5', ink: '#263245' },     // pizarra
};

// Identidad de cada módulo: familia de color, grupo del menú y una frase que explica para qué sirve.
// El orden de esta lista es el orden del menú: General, Operación, Análisis, Maestros y Sistema.
export const modules = [
  { label: 'Dashboard 360°', key: 'dashboard', ...families.analysis, icon: LayoutDashboard, group: 'General',
    description: 'Exactitud, impacto y seguimiento de los inventarios en una sola vista.' },
  { label: 'Toma de inventario', key: 'audits', ...families.operation, icon: ClipboardCheck, group: 'Operación',
    description: 'Conteo, evaluación, conciliación y cierre de cada auditoría.' },
  { label: 'RQ', key: 'receipts', ...families.operation, icon: PackageCheck, group: 'Operación',
    description: 'Gestión integral de requerimientos (RQ): registro, picking, packing, despacho y entrega.' },
  { label: 'Etiquetas QR', key: 'labels', ...families.operation, icon: QrCode, group: 'Operación',
    description: 'Diseño e impresión de etiquetas QR en la medida que necesites.' },
  { label: 'Reportes e históricos', key: 'reports', ...families.analysis, icon: FileChartColumn, group: 'Análisis',
    description: 'Diferencias valorizadas por almacén, periodo y familia.' },
  { label: 'Data maestras', key: 'master_data', ...families.masters, icon: Database, group: 'Maestros',
    description: 'Catálogo de productos y bases de stock por almacén.' },
  { label: 'Almacenes', key: 'warehouses', ...families.masters, icon: Warehouse, group: 'Maestros',
    description: 'Almacenes principales, subalmacenes y su estado.' },
  { label: 'Configuración', key: 'settings', ...families.system, icon: Settings, group: 'Sistema',
    description: 'Tu cuenta, usuarios y permisos de acceso.' },
];

export const moduleByLabel = label => modules.find(module => module.label === label) || modules[0];

// Variables CSS del módulo activo; se aplican en el contenedor principal.
export const moduleStyle = module => ({
  '--mod': module.accent, '--mod-2': module.accent2, '--mod-soft': module.soft, '--mod-ink': module.ink,
});

// Saludo según la hora de Lima.
export function greeting(date = new Date()) {
  const hour = Number(new Intl.DateTimeFormat('es-PE', { hour: 'numeric', hourCycle: 'h23', timeZone: 'America/Lima' }).format(date));
  return hour < 12 ? 'Buenos días' : hour < 19 ? 'Buenas tardes' : 'Buenas noches';
}

export const firstName = user => String(user?.display_name || user?.username || '').trim().split(/\s+/)[0] || 'equipo';

export const initials = user => {
  const parts = String(user?.display_name || user?.username || '?').trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
};

// Color estable del avatar a partir del usuario: cada persona conserva siempre el mismo tono.
const avatarHues = [214, 186, 246, 222, 200, 160];
export function avatarColor(user) {
  const text = String(user?.username || user?.id || '');
  let hash = 0;
  for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  const hue = avatarHues[hash % avatarHues.length];
  return `linear-gradient(135deg, hsl(${hue} 48% 44%), hsl(${hue} 52% 34%))`;
}

// Preferencias de interfaz guardadas por usuario en este navegador.
const prefKey = user => `isamisa:ui:${user?.id ?? user?.username ?? 'anon'}`;
export function readPrefs(user) {
  try { return JSON.parse(localStorage.getItem(prefKey(user)) || '{}') || {}; } catch { return {}; }
}
export function writePrefs(user, patch) {
  try { localStorage.setItem(prefKey(user), JSON.stringify({ ...readPrefs(user), ...patch })); } catch { /* almacenamiento no disponible */ }
}

// Tono de un mensaje del sistema: los módulos usan el mismo canal para confirmaciones y errores.
export function messageTone(text) {
  const value = String(text || '').trim();
  if (!value) return null;
  if (/^(aún no|especifica|ingresa|selecciona|guarda o cancela|la confirmación)/i.test(value)) return 'warning';
  if (/no se pudo|error|fall[óo]|inválid|denegad|no autorizado/i.test(value)) return 'error';
  if (/(guardad[oa]s?|completad[oa]s?|completo\.|agregad[oa]|cread[oa]|registr(ó|ad[oa])|cerrad[oa]s?|cerraron|actualizad[oa]s?|restablecid[oa]s?|eliminad[oa]|anulad[oa]|(des)?activad[oa])/i.test(value)) return 'success';
  return 'error';
}
