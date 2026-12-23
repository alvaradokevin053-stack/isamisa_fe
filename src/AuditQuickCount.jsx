import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowLeftRight, ArrowRight, Check, CircleCheck, Layers, MapPin, ScanLine, Tag, X } from 'lucide-react';
import { MAX_LOCATION, labelLocationFor } from './AuditLabels';
import { QtyStepper, automaticReason, isCountedQuantity } from './auditInputs';
import { ProgressMeter } from './AuditProgress';

const SWIPE_DISTANCE = 70;

function varianceOf(quantity, systemQty) {
  if (!isCountedQuantity(quantity)) return { label: 'Pendiente', tone: 'pending', difference: null };
  const difference = Number(quantity) - Number(systemQty);
  return difference < 0 ? { label: 'Faltante', tone: 'shortage', difference }
    : difference > 0 ? { label: 'Excedente', tone: 'surplus', difference }
      : { label: 'Conforme', tone: 'exact', difference };
}

function initialForm(line, draft = {}) {
  const savedReason = draft.reason ?? line.reason ?? '';
  const isOther = savedReason.startsWith('OTROS:');
  const quantity = draft.physical_qty ?? line.physical_qty ?? '';
  return {
    qty: quantity === null ? '' : String(quantity),
    confirmed: Boolean(draft.count_confirmed ?? line.count_confirmed),
    condition: draft.condition ?? line.condition ?? 'NORMAL',
    reason: isOther ? 'OTROS' : savedReason || automaticReason(quantity, line.system_qty),
    other: draft.other_reason ?? (isOther ? savedReason.slice(6).trim() : ''),
    notes: draft.notes ?? line.notes ?? '',
    lot: draft.lot ?? line.lot ?? ''
  };
}

