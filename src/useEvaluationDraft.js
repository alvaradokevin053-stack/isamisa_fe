import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';

const DELAY = 500;

// Guardado que quedó en camino al salir de una evaluación: la lista lo espera para mostrar el avance real.
export let leavingSave = Promise.resolve();

// Guardado automático de una evaluación en proceso: envía solo lo que cambió, de a una petición por vez, y al salir
// de la pantalla manda lo pendiente. Si falla la conexión, lo calificado sigue en pantalla y se puede reintentar.
export function useEvaluationDraft(evaluation, setEvaluation) {
  const id = evaluation?.id;
  const pending = useRef({ scores: {}, fields: {} });
  const queue = useRef(Promise.resolve());
  const timer = useRef(null);
  const alive = useRef(true);
  const [draft, setDraft] = useState(pending.current);
  const [state, setState] = useState('idle');

  const update = useCallback(next => { pending.current = next; if (alive.current) setDraft(next); }, []);
  const hasPending = () => Object.keys(pending.current.scores).length > 0 || Object.keys(pending.current.fields).length > 0;

  const send = useCallback(async complete => {
    if (!hasPending() && !complete) return null;
    const sent = pending.current;
    const drop = (current, done) => Object.fromEntries(Object.entries(current).filter(([key, value]) => done[key] !== value));
    if (alive.current) setState('saving');
    try {
      const saved = await api(`/api/warehouse-evaluations/${id}`, { method: 'PUT', body: JSON.stringify({
        scores: Object.entries(sent.scores).map(([key, score]) => ({ key, score })), ...sent.fields, complete }) });
      if (alive.current) setEvaluation(saved);
      update({ scores: drop(pending.current.scores, sent.scores), fields: drop(pending.current.fields, sent.fields) });
      if (alive.current) setState(hasPending() ? 'saving' : 'saved');
      return saved;
    } catch (error) {
      if (alive.current) setState('error');
      throw error;
    }
  }, [id, setEvaluation, update]);

  const save = useCallback((complete = false) => {
    clearTimeout(timer.current);
    const run = () => send(complete);
    const result = queue.current.then(run, run);
    queue.current = result.catch(() => {});
    return result;
  }, [send]);

  const change = useCallback(patch => {
    update({ scores: { ...pending.current.scores, ...patch.scores }, fields: { ...pending.current.fields, ...patch.fields } });
    setState('saving');
    clearTimeout(timer.current);
    // El error queda a la vista junto al botón, con la opción de reintentar.
    timer.current = setTimeout(() => save().catch(() => {}), DELAY);
  }, [save, update]);

  useEffect(() => {
    alive.current = true;
    pending.current = { scores: {}, fields: {} };
    setDraft(pending.current);
    setState('idle');
    const warn = event => { if (hasPending()) event.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
      alive.current = false;
      if (hasPending()) leavingSave = save().catch(() => {});
    };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  return { draft, state, change, save };
}
