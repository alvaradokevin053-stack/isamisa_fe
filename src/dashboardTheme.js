// Colores y estados compartidos del dashboard.
// La paleta de series (ERI, faltantes, excedentes, pendientes) está validada para
// lectura con daltonismo sobre fondo blanco. El azul de excedentes tiene poco contraste
// con el blanco: siempre va acompañado de una etiqueta o valor visible.
export const palette = {
  eri: '#1757ac',          // ERI actual, líneas exactas y serie principal
  previous: '#8b95a3',     // periodo anterior, ERI inicial y series de referencia
  short: '#ec4647',        // faltantes
  over: '#4f9cf0',         // excedentes
  pending: '#dfe5ec',      // pendientes
  pendingBorder: '#c2cbd6',
  meta: '#5f6b7a',         // línea discontinua de la meta sobre fondo claro
  metaOnDark: '#facc15',   // meta sobre el panel azul oscuro
  ink: '#17263a',
  navy: '#0b2e4d',
  muted: '#546478',
  soft: '#3d4b5c',
  grid: '#e7edf3',
  border: '#e3e9f0',
  surface: '#ffffff',
  goodText: '#006c10',     // texto de una variación favorable
  badText: '#b42318',      // texto de una variación desfavorable
};

// Colores reservados para estados. Siempre se muestran con icono y texto.
export const status = {
  critical: '#dc3c3d',
  serious: '#f18a59',
  warning: '#fbb315',
  good: '#0aac23',
  info: '#64748b',
};

// Relleno del mapa de calor según la distancia a la meta (un solo tono, de claro a intenso).
export const heat = {
  good: { fill: '#eaf0f6', text: '#17263a' },
  warning: { fill: '#fcdcd8', text: '#17263a' },
  serious: { fill: '#f3a29a', text: '#17263a' },
  critical: { fill: '#c62f32', text: '#ffffff' },
  none: { fill: '#f3f6f9', text: '#546478', border: '#dfe5ec' },
};

// Ubica un ERI en las bandas de las reglas: meta > alerta > crítico.
export function eriTone(value, rules) {
  if (value == null || !Number.isFinite(value)) return 'none';
  if (value >= rules.meta) return 'good';
  if (value >= rules.alerta) return 'warning';
  if (value >= rules.critico) return 'serious';
  return 'critical';
}

export const toneLabel = {
  good: 'En meta',
  warning: 'Bajo la meta',
  serious: 'En alerta',
  critical: 'Crítico',
  none: 'Sin datos',
};

// Severidad de las alertas, de mayor a menor.
export const severity = {
  critical: { label: 'Crítica', tone: 'critical', order: 0 },
  high: { label: 'Alta', tone: 'serious', order: 1 },
  medium: { label: 'Media', tone: 'warning', order: 2 },
  info: { label: 'Informativa', tone: 'info', order: 3 },
};
