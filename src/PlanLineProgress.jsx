import React, { useEffect, useState } from 'react';
import { ClipboardCheck, Clock, Layers, Play, Plus } from 'lucide-react';
import { api } from './api';

// Estados de una línea del plan, en el orden en que se leen en la leyenda.
export const SEGMENT_STATUS = [
  ['CERRADA', 'cerradas', 'cerrada'],
  ['EN_CONTEO', 'en conteo', 'en conteo'],
  ['PENDIENTE', 'por contar', 'por contar'],
  ['SIN_CONTAR', 'sin contar', 'sin contar'],
  ['SIN_STOCK', 'sin stock', 'sin stock']
];
const UNCOUNTED = ['INCONCLUSA', 'NO_CONTADA'];
const group = status => UNCOUNTED.includes(status) ? 'SIN_CONTAR' : status;

function counts(progress) {
  return {
    CERRADA: progress.lines_closed ?? 0, EN_CONTEO: progress.lines_counting ?? 0, PENDIENTE: progress.lines_pending ?? 0,
    SIN_CONTAR: progress.lines_uncounted ?? 0, SIN_STOCK: progress.lines_without_stock ?? 0
  };
}

// Barra con un tramo por línea del plan, en su orden, coloreado por estado; `currentId` resalta la línea de la toma.
export function PlanSegments({ progress, currentId, compact = false }) {
  const segments = progress.segments || [];
  if (!segments.length) return null;
  const dense = segments.length > 40;
  return <div className={`plan-segments${compact ? ' compact' : ''}${dense ? ' dense' : ''}`} role="img"
    aria-label={`${progress.lines_touched ?? 0} de ${segments.length} líneas tocadas`}>
    {segments.map(segment => <span key={segment.id} data-status={group(segment.status).toLowerCase()}
      className={segment.id === currentId ? 'current' : undefined}
      title={`${segment.position}. ${segment.family} · ${SEGMENT_STATUS.find(([key]) => key === group(segment.status))?.[2] || segment.status}`}/>)}
  </div>;
}

// Contador de líneas tocadas y barra segmentada con su leyenda.
export default function PlanLineProgress({ progress, currentId, compact = false }) {
  const total = progress.lines_total || 0;
  const touched = progress.lines_touched ?? 0;
  const byStatus = counts(progress);
  const legend = SEGMENT_STATUS.filter(([key]) => byStatus[key] > 0 || ['CERRADA', 'PENDIENTE'].includes(key));
  return <div className={`plan-line-progress${compact ? ' compact' : ''}`}>
    <div className="plan-line-progress-head">
      <span><b>{touched}</b> de {total} {total === 1 ? 'línea tocada' : 'líneas tocadas'}</span>
      {!compact && <em>{total - touched - byStatus.SIN_STOCK > 0
        ? `Faltan ${total - touched - byStatus.SIN_STOCK} por empezar`
        : 'Todas las líneas con stock ya se tocaron'}</em>}
    </div>
    <PlanSegments progress={progress} currentId={currentId} compact={compact}/>
    <ul className="plan-line-legend">
      {legend.map(([key, label, one]) => <li key={key} data-status={key.toLowerCase()}><b>{byStatus[key]}</b> {byStatus[key] === 1 ? one : label}</li>)}
    </ul>
  </div>;
}

const familyList = items => items.length > 1
  ? `${items.slice(0, -1).map(item => item.family).join(', ')} y ${items.at(-1).family}`
  : items[0]?.family || '';

// Banner de la toma de una línea de plan: en qué línea vamos, el avance del plan y cómo continuar.
export function PlanLineBanner({ audit, canSupervise, onOpenPlan, onStarted, setError }) {
  const [plan, setPlan] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    api(`/api/inventory-plans/${audit.plan_id}`).then(data => { if (live) setPlan(data); }).catch(() => { if (live) setPlan(null); });
    return () => { live = false; };
  }, [audit.plan_id, audit.id, audit.status]);
  if (!plan || plan.id !== audit.plan_id) return null;

  const line = plan.lines.find(item => item.id === audit.plan_line_id);
  const closed = audit.status === 'CERRADO';
  const others = (plan.active_lines || []).filter(item => item.audit_id !== audit.id);
  const pending = plan.lines.filter(item => item.status === 'PENDIENTE');
  const next = plan.lines.find(item => item.id === (plan.suggested_line_id ?? plan.next_line_id)) || null;
  const canStart = plan.status === 'ABIERTO' && !plan.expired && !plan.not_started && next;
  const atLimit = (plan.max_parallel || 1) <= (plan.active_lines || []).length;

  async function start(parallel) {
    setBusy(true);
    try {
      const result = await api(`/api/inventory-plans/${plan.id}/start`, {
        method: 'POST', body: JSON.stringify({ line_id: next.id, ...(parallel && atLimit ? { extend: true } : {}) })
      });
      setPlan(result.plan);
      setError([`Línea ${next.family} iniciada: toma ${result.audit.number}.`, ...(result.warnings || [])].join(' '));
      await onStarted(result.audit);
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  let note = null;
  let action = null;
  if (plan.status === 'EVALUACION') {
    note = 'Todas las líneas están resueltas: falta la evaluación del almacén y el cierre del plan.';
    action = <button type="button" className="primary" onClick={() => onOpenPlan(plan.id)}><ClipboardCheck size={16}/> Ir a la evaluación final</button>;
  } else if (plan.status === 'ABIERTO' && closed) {
    if (!pending.length) note = others.length ? `No quedan líneas por iniciar; ${familyList(others)} sigue en conteo.` : null;
    else if (plan.expired) note = 'Plazo vencido: ya no se inician líneas nuevas.';
    else if (!others.length && canStart) {
      action = <button type="button" className="primary" disabled={busy} onClick={() => start(false)}>
        <Play size={16}/> {busy ? 'Iniciando…' : `Iniciar siguiente línea: ${next.family}`}</button>;
    } else if (canSupervise && canStart) {
      note = `${familyList(others)} sigue en conteo.`;
      action = <button type="button" className="primary" disabled={busy} onClick={() => start(true)}>
        <Plus size={16}/> {busy ? 'Abriendo…' : `Abrir en paralelo: ${next.family}`}</button>;
    } else {
      note = `${familyList(others)} sigue en conteo. Al cerrarse podrás iniciar la siguiente línea.`;
    }
  } else if (plan.status === 'ABIERTO' && canSupervise && pending.length && !plan.expired && !plan.not_started) {
    action = <button type="button" className="secondary" onClick={() => onOpenPlan(plan.id)}><Plus size={16}/> Abrir otra línea</button>;
  }

  return <section className={`plan-line-banner${closed && action ? ' ready' : ''}`} aria-label="Avance del plan">
    <div className="plan-line-banner-head">
      <span className="audit-heading-icon"><Layers size={17}/></span>
      <div>
        <small>Plan {plan.number}{line ? ` · Línea ${line.position} de ${plan.progress.lines_total}` : ''}</small>
        <b>{line?.family || audit.observations}</b>
      </div>
    </div>
    <PlanLineProgress progress={plan.progress} currentId={line?.id} compact/>
    {(note || action) && <div className="plan-line-banner-next">
      {note && <p><Clock size={15}/>{note}</p>}
      {action}
    </div>}
  </section>;
}
