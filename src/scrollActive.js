// Barras de pestañas que se deslizan de lado en pantallas angostas: mantiene a la vista la pestaña activa.
import { useEffect, useRef } from 'react';

export function useActiveTabInView(active, selector = '[aria-selected="true"], [aria-current="page"], .active, .selected') {
  const ref = useRef(null);
  useEffect(() => {
    const bar = ref.current;
    const item = bar?.querySelector(selector);
    if (!bar || !item || bar.scrollWidth <= bar.clientWidth) return;
    const left = item.getBoundingClientRect().left - bar.getBoundingClientRect().left + bar.scrollLeft, right = left + item.offsetWidth;
    if (left < bar.scrollLeft + 8) bar.scrollTo({ left: Math.max(0, left - 16), behavior: 'smooth' });
    else if (right > bar.scrollLeft + bar.clientWidth - 8) bar.scrollTo({ left: right - bar.clientWidth + 16, behavior: 'smooth' });
  }, [active, selector]);
  return ref;
}
