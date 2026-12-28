import React, { useCallback, useEffect, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, Info, Plus, RefreshCw, Save, Trash2 } from 'lucide-react';
import { api } from './api';
import { formatAuditDate } from './auditReport';
import { ConfirmDialog } from './settingsUi';

let nextId = 0;
const uid = () => `nuevo-${++nextId}`;
const toDraft = groups => groups.map(group => ({ id: uid(), name: group.name, items: group.items.map(item => ({ id: uid(), key: item.key, text: item.text })) }));
const toPayload = groups => groups.map(group => ({ name: group.name.trim(), items: group.items.map(item => ({ key: item.key || '', text: item.text.trim() })) }));
const plain = groups => JSON.stringify(toPayload(groups));

// Cambios sin guardar: se conservan si se sale a otro módulo y se vuelve.
let unsaved = null;

function move(list, index, step) {
  const next = [...list];
  [next[index], next[index + step]] = [next[index + step], next[index]];
  return next;
}

export default function EvaluationCriteriaEditor({ canEdit, onBack, setError }) {
  const [criteria, setCriteria] = useState(null);
  const [groups, setGroups] = useState([]);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [focusId, setFocusId] = useState(null);

  const load = useCallback(async () => {
    try {
      const data = await api('/api/warehouse-evaluations/criteria');
      const recovered = canEdit && unsaved?.version === data.version ? unsaved.groups : null;
      setCriteria(data);
      setGroups(recovered || toDraft(data.groups));
    } catch (error) { setError(error.message); }
  }, [canEdit, setError]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (focusId) document.getElementById(focusId)?.focus(); }, [focusId]);

  const dirty = Boolean(criteria) && plain(groups) !== JSON.stringify(criteria.groups.map(group => ({ name: group.name, items: group.items.map(({ key, text }) => ({ key, text })) })));
  useEffect(() => {
    if (!criteria) return undefined;
    unsaved = dirty ? { version: criteria.version, groups } : null;
    const warn = event => { if (dirty) event.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [criteria, dirty, groups]);

  if (!criteria) return <section className="audit-operation"><div className="audit-empty-state plan-loading"><RefreshCw size={20}/><b>Cargando criterios…</b></div></section>;

  const setGroup = (id, patch) => setGroups(current => current.map(group => group.id === id ? { ...group, ...patch } : group));
  const addItem = group => { const item = { id: uid(), key: '', text: '' }; setGroup(group.id, { items: [...group.items, item] }); setFocusId(item.id); };
  const addGroup = () => { const group = { id: uid(), name: '', items: [{ id: uid(), key: '', text: '' }] }; setGroups(current => [...current, group]); setFocusId(group.id); };
  const total = groups.reduce((sum, group) => sum + group.items.length, 0);
  const isDefault = JSON.stringify(toPayload(groups)) === JSON.stringify(criteria.defaults);

  async function save() {
    // Lleva al campo vacío en vez de devolver un error genérico.
    const empty = groups.flatMap(group => [!group.name.trim() && group.id, ...group.items.map(item => !item.text.trim() && item.id)]).find(Boolean);
    if (empty) {
      setError('Ingresa el texto que falta o quita la fila vacía.');
      document.getElementById(empty)?.focus();
      return;
    }
    setBusy(true);
    try {
      const saved = await api('/api/warehouse-evaluations/criteria', { method: 'PUT', body: JSON.stringify({ version: criteria.version, groups: toPayload(groups) }) });
      unsaved = null;
      setCriteria(saved);
      setGroups(toDraft(saved.groups));
      setError('Criterios guardados. Se usarán en las próximas evaluaciones.');
    } catch (error) { setError(error.message); }
    finally { setBusy(false); }
  }

  function discard() {
    unsaved = null;
    setGroups(toDraft(criteria.groups));
  }

  return <section className="audit-operation evaluation-criteria">
    <div className="audit-page-heading audit-workspace-heading">
      <div className="audit-workspace-title">
        <button className="audit-back-link" onClick={() => dirty ? setLeaving(true) : onBack()}><ArrowLeft size={15}/> Inventarios cerrados</button>
        <div className="audit-title-row"><h2>Criterios de evaluación</h2></div>
        <div className="audit-meta-chips"><span>{groups.length} {groups.length === 1 ? 'grupo' : 'grupos'} · {total} {total === 1 ? 'criterio' : 'criterios'}</span>
          <span>{criteria.updated_at ? `Actualizado por ${criteria.updated_by}, ${formatAuditDate(criteria.updated_at)}` : 'Lista inicial'}</span></div>
      </div>
      {canEdit && !isDefault && <div className="audit-toolbar-actions"><button className="secondary" disabled={busy} onClick={() => setGroups(toDraft(criteria.defaults))}><RefreshCw size={16}/> Volver a la lista inicial</button></div>}
    </div>
    <div className="evaluation-note"><Info size={16}/><span>{canEdit
      ? 'Los cambios se aplican a las evaluaciones que se inicien desde ahora. Las finalizadas conservan sus criterios y su resultado.'
      : 'Solo un administrador o supervisor puede cambiar los criterios.'}</span></div>
    <div className="criteria-editor">
      {groups.map((group, groupIndex) => <section className="criteria-group" key={group.id} aria-label={group.name || 'Grupo nuevo'}>
        <div className="criteria-group-head">
          <span className="audit-criterion-index">{groupIndex + 1}</span>
          {canEdit ? <input id={group.id} value={group.name} maxLength={120} placeholder="Nombre del grupo" aria-label={`Nombre del grupo ${groupIndex + 1}`} disabled={busy}
            onChange={event => setGroup(group.id, { name: event.target.value })}/> : <h4>{group.name}</h4>}
          {canEdit && <RowActions label={`grupo ${group.name || groupIndex + 1}`} index={groupIndex} count={groups.length} disabled={busy}
            onMove={step => setGroups(current => move(current, groupIndex, step))} onRemove={() => setGroups(current => current.filter(item => item.id !== group.id))}/>}
        </div>
        {group.items.map((item, index) => <div className="criteria-item" key={item.id}>
          <span>{groupIndex + 1}.{index + 1}</span>
          {canEdit ? <textarea id={item.id} rows={1} value={item.text} maxLength={500} placeholder="Escribe qué se evalúa" aria-label={`Criterio ${groupIndex + 1}.${index + 1}`} disabled={busy}
            onChange={event => setGroup(group.id, { items: group.items.map(row => row.id === item.id ? { ...row, text: event.target.value } : row) })}/> : <p>{item.text}</p>}
          {canEdit && <RowActions label={`criterio ${groupIndex + 1}.${index + 1}`} index={index} count={group.items.length} disabled={busy}
            onMove={step => setGroup(group.id, { items: move(group.items, index, step) })} onRemove={() => setGroup(group.id, { items: group.items.filter(row => row.id !== item.id) })}/>}
        </div>)}
        {canEdit && <button type="button" className="secondary compact-btn criteria-add" disabled={busy} onClick={() => addItem(group)}><Plus size={15}/> Agregar criterio</button>}
      </section>)}
      {canEdit && <><div><button type="button" className="secondary criteria-add" style={{ marginTop: 0 }} disabled={busy} onClick={addGroup}><Plus size={16}/> Agregar grupo</button></div>
        <div className="audit-action-footer audit-sticky-footer"><span>{dirty ? 'Tienes cambios sin guardar' : 'Sin cambios'}</span><div>
          <button type="button" className="secondary" disabled={!dirty || busy} onClick={discard}>Descartar</button>
          <button type="button" className="primary" disabled={!dirty || busy} onClick={save}><Save size={16}/> {busy ? 'Guardando…' : 'Guardar criterios'}</button></div></div></>}
    </div>
    {leaving && <ConfirmDialog title="Cambios sin guardar" message="Si sales ahora, se descartan los cambios que hiciste en los criterios." confirmLabel="Salir sin guardar" danger
      onConfirm={async () => { unsaved = null; onBack(); }} onClose={() => setLeaving(false)}/>}
  </section>;
}

function RowActions({ label, index, count, disabled, onMove, onRemove }) {
  return <div className="criteria-actions">
    <button type="button" disabled={disabled || index === 0} onClick={() => onMove(-1)} aria-label={`Subir ${label}`} title="Subir"><ArrowUp size={16}/></button>
    <button type="button" disabled={disabled || index === count - 1} onClick={() => onMove(1)} aria-label={`Bajar ${label}`} title="Bajar"><ArrowDown size={16}/></button>
    <button type="button" className="danger" disabled={disabled} onClick={onRemove} aria-label={`Quitar ${label}`} title="Quitar"><Trash2 size={16}/></button>
  </div>;
}
