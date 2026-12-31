import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertOctagon, ArrowLeft, ArrowRight, CheckCheck, CheckCircle2, ChevronDown, ClipboardList, Eye, FileText, Flag, Loader2, MapPin, Package,
  Pause, Play, RotateCcw, Save, ScanLine, Search, ShieldCheck, Truck, UserRoundCog, Warehouse,
} from 'lucide-react';
import { apiUrl } from '../api';
import InventoryScanner from '../InventoryScanner';
import { labelCode } from '../inventoryLabels';
import { LINE_STATE, dateOnly, dateTime, docLabel, duration, nd, post, put, qty, rq } from './rqModel';
import {
  Dialog, Empty, EvidenceButton, EvidenceGallery, Field, InfoGrid, LiveTimer, PriorityBadge, Progress, ReasonDialog, Section, Segmented,
  StatusBadge, Tag, useNarrow, usePolling, Waiting,
} from './RqUi';

const DRAFT_KEY = id => `isamisa:rq:picking:${id}`;

export default function RqPicking({ ctx }) {
  const { focus, setFocus } = ctx;
  if (focus.pickingId) return <PickingForm id={focus.pickingId} ctx={ctx} onBack={() => setFocus({})}/>;
  return <PickingList ctx={ctx}/>;
}

function PickingList({ ctx }) {
  const { fail, setFocus, go, meta } = ctx;
  const [scope, setScope] = useState('mios');
  const [rows, setRows] = useState(null);
  usePolling(() => rq(`/api/rq/pickings?scope=${scope}`).then(data => setRows(data.map(row => ({ ...row, _loadedAt: Date.now() })))).catch(fail), 30, [scope]);
  return <div className="rq-stack">
    <div className="rq-toolbar">
      <Segmented label="Operaciones de picking" value={scope} onChange={value => { setRows(null); setScope(value); }}
        options={[['mios', 'Mis pickings'], ['activos', 'Todos en curso'], ['finalizados', 'Finalizados']]}/>
      <button type="button" className="primary" onClick={() => go('cola')}><ClipboardList size={16}/> Ir a la cola de atención</button>
    </div>
    {!rows ? <Waiting/> : rows.length ? <div className="rq-cards">{rows.map(row => <article key={row.id} className="rq-op-card" style={{ '--c': row.status === 'PICKING_PAUSADO' ? '#CA8A04' : '#2563EB' }}>
      <header><b>{row.rq?.number}{row.op_code && <small> · {row.op_code}</small>}</b><StatusBadge status={row.status === 'FINALIZADO' ? 'PICKING_FINALIZADO' : row.status === 'OBSERVADO' ? 'OBSERVADO' : row.status}/></header>
      <p className="rq-route">{row.rq?.origin.label}<ArrowRight size={13}/><b>{row.rq?.dest.label}</b></p>
      <div className="rq-op-meta"><PriorityBadge priority={row.rq?.priority}/><span>{row.user}</span><span>{row.validated}/{row.lines} líneas</span></div>
      <LiveTimer op={row} compact/>
      {row.needs_authorization && <Tag color="#CA8A04"><ShieldCheck size={12}/> Espera autorización de atención parcial</Tag>}
      <footer><button type="button" className={row.status.startsWith('EN_') || row.status === 'PICKING_PAUSADO' ? 'primary' : 'secondary'}
        onClick={() => setFocus({ pickingId: row.id })}>{row.status === 'EN_PICKING' || row.status === 'PICKING_PAUSADO' ? <><Play size={15}/> {row.user_id === meta.user.id ? 'Continuar' : 'Abrir'}</> : <><Eye size={15}/> Ver</>}</button></footer>
    </article>)}</div> : <Empty icon={ScanLine} title={scope === 'mios' ? 'No tienes pickings en curso' : 'Sin operaciones'}/>}
  </div>;
}

