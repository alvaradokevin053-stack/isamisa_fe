import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, ArrowLeftRight, ArrowRight, Database, Layers, LogIn, LogOut, Search, X } from 'lucide-react';
import { api } from './api';

// Cambio de línea de un SKU mal clasificado: se elige cualquier línea registrada en la base de datos y la línea se
// cambia solo en la misma base de stock vigente del almacén (no se crea otra) y en el maestro de productos. En el
// inventario por línea (toma de una línea de plan) el SKU además desaparece de la toma y la línea que se cuenta
// descuenta su SKU y su valorizado; el plan no abre, mueve ni suma nada en otras líneas.
const SUGGESTIONS = [
  'Error de clasificación en el ERP',
  'Familia mal asignada en el maestro',
  'El producto corresponde a otra línea'
];
const MIN_REASON = 5;
const MAX_REASON = 300;
const key = value => String(value || '').trim().toLocaleLowerCase('es-PE');
const money = (value, currency) => `${currency} ${value.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// En una toma general o selectiva, cuántos SKU de esa línea hay en la toma (referencia para elegir).
const optionTag = (option, plan) => (!plan && option.skus ? `${option.skus} SKU en esta toma` : '');

export default function AuditFamilyChange({ line, lastSku = false, onClose, onChanged }) {
  const dialog = useRef(null);
  const reasonRef = useRef(null);
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [family, setFamily] = useState('');
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    let active = true;
    api(`/api/audit-lines/${line.id}/families`)
      .then(result => { if (active) setData(result); })
      .catch(failure => { if (active) setLoadError(failure.message); });
    return () => { active = false; };
  }, [line.id]);

  const options = useMemo(() => {
    const term = key(search);
    return (data?.options || []).filter(option => !term || key(option.family).includes(term));
  }, [data, search]);
  const chosen = data?.options.find(option => option.family === family);
  const plan = Boolean(data?.plan);
  const cleanReason = reason.trim().replace(/\s+/g, ' ');
  const reasonShort = cleanReason.length < MIN_REASON;
  const ready = Boolean(chosen) && !reasonShort && !saving;
  const cost = Number(line.snapshot_unit_cost);
  const value = line.snapshot_unit_cost != null && Number.isFinite(cost)
    ? money(Number(line.system_qty || 0) * cost, (line.snapshot_currency || 'PEN').toUpperCase()) : 'sin costo';
  const leaves = plan && chosen && chosen.effect !== 'RECLASIFICAR';

  function choose(option) {
    setFamily(option.family);
    // Elegida la línea, lo siguiente es el motivo.
    if (!reason) requestAnimationFrame(() => reasonRef.current?.focus({ preventScroll: true }));
  }

  async function submit(event) {
    event.preventDefault();
    setTouched(true);
    if (!ready) return;
    setSaving(true);
    setError('');
    try {
      const result = await api(`/api/audit-lines/${line.id}/family`, {
        method: 'POST', body: JSON.stringify({ family: chosen.family, reason: cleanReason })
      });
      await onChanged(result);
    } catch (failure) {
      setError(failure.message);
      setSaving(false);
    }
  }

  return <dialog ref={dialog} className="audit-label-dialog audit-family-dialog" aria-labelledby="audit-family-title"
    onCancel={event => { event.preventDefault(); if (!saving) onClose(); }}>
    <form onSubmit={submit} noValidate>
      <header>
        <span className="audit-heading-icon"><ArrowLeftRight size={18}/></span>
        <div><h3 id="audit-family-title">Cambiar de línea</h3></div>
        <button type="button" className="audit-label-close" onClick={onClose} disabled={saving} aria-label="Cerrar"><X size={18}/></button>
      </header>

      <div className="audit-family-body">
        <div className="audit-family-product">
          <div className="audit-family-sku"><b>{line.snapshot_code}</b><span>{line.snapshot_description}</span></div>
          <dl>
            <div><dt>Stock sistema</dt><dd>{line.system_qty} {line.snapshot_unit}</dd></div>
            <div><dt>Valorizado</dt><dd>{value}</dd></div>
            <div><dt>Línea</dt><dd className="audit-family-route">{line.snapshot_family || 'Sin familia'}
              {chosen && <><ArrowRight size={14} aria-hidden="true"/><b>{chosen.family}</b></>}</dd></div>
          </dl>
        </div>

        <section className="audit-family-step">
          <h4><span>1</span> Nueva línea</h4>
          {loadError && <p className="audit-family-alert bad" role="alert"><AlertCircle size={15}/>{loadError}</p>}
          {!data && !loadError && <p className="audit-family-empty" role="status">Cargando líneas…</p>}
          {data && <>
            <div className="product-search audit-family-search"><Search size={16}/>
              <input value={search} onChange={event => setSearch(event.target.value)} autoFocus
                placeholder={`Buscar entre ${data.options.length} líneas`} aria-label="Buscar línea"/></div>
            <div className="audit-family-options" role="radiogroup" aria-label="Nueva línea">
              {options.map(option => {
                const tag = optionTag(option, plan);
                return <label key={option.family} className={family === option.family ? 'selected' : ''}>
                  <input type="radio" name="audit-family" value={option.family} checked={family === option.family} disabled={saving}
                    onChange={() => choose(option)}/>
                  <b>{option.family}</b>
                  {tag && <em>{tag}</em>}
                </label>;
              })}
              {!options.length && <p className="audit-family-empty">{data.options.length ? `Sin coincidencias para «${search.trim()}».` : 'No hay otras líneas registradas.'}</p>}
            </div>
          </>}
        </section>

        <section className="audit-family-step">
          <h4><span>2</span> <label htmlFor="audit-family-reason">Motivo del cambio</label></h4>
          <div className="audit-family-chips" aria-label="Motivos frecuentes">{SUGGESTIONS.map(text => <button key={text} type="button"
            className={cleanReason === text ? 'selected' : ''} disabled={saving}
            onClick={() => { setReason(text); reasonRef.current?.focus(); }}>{text}</button>)}</div>
          <div className={`audit-family-reason${touched && reasonShort ? ' invalid' : ''}`}>
            <textarea id="audit-family-reason" ref={reasonRef} rows="3" maxLength={MAX_REASON} value={reason} disabled={saving}
              onChange={event => setReason(event.target.value)} onBlur={() => reason && setTouched(true)}
              placeholder="Ej.: es un repuesto de bomba, no un acero"
              aria-invalid={touched && reasonShort ? 'true' : undefined} aria-describedby="audit-family-reason-help"/>
            <div id="audit-family-reason-help" className="audit-family-reason-help">
              <span>{touched && reasonShort ? `Escribe al menos ${MIN_REASON} caracteres.` : 'Queda en la trazabilidad de la toma.'}</span>
              <span>{reason.length}/{MAX_REASON}</span>
            </div>
          </div>
        </section>

        {chosen && <ul className="audit-family-summary" aria-label="Qué pasará">
          {leaves
            ? <li><LogOut size={14}/>Sale de esta toma: −1 SKU y −{value} en {line.snapshot_family || 'su línea'}</li>
            : <li><LogIn size={14}/>Se queda en esta toma con la línea {chosen.family}</li>}
          <li><Database size={14}/>Solo se corrige en la base de stock vigente y en el maestro: {line.snapshot_family || 'Sin familia'} → {chosen.family}</li>
          {leaves && <li><Layers size={14}/>El plan no abre, mueve ni suma nada en otras líneas</li>}
          {leaves && line.physical_qty != null && <li className="warn"><AlertCircle size={14}/>Se descarta su conteo de {line.physical_qty}</li>}
          {leaves && lastSku && <li className="warn"><AlertCircle size={14}/>Es el último SKU: la toma se anula y la línea queda sin stock</li>}
        </ul>}
        {error && <p className="audit-family-alert bad" role="alert"><AlertCircle size={15}/>{error}</p>}
      </div>

      <footer>
        <button type="button" className="secondary" onClick={onClose} disabled={saving}>Cancelar</button>
        <button type="submit" className="primary" disabled={!chosen || saving}><ArrowLeftRight size={16}/> {saving ? 'Cambiando…' : 'Cambiar de línea'}</button>
      </footer>
    </form>
  </dialog>;
}
