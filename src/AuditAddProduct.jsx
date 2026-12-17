import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Info, PackagePlus, ScanLine, Search, X } from 'lucide-react';
import { QtyStepper } from './auditInputs';

const normalize = value => String(value ?? '').trim().toLocaleLowerCase('es-PE');

// Agrega a la toma un producto del maestro que se encontró físicamente, aunque no tenga stock en sistema.
export default function AuditAddProduct({ products, lines, initialTerm = '', scanned = false, onAdd, onRegisterNew, onGoToLine, onClose }) {
  const dialog = useRef(null);
  const [term, setTerm] = useState(initialTerm);
  const [selected, setSelected] = useState(null);
  const [qty, setQty] = useState('');
  const [location, setLocation] = useState('');
  const [lot, setLot] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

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

  async function submit(event) {
    event.preventDefault();
    if (!selected || saving) return;
    const physical = qty === '' ? null : Number(qty);
    if (physical != null && (!Number.isFinite(physical) || physical < 0)) {
      setError('Ingresa una cantidad física válida.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      await onAdd(selected, { physical_qty: physical, location_code: location.trim(), lot: lot.trim(), notes: notes.trim() });
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  function choose(product) {
    setSelected(product);
    setError('');
  }

  return <dialog ref={dialog} className="audit-camera-modal audit-add-modal" aria-labelledby="audit-add-title"
    onCancel={event => { event.preventDefault(); if (!saving) onClose(); }}>
    <div className="audit-page-heading">
      <div><h2 id="audit-add-title">Agregar producto encontrado</h2>
        <p>Para productos que están físicamente en la ubicación pero no figuran en esta toma, por ejemplo porque no tienen stock en sistema.</p></div>
      <button type="button" className="secondary audit-icon-button" aria-label="Cerrar" disabled={saving} onClick={onClose}><X size={18}/></button>
    </div>

    {scanned && <div className="audit-add-scanned" role="status"><ScanLine size={16}/><span>El código <b>{initialTerm}</b> no está en esta toma. {selected ? 'Confirma la cantidad encontrada para agregarlo al conteo.' : 'Busca el producto para agregarlo al conteo.'}</span></div>}

    {!selected && <>
      <div className="product-search audit-add-search"><Search size={17}/>
        <input autoFocus value={term} onChange={event => setTerm(event.target.value)} aria-label="Buscar producto en el maestro"
          placeholder="SKU, código alterno, descripción, marca o serie" autoComplete="off"/>
      </div>
      {!term.trim() && <p className="audit-add-hint">Escribe al menos parte del código o la descripción para buscar en el maestro de productos.</p>}
      {results.length > 0 && <ul className="audit-add-results">
        {results.map(product => {
          const line = lineByProduct.get(product.id);
          return <li key={product.id}>
            <button type="button" className={line ? 'in-audit' : ''} onClick={() => line ? onGoToLine(line) : choose(product)}>
              <span className="product-avatar">{String(product.code).slice(0, 2).toUpperCase()}</span>
              <span className="audit-add-result-text"><b>{product.code}</b><small>{product.description}</small>
                <small>{product.family || 'Sin familia'} · {product.unit || 'UND'}{product.active === 0 || product.active === false ? ' · Inactivo en el maestro' : ''}</small></span>
              {line ? <em>Ya está en la toma · Ir</em> : <ArrowRight size={17}/>}
            </button>
          </li>;
        })}
      </ul>}
      {term.trim() && !results.length && <div className="audit-add-empty">
        <b>No encontramos “{term.trim()}” en el maestro de productos.</b>
        <span>Si el producto existe físicamente, regístralo como nuevo con su cantidad encontrada.</span>
      </div>}
      <div className="form-actions audit-add-footer">
        <span>¿No está en el maestro?</span>
        <button type="button" className={term.trim() && !results.length ? 'primary' : 'secondary'} onClick={() => onRegisterNew(term.trim())}><PackagePlus size={16}/> Registrar producto nuevo</button>
      </div>
    </>}

    {selected && <form onSubmit={submit}>
      <div className="audit-add-selected">
        <span className="product-avatar">{String(selected.code).slice(0, 2).toUpperCase()}</span>
        <div><b>{selected.code}</b><span>{selected.description}</span><small>{selected.family || 'Sin familia'} · {selected.unit || 'UND'}</small></div>
        <button type="button" className="secondary compact-btn" disabled={saving} onClick={() => setSelected(null)}><ArrowLeft size={14}/> Cambiar</button>
      </div>
      <div className="audit-add-note"><Info size={16}/><span>El stock de sistema se toma de la base vigente de esta ubicación. Si el SKU no tiene stock, quedará en 0 y lo encontrado se registrará como <b>sobrante</b>.</span></div>
      <div className="field audit-add-qty"><span>Cantidad física encontrada</span>
        <QtyStepper value={qty} onChange={setQty} ariaLabel={`Cantidad física de ${selected.code}`} autoFocus disabled={saving}/>
        <small>Opcional: si lo dejas vacío, lo cuentas después en la tabla.</small>
      </div>
      <div className="form-grid audit-add-grid">
        <label className="field"><span>Ubicación</span><input value={location} maxLength={80} disabled={saving} onChange={event => setLocation(event.target.value)} placeholder="Ej. Pasillo 3"/></label>
        <label className="field"><span>Lote</span><input value={lot} maxLength={80} disabled={saving} onChange={event => setLot(event.target.value)}/></label>
        <label className="field audit-field-wide"><span>Notas</span><input value={notes} maxLength={2000} disabled={saving} onChange={event => setNotes(event.target.value)} placeholder="Dónde y cómo se encontró"/></label>
      </div>
      {error && <p className="audit-scan-error" role="alert">{error}</p>}
      <div className="form-actions">
        <button type="button" className="secondary" disabled={saving} onClick={onClose}>Cancelar</button>
        <button type="submit" className="primary" disabled={saving}><PackagePlus size={16}/>{saving ? 'Agregando…' : 'Agregar al conteo'}</button>
      </div>
    </form>}
  </dialog>;
}
