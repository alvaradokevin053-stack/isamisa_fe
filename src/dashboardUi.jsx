import { ArrowDownRight, ArrowUpRight, Minus, MoveHorizontal } from 'lucide-react';
import { palette, status } from './dashboardTheme';

// Piezas pequeñas que comparten todas las secciones del dashboard.

const glyphs = {
  critical: <>
    <path d="M7.5 2h9L22 7.5v9L16.5 22h-9L2 16.5v-9z" fill={status.critical}/>
    <path d="M12 7v6M12 16.5v.5" stroke="#fff" strokeWidth="2.4" strokeLinecap="round"/>
  </>,
  serious: <>
    <path d="M10.3 3.2a2 2 0 0 1 3.4 0l8.4 14.6A2 2 0 0 1 20.4 21H3.6a2 2 0 0 1-1.7-3.2z" fill={status.serious}/>
    <path d="M12 9v5M12 17.3v.2" stroke="#2b1306" strokeWidth="2.4" strokeLinecap="round"/>
  </>,
  warning: <>
    <circle cx="12" cy="12" r="10" fill={status.warning}/>
    <path d="M12 7v6M12 16.5v.5" stroke="#2b1d00" strokeWidth="2.4" strokeLinecap="round"/>
  </>,
  good: <>
    <circle cx="12" cy="12" r="10" fill={status.good}/>
    <path d="m7.5 12.5 3 3 6-6.5" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/>
  </>,
  info: <>
    <circle cx="12" cy="12" r="10" fill={status.info}/>
    <path d="M12 11v6M12 7.5v.5" stroke="#fff" strokeWidth="2.4" strokeLinecap="round"/>
  </>,
};

// Icono de estado: forma y color distintos por nivel (no depende solo del color).
export function ToneIcon({ tone = 'info', size = 18 }) {
  return <svg className="ii-tone-icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    {glyphs[tone] || glyphs.info}
  </svg>;
}

// Estado con icono y texto.
export function ToneLabel({ tone, children, className = '' }) {
  return <span className={`ii-tone ${className}`} data-tone={tone}><ToneIcon tone={tone} size={16}/>{children}</span>;
}

// Variación con flecha. `better` indica si subir es bueno ('up') o malo ('down').
export function Delta({ value, text, better = 'up', title }) {
  const neutral = value == null || value === 0;
  const tone = neutral ? 'neutral' : (value > 0) === (better === 'up') ? 'good' : 'bad';
  const Icon = neutral ? Minus : value > 0 ? ArrowUpRight : ArrowDownRight;
  return <span className="ii-delta" data-tone={tone} title={title}><Icon size={14} strokeWidth={2.4} aria-hidden="true"/>{text}</span>;
}

// Grupo de botones excluyentes (moneda, vista gráfico/tabla, etc.).
export function Segmented({ label, value, options, onChange, className = '' }) {
  return <div className={`ii-seg ${className}`} role="group" aria-label={label}>
    {options.map(option => <button key={option.value} type="button" aria-pressed={option.value === value}
      disabled={option.disabled} title={option.title} onClick={() => onChange(option.value)}>
      {option.icon}{option.label}
    </button>)}
  </div>;
}

// Línea de tendencia mínima. Los huecos (null) cortan la línea.
export function Sparkline({ values = [], width = 80, height = 24, color = palette.eri, label }) {
  const finite = values.filter(value => value != null && Number.isFinite(value));
  if (finite.length < 2) return null;
  const min = Math.min(...finite);
  const range = Math.max(...finite) - min || 1;
  const x = index => values.length === 1 ? width / 2 : 2 + index * (width - 4) / (values.length - 1);
  const y = value => height - 3 - (value - min) / range * (height - 6);
  let open = false;
  const path = values.map((value, index) => {
    if (value == null || !Number.isFinite(value)) { open = false; return ''; }
    const command = open ? 'L' : 'M';
    open = true;
    return `${command}${x(index).toFixed(1)} ${y(value).toFixed(1)}`;
  }).join(' ');
  const lastIndex = values.findLastIndex(value => value != null && Number.isFinite(value));
  return <svg className="ii-sparkline" width={width} height={height} viewBox={`0 0 ${width} ${height}`}
    role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : 'true'}>
    <path d={path} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
    <circle cx={x(lastIndex)} cy={y(values[lastIndex])} r="2.5" fill={color}/>
  </svg>;
}

// Muestra de color para leyendas: cuadrado, punto, anillo o línea discontinua.
export function Swatch({ color, shape = 'square', bordered = false }) {
  return <span className="ii-swatch" data-shape={shape} aria-hidden="true"
    style={{ background: color, color, border: bordered ? `1px solid ${palette.pendingBorder}` : undefined }}/>;
}

// Aviso para pantallas angostas: la tabla tiene más columnas a la derecha (solo visible por CSS en móviles y tabletas).
export function ScrollHint() {
  return <p className="ii-scroll-hint" aria-hidden="true"><MoveHorizontal size={14}/>Desliza la tabla para ver todas las columnas</p>;
}
