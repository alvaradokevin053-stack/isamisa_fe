import { useEffect, useState } from 'react';

// Hora actual que se actualiza sola, para textos como «hace 2 min».
export function useNow(interval = 30000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), interval);
    return () => clearInterval(timer);
  }, [interval]);
  return now;
}

const asTime = value => value == null ? null : value instanceof Date ? value.getTime()
  : typeof value === 'number' ? value : Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(value) ? value : `${value}Z`);

export function timeAgo(value, now = Date.now()) {
  const time = asTime(value);
  if (time == null || Number.isNaN(time)) return '';
  const seconds = Math.max(0, Math.round((now - time) / 1000));
  if (seconds < 45) return 'hace un momento';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;
  const days = Math.round(hours / 24);
  if (days < 7) return days === 1 ? 'ayer' : `hace ${days} días`;
  return formatDate(time);
}

export function formatDate(value, withTime = false) {
  const time = asTime(value);
  if (time == null || Number.isNaN(time)) return '—';
  return new Intl.DateTimeFormat('es-PE', withTime
    ? { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }
    : { day: 'numeric', month: 'short', year: 'numeric' }).format(time);
}

export function formatClock(value) {
  const time = asTime(value);
  if (time == null || Number.isNaN(time)) return '';
  return new Intl.DateTimeFormat('es-PE', { hour: '2-digit', minute: '2-digit' }).format(time);
}

// Descripción legible del navegador y equipo de una sesión.
export function describeDevice(userAgent = '') {
  const ua = String(userAgent);
  if (!ua) return { browser: 'Navegador', system: 'equipo no identificado', mobile: false };
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox'
    : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Navegador';
  const system = /iPad/.test(ua) ? 'iPad' : /iPhone/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android'
    : /Windows/.test(ua) ? 'Windows' : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'equipo no identificado';
  return { browser, system, mobile: /Mobile|Android|iPhone|iPad/.test(ua) };
}

// Contraseña temporal segura y fácil de dictar: sin letras ni números que se confundan.
export function generatePassword(length = 12) {
  const groups = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnpqrstuvwxyz', '23456789', '#$%*+-=?'];
  const all = groups.join('');
  const random = max => {
    const values = new Uint32Array(1);
    crypto.getRandomValues(values);
    return values[0] % max;
  };
  const chars = groups.map(group => group[random(group.length)]);
  while (chars.length < length) chars.push(all[random(all.length)]);
  for (let index = chars.length - 1; index > 0; index--) {
    const swap = random(index + 1);
    [chars[index], chars[swap]] = [chars[swap], chars[index]];
  }
  return chars.join('');
}

export function passwordStrength(password = '') {
  const checks = [
    { label: 'Al menos 8 caracteres', ok: password.length >= 8 },
    { label: 'Mayúsculas y minúsculas', ok: /[a-z]/.test(password) && /[A-Z]/.test(password) },
    { label: 'Al menos un número', ok: /\d/.test(password) },
    { label: 'Un símbolo o 12 caracteres', ok: /[^A-Za-z0-9]/.test(password) || password.length >= 12 },
  ];
  const score = password ? checks.filter(check => check.ok).length : 0;
  const label = !password ? '' : score <= 1 ? 'Débil' : score === 2 ? 'Aceptable' : score === 3 ? 'Buena' : 'Fuerte';
  return { checks, score, label };
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