// Ficha de un producto: los cambios se guardan como borrador al escribir, igual que en la tabla.
function QuickCountCard({ line, draft, onDraftChange, countLine, setError, reasons, reasonLabel, onLabel, onChangeFamily, fallbackLocation, onSaved, onPrevious, hasPrevious, isLast, direction }) {
  const [form, setForm] = useState(() => initialForm(line, draft));
  const [saving, setSaving] = useState(false);
  const quantityRef = useRef(null);
  // La ubicación se lee del borrador compartido con la tabla y el diálogo de etiqueta.
  const location = draft?.location_code ?? line.location_code ?? '';
  const labelLocation = labelLocationFor(line, draft, fallbackLocation);
  const variance = varianceOf(form.qty, line.system_qty);
  const savedQty = line.physical_qty;
  const unsaved = String(form.qty) !== String(savedQty ?? '') || form.confirmed !== Boolean(line.count_confirmed);

  useEffect(() => {
    // En pantallas táctiles no se abre el teclado solo: la persona decide si usa los botones o el teclado.
    if (window.matchMedia('(pointer: fine)').matches) quantityRef.current?.focus();
  }, []);

  function update(patch, draftPatch = patch) {
    setForm(current => ({ ...current, ...patch }));
    onDraftChange(line, draftPatch);
  }

  function changeQty(value) {
    const reason = automaticReason(value, line.system_qty);
    setForm(current => ({ ...current, qty: value, confirmed: false, reason, other: '' }));
    onDraftChange(line, { physical_qty: value, reason, other_reason: '', count_confirmed: false });
  }

  function toggleConfirmation() {
    if (!form.confirmed) {
      const systemQty = String(line.system_qty);
      setForm(current => ({ ...current, qty: systemQty, reason: '', other: '', confirmed: true }));
      onDraftChange(line, {
        physical_qty: systemQty, reason: '', other_reason: '', count_confirmed: true,
        beforeConfirmation: { physical_qty: form.qty, reason: form.reason, other_reason: form.other }
      });
      return;
    }
    const previous = draft?.beforeConfirmation;
    setForm(current => ({
      ...current, confirmed: false,
      ...(previous ? { qty: previous.physical_qty ?? '', reason: previous.reason ?? '', other: previous.other_reason ?? '' } : {})
    }));
    onDraftChange(line, { ...previous, beforeConfirmation: null, count_confirmed: false });
  }

  async function saveAndContinue() {
    if (saving) return;
    if (form.reason === 'OTROS' && !form.other.trim()) {
      setError('Especifica el motivo seleccionado como OTROS.');
      return;
    }
    const savedReason = form.reason === 'OTROS' ? `OTROS: ${form.other.trim()}` : form.reason || automaticReason(form.qty, line.system_qty);
    onDraftChange(line, {
      physical_qty: form.qty, reason: savedReason, other_reason: form.other, condition: form.condition, notes: form.notes,
      location_code: location, lot: form.lot, count_confirmed: form.confirmed
    });
    setSaving(true);
    const saved = await countLine(line, form.qty, savedReason, form.notes, form.condition, location, '', '', form.confirmed, form.lot);
    setSaving(false);
    if (!saved) {
      quantityRef.current?.focus();
      return;
    }
    if (form.confirmed) onDraftChange(line, { beforeConfirmation: null });
    onSaved();
  }

  const locked = form.confirmed || saving;
  return <>
    <div className={`aq-card aq-${variance.tone}${direction ? ` aq-enter-${direction}` : ''}`}>
      <div className="aq-product">
        <span className="product-avatar aq-avatar">{String(line.snapshot_code).slice(0, 2).toUpperCase()}</span>
        <div className="aq-product-text">
          <b>{line.snapshot_code}</b>
          <span>{line.snapshot_description}</span>
          <small className="audit-product-family"><Layers size={11}/>{line.snapshot_family || 'Sin familia'} · {line.snapshot_unit}</small>
          <div className="aq-badges">
            {Number(line.system_qty) === 0 && <em className="audit-zero-badge">Sin stock en sistema</em>}
            {savedQty != null && !unsaved && <em className="aq-saved"><Check size={12}/> Guardado</em>}
            {unsaved && savedQty != null && <em className="aq-unsaved">Cambios sin guardar</em>}
          </div>
        </div>
      </div>

      <div className="aq-figures">
        <div className="aq-system"><span>Sistema</span><strong>{line.system_qty}</strong><small>{line.snapshot_unit}</small></div>
        <div className="aq-physical"><span>Físico</span>
          <QtyStepper id={`quick-physical-${line.id}`} inputRef={quantityRef} value={form.qty} onChange={changeQty} disabled={locked}
            ariaLabel={`Conteo físico de ${line.snapshot_code}`} onEnter={saveAndContinue}/>
        </div>
      </div>

      <div className="aq-result">
        <span className={`audit-variance ${variance.tone}`}>{variance.label}</span>
        {variance.difference != null && <b className={`stock-difference ${variance.difference < 0 ? 'negative' : variance.difference > 0 ? 'positive' : 'exact'}`}>{variance.difference > 0 ? '+' : ''}{variance.difference}</b>}
        <button type="button" className={`aq-confirm${form.confirmed ? ' active' : ''}`} aria-pressed={form.confirmed} disabled={saving} onClick={toggleConfirmation}>
          <CircleCheck size={17}/>{form.confirmed ? 'Conforme con sistema' : 'Igual al sistema'}
        </button>
      </div>

      <div className="aq-fields">
        <div className="aq-field"><span>Estado físico</span>
          <div className="aq-segment" role="radiogroup" aria-label={`Estado físico de ${line.snapshot_code}`}>
            {[['NORMAL', 'Normal'], ['FALLADO', 'Fallado']].map(([value, label]) =>
              <button key={value} type="button" role="radio" aria-checked={form.condition === value} disabled={locked}
                className={form.condition === value ? 'selected' : ''} onClick={() => update({ condition: value })}>{label}</button>)}
          </div>
        </div>
        <label className="aq-field"><span>Motivo</span>
          <select value={form.reason} disabled={locked} onChange={event => update({ reason: event.target.value }, { reason: event.target.value })}>
            <option value="">Sin diferencia</option>
            {reasons.map(option => <option key={option} value={option}>{reasonLabel(option)}</option>)}
          </select>
          {form.reason === 'OTROS' && <input className="aq-other" value={form.other} disabled={locked} placeholder="Especifica el motivo"
            onChange={event => update({ other: event.target.value }, { other_reason: event.target.value })}/>}
        </label>
        <label className="aq-field aq-location"><span><MapPin size={13}/> Ubicación</span>
          <div className="aq-location-row">
            <input value={location} maxLength={MAX_LOCATION} disabled={saving} placeholder={fallbackLocation ? `Sin ubicación: ${fallbackLocation}` : 'Ubicación'}
              aria-label={`Ubicación de ${line.snapshot_code}`} onChange={event => onDraftChange(line, { location_code: event.target.value })}
              onKeyDown={event => { if (event.key === 'Enter' && onLabel) { event.preventDefault(); onLabel(line); } }}/>
            {onLabel && <button type="button" className="secondary aq-label" onClick={() => onLabel(line)}
              title={`Imprime con ${labelLocation.fromLine ? `la ubicación ${labelLocation.code}` : 'el código del almacén'}`}>
              <Tag size={16}/> {line.labels_printed > 0 ? `Etiquetar otra vez (${line.labels_printed})` : 'Imprimir etiqueta'}</button>}
          </div>
          <small className={labelLocation.fromLine ? 'aq-location-hint from-line' : 'aq-location-hint'}>{labelLocation.fromLine
            ? `La etiqueta se imprime con la ubicación ${labelLocation.code}.`
            : `Sin ubicación: la etiqueta lleva el código del almacén${labelLocation.code ? ` (${labelLocation.code})` : ''}.`}</small>
        </label>
        <details className="aq-more" open={Boolean(form.lot || form.notes) || undefined}>
          <summary>Lote y notas</summary>
          <div className="aq-more-grid">
            <label className="aq-field"><span>Lote</span><input value={form.lot} maxLength={80} disabled={locked} placeholder="Lote"
              onChange={event => update({ lot: event.target.value }, { lot: event.target.value })}/></label>
            <label className="aq-field aq-wide"><span>Notas</span><input value={form.notes} disabled={locked} placeholder="Observación"
              onChange={event => update({ notes: event.target.value }, { notes: event.target.value })}/></label>
          </div>
        </details>
        {onChangeFamily && <button type="button" className="secondary aq-family" onClick={() => onChangeFamily(line)}>
          <ArrowLeftRight size={16}/> Cambiar de línea</button>}
      </div>
    </div>

    <div className="aq-footer">
      <button type="button" className="secondary" disabled={!hasPrevious || saving} onClick={onPrevious}><ArrowLeft size={17}/> Anterior</button>
      <button type="button" className="primary" disabled={saving} onClick={saveAndContinue}>
        {saving ? 'Guardando…' : <>{isLast ? 'Guardar' : 'Guardar y siguiente'} <ArrowRight size={17}/></>}
      </button>
    </div>
  </>;
}

