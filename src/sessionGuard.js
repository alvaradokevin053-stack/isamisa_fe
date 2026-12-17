import { useEffect, useRef, useState } from 'react';
import { api } from './api';

// Control de sesión del lado del navegador:
// - sessionStorage sobrevive a recargar la página, pero se borra al cerrar la pestaña o el navegador.
//   Si la página se abre sin esa marca (y no hay otra pestaña con la sesión abierta), se pide ingresar de nuevo.
// - La última actividad se guarda en localStorage para que todas las pestañas compartan el mismo contador.

const TAB_KEY = 'isamisa:tab-session';
const ACTIVITY_KEY = 'isamisa:last-activity';
const CHANNEL = 'isamisa-session';
export const DEFAULT_IDLE_MINUTES = 10;
const WARNING_MS = 60_000;
const KEEPALIVE_MS = 2 * 60_000;
const ACTIVITY_WRITE_MS = 5_000;
const ACTIVITY_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'];

function store(kind) {
  try { return kind === 'session' ? window.sessionStorage : window.localStorage; } catch { return null; }
}

export function hasTabSession() { return store('session')?.getItem(TAB_KEY) === '1'; }
export function markTabSession() { try { store('session')?.setItem(TAB_KEY, '1'); } catch { /* sin almacenamiento */ } }
export function clearTabSession() { try { store('session')?.removeItem(TAB_KEY); } catch { /* sin almacenamiento */ } }

export function recordActivity(at = Date.now()) { try { store('local')?.setItem(ACTIVITY_KEY, String(at)); } catch { /* sin almacenamiento */ } }
function lastActivity() { return Number(store('local')?.getItem(ACTIVITY_KEY)) || 0; }

function openChannel() {
  try { return typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL); } catch { return null; }
}

// Pregunta si otra pestaña de la app tiene la sesión abierta en este momento.
export function otherTabIsSignedIn(timeout = 300) {
  const channel = openChannel();
  if (!channel) return Promise.resolve(false);
  return new Promise(resolve => {
    const done = answer => { clearTimeout(timer); channel.close(); resolve(answer); };
    const timer = setTimeout(() => done(false), timeout);
    channel.onmessage = event => { if (event.data?.type === 'signed-in') done(true); };
    channel.postMessage({ type: 'ping' });
  });
}

export function announceSignOut(reason) {
  const channel = openChannel();
  if (!channel) return;
  channel.postMessage({ type: 'signed-out', reason });
  channel.close();
}

// Mientras hay sesión: responde a las pestañas nuevas y se entera cuando otra pestaña la cierra.
export function useSessionChannel(signedIn, onSignedOut) {
  const handler = useRef(onSignedOut);
  handler.current = onSignedOut;
  useEffect(() => {
    if (!signedIn) return undefined;
    const channel = openChannel();
    if (!channel) return undefined;
    channel.onmessage = event => {
      if (event.data?.type === 'ping') channel.postMessage({ type: 'signed-in' });
      else if (event.data?.type === 'signed-out') handler.current(event.data.reason);
    };
    return () => channel.close();
  }, [signedIn]);
}

// Cuenta el tiempo sin actividad. Devuelve los segundos que faltan cuando entra en el último minuto (si no, null)
// y una función para seguir conectado. Mientras la persona trabaja, avisa al servidor para que no venza la sesión.
export function useIdleTimeout(enabled, minutes, onExpire) {
  const [secondsLeft, setSecondsLeft] = useState(null);
  const expire = useRef(onExpire);
  expire.current = onExpire;
  const warning = useRef(false);
  const lastPing = useRef(0);

  useEffect(() => {
    if (!enabled) { setSecondsLeft(null); return undefined; }
    const idleMs = Math.max(1, minutes || DEFAULT_IDLE_MINUTES) * 60_000;
    const warnMs = Math.min(WARNING_MS, idleMs / 2);
    let lastWrite = 0;
    let expired = false;
    warning.current = false;
    lastPing.current = Date.now();
    recordActivity();

    function activity() {
      if (warning.current) return; // con el aviso abierto hay que elegir «Seguir conectado»
      const now = Date.now();
      if (now - lastWrite > ACTIVITY_WRITE_MS) { lastWrite = now; recordActivity(now); }
      if (now - lastPing.current > KEEPALIVE_MS) {
        lastPing.current = now;
        api('/api/auth/keepalive', { method: 'POST' }).catch(() => { /* un 401 ya cierra la sesión en App */ });
      }
    }
    function tick() {
      if (expired) return;
      const idle = Date.now() - lastActivity();
      if (idle >= idleMs) {
        expired = true;
        warning.current = false;
        setSecondsLeft(null);
        expire.current();
      } else if (idle >= idleMs - warnMs) {
        warning.current = true;
        setSecondsLeft(Math.ceil((idleMs - idle) / 1000));
      } else if (warning.current) {
        warning.current = false; // otra pestaña registró actividad
        setSecondsLeft(null);
      }
    }

    ACTIVITY_EVENTS.forEach(name => window.addEventListener(name, activity, { passive: true, capture: true }));
    document.addEventListener('visibilitychange', tick);
    const timer = setInterval(tick, 1000);
    return () => {
      ACTIVITY_EVENTS.forEach(name => window.removeEventListener(name, activity, { capture: true }));
      document.removeEventListener('visibilitychange', tick);
      clearInterval(timer);
    };
  }, [enabled, minutes]);

  function stay() {
    warning.current = false;
    lastPing.current = Date.now();
    recordActivity();
    setSecondsLeft(null);
    api('/api/auth/keepalive', { method: 'POST' }).catch(() => {});
  }

  return [secondsLeft, stay];
}
