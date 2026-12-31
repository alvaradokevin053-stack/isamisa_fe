import React, { useEffect, useRef, useState } from 'react';
import { Info, Plus } from 'lucide-react';
import { api } from './api';
import { QtyStepper } from './auditInputs';

// La línea del producto: en el inventario por línea es la que se está contando; en los demás se elige de las registradas.
export default function AuditProductForm({ auditId, products = [], onRegister, onUseExisting, onClose, initialTerm = '' }) {
  const looksLikeCode = initialTerm && !/\s/.test(initialTerm);
  const dialog = useRef(null);
  const [values, setValues] = useState({
    code: looksLikeCode ? initialTerm : '', description: looksLikeCode ? '' : initialTerm, family: '', unit: 'UND', currency: 'PEN', unit_cost: '',
    physical_qty: '', location_code: '', lot: '', notes: ''
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [lines, setLines] = useState(null);
  const [linesError, setLinesError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
  }, []);

  useEffect(() => {
    let active = true;
    setLinesError('');
    api(`/api/audits/${auditId}/families`).then(result => {
      if (!active) return;
      setLines(result);
      if (result.line) setValues(previous => ({ ...previous, family: result.line }));
    }).catch(failure => { if (active) setLinesError(failure.message); });
    return () => { active = false; };
  }, [auditId, attempt]);

  function change(event) {
    const { name, value } = event.target;
    setValues(previous => ({ ...previous, [name]: value }));
  }

  // Un SKU que ya existe no se registra otra vez: se agrega o se trae de su línea.
  const wanted = values.code.trim().toLocaleLowerCase('es-PE');
  const existing = wanted ? products.find(product => String(product.code).trim().toLocaleLowerCase('es-PE') === wanted) : null;

  async function submit(event) {
    event.preventDefault();
    setError('');
    const product = {
      ...values, code: values.code.trim(), description: values.description.trim(), unit: values.unit.trim(),
      unit_cost: values.unit_cost === '' ? null : Number(values.unit_cost),
      physical_qty: values.physical_qty === '' ? null : Number(values.physical_qty),
      location_code: values.location_code.trim(), lot: values.lot.trim(), notes: values.notes.trim()
    };
    if (!product.code || !product.description || !product.unit) {
      setError('Ingresa el SKU, la descripción y la unidad de medida.');
      return;
    }
    if (!product.family) {
      setError('Selecciona la línea del producto.');
      return;
    }
    if (product.physical_qty != null && (!Number.isFinite(product.physical_qty) || product.physical_qty < 0)) {
      setError('Ingresa una cantidad física válida.');
      return;
    }
    setSaving(true);
    try {
      await onRegister(product);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return <dialog ref={dialog} className="audit-camera-modal audit-product-modal" aria-labelledby="audit-product-title"
    onCancel={event => { event.preventDefault(); if (!saving) onClose(); }}>
    <div className="audit-page-heading"><div><h2 id="audit-product-title">Registrar producto</h2>
      <p>Se agrega al maestro, a la base central del almacén y al conteo, con stock de sistema 0.</p></div></div>
    <form onSubmit={submit}>
      <div className="form-grid">
        <label className="field"><span>SKU</span><input name="code" value={values.code} onChange={change} maxLength={60} autoComplete="off" required autoFocus={!looksLikeCode}/></label>
        <label className="field"><span>Descripción</span><input name="description" value={values.description} onChange={change} maxLength={250} required autoFocus={Boolean(looksLikeCode)}/></label>
        <div className="field"><label htmlFor="audit-product-line"><span>Línea</span></label>
          {lines?.line
            ? <input id="audit-product-line" name="family" value={values.family} readOnly aria-describedby="audit-product-line-help"/>
            : <select id="audit-product-line" name="family" value={values.family} onChange={change} required disabled={!lines || saving}>
              <option value="">{lines ? 'Selecciona una línea' : linesError ? 'No disponible' : 'Cargando líneas…'}</option>
              {lines?.families.map(family => <option key={family} value={family}>{family}</option>)}
            </select>}
          {lines?.line && <small id="audit-product-line-help">Es la línea de este inventario.</small>}
          {linesError && <small role="alert">No se cargaron las líneas. <button type="button" className="audit-link-button" onClick={() => setAttempt(value => value + 1)}>Reintentar</button></small>}
        </div>
        <label className="field"><span>Unidad de medida</span><input name="unit" value={values.unit} onChange={change} maxLength={20} required/></label>
        <label className="field"><span>Moneda</span><select name="currency" value={values.currency} onChange={change}><option value="PEN">PEN · Soles</option><option value="USD">USD · Dólares</option><option value="EUR">EUR · Euros</option></select></label>
        <label className="field"><span>Costo unitario (opcional)</span><input name="unit_cost" type="number" inputMode="decimal" step="any" value={values.unit_cost} onChange={change}/></label>
      </div>
      <fieldset className="audit-found-count">
        <legend>Conteo encontrado</legend>
        <div className="field audit-add-qty"><span>Cantidad física</span>
          <QtyStepper value={values.physical_qty} onChange={value => setValues(previous => ({ ...previous, physical_qty: value }))} ariaLabel="Cantidad física encontrada" disabled={saving}/>
        </div>
        <div className="form-grid">
          <label className="field"><span>Ubicación</span><input name="location_code" value={values.location_code} onChange={change} maxLength={80}/></label>
          <label className="field"><span>Lote</span><input name="lot" value={values.lot} onChange={change} maxLength={80}/></label>
          <label className="field audit-field-wide"><span>Notas</span><input name="notes" value={values.notes} onChange={change} maxLength={2000} placeholder="Dónde y cómo se encontró"/></label>
        </div>
      </fieldset>
      {existing && <div className="audit-add-note" role="status"><Info size={16}/><span><b>{existing.code}</b> ya existe en la línea {existing.family || 'Sin línea'}: {existing.description}.{' '}
        <button type="button" className="audit-link-button" disabled={saving} onClick={() => onUseExisting(existing.code)}>Usar ese producto</button></span></div>}
      {error && <p role="alert" className="audit-scan-error">{error}</p>}
      <div className="form-actions">
        <button type="button" className="secondary" disabled={saving} onClick={onClose}>Cancelar</button>
        <button type="submit" className="primary" disabled={saving || Boolean(existing)}><Plus size={16}/>{saving ? 'Registrando…' : 'Registrar y contar'}</button>
      </div>
    </form>
  </dialog>;
}