// Conteo producto por producto: se desliza a los lados para avanzar o retroceder.
export default function AuditQuickCount({ lines, lineId, onNavigate, drafts, onDraftChange, countLine, setError, reasons, reasonLabel,
  counted, total, onScan, onLabel, onChangeFamily, fallbackLocation, onClose }) {
  const dialog = useRef(null);
  const lastIndex = useRef(0);
  const touch = useRef(null);
  const [direction, setDirection] = useState('');
  const [finished, setFinished] = useState(false);

  let index = lines.findIndex(line => line.id === lineId);
  if (index === -1) index = Math.min(lastIndex.current, lines.length - 1);
  lastIndex.current = Math.max(index, 0);
  const line = lines[index];

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
  }, []);

  function go(step) {
    const target = lines[index + step];
    if (!target) return;
    setFinished(false);
    setDirection(step > 0 ? 'next' : 'previous');
    onNavigate(target.id);
  }

  function afterSave(nextId) {
    if (nextId == null) { setFinished(true); return; }
    setDirection('next');
    onNavigate(nextId);
  }

  function startSwipe(event) {
    if (event.pointerType === 'mouse' || event.target.closest('input, select, textarea, .audit-qty-stepper')) return;
    touch.current = { x: event.clientX, y: event.clientY };
  }

  function endSwipe(event) {
    const start = touch.current;
    touch.current = null;
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) > SWIPE_DISTANCE && Math.abs(dx) > Math.abs(dy) * 1.6) go(dx < 0 ? 1 : -1);
  }

  function keyNavigation(event) {
    if (event.target.closest('input, select, textarea')) return;
    if (event.key === 'ArrowRight') { event.preventDefault(); go(1); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); go(-1); }
  }

  const progress = total ? counted / total * 100 : 0;
  const nextId = lines[index + 1]?.id ?? null;
  return <dialog ref={dialog} className="audit-quick-modal" aria-labelledby="audit-quick-title"
    onCancel={event => { event.preventDefault(); onClose(); }} onKeyDown={keyNavigation}>
    <header className="aq-header">
      <div className="aq-title">
        <h2 id="audit-quick-title">Conteo rápido</h2>
        <span>{line ? `${index + 1} de ${lines.length}` : 'Sin productos'} · {counted} de {total} contados</span>
      </div>
      <button type="button" className="secondary aq-scan" onClick={onScan}><ScanLine size={17}/><span>Escanear</span></button>
      <button type="button" className="secondary audit-icon-button" aria-label="Cerrar conteo rápido" onClick={onClose}><X size={18}/></button>
      <ProgressMeter className="aq-progress" value={progress} flow aria-hidden="true"/>
    </header>

    <div className="aq-body" onPointerDown={startSwipe} onPointerUp={endSwipe} onPointerCancel={() => { touch.current = null; }}>
      {finished || !line
        ? <div className="aq-finished">
          <CircleCheck size={40}/>
          <b>{line ? 'Llegaste al final de la lista' : 'No hay productos en esta lista'}</b>
          <span>{total - counted ? `Quedan ${total - counted} productos pendientes en la toma.` : 'Todos los productos de la toma tienen conteo.'}</span>
          <div>
            {line && <button type="button" className="secondary" onClick={() => { setFinished(false); onNavigate(lines[0].id); }}><ArrowLeft size={16}/> Volver al inicio</button>}
            <button type="button" className="primary" onClick={onClose}>Cerrar conteo rápido</button>
          </div>
        </div>
        : <QuickCountCard key={line.id} line={line} draft={drafts.get(line.id)} onDraftChange={onDraftChange} countLine={countLine}
          setError={setError} reasons={reasons} reasonLabel={reasonLabel} onLabel={onLabel} onChangeFamily={onChangeFamily} fallbackLocation={fallbackLocation}
          direction={direction} hasPrevious={index > 0} isLast={nextId == null}
          onPrevious={() => go(-1)} onSaved={() => afterSave(nextId)}/>}
    </div>
  </dialog>;
}
