import React, { useEffect, useRef, useState } from 'react';
import { Camera, Check, Clock, FileText, Loader2, Timer, X } from 'lucide-react';
import { apiUrl } from '../api';
import { FLOW, ND, PRIORITY, STATUS, clock, dateTime, flowIndex, nd, uploadEvidence } from './rqModel';

export function StatusBadge({ status, label }) {
  const meta = STATUS[status] || { label: status, color: '#64748B' };
  const Icon = meta.icon;
  return <span className="rq-badge" style={{ '--c': meta.color }}>{Icon && <Icon size={13} aria-hidden="true"/>}{label || meta.label}</span>;
}

export function PriorityBadge({ priority }) {
  const meta = PRIORITY[priority] || { label: priority || ND, color: '#64748B' };
  return <span className="rq-priority" style={{ '--c': meta.color }} title={meta.hint}><i aria-hidden="true"/>{meta.label}</span>;
}

export function Tag({ color = '#64748B', children, title }) {
  return <span className="rq-tag" style={{ '--c': color }} title={title}>{children}</span>;
}

export function Kpi({ icon: Icon, label, value, hint, color, onClick, active, meter, title }) {
  const Tag = onClick ? 'button' : 'div';
  return <Tag type={onClick ? 'button' : undefined} className={`rq-kpi${active ? ' active' : ''}${onClick ? ' clickable' : ''}`}
    style={color ? { '--c': color } : undefined} onClick={onClick} title={title} aria-pressed={onClick ? Boolean(active) : undefined}>
    <span className="rq-kpi-label">{Icon && <i aria-hidden="true"><Icon size={15}/></i>}{label}</span>
    <strong>{value}</strong>
    {meter !== undefined && meter !== null && <span className="rq-meter" aria-hidden="true"><span style={{ width: `${Math.max(0, Math.min(100, meter))}%` }}/></span>}
    {hint && <small>{hint}</small>}
  </Tag>;
}

export function Empty({ icon: Icon = FileText, title, text, children }) {
  return <div className="rq-empty"><Icon size={26} aria-hidden="true"/><b>{title}</b>{text && <span>{text}</span>}{children}</div>;
}

export function Section({ title, icon: Icon, actions, children, className = '', subtitle }) {
  return <section className={`rq-section ${className}`}>
    {(title || actions) && <header className="rq-section-head">
      <div>{title && <h3>{Icon && <Icon size={16} aria-hidden="true"/>}{title}</h3>}{subtitle && <p>{subtitle}</p>}</div>
      {actions && <div className="rq-actions">{actions}</div>}
    </header>}
    {children}
  </section>;
}

export function Field({ label, children, wide, required, hint, error }) {
  return <label className={`field rq-field${wide ? ' wide' : ''}${error ? ' invalid' : ''}`}>
    <span>{label}{required && <em aria-hidden="true"> *</em>}</span>
    {children}
    {hint && <small className="rq-hint">{hint}</small>}
    {error && <small className="rq-field-error">{error}</small>}
  </label>;
}

// Ventana modal nativa: foco atrapado, Escape cierra y el fondo queda inerte.
export function Dialog({ title, subtitle, onClose, children, footer, size = 'md', busy = false }) {
  const ref = useRef(null);
  useEffect(() => { if (!ref.current.open) ref.current.showModal(); }, []);
  return <dialog ref={ref} className={`rq-dialog size-${size}`} aria-labelledby="rq-dialog-title"
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}
    onClick={event => { if (event.target === ref.current && !busy) onClose(); }}>
    <div className="rq-dialog-inner">
      <header className="rq-dialog-head">
        <div><h2 id="rq-dialog-title">{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
        <button type="button" className="icon-button" onClick={onClose} disabled={busy} aria-label="Cerrar"><X size={18}/></button>
      </header>
      <div className="rq-dialog-body">{children}</div>
      {footer && <footer className="rq-dialog-foot">{footer}</footer>}
    </div>
  </dialog>;
}

// Diálogo para acciones que exigen motivo (auditoría).
export function ReasonDialog({ title, subtitle, label = 'Motivo', confirmLabel = 'Confirmar', options, extra, onConfirm, onClose, tone = 'primary' }) {
  const [reason, setReason] = useState(options?.[0] || '');
  const [detail, setDetail] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  async function submit(event) {
    event.preventDefault();
    setBusy(true); setProblem('');
    try { await onConfirm(options ? { reason, detail } : { reason: reason.trim() }); onClose(); }
    catch (error) { setProblem(error.message); setBusy(false); }
  }
  return <Dialog title={title} subtitle={subtitle} onClose={onClose} busy={busy} size="sm">
    <form onSubmit={submit} className="rq-form-stack">
      {extra}
      {options ? <>
        <Field label={label} required><select value={reason} onChange={event => setReason(event.target.value)}>{options.map(option => <option key={option}>{option}</option>)}</select></Field>
        <Field label="Detalle" required={reason === 'OTROS'}><textarea rows={2} value={detail} onChange={event => setDetail(event.target.value)} required={reason === 'OTROS'}/></Field>
      </> : <Field label={label} required><textarea rows={3} value={reason} minLength={3} required autoFocus onChange={event => setReason(event.target.value)}/></Field>}
      {problem && <p className="rq-error" role="alert">{problem}</p>}
      <div className="rq-dialog-foot inline">
        <button type="button" className="secondary" onClick={onClose} disabled={busy}>Cancelar</button>
        <button type="submit" className={tone === 'danger' ? 'primary rq-danger' : 'primary'} disabled={busy}>{busy ? <Loader2 size={16} className="spin"/> : <Check size={16}/>} {confirmLabel}</button>
      </div>
    </form>
  </Dialog>;
}

