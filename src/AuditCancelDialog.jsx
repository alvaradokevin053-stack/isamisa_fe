import React, { useState } from 'react';
import { Ban, Check } from 'lucide-react';
import { api } from './api';
import { SettingsDialog } from './settingsUi';

const QUICK_REASONS = ['Creada por error', 'Almacén o subalmacén equivocado', 'Periodo equivocado', 'Toma duplicada', 'Responsable equivocado'];
const MIN_REASON = 10;

// Confirma la anulación de una toma. Pide el motivo y, si la toma ya estaba cerrada, que se escriba su número.
export default function AuditCancelDialog({ audit, location, stage, progress, closed, onCancelled, onClose }) {
  const [reason, setReason] = useState('');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const cleanReason = reason.trim().replace(/\s+/g, ' ');
  const confirmed = !closed || typed.trim().toUpperCase() === audit.number.toUpperCase();
  const ready = cleanReason.length >= MIN_REASON && confirmed;

  async function submit(event) {
    event?.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setProblem('');
    try {
      const updated = await api(`/api/audits/${audit.id}/cancel`, { method: 'POST', body: JSON.stringify({ reason: cleanReason }) });
      await onCancelled(updated);
    } catch (error) {
      setProblem(error.message);
      setBusy(false);
    }
  }

  return <SettingsDialog title={`Anular ${audit.number}`} busy={busy} onClose={onClose}
    description="Úsalo cuando la toma se creó por error. La anulación es definitiva."
    footer={<>
      <button type="button" className="secondary" disabled={busy} onClick={onClose}>Volver</button>
      <button type="submit" form="audit-cancel-form" className="primary settings-danger" disabled={!ready || busy}>
        <Ban size={16}/>{busy ? 'Anulando…' : 'Anular toma'}</button>
    </>}>
    <form id="audit-cancel-form" className="audit-cancel-form" onSubmit={submit}>
      <div className="audit-cancel-summary">
        <div><small>Ubicación</small><b>{location}</b></div>
        <div><small>Etapa actual</small><b>{stage}</b></div>
        <div><small>Avance</small><b>{progress}</b></div>
      </div>
      <ul className="audit-cancel-effects">
        <li><Check size={14}/> No podrá continuarse ni modificarse.</li>
        <li><Check size={14}/> Deja de contar en el Dashboard 360° y en los reportes.</li>
        <li><Check size={14}/> La ubicación queda libre para crear la toma correcta.</li>
        <li><Check size={14}/> Se conserva con sus conteos e historial, solo para consulta.</li>
      </ul>
      <fieldset className="audit-cancel-reasons">
        <legend>Motivo de la anulación</legend>
        <div className="audit-cancel-chips">
          {QUICK_REASONS.map(item => <button key={item} type="button" className={cleanReason === item ? 'selected' : ''} aria-pressed={cleanReason === item}
            disabled={busy} onClick={() => setReason(item)}>{item}</button>)}
        </div>
        <label className="settings-field">
          <span className="sr-only">Motivo</span>
          <textarea rows={3} maxLength={500} value={reason} disabled={busy} required autoFocus
            placeholder="Explica brevemente por qué se anula esta toma" onChange={event => setReason(event.target.value)}/>
          <small className={cleanReason.length && cleanReason.length < MIN_REASON ? 'settings-field-error' : ''}>
            {cleanReason.length < MIN_REASON ? `Mínimo ${MIN_REASON} caracteres.` : `${cleanReason.length} / 500`}</small>
        </label>
      </fieldset>
      {closed && <label className="settings-field audit-cancel-confirm">
        <span>Esta toma ya estaba cerrada. Escribe <b>{audit.number}</b> para confirmar.</span>
        <input value={typed} disabled={busy} autoComplete="off" spellCheck={false} onChange={event => setTyped(event.target.value)}/>
      </label>}
      {problem && <p className="settings-error" role="alert">{problem}</p>}
    </form>
  </SettingsDialog>;
}
