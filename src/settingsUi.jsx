import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import { copyText, passwordStrength } from './settingsUtils';

// Piezas compartidas por las secciones de Configuración.

export function SettingsCard({ icon: Icon, title, description, action, children, className = '' }) {
  return <section className={`settings-card ${className}`}>
    <header className="settings-card-head">
      {Icon && <span className="settings-card-icon"><Icon size={18}/></span>}
      <div><h3>{title}</h3>{description && <p>{description}</p>}</div>
      {action && <div className="settings-card-action">{action}</div>}
    </header>
    {children}
  </section>;
}

// Ventana modal: hoja inferior en el teléfono, centrada en pantallas grandes.
export function SettingsDialog({ title, description, onClose, children, footer, busy = false, wide = false }) {
  const dialog = useRef(null);
  useEffect(() => { if (!dialog.current.open) dialog.current.showModal(); }, []);
  return <dialog ref={dialog} className={`settings-dialog${wide ? ' wide' : ''}`} aria-labelledby="settings-dialog-title"
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <header className="settings-dialog-head">
      <div><h2 id="settings-dialog-title">{title}</h2>{description && <p>{description}</p>}</div>
      <button type="button" className="secondary settings-icon-button" aria-label="Cerrar" disabled={busy} onClick={onClose}><X size={18}/></button>
    </header>
    <div className="settings-dialog-body">{children}</div>
    {footer && <footer className="settings-dialog-foot">{footer}</footer>}
  </dialog>;
}

export function ConfirmDialog({ title, message, confirmLabel, danger = false, onConfirm, onClose }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  async function confirm() {
    setBusy(true);
    setProblem('');
    try {
      await onConfirm();
      onClose();
    } catch (error) {
      setProblem(error.message);
      setBusy(false);
    }
  }
  return <SettingsDialog title={title} onClose={onClose} busy={busy} footer={<>
    <button type="button" className="secondary" disabled={busy} onClick={onClose}>Cancelar</button>
    <button type="button" className={danger ? 'primary settings-danger' : 'primary'} disabled={busy} onClick={confirm}>{busy ? 'Procesando…' : confirmLabel}</button>
  </>}>
    <p className="settings-confirm-text">{message}</p>
    {problem && <p className="settings-error" role="alert">{problem}</p>}
  </SettingsDialog>;
}

export function Segmented({ label, options, value, onChange, disabled = false }) {
  return <div className="settings-segmented" role="radiogroup" aria-label={label}>
    {options.map(([key, text]) => <button key={String(key)} type="button" role="radio" aria-checked={value === key}
      className={value === key ? 'selected' : ''} disabled={disabled} onClick={() => onChange(key)}>{text}</button>)}
  </div>;
}

export function PasswordInput({ value, onChange, show, autoComplete, ...props }) {
  return <input type={show ? 'text' : 'password'} value={value} onChange={event => onChange(event.target.value)}
    autoComplete={autoComplete} spellCheck={false} autoCapitalize="off" {...props}/>;
}

export function StrengthMeter({ password }) {
  const { checks, score, label } = passwordStrength(password);
  if (!password) return null;
  return <div className="settings-strength" data-score={score}>
    <div className="settings-strength-bar" aria-hidden="true">{[1, 2, 3, 4].map(step => <span key={step} className={score >= step ? 'on' : ''}/>)}</div>
    <b>Seguridad: {label}</b>
    <ul>{checks.map(check => <li key={check.label} className={check.ok ? 'ok' : ''}>{check.ok ? <Check size={12}/> : <span aria-hidden="true">·</span>}{check.label}</li>)}</ul>
  </div>;
}

export function CopyButton({ text, label = 'Copiar' }) {
  const [done, setDone] = useState(false);
  return <button type="button" className="secondary compact-btn settings-copy" onClick={async () => {
    if (await copyText(text)) { setDone(true); setTimeout(() => setDone(false), 1800); }
  }}>{done ? <><Check size={14}/> Copiada</> : <><Copy size={14}/> {label}</>}</button>;
}
