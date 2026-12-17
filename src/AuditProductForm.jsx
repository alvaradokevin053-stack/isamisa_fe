import React, { useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { QtyStepper } from './auditInputs';

export default function AuditProductForm({ onRegister, onClose, initialTerm = '' }) {
  const looksLikeCode = initialTerm && !/\s/.test(initialTerm);
  const dialog = useRef(null);
  const [values, setValues] = useState({
    code: looksLikeCode ? initialTerm : '', description: looksLikeCode ? '' : initialTerm, family: '', unit: 'UND', currency: 'PEN', unit_cost: '',
    physical_qty: '', location_code: '', lot: '', notes: ''
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
  }, []);

  function change(event) {
    const { name, value } = event.target;
    setValues(previous => ({ ...previous, [name]: value }));
  }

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
      <p>Se agregará al maestro de productos y al conteo actual con stock de sistema 0. Lo encontrado quedará como sobrante.</p></div></div>
    <form onSubmit={submit}>
      <div className="form-grid">
        <label className="field"><span>SKU</span><input name="code" value={values.code} onChange={change} maxLength={60} autoComplete="off" required autoFocus={!looksLikeCode}/></label>
        <label className="field"><span>Descripción</span><input name="description" value={values.description} onChange={change} maxLength={250} required autoFocus={Boolean(looksLikeCode)}/></label>
        <label className="field"><span>Familia</span><input name="family" value={values.family} onChange={change} maxLength={100}/></label>
        <label className="field"><span>Unidad de medida</span><input name="unit" value={values.unit} onChange={change} maxLength={20} required/></label>
        <label className="field"><span>Moneda</span><select name="currency" value={values.currency} onChange={change}><option value="PEN">PEN · Soles</option><option value="USD">USD · Dólares</option><option value="EUR">EUR · Euros</option></select></label>
        <label className="field"><span>Costo unitario (opcional)</span><input name="unit_cost" type="number" inputMode="decimal" step="any" value={values.unit_cost} onChange={change}/></label>
      </div>
      <fieldset className="audit-found-count">
        <legend>Conteo encontrado</legend>
        <div className="field audit-add-qty"><span>Cantidad física</span>
          <QtyStepper value={values.physical_qty} onChange={value => setValues(previous => ({ ...previous, physical_qty: value }))} ariaLabel="Cantidad física encontrada" disabled={saving}/>
          <small>Opcional: si lo dejas vacío, lo cuentas después en la tabla.</small>
        </div>
        <div className="form-grid">
          <label className="field"><span>Ubicación</span><input name="location_code" value={values.location_code} onChange={change} maxLength={80}/></label>
          <label className="field"><span>Lote</span><input name="lot" value={values.lot} onChange={change} maxLength={80}/></label>
          <label className="field audit-field-wide"><span>Notas</span><input name="notes" value={values.notes} onChange={change} maxLength={2000} placeholder="Dónde y cómo se encontró"/></label>
        </div>
      </fieldset>
      {error && <p role="alert" className="audit-scan-error">{error}</p>}
      <div className="form-actions">
        <button type="button" className="secondary" disabled={saving} onClick={onClose}>Cancelar</button>
        <button type="submit" className="primary" disabled={saving}><Plus size={16}/>{saving ? 'Registrando…' : 'Registrar y contar'}</button>
      </div>
    </form>
  </dialog>;
}
