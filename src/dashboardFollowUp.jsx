import { useId, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { auditStatus, integer, percentage, plural } from './dashboardData';
import { ToneLabel } from './dashboardUi';

// Auditorías abiertas: etapa, avance, días abiertas y días sin actividad.
const LIMIT = 8;
const STEPS = [1, 2, 3, 4];
const days = count => plural(count, 'día', 'días');

function activity({ idleDays, stale }) {
  if (idleDays == null) return { tone: 'info', text: 'Sin actividad registrada' };
  if (stale) return { tone: 'serious', text: `Sin avance hace ${days(idleDays)}` };
  if (idleDays <= 0) return { tone: 'good', text: 'Actividad hoy' };
  if (idleDays === 1) return { tone: 'good', text: 'Actividad ayer' };
  return { tone: 'info', text: `Última actividad hace ${days(idleDays)}` };
}

function stageText({ stage, stageLabel, progress, status }) {
  if (!stage) return auditStatus(status);
  const text = `Etapa ${stage} de 4 · ${stageLabel}`;
  return stage === 1 && progress != null ? `${text} al ${percentage(progress)}` : text;
}

function opened(daysOpen) {
  if (daysOpen == null) return '';
  if (daysOpen <= 0) return 'abierta hoy';
  if (daysOpen === 1) return 'abierta ayer';
  return `abierta hace ${days(daysOpen)}`;
}

function owner({ responsible, daysOpen }) {
  const since = opened(daysOpen);
  if (responsible) return since ? `${responsible} · ${since}` : responsible;
  return since.charAt(0).toUpperCase() + since.slice(1);
}

function step(index, stage) {
  if (!stage || index > stage) return 'pending';
  return index < stage ? 'done' : 'current';
}

export function OpenAudits({ view, onOpen }) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  const items = view.openAudits || [];
  const shown = expanded ? items : items.slice(0, LIMIT);
  return <section className="ii-card ii-open" aria-labelledby={`${id}-title`}>
    <header className="ii-card-head">
      <div><h3 id={`${id}-title`}>Auditorías en curso</h3></div>
      <p className="ii-open-stages">Etapas: conteo, evaluación, conciliación y cierre</p>
    </header>
    {!items.length ? <p className="ii-empty">No hay auditorías abiertas en esta selección.</p> : <>
      <ul className="ii-open-grid" id={`${id}-list`}>{shown.map(item => {
        const state = activity(item);
        const line = owner(item);
        return <li key={item.id}>
          <button type="button" className="ii-open-card" data-stale={item.stale || undefined}
            title={`Ver el detalle de la auditoría ${item.number}`} onClick={() => onOpen?.(item.audit)}>
            <span className="ii-open-top">
              <span className="ii-open-number">{item.number}</span>
              <ToneLabel tone={state.tone}>{state.text}</ToneLabel>
            </span>
            <span className="ii-open-name">{item.name}</span>
            <span className="ii-open-steps" aria-hidden="true">
              {STEPS.map(index => <span key={index} data-step={step(index, item.stage)}/>)}
            </span>
            <span className="ii-open-stage">{stageText(item)}</span>
            {line && <span className="ii-open-owner">{line}</span>}
          </button>
        </li>;
      })}</ul>
      {items.length > LIMIT && <button type="button" className="ii-link ii-open-more" aria-expanded={expanded}
        aria-controls={`${id}-list`} onClick={() => setExpanded(!expanded)}>
        {expanded
          ? <>Mostrar menos<ChevronUp size={14} aria-hidden="true"/></>
          : <>Ver las {integer(items.length)} auditorías en curso<ChevronDown size={14} aria-hidden="true"/></>}
      </button>}
    </>}
  </section>;
}