// Captura con la cámara del dispositivo o carga de archivo; sube la evidencia ligada al RQ y a la operación.
export function EvidenceButton({ rqId, stage, operationId, lineId, packageId, incidentId, onDone, setError, label = 'Foto', compact, disabled }) {
  const [busy, setBusy] = useState(false);
  async function choose(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const evidence = await uploadEvidence({ rqId, stage, operationId, lineId, packageId, incidentId, file,
        description: file.name });
      onDone?.(evidence);
    } catch (error) { setError?.(error.message); }
    finally { setBusy(false); }
  }
  return <label className={`secondary rq-file-button${compact ? ' compact' : ''}${disabled ? ' disabled' : ''}`} title="Tomar fotografía o adjuntar archivo">
    {busy ? <Loader2 size={15} className="spin"/> : <Camera size={15}/>}{!compact && (busy ? 'Subiendo…' : label)}
    <input type="file" accept="image/*,application/pdf" capture="environment" onChange={choose} disabled={busy || disabled} aria-label={label}/>
  </label>;
}

export function EvidenceGallery({ evidences = [] }) {
  if (!evidences.length) return <Empty icon={Camera} title="Sin evidencias" text="Aún no se registran fotografías ni documentos."/>;
  return <div className="rq-gallery">{evidences.map(evidence => <a key={evidence.id} href={apiUrl(evidence.url)} target="_blank" rel="noreferrer" className="rq-gallery-item">
    {evidence.mime?.startsWith('image/') ? <img src={apiUrl(evidence.url)} alt={evidence.description || evidence.filename} loading="lazy"/> : <span className="rq-gallery-file"><FileText size={26}/>PDF</span>}
    <span><b>{evidence.stage}</b><small>{evidence.user} · {dateTime(evidence.created_at)}</small></span>
  </a>)}</div>;
}

// Cronómetro en vivo: transcurrido y efectivo (sin pausas), con la hora del servidor como origen.
export function LiveTimer({ op, compact }) {
  const [, tick] = useState(0);
  const running = op && !op.finished_at;
  useEffect(() => {
    if (!running) return undefined;
    const timer = setInterval(() => tick(value => value + 1), 1000);
    return () => clearInterval(timer);
  }, [running]);
  if (!op) return null;
  const end = op.finished_at ? new Date(op.finished_at) : new Date();
  const elapsed = (end - new Date(op.started_at)) / 1000;
  // paused_seconds llega del servidor al momento de la consulta (_loadedAt); en pausa sigue creciendo en vivo.
  const growing = op.paused && !op.finished_at ? (Date.now() - (op._loadedAt || Date.now())) / 1000 : 0;
  const paused = (op.paused_seconds || 0) + Math.max(0, growing);
  const effective = Math.max(0, elapsed - paused);
  return <div className={`rq-timer${op.paused ? ' paused' : ''}${compact ? ' compact' : ''}`} role="timer" aria-live="off">
    <span><Timer size={15} aria-hidden="true"/><b>{clock(effective)}</b><small>efectivo</small></span>
    {!compact && <span><Clock size={14} aria-hidden="true"/>{clock(elapsed)}<small>transcurrido</small></span>}
    {!compact && <span>{clock(paused)}<small>en pausa</small></span>}
  </div>;
}

export function FlowSteps({ status }) {
  const current = flowIndex(status);
  const closed = status === 'CERRADO';
  return <ol className={`rq-flow${status === 'ANULADO' ? ' annulled' : ''}`} aria-label="Avance del RQ">
    {FLOW.map(([label], index) => <li key={label} className={index < current || closed ? 'done' : index === current ? 'now' : ''}
      aria-current={index === current ? 'step' : undefined}><span>{index < current || closed ? <Check size={12}/> : index + 1}</span>{label}</li>)}
  </ol>;
}

export function InfoGrid({ items }) {
  return <dl className="rq-info-grid">{items.filter(Boolean).map(([label, value, strong]) => <div key={label} className={strong ? 'strong' : ''}>
    <dt>{label}</dt><dd className={value === null || value === undefined || value === '' ? 'nd' : ''}>{nd(value)}</dd>
  </div>)}</dl>;
}

export function Segmented({ value, options, onChange, label }) {
  return <div className="audit-segmented rq-segmented" role="radiogroup" aria-label={label}>
    {options.map(([key, text, count]) => <button key={key} type="button" role="radio" aria-checked={value === key}
      className={value === key ? 'selected' : ''} onClick={() => onChange(key)}>{text}{count !== undefined && <span>{count}</span>}</button>)}
  </div>;
}

export function Progress({ value, label, color }) {
  const safe = Math.max(0, Math.min(100, Number(value) || 0));
  return <div className="rq-progress" style={color ? { '--c': color } : undefined}>
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(safe)}><span style={{ width: `${safe}%` }}/></div>
    <small>{label}: <b>{Math.round(safe)} %</b></small>
  </div>;
}

// Recarga periódica liviana para bandejas compartidas entre usuarios.
export function usePolling(callback, seconds = 30, deps = []) {
  const saved = useRef(callback);
  saved.current = callback;
  useEffect(() => {
    saved.current();
    const timer = setInterval(() => { if (!document.hidden) saved.current(); }, seconds * 1000);
    return () => clearInterval(timer);
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
}

export function useNarrow(width = 820) {
  const [narrow, setNarrow] = useState(() => window.matchMedia(`(max-width: ${width}px)`).matches);
  useEffect(() => {
    const query = window.matchMedia(`(max-width: ${width}px)`);
    const change = () => setNarrow(query.matches);
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, [width]);
  return narrow;
}

export function Waiting({ text = 'Cargando…' }) {
  return <div className="rq-loading" role="status"><Loader2 size={18} className="spin"/>{text}</div>;
}
