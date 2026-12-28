import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowUpRight, CalendarDays, CircleCheck, ClipboardCheck, Info, ListChecks, RefreshCw, RotateCcw, Trash2, UserRound, Warehouse } from 'lucide-react';
import { api } from './api';
import AuditEvaluationCriteria, { isRated, LOW_SCORE, scoreLabel, scorePercent } from './AuditEvaluationCriteria';
import { formatAuditDate } from './auditReport';
import { ConfirmDialog, SettingsDialog } from './settingsUi';
import { useEvaluationDraft } from './useEvaluationDraft';

const SAVE_TEXT = { saving: 'Guardando…', saved: 'Avance guardado' };

export default function EvaluationDetail({ evaluationId, refreshToken, locationOf, typeOf, canSupervise, onBack, onOpenInventory, setError }) {
  const [evaluation, setEvaluation] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [showMissing, setShowMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [auditorText, setAuditorText] = useState(null);
  const { draft, state, change, save } = useEvaluationDraft(evaluation, setEvaluation);

  const load = useCallback(async () => {
    try { setEvaluation(await api(`/api/warehouse-evaluations/${evaluationId}`)); }
    catch (error) { setError(error.message); if (error.status === 404) onBack(); }
  }, [evaluationId, setError]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load, refreshToken]);

  // Lo guardado con lo que todavía se está enviando encima.
  const scores = useMemo(() => (evaluation?.scores || []).map(row => row.key in draft.scores ? { ...row, score: draft.scores[row.key] } : row), [evaluation, draft]);
  if (!evaluation) return <section className="audit-operation"><div className="audit-empty-state plan-loading"><RefreshCw size={20}/><b>Cargando evaluación…</b></div></section>;

  const { inventory } = evaluation;
  const facts = inventory?.facts;
  const finished = evaluation.status === 'FINALIZADA';
  const rated = scores.filter(isRated).length;
  const percent = scorePercent(scores);
  const weak = scores.filter(row => isRated(row) && row.score <= LOW_SCORE);
  const auditor = auditorText ?? evaluation.auditor;
  const observations = draft.fields.observations ?? evaluation.observations;

  // Al volver se espera el guardado, para que la lista muestre el avance real.
  async function leave() {
    try { await save(); onBack(); } catch { setDialog('leave'); }
  }

  function finish() {
    if (!auditor.trim()) {
      setError('Ingresa el nombre del evaluador.');
      document.getElementById('evaluation-auditor')?.focus();
      return;
    }
    const first = scores.find(row => !isRated(row));
    if (first) {
      setShowMissing(true);
      const missing = scores.length - rated;
      setError(`Falta calificar ${missing} ${missing === 1 ? 'criterio' : 'criterios'}: quedaron resaltados.`);
      const row = document.getElementById(`criterion-${evaluation.id}-${first.key}-row`);
      row?.scrollIntoView({ block: 'center' });
      row?.querySelector('input')?.focus({ preventScroll: true });
      return;
    }
    setProblem('');
    setDialog('finish');
  }

  async function confirmFinish() {
    setBusy(true);
    try {
      const saved = await save(true);
      setDialog(null);
      setShowMissing(false);
      setError(`Evaluación finalizada con ${Number(saved.score_percent).toFixed(1)}%.`);
      window.scrollTo({ top: 0 });
    } catch (error) {
      setProblem(error.message);
    } finally { setBusy(false); }
  }

  async function syncCriteria() {
    setBusy(true);
    try {
      await save();
      setEvaluation(await api(`/api/warehouse-evaluations/${evaluation.id}/sync-criteria`, { method: 'POST' }));
      setError('Criterios actualizados: se conservó lo ya calificado que sigue en la lista.');
    } catch (error) { setError(error.message); }
    finally { setBusy(false); }
  }

  async function reopen() {
    setEvaluation(await api(`/api/warehouse-evaluations/${evaluation.id}/reopen`, { method: 'POST' }));
    setError('Evaluación reabierta: ya puedes corregirla.');
  }

  async function remove() {
    await api(`/api/warehouse-evaluations/${evaluation.id}`, { method: 'DELETE' });
    setError(`Evaluación de ${inventory.number} eliminada.`);
    onBack();
  }

  return <section className="audit-operation evaluation-detail">
    <div className="audit-page-heading audit-workspace-heading">
      <div className="audit-workspace-title">
        <button className="audit-back-link" onClick={leave}><ArrowLeft size={15}/> Inventarios cerrados</button>
        <div className="audit-title-row"><h2>{inventory.number}</h2>
          <span className={`evaluation-state ${finished ? 'is-done' : 'is-open'}`}>{finished ? 'Evaluación finalizada' : 'Evaluación en proceso'}</span></div>
        <div className="audit-meta-chips">
          <span><Warehouse size={14}/>{locationOf(inventory)}</span>
          <span><CalendarDays size={14}/>Cerrado: {formatAuditDate(inventory.closed_at)}</span>
          <span><UserRound size={14}/>{inventory.responsible}</span>
          <span><ClipboardCheck size={14}/>{typeOf(inventory)}</span>
        </div>
      </div>
      <div className="audit-toolbar-actions">
        <button className="secondary" onClick={() => onOpenInventory(inventory)}><ArrowUpRight size={16}/> Ver inventario</button>
        {canSupervise && finished && <button className="secondary" onClick={() => setDialog('reopen')}><RotateCcw size={16}/> Reabrir</button>}
        {canSupervise && <button className="secondary audit-cancel-button" onClick={() => setDialog('delete')}><Trash2 size={16}/> Eliminar</button>}
      </div>
    </div>

    <div className="evaluation-form">
      <ul className="evaluation-facts" aria-label="Resultado del inventario">
        <li>ERI <b>{facts.eri == null ? '—' : `${facts.eri.toFixed(1)}%`}</b></li>
        <li><b>{facts.counted}</b> {facts.counted === 1 ? 'producto contado' : 'productos contados'}</li>
        <li><b>{facts.shortage}</b> con faltante</li>
        <li><b>{facts.surplus}</b> con excedente</li>
        <li><b>{facts.labeled}</b> {facts.labeled === 1 ? 'etiquetado' : 'etiquetados'} en el conteo</li>
      </ul>
      {evaluation.criteria_outdated && <div className="evaluation-note evaluation-outdated" style={{ marginInline: 0 }}><Info size={16}/>
        <span>La lista de criterios cambió después de iniciar esta evaluación. Puedes terminarla como está o usar la lista nueva.</span>
        <button type="button" className="secondary compact-btn" disabled={busy} onClick={syncCriteria}>Usar criterios nuevos</button></div>}
      <div className="audit-evaluation-result">
        <div><span>{finished ? 'Resultado de la evaluación' : 'Resultado parcial'}</span>
          <small>{rated ? `Promedio ${(percent / 20).toFixed(1)} de 5 · ${scoreLabel(percent)}` : 'Califica cada criterio del 1 al 5'}
            {finished && evaluation.completed_by ? ` · Finalizada por ${evaluation.completed_by}, ${formatAuditDate(evaluation.completed_at)}` : ''}</small></div>
        <strong>{rated ? `${percent.toFixed(1)}%` : '—'}</strong>
        <div className="audit-evaluation-meter" aria-hidden="true"><span style={{ width: `${percent}%` }}/></div>
      </div>
      {finished && weak.length > 0 && <WeakPoints rows={weak}/>}
      <AuditEvaluationCriteria scores={scores} name={evaluation.id} disabled={finished || busy} missing={showMissing}
        onScore={(key, score) => change({ scores: { [key]: score } })}/>
      <label className="field evaluation-auditor"><span>Evaluador</span>
        <input id="evaluation-auditor" maxLength={120} value={auditor} readOnly={finished} onChange={event => {
          setAuditorText(event.target.value);
          // Mientras el nombre está vacío no se envía: se pide al finalizar.
          if (event.target.value.trim()) change({ fields: { auditor: event.target.value } });
        }}/></label>
      <label className="field audit-evaluation-notes"><span>Observaciones de la evaluación</span>
        <textarea rows="3" maxLength={4000} value={observations} readOnly={finished} onChange={event => change({ fields: { observations: event.target.value } })}/></label>
      {!finished && <div className="audit-action-footer audit-sticky-footer">
        <span><b>{rated} de {scores.length}</b> criterios calificados {state !== 'idle' && <span className="evaluation-save" data-state={state} role="status">· {state === 'error'
          ? <>Sin guardar <button type="button" onClick={() => save().catch(error => setError(error.message))}>Reintentar</button></> : SAVE_TEXT[state]}</span>}</span>
        <button type="button" className="primary" disabled={busy} onClick={finish}><CircleCheck size={16}/> Finalizar evaluación</button>
      </div>}
    </div>

    {dialog === 'finish' && <SettingsDialog title="¿Finalizar la evaluación?" description={`${inventory.number} · ${locationOf(inventory)}`} busy={busy} onClose={() => setDialog(null)}
      footer={<><button type="button" className="secondary" disabled={busy} onClick={() => setDialog(null)}>Seguir revisando</button>
        <button type="button" className="primary" disabled={busy} onClick={confirmFinish}>{busy ? 'Guardando…' : 'Finalizar'}</button></>}>
      <p className="evaluation-final"><strong>{percent.toFixed(1)}%</strong><span>{scoreLabel(percent)} · {scores.length} criterios</span></p>
      {weak.length > 0 && <WeakPoints rows={weak}/>}
      <p className="second-next">El resultado quedará en la toma y en su informe. Para corregirla después, un administrador o supervisor debe reabrirla.</p>
      {problem && <p className="settings-error" role="alert">{problem}</p>}
    </SettingsDialog>}
    {dialog === 'leave' && <ConfirmDialog title="Hay calificaciones sin guardar" confirmLabel="Salir sin guardar" danger onConfirm={async () => onBack()} onClose={() => setDialog(null)}
      message="No se pudo guardar lo último que calificaste. Revisa tu conexión y pulsa «Reintentar» antes de salir."/>}
    {dialog === 'reopen' && <ConfirmDialog title="Reabrir evaluación" confirmLabel="Reabrir" onConfirm={reopen} onClose={() => setDialog(null)}
      message="Podrás cambiar las calificaciones. Hasta que la finalices otra vez, el inventario figurará con la evaluación pendiente."/>}
    {dialog === 'delete' && <ConfirmDialog title="Eliminar evaluación" confirmLabel="Eliminar" danger onConfirm={remove} onClose={() => setDialog(null)}
      message={`Se borrarán las calificaciones y observaciones de ${inventory.number}. El inventario no cambia y podrás evaluarlo de nuevo.`}/>}
  </section>;
}

function WeakPoints({ rows }) {
  return <div className="evaluation-weak"><b><ListChecks size={14}/> {rows.length === 1 ? '1 punto por mejorar' : `${rows.length} puntos por mejorar`}</b>
    <ul>{rows.map(row => <li key={row.key}>{row.item} <b>({row.score})</b></li>)}</ul></div>;
}
