import React from 'react';
import { Minus, Plus } from 'lucide-react';

// Campo de cantidad con botones grandes de restar y sumar, pensado para dedos en tableta y teléfono.
export function QtyStepper({ id, value, onChange, disabled = false, ariaLabel, onEnter, inputRef, autoFocus = false, placeholder = '—' }) {
  const numeric = Number(value);
  const step = delta => {
    const base = value === '' || value == null || !Number.isFinite(numeric) ? 0 : numeric;
    onChange(String(Math.max(0, Number((base + delta).toFixed(4)))));
  };
  return <div className={`audit-qty-stepper${disabled ? ' disabled' : ''}`}>
    <button type="button" tabIndex={-1} aria-label="Restar 1" disabled={disabled || !(numeric > 0)} onClick={() => step(-1)}><Minus size={20}/></button>
    <input id={id} ref={inputRef} type="number" inputMode="decimal" min="0" step="any" aria-label={ariaLabel}
      placeholder={placeholder} value={value ?? ''} disabled={disabled} autoFocus={autoFocus}
      onFocus={event => event.target.select()}
      onChange={event => onChange(event.target.value)}
      onKeyDown={event => { if (event.key === 'Enter' && onEnter) { event.preventDefault(); onEnter(); } }}/>
    <button type="button" tabIndex={-1} aria-label="Sumar 1" disabled={disabled} onClick={() => step(1)}><Plus size={20}/></button>
  </div>;
}

export function isCountedQuantity(value) {
  return value != null && String(value).trim() !== '' && Number.isFinite(Number(value)) && Number(value) >= 0;
}

export function automaticReason(physicalQty, systemQty) {
  if (!isCountedQuantity(physicalQty)) return '';
  const difference = Number(physicalQty) - Number(systemQty);
  return difference < 0 ? 'FALTANTE' : difference > 0 ? 'SOBRANTE' : '';
}
