import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

const VIEW_KEY = 'gi-isamisa-count-view';

function readView() {
  try { return localStorage.getItem(VIEW_KEY) === 'completa' ? 'completa' : 'esencial'; } catch { return 'esencial'; }
}

// Conteo ampliado: la sección ocupa toda la ventana sin volver a montarse, así se conservan borradores, filtros y página.
// `available` indica si la fase está a la vista; al salir de ella, el modo se apaga solo. También la usan el segundo
// conteo y la conciliación.
export function useExpandedCount(available, startExpanded = false) {
  const section = useRef(null);
  const lastField = useRef(null);
  const [active, setActive] = useState(startExpanded);
  const [view, setView] = useState(readView);
  const expanded = active && available;

  useEffect(() => { if (!available) setActive(false); }, [available]);

  const changeView = useCallback(value => {
    setView(value);
    try { localStorage.setItem(VIEW_KEY, value); } catch { /* almacenamiento no disponible */ }
  }, []);

  // Recuerda el último campo usado para volver a él al ampliar o reducir.
  const rememberField = useCallback(event => {
    if (event.target.closest('.audit-count-table, .second-table, .audit-reconciliation-table')) lastField.current = event.target;
  }, []);

  useLayoutEffect(() => {
    if (!expanded) return undefined;
    const node = section.current;
    const root = document.documentElement;
    const scrollY = window.scrollY;
    const overflow = root.style.overflow;
    root.style.overflow = 'hidden';

    // Lo que queda detrás no recibe foco; los avisos y los diálogos siguen disponibles.
    const blocked = [];
    for (let current = node; current.parentElement && current.parentElement !== document.body; current = current.parentElement) {
      for (const sibling of current.parentElement.children) {
        if (sibling === current || sibling.inert || sibling.matches('.notice-stack, .palette-backdrop, dialog')) continue;
        sibling.inert = true;
        blocked.push(sibling);
      }
    }

    // En captura: se revisa si hay un diálogo abierto antes de que el propio diálogo se cierre con Esc.
    function escape(event) {
      if (event.key !== 'Escape' || event.isComposing || document.querySelector('dialog[open], [role="dialog"]')) return;
      event.preventDefault();
      setActive(false);
    }
    document.addEventListener('keydown', escape, true);
    returnToField(lastField.current);

    return () => {
      document.removeEventListener('keydown', escape, true);
      blocked.forEach(sibling => { sibling.inert = false; });
      root.style.overflow = overflow;
      requestAnimationFrame(() => {
        if (!node.isConnected) return;
        window.scrollTo(0, scrollY);
        returnToField(lastField.current);
      });
    };
  }, [expanded]);

  return { section, expanded, toggle: () => setActive(value => !value), view, changeView, rememberField };
}

function returnToField(field) {
  if (!field?.isConnected) return;
  field.scrollIntoView({ block: 'center', inline: 'nearest' });
  // En pantallas táctiles, enfocar abriría el teclado sin que lo pidan.
  if (!window.matchMedia('(pointer: coarse)').matches) field.focus({ preventScroll: true });
}
