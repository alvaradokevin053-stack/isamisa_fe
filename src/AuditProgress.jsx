import React, { useEffect, useRef, useState } from 'react';

// Barras de progreso de la toma de inventario: se llenan al aparecer, avanzan con un brillo suave mientras
// falta, dan un pulso cada vez que suman (un producto contado) y celebran al llegar al 100 %.
// Con «Animaciones reducidas» (Configuración) o la preferencia del sistema, todo cambia sin movimiento.

export function reducedMotion() {
  if (typeof window === 'undefined') return true;
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || document.querySelector('.shell.reduce-motion'));
}

const clamp = value => Math.max(0, Math.min(100, Number(value) || 0));

// Número que cuenta hasta su valor en lugar de saltar.
export function useAnimatedNumber(target, duration = 700) {
  const goal = Number(target) || 0;
  const [shown, setShown] = useState(() => (reducedMotion() ? goal : 0));
  const current = useRef(shown);
  useEffect(() => {
    if (reducedMotion()) { current.current = goal; setShown(goal); return undefined; }
    const origin = current.current;
    if (origin === goal) return undefined;
    const start = performance.now();
    let frame = 0;
    const tick = now => {
      const progress = Math.min(1, (now - start) / duration);
      const value = origin + (goal - origin) * (1 - (1 - progress) ** 3);
      current.current = value;
      setShown(value);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [goal, duration]);
  return shown;
}

export function AnimatedNumber({ value, format = number => Math.round(number).toLocaleString('es-PE') }) {
  return <>{format(useAnimatedNumber(value))}</>;
}

// `className` conserva la medida y el fondo de cada lugar; `markers` dibuja los cortes de etapa (en %).
// `flow` agrega el brillo continuo: solo en las barras de avance principales, para no recargar listas.
export function ProgressMeter({ value, className = '', markers = [], tone, flow = false, ...props }) {
  const percent = clamp(value);
  const [width, setWidth] = useState(() => (reducedMotion() ? percent : 0));
  const previous = useRef(percent);
  const [pulse, setPulse] = useState(0);
  const [celebrate, setCelebrate] = useState(false);

  // Se dibuja en 0 y en el siguiente cuadro pasa al valor: así la barra se llena al aparecer.
  useEffect(() => {
    const frame = requestAnimationFrame(() => setWidth(percent));
    return () => cancelAnimationFrame(frame);
  }, [percent]);

  useEffect(() => {
    // El festejo suena al llegar al 100 % en pantalla, no al abrir algo que ya estaba completo.
    if (percent > previous.current + 0.01 && !reducedMotion()) {
      setPulse(value => value + 1);
      if (percent >= 100) setCelebrate(true);
    }
    if (percent < 100) setCelebrate(false);
    previous.current = percent;
  }, [percent]);

  const done = percent >= 100;
  const state = done ? ` done${celebrate ? ' celebrate' : ''}` : percent > 0 && flow ? ' running' : '';
  return <span className={`audit-meter ${className}${state}`} data-tone={tone} {...props}>
    <span className="audit-meter-fill" style={{ width: `${width}%` }}>
      {pulse > 0 && <i key={pulse} className="audit-meter-pulse" aria-hidden="true"/>}
    </span>
    {markers.map(mark => <i key={mark} className={`audit-meter-mark${percent >= mark ? ' passed' : ''}`} style={{ left: `${mark}%` }} aria-hidden="true"/>)}
  </span>;
}
