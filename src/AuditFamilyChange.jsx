import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, ClipboardCheck, ArrowLeft, ArrowLeftRight, ArrowRight, Database, Plus, Search, X } from 'lucide-react';
import { api } from './api';

// Cambio de línea de un SKU mal clasificado: se elige la línea y el motivo, y el sistema aplica siempre la misma regla.
// La línea se corrige en la base central del almacén y en el maestro, y el SKU se cuenta una sola vez: en la toma de la
// otra línea si está en conteo, en su turno si está pendiente o, si nadie más lo contaría, en esta misma toma.
const SUGGESTIONS = [
  'Error de clasificación en el ERP',
  'Línea mal asignada en el maestro',
  'El producto corresponde a otra línea'
];
const MIN_REASON = 5;
const MAX_REASON = 300;
const key = value => String(value || '').trim().toLocaleLowerCase('es-PE');
// Sin mayúsculas ni tildes: así no se registra dos veces la misma línea.
const plain = value => key(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ');
const MAX_FAMILY = 100;


// Dónde se contará el SKU, en una frase.
function outcome(option) {
  if (option.effect === 'RECLASIFICAR') return 'Se sigue contando en esta toma.';
  return option.kind === 'CONTEO' ? `Pasa ahora a la toma de ${option.responsible}.` : `Se contará en el turno de ${option.family}.`;
}

export default function AuditFamilyChange({ line, lastSku = false, onClose, onChanged }) {
  const dialog = useRef(null);
  const reasonRef = useRef(null);
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [family, setFamily] = useState('');
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);

  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    let active = true;
    api(`/api/audit-lines/${line.id}/families`)
      .then(result => { if (active) setData(result); })
      .catch(failure => { if (active) setLoadError(failure.message); });
    return () => { active = false; };
  }, [line.id, version]);

  const options = useMemo(() => {
    const term = key(search);
    return (data?.options || []).filter(option => !term || key(option.family).includes(term));
  }, [data, search]);
  const plan = Boolean(data?.plan);
  const cleanName = newName.trim().replace(/\s+/g, ' ').toLocaleUpperCase('es-PE');
  const isCurrent = Boolean(cleanName) && plain(cleanName) === plain(data?.current);
  const duplicate = creating && cleanName ? data?.options.find(option => plain(option.family) === plain(cleanName)) : null;
  const validName = cleanName.length > 1 && !isCurrent && !duplicate;
  const chosen = creating
    ? validName ? { ...data.new_line, family: cleanName } : null
    : data?.options.find(option => option.family === family);
  const cleanReason = reason.trim().replace(/\s+/g, ' ');
  const reasonShort = cleanReason.length < MIN_REASON;
  const counted = line.physical_qty != null;
  const ready = Boolean(chosen) && !reasonShort && !saving;
  const leaves = chosen?.effect === 'TRANSFERIR';

  function choose(option) {
    setFamily(option.family);
    // Elegida la línea, lo siguiente es el motivo.
    if (!reason) requestAnimationFrame(() => reasonRef.current?.focus({ preventScroll: true }));
  }

  function startNew() {
    setNewName(options.length ? '' : search.trim().toLocaleUpperCase('es-PE'));
    setError('');
    setCreating(true);
  }

  function pickExisting(option) {
    setCreating(false);
    setSearch(option.family);
    choose(option);
  }

  async function submit(event) {
    event.preventDefault();
    setTouched(true);
    if (!ready) return;
    setSaving(true);
    setError('');
    try {
      const result = await api(`/api/audit-lines/${line.id}/family`, {
        method: 'POST', body: JSON.stringify({ family: chosen.family, reason: cleanReason, new_line: creating,
          ...(leaves ? { physical_qty: line.physical_qty, count_reason: (line.reason || '').slice(0, 80), condition: line.condition || 'NORMAL',
            notes: line.notes || '', location_code: line.location_code || '', lot: line.lot || '' } : {}) })
      });
      await onChanged(result);
    } catch (failure) {
      setError(failure.message);
      setSaving(false);
      // Otra persona pudo iniciar, contar o cerrar la línea: se muestra cómo está ahora.
      if (failure.status === 409) setVersion(value => value + 1);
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
            <div><dt>Línea</dt><dd className="audit-family-route">{line.snapshot_family || 'Sin línea'}
              {chosen && <><ArrowRight size={14} aria-hidden="true"/><b>{chosen.family}</b></>}</dd></div>
          </dl>
        </div>

        <section className="audit-family-step">
          <h4><span>1</span> Nueva línea</h4>
          {loadError && <p className="audit-family-alert bad" role="alert"><AlertCircle size={15}/>{loadError}</p>}
          {!data && !loadError && <p className="audit-family-empty" role="status">Cargando líneas…</p>}
          {data && creating && <div className="audit-family-new">
            <label className="field"><span>Nombre de la línea nueva</span>
              <input value={newName} onChange={event => setNewName(event.target.value)} autoFocus maxLength={MAX_FAMILY}
                disabled={saving} placeholder="Ej.: REPUESTOS DE BOMBA" autoComplete="off"
                aria-invalid={isCurrent || duplicate ? 'true' : undefined} aria-describedby="audit-family-new-help"
                onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); if (validName) reasonRef.current?.focus(); } }}/></label>
            <p id="audit-family-new-help" className={isCurrent || duplicate ? 'bad' : ''} role={isCurrent || duplicate ? 'alert' : undefined}>{
              isCurrent ? 'El producto ya está en esa línea.'
                : duplicate ? <>La línea {duplicate.family} ya existe. <button type="button" onClick={() => pickExisting(duplicate)}>Usar esa línea</button></>
                  : 'Quedará disponible para los siguientes productos e inventarios.'}</p>
            <button type="button" className="secondary compact-btn" disabled={saving} onClick={() => setCreating(false)}><ArrowLeft size={14}/> Elegir una línea existente</button>
          </div>}
          {data && !creating && <>
            <div className="audit-family-pick">
            <div className="product-search audit-family-search"><Search size={16}/>
              <input value={search} onChange={event => setSearch(event.target.value)} autoFocus
                placeholder={`Buscar entre ${data.options.length} líneas`} aria-label="Buscar línea"/></div>
            <button type="button" className="secondary audit-family-create" disabled={saving} onClick={startNew}><Plus size={16}/> Registrar línea</button>
            </div>
            <div className="audit-family-options" role="radiogroup" aria-label="Nueva línea">
              {options.map(option => {
                return <label key={option.family} className={family === option.family ? 'selected' : ''}>
                  <input type="radio" name="audit-family" value={option.family} checked={family === option.family} disabled={saving}
                    onChange={() => choose(option)}/>
                  <b>{option.family}</b>
                </label>;
              })}
              {!options.length && <p className="audit-family-empty">{data.options.length ? `Sin coincidencias para «${search.trim()}».` : 'No hay otras líneas registradas.'} Puedes crearla con «Registrar línea».</p>}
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
          <li><Database size={14}/>{data.has_base ? 'Se actualiza en la base central y en el maestro.' : 'Se actualiza en el maestro: este almacén no tiene base de stock vigente.'}</li>
          {plan && <li><ArrowLeftRight size={14}/>{outcome(chosen)}</li>}
          {leaves && (counted || line.notes) && <li><ClipboardCheck size={14}/><span>Lleva lo registrado: {[counted ? `${line.physical_qty} ${line.snapshot_unit} contados` : 'por contar',
            line.condition === 'FALLADO' && 'fallado', line.notes && `«${line.notes}»`].filter(Boolean).join(' · ')}</span></li>}
          {leaves && lastSku && <li className="warn"><AlertCircle size={14}/>Es el último SKU: esta toma se anulará.</li>}
        </ul>}
        {error && <p className="audit-family-alert bad" role="alert"><AlertCircle size={15}/>{error}</p>}
      </div>

      <footer>
        <button type="button" className="secondary" onClick={onClose} disabled={saving}>Cancelar</button>
        <button type="submit" className="primary" disabled={!chosen || saving}><ArrowLeftRight size={16}/> {creating ? saving ? 'Registrando…' : 'Registrar y cambiar' : saving ? 'Cambiando…' : 'Cambiar de línea'}</button>
      </footer>
    </form>
  </dialog>;
}
