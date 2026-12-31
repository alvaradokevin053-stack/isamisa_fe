import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, ArrowLeft, ArrowLeftRight, ArrowRight, Database, Info, PackagePlus, ScanLine, Search, X } from 'lucide-react';
import { api } from './api';
import { QtyStepper } from './auditInputs';

const normalize = value => String(value ?? '').trim().toLocaleLowerCase('es-PE');

const MIN_REASON = 5;

// Qué pasa con el stock del SKU al traerlo, según quién lo cuenta ahora.
function originText(origin) {
  if (origin.kind === 'CONTEO') return `Sale de la toma ${origin.audit_number}, de ${origin.responsible}, y entra aquí con stock de sistema ${origin.system_qty}.`;
  if (origin.kind === 'PENDIENTE') return `Ya no se contará en el turno de ${origin.source_line}: entra aquí con stock de sistema ${origin.system_qty}.`;
  if (origin.kind === 'CONTADA') return `Su stock ya se contó en ${origin.audit_number}: lo que cuentes aquí será sobrante.`;
  return `Entra con stock de sistema ${origin.system_qty}.`;
}

// Agrega a la toma un producto del maestro que se encontró físicamente, aunque no tenga stock en sistema. En el inventario
// por línea, un SKU de otra línea se trae siempre a la que se cuenta: cambia también en la base central y en el maestro.
export default function AuditAddProduct({ auditId, products, lines, initialTerm = '', scanned = false, onAdd, onBring, onRegisterNew, onGoToLine, onClose }) {
  const dialog = useRef(null);
  const [term, setTerm] = useState(initialTerm);
  const [selected, setSelected] = useState(null);
  const [qty, setQty] = useState('');
  const [location, setLocation] = useState('');
  const [lot, setLot] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [origin, setOrigin] = useState(null);
  const [originError, setOriginError] = useState('');
  const [version, setVersion] = useState(0);
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (!selected) return undefined;
    let active = true;
    setOrigin(null);
    setOriginError('');
    api(`/api/audits/${auditId}/products/${selected.id}/origin`).then(result => {
      if (!active) return;
      setOrigin(result);
      // El formulario llega con lo registrado en la otra línea; lo ya contado y cerrado en otra toma es solo referencia.
      const data = result.kind === 'CONTADA' ? null : result.registered;
      setQty(data?.physical_qty == null ? '' : String(data.physical_qty));
      setLocation(data?.location_code || result.stock_location || '');
      setLot(data?.lot || result.stock_lot || '');
      setNotes(data?.notes || '');
    }).catch(failure => { if (active) setOriginError(failure.message); });
    return () => { active = false; };
  }, [auditId, selected, version]);

  const lineByProduct = useMemo(() => new Map(lines.map(line => [line.product_id, line])), [lines]);
  const results = useMemo(() => {
    const wanted = normalize(term);
    if (!wanted) return [];
    const exact = [];
    const partial = [];
    for (const product of products) {
      if ([product.code, product.alternate_code].some(value => normalize(value) === wanted)) exact.push(product);
      else if ([product.code, product.alternate_code, product.description, product.family, product.brand, product.model, product.serial]
        .some(value => normalize(value).includes(wanted))) partial.push(product);
    }
    return [...exact, ...partial].slice(0, 12);
  }, [products, term]);

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
  }, []);

  // Si llega desde el escáner con un SKU exacto que aún no está en la toma, se selecciona directamente.
  useEffect(() => {
    if (!initialTerm) return;
    const wanted = normalize(initialTerm);
    const exact = products.filter(product => [product.code, product.alternate_code].some(value => normalize(value) === wanted));
    if (exact.length === 1 && !lineByProduct.has(exact[0].id)) setSelected(exact[0]);
  // Solo al abrir: después, la búsqueda la controla la persona.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const bringing = Boolean(origin?.can_bring);
  const registered = origin?.registered;
  const previous = origin?.kind === 'CONTADA' ? null : registered?.physical_qty;
  const signed = value => `${value > 0 ? '+' : ''}${Number(value.toFixed(4))}`;
  const contrast = origin && qty !== '' && Number.isFinite(Number(qty))
    ? [previous != null && (Number(qty) === previous ? `Coincide con lo que contó ${registered.by}` : `${signed(Number(qty) - previous)} frente a ${registered.by}`),
      Number(qty) === Number(origin.system_qty) ? 'coincide con el sistema' : `${signed(Number(qty) - Number(origin.system_qty))} frente al sistema`].filter(Boolean).join(' · ') : '';

  async function submit(event) {
    event.preventDefault();
    if (!selected || saving) return;
    const physical = qty === '' ? null : Number(qty);
    if (physical != null && (!Number.isFinite(physical) || physical < 0)) {
      setError('Ingresa una cantidad física válida.');
      return;
    }
    const extras = { physical_qty: physical, location_code: location.trim(), lot: lot.trim(), notes: notes.trim() };
    const cleanReason = reason.trim().replace(/\s+/g, ' ');
    if (bringing && cleanReason.length < MIN_REASON) { setError(`Escribe el motivo (al menos ${MIN_REASON} caracteres).`); return; }
    setError('');
    setSaving(true);
    try {
      if (bringing) await onBring(selected, { ...extras, reason: cleanReason, kind: origin.kind });
      else await onAdd(selected, extras);
    } catch (err) {
      setError(err.message);
      setSaving(false);
      if (err.status === 409) setVersion(value => value + 1);  // la otra línea cambió: se muestra cómo está ahora
    }
  }

  function choose(product) {
    setSelected(product);
    setError('');
  }

  return <dialog ref={dialog} className="audit-camera-modal audit-add-modal" aria-labelledby="audit-add-title"
    onCancel={event => { event.preventDefault(); if (!saving) onClose(); }}>
    <div className="audit-page-heading">
      <div><h2 id="audit-add-title">Agregar producto encontrado</h2></div>
      <button type="button" className="secondary audit-icon-button" aria-label="Cerrar" disabled={saving} onClick={onClose}><X size={18}/></button>
    </div>

    {scanned && <div className="audit-add-scanned" role="status"><ScanLine size={16}/><span>El código <b>{initialTerm}</b> no está en esta toma.</span></div>}

    {!selected && <>
      <div className="product-search audit-add-search"><Search size={17}/>
        <input autoFocus value={term} onChange={event => setTerm(event.target.value)} aria-label="Buscar producto en el maestro"
          placeholder="SKU, código alterno, descripción, marca o serie" autoComplete="off"/>
      </div>
      {results.length > 0 && <ul className="audit-add-results">
        {results.map(product => {
          const line = lineByProduct.get(product.id);
          return <li key={product.id}>
            <button type="button" className={line ? 'in-audit' : ''} onClick={() => line ? onGoToLine(line) : choose(product)}>
              <span className="product-avatar">{String(product.code).slice(0, 2).toUpperCase()}</span>
              <span className="audit-add-result-text"><b>{product.code}</b><small>{product.description}</small>
                <small>{product.family || 'Sin línea'} · {product.unit || 'UND'}{product.active === 0 || product.active === false ? ' · Inactivo en el maestro' : ''}</small></span>
              {line ? <em>Ya está en la toma · Ir</em> : <ArrowRight size={17}/>}
            </button>
          </li>;
        })}
      </ul>}
      {term.trim() && !results.length && <div className="audit-add-empty">
        <b>No encontramos “{term.trim()}” en el maestro de productos.</b>
      </div>}
      <div className="form-actions audit-add-footer">
        <span>¿No está en el maestro?</span>
        <button type="button" className={term.trim() && !results.length ? 'primary' : 'secondary'} onClick={() => onRegisterNew(term.trim())}><PackagePlus size={16}/> Registrar producto nuevo</button>
      </div>
    </>}

    {selected && <form onSubmit={submit}>
      <div className="audit-add-selected">
        <span className="product-avatar">{String(selected.code).slice(0, 2).toUpperCase()}</span>
        <div><b>{selected.code}</b><span>{selected.description}</span><small>{selected.family || 'Sin línea'} · {selected.unit || 'UND'}</small></div>
        <button type="button" className="secondary compact-btn" disabled={saving} onClick={() => setSelected(null)}><ArrowLeft size={14}/> Cambiar</button>
      </div>
      {originError && <p className="audit-scan-error" role="alert">{originError} <button type="button" className="audit-link-button" onClick={() => setVersion(value => value + 1)}>Reintentar</button></p>}
      {!origin && !originError && <p className="audit-family-empty" role="status">Consultando la línea del producto…</p>}
      {origin && !origin.can_bring && <div className="audit-add-note"><Info size={16}/><span>{Number(origin.system_qty)
        ? <>Entra con stock de sistema <b>{origin.system_qty}</b>.</> : <>Sin stock en sistema, lo encontrado se registra como <b>sobrante</b>.</>}</span></div>}
      {bringing && <div className="audit-bring">
          <ul className="audit-family-summary" aria-label="Qué pasará">
            <li><Database size={14}/>Base central y maestro: {origin.family} → {origin.line}</li>
            <li><ArrowLeftRight size={14}/>{originText(origin)}</li>
            {origin.last_sku && <li className="warn"><AlertCircle size={14}/>Es el último SKU de esa toma: se anulará y su línea quedará sin stock</li>}
          </ul>
          {registered && <dl className="audit-registered" aria-label={`Registrado por ${registered.by}`}>
            <div><dt>Contó {registered.by}</dt><dd>{registered.physical_qty ?? 'Por contar'}</dd></div>
            <div><dt>Sistema</dt><dd>{origin.system_qty}</dd></div>
            <div><dt>Condición</dt><dd>{registered.condition === 'FALLADO' ? 'Fallado' : 'Normal'}</dd></div>
            {registered.notes && <div className="wide"><dt>Observaciones</dt><dd>{registered.notes}</dd></div>}
          </dl>}
          <label className="field"><span>Motivo del cambio de línea</span><input value={reason} maxLength={300} disabled={saving} onChange={event => setReason(event.target.value)} placeholder="Ej.: está mal clasificado en el ERP"/></label>
      </div>}
      <div className="field audit-add-qty"><span>{previous != null ? 'Cantidad física (confírmala o corrígela)' : 'Cantidad física encontrada'}</span>
        <QtyStepper value={qty} onChange={setQty} ariaLabel={`Cantidad física de ${selected.code}`} autoFocus disabled={saving}/>
        {contrast && <small role="status">{contrast}</small>}
      </div>
      <div className="form-grid audit-add-grid">
        <label className="field"><span>Ubicación</span><input value={location} maxLength={80} disabled={saving} onChange={event => setLocation(event.target.value)} placeholder="Ej. Pasillo 3"/></label>
        <label className="field"><span>Lote</span><input value={lot} maxLength={80} disabled={saving} onChange={event => setLot(event.target.value)}/></label>
        <label className="field audit-field-wide"><span>Notas</span><input value={notes} maxLength={2000} disabled={saving} onChange={event => setNotes(event.target.value)} placeholder="Dónde y cómo se encontró"/></label>
      </div>
      {error && <p className="audit-scan-error" role="alert">{error}</p>}
      <div className="form-actions">
        <button type="button" className="secondary" disabled={saving} onClick={onClose}>Cancelar</button>
        <button type="submit" className="primary" disabled={saving || !origin}>{bringing ? <ArrowLeftRight size={16}/> : <PackagePlus size={16}/>}{bringing ? saving ? 'Trayendo…' : 'Traer a esta línea' : saving ? 'Agregando…' : 'Agregar al conteo'}</button>
      </div>
    </form>}
  </dialog>;
}