function PickingForm({ id, ctx, onBack }) {
  const { fail, notify, bump, meta, go, openDetail } = ctx;
  const [data, setData] = useState(null);
  const [drafts, setDrafts] = useState(() => new Map());
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState('TODOS');
  const [search, setSearch] = useState('');
  const [dialog, setDialog] = useState(null);
  const [scanner, setScanner] = useState(false);
  const [highlight, setHighlight] = useState(null);
  const [showDoc, setShowDoc] = useState(true);
  const narrow = useNarrow();
  const timer = useRef(null);

  const load = useCallback(async () => {
    try {
      const result = await rq(`/api/rq/pickings/${id}`);
      setData({ ...result, _loadedAt: Date.now() });
      const active = ['EN_PICKING', 'PICKING_PAUSADO'].includes(result.status);
      const stored = active ? JSON.parse(localStorage.getItem(DRAFT_KEY(id)) || 'null') : null;
      if (stored && Object.keys(stored).length) {
        setDrafts(new Map(Object.entries(stored).map(([key, value]) => [Number(key), value])));
        setDirty(true);
      } else {
        setDrafts(new Map());
        setDirty(false);
        if (!active) localStorage.removeItem(DRAFT_KEY(id));
      }
    } catch (error) { fail(error); }
  }, [id, fail]);
  useEffect(() => { load(); }, [load]);

  const editable = data && ['EN_PICKING'].includes(data.status) && (data.user_id === meta.user.id || meta.user.supervisor);
  const lines = useMemo(() => (data?.lines || []).map(line => {
    const draft = drafts.get(line.id);
    const prepared = draft ? (draft.prepared_qty === '' || draft.prepared_qty === null ? null : Number(draft.prepared_qty)) : line.prepared_qty;
    const state = prepared === null || prepared === undefined || Number.isNaN(prepared) ? 'SIN_VALIDAR'
      : prepared >= line.authorized_qty - 1e-9 ? 'CONFORME' : prepared <= 0 ? 'FALTANTE' : 'PARCIAL';
    return { ...line, prepared, raw: draft ? draft.prepared_qty : (line.prepared_qty ?? ''), state, reason_code: draft?.reason_code ?? line.reason_code, observation: draft?.observation ?? line.observation,
      pending: prepared === null || prepared === undefined ? null : Math.round((line.authorized_qty - prepared) * 1000) / 1000, changed: Boolean(draft) };
  }), [data, drafts]);

  function change(line, patch) {
    setDrafts(current => {
      const previous = current.get(line.id) || { prepared_qty: line.prepared_qty ?? '', conform: false, reason_code: line.reason_code || '', observation: line.observation || '' };
      const next = new Map(current).set(line.id, { ...previous, ...patch });
      localStorage.setItem(DRAFT_KEY(id), JSON.stringify(Object.fromEntries(next)));
      return next;
    });
    setDirty(true);
  }
  const payload = () => ({ lines: [...drafts.entries()].map(([lineId, draft]) => ({
    id: lineId, conform: Boolean(draft.conform), prepared_qty: draft.prepared_qty === '' || draft.prepared_qty === null ? null : Number(draft.prepared_qty),
    reason_code: draft.reason_code || '', observation: draft.observation || '',
  })) });

  const save = useCallback(async (quiet = false) => {
    if (!dirty || !editable) return true;
    setSaving(true);
    try {
      const result = await put(`/api/rq/pickings/${id}`, payload());
      setData({ ...result, _loadedAt: Date.now() });
      setDrafts(new Map()); setDirty(false); localStorage.removeItem(DRAFT_KEY(id));
      if (!quiet) notify('Avance guardado. El tiempo continúa sin reiniciarse.');
      return true;
    } catch (error) { fail(error); return false; }
    finally { setSaving(false); }
  }, [dirty, editable, id, drafts]); // eslint-disable-line react-hooks/exhaustive-deps

  // Guardado automático tras unos segundos sin cambios: protege el avance ante una interrupción.
  useEffect(() => {
    if (!dirty || !editable) return undefined;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => save(true), 6000);
    return () => clearTimeout(timer.current);
  }, [drafts, dirty, editable, save]);

  const onScan = useCallback(value => {
    const text = String(value || '').trim();
    const pickingLines = data?.lines || [];
    // Etiqueta "código - descripción": primero se busca por su código, así la descripción no confunde la línea.
    const labeled = text.includes(' - ') ? labelCode(text, candidate => pickingLines.some(line => line.code === candidate)) : null;
    const match = pickingLines.find(line => line.code === (labeled || text)) || pickingLines.find(line => text.includes(line.code));
    if (!match) return `El código ${text} no corresponde a ninguna línea de este picking.`;
    setScanner(false);
    setFilter('TODOS'); setSearch('');
    setHighlight(match.id);
    requestAnimationFrame(() => document.getElementById(`rq-line-${match.id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
    return '';
  }, [data]);

  if (!data) return <Waiting text="Abriendo el picking…"/>;
  const header = data.rq;
  const finished = ['FINALIZADO', 'OBSERVADO'].includes(data.status);
  const counts = { TODOS: lines.length };
  Object.keys(LINE_STATE).forEach(key => { counts[key] = lines.filter(line => line.state === key).length; });
  const term = search.trim().toLowerCase();
  const visible = lines.filter(line => (filter === 'TODOS' || line.state === filter) && (!term ||
    [line.code, line.description, line.family, line.primary_location].some(value => String(value || '').toLowerCase().includes(term))));
  const validated = lines.filter(line => line.state !== 'SIN_VALIDAR').length;
  const authorized = lines.reduce((total, line) => total + line.authorized_qty, 0);
  const prepared = lines.reduce((total, line) => total + (line.prepared || 0), 0);
  const missingReason = lines.filter(line => line.state !== 'SIN_VALIDAR' && line.state !== 'CONFORME' && !line.reason_code);

  async function action(path, body, message) {
    try {
      if (dirty) await save(true);
      await post(path, body);
      if (message) notify(message);
      bump(); await load();
    } catch (error) { fail(error); }
  }
  async function finish() {
    try {
      const result = await post(`/api/rq/pickings/${id}/finish`, payload());
      localStorage.removeItem(DRAFT_KEY(id));
      setDrafts(new Map()); setDirty(false);
      setData({ ...result, _loadedAt: Date.now() });
      bump();
      notify(result.status === 'OBSERVADO' ? 'Picking cerrado sin mercancía preparada: el RQ queda OBSERVADO y no se crea packing vacío.'
        : result.needs_authorization ? 'Picking finalizado con atención parcial. Se generaron pendientes; el packing espera la autorización de un supervisor.'
        : 'Picking finalizado. Las cantidades preparadas pasaron a la bandeja de packing.');
      setDialog(null);
    } catch (error) { fail(error); setDialog(null); }
  }

  return <div className="rq-stack rq-workspace" data-stage="picking">
    <div className="rq-work-head">
      <div>
        <button type="button" className="audit-back-link" onClick={async () => { if (dirty) await save(true); onBack(); }}><ArrowLeft size={15}/> Pickings</button>
        <div className="rq-title-row"><h3>{header.number}{data.op_code && <small> · regularización {data.op_code}</small>}</h3>
          <StatusBadge status={data.status === 'FINALIZADO' ? 'PICKING_FINALIZADO' : data.status}/><PriorityBadge priority={header.priority}/></div>
        <p className="rq-route">{docLabel(header)} · {header.origin.label}<ArrowRight size={13}/><b>{header.dest.label}</b></p>
      </div>
      <LiveTimer op={data}/>
    </div>
    <div className="rq-progress-row">
      <Progress value={lines.length ? validated / lines.length * 100 : 0} label={`Líneas validadas ${validated}/${lines.length}`}/>
      <Progress value={authorized ? prepared / authorized * 100 : 0} label="Atención física" color="#0D9488"/>
      <span className="rq-meta-chip"><UserRoundCog size={14}/> Gestor: <b>{data.user}</b></span>
      <span className="rq-meta-chip">Inicio {dateTime(data.started_at, true)}</span>
      {data.finished_at && <span className="rq-meta-chip">Fin {dateTime(data.finished_at, true)}</span>}
      {saving ? <span className="rq-meta-chip"><Loader2 size={13} className="spin"/> Guardando…</span> : dirty ? <span className="rq-meta-chip warn">Cambios sin guardar (se guardan solos)</span> : null}
    </div>
    <div className="rq-action-bar" role="toolbar" aria-label="Acciones de picking">
      <button type="button" className="secondary" onClick={() => setDialog({ kind: 'doc' })}><FileText size={16}/> VER GR / NT</button>
      {editable && <>
        <button type="button" className="secondary" onClick={() => setScanner(true)}><ScanLine size={16}/> ESCANEAR PRODUCTO</button>
        <button type="button" className="secondary" onClick={() => save()} disabled={!dirty || saving}><Save size={16}/> GUARDAR AVANCE</button>
        <button type="button" className="secondary" onClick={() => setDialog({ kind: 'pause' })}><Pause size={16}/> PAUSAR</button>
        <EvidenceButton rqId={header.id} stage="PICKING" operationId={data.id} label="TOMAR FOTOGRAFÍA" setError={fail} onDone={() => { notify('Evidencia registrada.'); load(); }}/>
        <button type="button" className="secondary" onClick={() => setDialog({ kind: 'incident' })}><AlertOctagon size={16}/> REPORTAR INCIDENCIA</button>
        <button type="button" className="primary rq-finish" onClick={() => setDialog({ kind: 'finish' })}><CheckCheck size={16}/> FINALIZAR PICKING</button>
      </>}
      {data.status === 'PICKING_PAUSADO' && (data.user_id === meta.user.id || meta.user.supervisor) &&
        <button type="button" className="primary" onClick={() => action(`/api/rq/pickings/${id}/resume`, {}, 'Picking reanudado.')}><Play size={16}/> REANUDAR</button>}
      {['EN_PICKING', 'PICKING_PAUSADO'].includes(data.status) && meta.user.can.reassign &&
        <button type="button" className="secondary" onClick={() => setDialog({ kind: 'assign' })}><UserRoundCog size={16}/> Reasignar</button>}
      {finished && data.needs_authorization && meta.user.can.authorize_partial &&
        <button type="button" className="primary" onClick={() => setDialog({ kind: 'authorize' })}><ShieldCheck size={16}/> Autorizar atención parcial</button>}
      {finished && data.status === 'FINALIZADO' && !data.needs_authorization &&
        <button type="button" className="primary" onClick={() => go('packing', { startPicking: id })}><Package size={16}/> Ir a packing</button>}
      {finished && meta.user.can.reopen && <button type="button" className="secondary" onClick={() => setDialog({ kind: 'reopen' })}><RotateCcw size={16}/> Reabrir</button>}
      <button type="button" className="secondary" onClick={() => openDetail(header.id)}><Eye size={16}/> Ficha</button>
    </div>
    {data.status === 'PICKING_PAUSADO' && <div className="rq-banner warning"><Pause size={18}/><span><b>Picking en pausa:</b> {data.pause_reason} desde {dateTime(data.pause_started_at)}. El tiempo en pausa no cuenta como tiempo efectivo.</span></div>}
    {data.needs_authorization && <div className="rq-banner warning"><ShieldCheck size={18}/><span>Atención parcial registrada. La mercancía preparada continúa a packing cuando un supervisor autorice el despacho parcial.</span></div>}
    {data.status === 'OBSERVADO' && <div className="rq-banner danger"><AlertOctagon size={18}/><span>No se preparó mercancía: el RQ quedó OBSERVADO y los saldos pasaron a Pendientes.</span></div>}

    <Section title="Datos documentarios" icon={FileText} actions={<button type="button" className="secondary compact-btn" onClick={() => setShowDoc(value => !value)} aria-expanded={showDoc}><ChevronDown size={14} className={showDoc ? 'rq-rot' : ''}/>{showDoc ? 'Ocultar' : 'Mostrar'}</button>}>
      {showDoc && <DocumentHeader rq={header} op={data}/>}
    </Section>
    <PlacesPanel rq={header}/>

    <Section title="Tabla de preparación" icon={ClipboardList} subtitle={`Stock: ${data.stock_base_name || 'base actual'} (${data.stock_base_at ? dateTime(data.stock_base_at) : 'sin base de stock'})`}>
      <div className="rq-toolbar">
        <div className="product-search"><Search size={16}/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Buscar código, descripción, línea o ubicación"/></div>
        <Segmented label="Filtrar líneas" value={filter} onChange={setFilter}
          options={[['TODOS', 'Todas', counts.TODOS], ...Object.entries(LINE_STATE).map(([key, value]) => [key, value.label, counts[key]])]}/>
      </div>
      {narrow ? <div className="rq-line-cards">{visible.map(line => <LineCard key={line.id} line={line} editable={editable} change={change} highlight={highlight === line.id}
        meta={meta} header={header} pickingId={data.id} fail={fail} onEvidence={load}/>)}</div>
        : <div className="table-wrap rq-table rq-sticky rq-picking-table"><table>
          <thead><tr><th>Ítem</th><th>Categoría / línea</th><th>Código / producto</th><th>UM</th><th>Ubicación</th><th>Stock sist. / disp.</th><th>Lote / venc.</th>
            <th>Solicitado</th><th>Preparado</th><th>Saldo</th><th>Conforme</th><th>Motivo diferencia</th><th>Observación</th><th>Evid.</th><th>Estado</th></tr></thead>
          <tbody>{visible.map(line => <LineRow key={line.id} line={line} editable={editable} change={change} highlight={highlight === line.id}
            meta={meta} header={header} pickingId={data.id} fail={fail} onEvidence={load}/>)}
          {!visible.length && <tr><td colSpan={15}><Empty icon={Search} title="Sin líneas para mostrar"/></td></tr>}</tbody>
        </table></div>}
    </Section>
    <div className="rq-columns">
      <Section title={`Incidencias (${data.incidents.length})`} icon={AlertOctagon}>
        {data.incidents.length ? <ul className="rq-list">{data.incidents.map(inc => <li key={inc.id}><div className="rq-list-main static">
          <b>{inc.code} · {inc.label}</b><span>{inc.item ? `Ítem ${inc.item} · ` : ''}{inc.detail || 'Sin detalle'}</span><small>{inc.user} · {dateTime(inc.created_at)}</small></div></li>)}</ul>
          : <Empty icon={CheckCircle2} title="Sin incidencias"/>}
      </Section>
      <Section title={`Evidencias (${data.evidences.length})`} icon={Eye}><EvidenceGallery evidences={data.evidences}/></Section>
    </div>

    {scanner && <InventoryScanner onScan={onScan} onClose={() => setScanner(false)} title="Escanear producto" subtitle=""/>}
    {dialog?.kind === 'doc' && <DocumentDialog rq={header} onClose={() => setDialog(null)} fail={fail} onUploaded={load}/>}
    {dialog?.kind === 'pause' && <ReasonDialog title="Pausar picking" label="Motivo de pausa"
      options={meta.pause_reasons} confirmLabel="Pausar" onClose={() => setDialog(null)}
      onConfirm={async ({ reason, detail }) => { if (dirty) await save(true); await post(`/api/rq/pickings/${id}/pause`, { reason, detail }); notify('Picking en pausa.'); bump(); await load(); }}/>}
    {dialog?.kind === 'incident' && <IncidentDialog meta={meta} lines={lines} rqId={header.id} operationId={data.id} onClose={() => setDialog(null)} fail={fail}
      onDone={() => { notify('Incidencia registrada.'); load(); }}/>}
    {dialog?.kind === 'authorize' && <ReasonDialog title="Autorizar atención parcial" subtitle="Lo preparado pasa a packing; los saldos quedan pendientes."
      label="Justificación" confirmLabel="Autorizar" onClose={() => setDialog(null)}
      onConfirm={async ({ reason }) => { await post(`/api/rq/pickings/${id}/authorize-partial`, { reason }); notify('Atención parcial autorizada.'); bump(); await load(); }}/>}
    {dialog?.kind === 'reopen' && <ReasonDialog title="Reabrir picking" subtitle="Solo si no se inició el packing." label="Motivo"
      confirmLabel="Reabrir" tone="danger" onClose={() => setDialog(null)}
      onConfirm={async ({ reason }) => { await post(`/api/rq/pickings/${id}/reopen`, { reason }); notify('Picking reabierto y registrado en la bitácora.'); bump(); await load(); }}/>}
    {dialog?.kind === 'assign' && <AssignDialog meta={meta} current={data.user_id} onClose={() => setDialog(null)}
      onConfirm={async ({ userId, reason }) => { await post(`/api/rq/pickings/${id}/assign`, { user_id: userId, reason }); notify('Gestor reasignado.'); await load(); }}/>}
    {dialog?.kind === 'finish' && <Dialog title="Finalizar picking" subtitle="Solo lo preparado pasa a packing." onClose={() => setDialog(null)} size="md"
      footer={<><button type="button" className="secondary" onClick={() => setDialog(null)}>Seguir preparando</button>
        <button type="button" className="primary" disabled={counts.SIN_VALIDAR > 0 || missingReason.length > 0} onClick={finish}><CheckCheck size={16}/> Confirmar cierre</button></>}>
      <div className="rq-kpis compact">
        {Object.entries(LINE_STATE).map(([key, value]) => <div key={key} className="rq-kpi" style={{ '--c': value.color }}><span className="rq-kpi-label">{value.label}</span><strong>{counts[key]}</strong></div>)}
      </div>
      {counts.SIN_VALIDAR > 0 && <p className="rq-error">Valida las {counts.SIN_VALIDAR} línea(s) sin validar (cantidad o check de conformidad).</p>}
      {missingReason.length > 0 && <p className="rq-error">Falta el motivo de diferencia en el ítem {missingReason.map(line => line.item).join(', ')}.</p>}
      {prepared <= 0 && counts.SIN_VALIDAR === 0 && <p className="rq-banner danger">No hay mercancía preparada: el RQ pasará a OBSERVADO sin crear packing.</p>}
      {lines.some(line => line.pending > 0) && <><h4>Pendientes que se generarán</h4><table className="rq-mini-table"><thead><tr><th>Ítem</th><th>Código</th><th>Saldo</th><th>Motivo</th></tr></thead>
        <tbody>{lines.filter(line => line.pending > 0).map(line => <tr key={line.id}><td>{line.item}</td><td>{line.code}</td><td>{qty(line.pending)} {line.unit}</td><td>{line.reason_code || '—'}</td></tr>)}</tbody></table>
        {meta.settings.partial_requires_authorization && !meta.user.can.authorize_partial && <p className="rq-note"><ShieldCheck size={14}/> La atención parcial requerirá la autorización de un supervisor antes del packing.</p>}</>}
    </Dialog>}
  </div>;
}

function QtyInput({ line, editable, change }) {
  return <input type="number" className="rq-qty" min="0" max={line.authorized_qty} step={line.decimals ? 'any' : 1} inputMode={line.decimals ? 'decimal' : 'numeric'}
    value={line.raw ?? ''} disabled={!editable} aria-label={`Cantidad preparada del ítem ${line.item}`}
    onChange={event => change(line, { prepared_qty: event.target.value, conform: false })}
    onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); const rows = [...document.querySelectorAll('.rq-qty:not(:disabled)')]; rows[rows.indexOf(event.target) + 1]?.focus(); } }}/>;
}
function ReasonSelect({ line, editable, change, meta }) {
  const required = line.state === 'PARCIAL' || line.state === 'FALTANTE';
  return <select value={line.reason_code || ''} disabled={!editable || !required} className={required && !line.reason_code ? 'rq-required' : ''}
    aria-label={`Motivo de diferencia del ítem ${line.item}`} onChange={event => change(line, { reason_code: event.target.value })}>
    <option value="">{required ? 'Seleccionar motivo *' : '—'}</option>
    {Object.entries(meta.incident_codes).filter(([code]) => code !== 'INC-011').map(([code, label]) => <option key={code} value={code}>{code} · {label}</option>)}
  </select>;
}
function StateTag({ state }) {
  const value = LINE_STATE[state];
  return <Tag color={value.color}>{value.label}</Tag>;
}
function Locations({ line }) {
  if (!line.primary_location) return <Tag color="#DC2626" title="Sin ubicación registrada en la base de stock"><MapPin size={11}/> Sin ubicación</Tag>;
  return <span className="rq-loc"><b><MapPin size={12}/>{line.primary_location}</b>{line.secondary_locations.length > 0 && <small>Alt.: {line.secondary_locations.join(', ')}</small>}</span>;
}

function LineRow({ line, editable, change, highlight, meta, header, pickingId, fail, onEvidence }) {
  const lots = [...new Set(line.locations.map(loc => loc.lot).filter(Boolean))];
  return <tr id={`rq-line-${line.id}`} className={`rq-state-${line.state.toLowerCase()}${highlight ? ' rq-highlight' : ''}`}>
    <td data-label="Ítem"><b>{line.item}</b><small>{line.line_ref !== String(line.item) ? line.line_ref : ''}</small></td>
    <td data-label="Categoría / línea">{nd(line.product_line)}<small>{nd(line.family)}</small></td>
    <td data-label="Código / producto"><b>{line.code}</b><small>{line.description}</small>{line.master_mismatch && <small className="rq-warn-text">{line.master_mismatch}</small>}
      {line.pending_code && <small>Pendiente {line.pending_code}</small>}</td>
    <td data-label="UM">{line.unit}</td>
    <td data-label="Ubicación"><Locations line={line}/></td>
    <td data-label="Stock" className="rq-num">{line.stock_system === null ? <span className="nd">N/D</span> : <>{qty(line.stock_system)}<small className={line.stock_available < line.authorized_qty ? 'rq-warn-text' : ''}>Disp. {qty(line.stock_available)}</small></>}</td>
    <td data-label="Lote / venc.">{lots.length ? lots.join(', ') : <span className="nd">N/D</span>}<small>Venc. N/D</small></td>
    <td data-label="Solicitado" className="rq-num"><b>{qty(line.authorized_qty)}</b>{line.authorized_qty !== line.requested_qty && <small>de {qty(line.requested_qty)}</small>}</td>
    <td data-label="Preparado"><QtyInput line={line} editable={editable} change={change}/></td>
    <td data-label="Saldo" className={`rq-num ${line.pending > 0 ? 'rq-warn-text' : ''}`}>{line.pending === null ? '—' : qty(line.pending)}</td>
    <td data-label="Conforme"><input type="checkbox" className="rq-check" checked={line.state === 'CONFORME'} disabled={!editable} aria-label={`Conformidad total del ítem ${line.item}`}
      onChange={event => change(line, event.target.checked ? { prepared_qty: line.authorized_qty, conform: true, reason_code: '' } : { prepared_qty: '', conform: false })}/></td>
    <td data-label="Motivo"><ReasonSelect line={line} editable={editable} change={change} meta={meta}/></td>
    <td data-label="Observación"><input value={line.observation || ''} disabled={!editable} onChange={event => change(line, { observation: event.target.value })} placeholder="Observación"/></td>
    <td data-label="Evidencia"><EvidenceButton compact rqId={header.id} stage="PICKING" operationId={pickingId} lineId={line.rq_line_id} setError={fail} onDone={onEvidence} disabled={!editable}/></td>
    <td data-label="Estado"><StateTag state={line.state}/></td>
  </tr>;
}

function LineCard({ line, editable, change, highlight, meta, header, pickingId, fail, onEvidence }) {
  return <article id={`rq-line-${line.id}`} className={`rq-line-card rq-state-${line.state.toLowerCase()}${highlight ? ' rq-highlight' : ''}`}>
    <header><span>Ítem {line.item}</span><StateTag state={line.state}/></header>
    <b>{line.code} · {line.description}</b>
    <div className="rq-line-card-meta"><Locations line={line}/><span>Stock {line.stock_system === null ? 'N/D' : `${qty(line.stock_system)} (disp. ${qty(line.stock_available)})`}</span></div>
    <div className="rq-line-card-qty">
      <span>Solicitado<b>{qty(line.authorized_qty)} {line.unit}</b></span>
      <label>Preparado<QtyInput line={line} editable={editable} change={change}/></label>
      <span>Saldo<b>{line.pending === null ? '—' : qty(line.pending)}</b></span>
    </div>
    <label className="rq-check-row"><input type="checkbox" className="rq-check" checked={line.state === 'CONFORME'} disabled={!editable}
      onChange={event => change(line, event.target.checked ? { prepared_qty: line.authorized_qty, conform: true, reason_code: '' } : { prepared_qty: '', conform: false })}/> Conforme (cantidad completa)</label>
    {(line.state === 'PARCIAL' || line.state === 'FALTANTE') && <ReasonSelect line={line} editable={editable} change={change} meta={meta}/>}
    <div className="rq-line-card-foot"><input value={line.observation || ''} disabled={!editable} onChange={event => change(line, { observation: event.target.value })} placeholder="Observación"/>
      <EvidenceButton compact rqId={header.id} stage="PICKING" operationId={pickingId} lineId={line.rq_line_id} setError={fail} onDone={onEvidence} disabled={!editable}/></div>
  </article>;
}

export function DocumentHeader({ rq: header, op }) {
  const t = header.transport || {};
  const s = header.sender || {};
  const r = header.recipient || {};
  const c = header.cargo || {};
  return <div className="rq-doc-groups">
    <div><h4>Identificación</h4><InfoGrid items={[['RQ', header.number, true], ['Tipo', header.doc_type], ['Serie y correlativo GR', header.gr_number], ['Número de NT', header.nt_number], ['RUC emisor', header.issuer_ruc]]}/></div>
    <div><h4>Fechas</h4><InfoGrid items={[['Emisión', header.issue_date && dateOnly(header.issue_date)], ['Inicio de traslado', header.transfer_start_date && dateOnly(header.transfer_start_date)], ['Registro', dateTime(header.created_at)]]}/></div>
    <div><h4>Remitente</h4><InfoGrid items={[['Razón social', s.name], ['RUC', s.ruc], ['Dirección', s.address]]}/></div>
    <div><h4>Destinatario</h4><InfoGrid items={[['Razón social', r.name], ['RUC', r.ruc], ['Dirección', r.address]]}/></div>
    <div><h4>Traslado</h4><InfoGrid items={[['Motivo', header.transfer_reason], ['Punto de partida', header.origin.address], ['Punto de llegada', header.dest.address]]}/></div>
    <div><h4>Transporte</h4><InfoGrid items={[['Modalidad', t.modality], ['Transportista', t.carrier && `${t.carrier}${t.carrier_ruc ? ` (${t.carrier_ruc})` : ''}`], ['Conductor', t.driver && `${t.driver}${t.license ? ` · Lic. ${t.license}` : ''}`], ['Placa', t.plate]]}/></div>
    <div><h4>Documentos</h4><InfoGrid items={[['Relacionados', header.related_documents], ['Archivos', header.documents?.filter(doc => doc.has_file).length || null]]}/></div>
    <div><h4>Solicitante</h4><InfoGrid items={[['Usuario', header.requester_user], ['Área', header.requester_area], ['Centro de costos', header.cost_center]]}/></div>
    <div><h4>Carga</h4><InfoGrid items={[['Peso documentario', c.weight && `${c.weight} kg`], ['Mercancía', c.description]]}/></div>
    <div><h4>Planificación</h4><InfoGrid items={[['Prioridad', header.priority], ['Fecha requerida', header.required_date && dateOnly(header.required_date)], ['Observaciones', header.observations]]}/></div>
    {op && <div><h4>Control operativo</h4><InfoGrid items={[['Gestor', op.user, true], ['Inicio', dateTime(op.started_at, true)], ['Fin', op.finished_at && dateTime(op.finished_at, true)], ['Tiempo efectivo', duration(op.effective_seconds)]]}/></div>}
  </div>;
}

export function PlacesPanel({ rq: header }) {
  const place = (value, title, Icon, strong) => <div className={`rq-place${strong ? ' destination' : ''}`}>
    <h4><Icon size={16}/>{title}</h4>
    <strong>{[value.warehouse_code, value.warehouse_name || 'N/D'].filter(Boolean).join(' · ')}</strong>
    {value.subwarehouse_name && <span>Subalmacén {[value.subwarehouse_code, value.subwarehouse_name].filter(Boolean).join(' · ')}</span>}
    <InfoGrid items={[['Sede', value.sede], ['Dirección', value.address], ['Departamento / provincia / distrito', [value.department, value.province, value.district].filter(Boolean).join(' / ')],
      ['Responsable', value.responsible], ['Teléfono', value.phone], ['Área', value.area], ['Centro de costos', value.cost_center]]}/>
    {value.master_name && value.master_name !== value.warehouse_name && <small className="rq-warn-text">Nombre actual en el maestro: {value.master_name} (se conserva la copia documentaria).</small>}
  </div>;
  return <div className="rq-places">{place(header.origin, 'Origen', Warehouse)}<ArrowRight className="rq-places-arrow" size={22} aria-hidden="true"/>{place(header.dest, 'Destino', Truck, true)}</div>;
}

export function DocumentDialog({ rq: header, onClose, fail, onUploaded }) {
  const files = (header.documents || []).filter(doc => doc.has_file);
  const [selected, setSelected] = useState(files[0]?.id || null);
  const current = files.find(doc => doc.id === selected);
  async function upload(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const form = new FormData();
    form.append('kind', header.doc_type); form.append('reference', header.gr_number || header.nt_number); form.append('file', file);
    try { await post(`/api/rq/${header.id}/documents`, form); onUploaded?.(); onClose(); } catch (error) { fail(error); }
  }
  return <Dialog title={`Documento original · ${docLabel(header)}`} onClose={onClose} size="lg">
    {files.length > 0 ? <>
      <div className="rq-doc-tabs">{files.map(doc => <button key={doc.id} type="button" className={doc.id === selected ? 'selected' : ''} onClick={() => setSelected(doc.id)}>{doc.kind} · {doc.filename}</button>)}</div>
      {current && <iframe className="rq-doc-frame" title={current.filename} src={apiUrl(current.url)}/>}
    </> : <Empty icon={FileText} title="Sin archivo original adjunto">
      <label className="secondary rq-file-button"><FileText size={15}/> Adjuntar archivo<input type="file" accept="application/pdf,image/*" onChange={upload}/></label></Empty>}
    {(header.documents || []).filter(doc => doc.raw_value || doc.reference).map(doc => <p key={doc.id} className="rq-note">{doc.kind}: {doc.reference || doc.raw_value}</p>)}
    <DocumentHeader rq={header}/>
  </Dialog>;
}

function IncidentDialog({ meta, lines, rqId, operationId, onClose, onDone, fail, stage = 'PICKING' }) {
  const [form, setForm] = useState({ code: 'INC-001', rq_line_id: '', detail: '' });
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const incident = await post('/api/rq/incidents', { rq_id: rqId, rq_line_id: form.rq_line_id ? Number(form.rq_line_id) : null, stage, operation_id: operationId, code: form.code, detail: form.detail });
      if (file) {
        const { uploadEvidence } = await import('./rqModel');
        await uploadEvidence({ rqId, stage: 'INCIDENCIA', operationId, lineId: form.rq_line_id || null, incidentId: incident.id, file, description: form.code });
      }
      onDone(); onClose();
    } catch (error) { fail(error); setBusy(false); }
  }
  return <Dialog title="Reportar incidencia" onClose={onClose} busy={busy} size="sm">
    <form className="rq-form-stack" onSubmit={submit}>
      <Field label="Tipo de incidencia" required><select value={form.code} onChange={event => setForm({ ...form, code: event.target.value })}>
        {Object.entries(meta.incident_codes).map(([code, label]) => <option key={code} value={code}>{code} · {label}</option>)}</select></Field>
      <Field label="Línea / producto"><select value={form.rq_line_id} onChange={event => setForm({ ...form, rq_line_id: event.target.value })}>
        <option value="">Toda la operación</option>{lines.map(line => <option key={line.id} value={line.rq_line_id}>Ítem {line.item} · {line.code} · {line.description}</option>)}</select></Field>
      <Field label="Observación" required={form.code === 'INC-010'}><textarea rows={3} value={form.detail} required={form.code === 'INC-010'} onChange={event => setForm({ ...form, detail: event.target.value })}/></Field>
      <Field label="Evidencia (opcional)"><input type="file" accept="image/*,application/pdf" capture="environment" onChange={event => setFile(event.target.files?.[0] || null)}/></Field>
      <div className="rq-dialog-foot inline"><button type="button" className="secondary" onClick={onClose}>Cancelar</button>
        <button type="submit" className="primary" disabled={busy}>{busy ? <Loader2 size={16} className="spin"/> : <Flag size={16}/>} Registrar incidencia</button></div>
    </form>
  </Dialog>;
}

function AssignDialog({ meta, current, onClose, onConfirm }) {
  const [userId, setUserId] = useState(meta.users.find(user => user.id !== current)?.id || '');
  return <ReasonDialog title="Reasignar gestor" label="Motivo" confirmLabel="Reasignar"
    onClose={onClose} onConfirm={({ reason }) => onConfirm({ userId: Number(userId), reason })}
    extra={<Field label="Nuevo gestor" required><select value={userId} onChange={event => setUserId(event.target.value)}>
      {meta.users.map(user => <option key={user.id} value={user.id} disabled={user.id === current}>{user.name}</option>)}</select></Field>}/>;
}

export { IncidentDialog };
