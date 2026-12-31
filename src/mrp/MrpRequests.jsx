import React, { useEffect, useMemo, useState } from 'react';
import { Ban, Check, CheckCheck, PackageCheck, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { api } from '../api';
import { Dialog, Field, InfoGrid, PriorityBadge, ReasonDialog, Segmented, StatusBadge } from '../rq/RqUi';
import { ActionDialog, Badge, DataTable, Facts, ImportDialog, Loaded, Notice, Progress, useLoad } from './MrpUi';
import { COVERAGE, LOGS, PURCHASE, STATUS, date, dateTime, money, num, pct, plain } from './mrpModel';

const PRIORITIES = [['CRITICA', 'Crítica'], ['ALTA', 'Alta'], ['NORMAL', 'Normal'], ['BAJA', 'Baja']];
const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body) });
const label = (map, key) => map[key]?.label || key || '';

// % de lo aprobado que ya salió; vacío mientras no se aprueba.
const progress = row => { const goal = row.lines.reduce((sum, line) => sum + (line.approved || 0), 0); return goal ? 100 * row.lines.reduce((sum, line) => sum + line.attended, 0) / goal : null; };

const HEAD = [
  { key: 'number', label: 'N° RQ', render: row => <><b>{row.number}</b>{row.origin === 'RQ' && <small>Desde módulo RQ</small>}</> },
  { key: 'issue_date', label: 'Fecha de emisión', format: date },
  { key: 'due_date', label: 'Fecha requerida', render: row => <span className={row.late ? 'rq-late' : ''}>{date(row.due_date)}{row.late && <small>Fuera de tiempo</small>}</span> },
  { key: 'site', more: true, label: 'Sede' }, { key: 'dest', label: 'Almacén destino' }, { key: 'dest_sub', more: true, label: 'Subalmacén' },
  { key: 'requester', more: true, label: 'Solicitante' }, { key: 'cost_center', more: true, label: 'Centro de costo' },
];
const TAIL = [
  { key: 'priority', label: 'Prioridad', value: row => PRIORITIES.find(([key]) => key === row.priority)?.[1], render: row => <PriorityBadge priority={row.priority}/> },
  { key: 'status', label: 'Estado', value: row => label(STATUS, row.status), render: row => <Badge meta={STATUS[row.status]}/> },
];
const BY_RQ = [...HEAD, { key: 'products', label: 'Productos', num: true, value: row => row.lines.length, sum: true }, { key: 'progress', label: 'Atendido', num: true, value: progress, render: row => <Progress value={progress(row)}/> }, { key: 'value', label: 'Valorizado', num: true, format: money, sum: true },
  { key: 'pending_value', label: 'Pendiente', num: true, format: money, sum: true }, ...TAIL, { key: 'observations', more: true, label: 'Observaciones', wide: true }];
const LINE = [
  { key: 'code', label: 'Código SKU' }, { key: 'line', more: true, label: 'Línea' }, { key: 'family', more: true, label: 'Familia' }, { key: 'description', label: 'Descripción', wide: true }, { key: 'unit', label: 'U.M.' },
  { key: 'requested', label: 'Solicitada', num: true, sum: true }, { key: 'approved', label: 'Aprobada', num: true, sum: true }, { key: 'reserved', label: 'Reservada', num: true, sum: true },
  { key: 'attended', label: 'Atendida', num: true, sum: true }, { key: 'pending', label: 'Pendiente', num: true, sum: true }, { key: 'available', label: 'Stock disponible', num: true },
  { key: 'uncovered', label: 'Sin cobertura', num: true, sum: true, render: row => <span className={row.uncovered > 0 ? 'rq-danger-text' : ''}>{num(row.uncovered)}</span> },
  { key: 'unit_cost', more: true, label: 'Costo unitario', num: true, format: money }, { key: 'value', label: 'Valorizado', num: true, format: money, sum: true },
  { key: 'coverage', label: '% cobertura', num: true, format: pct },
];
const BY_LINE = [...HEAD, ...LINE, ...TAIL, { key: 'note', label: 'Observaciones', wide: true, value: row => row.issue || row.line_observations || row.observations }];

export default function MrpRequests({ ctx }) {
  const { meta, can } = ctx;
  const state = useLoad('/api/mrp/requests?limit=3000', ctx.version, ctx.fail);
  const [filter, setFilter] = useState(ctx.focus.search ? '' : ctx.focus.status ?? 'PENDIENTE');
  const [view, setView] = useState('rq');
  const [picked, setPicked] = useState(new Set());
  const [dialog, setDialog] = useState(ctx.focus.open || '');
  const rows = useMemo(() => (state.data?.rows || []).filter(row => (!filter || row.status === filter) && (!ctx.focus.search || row.number === ctx.focus.search)), [state.data, filter, ctx.focus.search]);
  const lines = useMemo(() => rows.flatMap(row => row.lines.map(line => ({ ...row, ...line, id: line.id, rq_id: row.id, line_observations: line.observations, observations: row.observations }))), [rows]);
  const ids = rows.filter(row => picked.has(row.id)).map(row => row.id);
  const count = key => (state.data?.rows || []).filter(row => row.status === key).length;

  return <div className="rq-stack">
    <div className="mrp-actions">
      <Segmented label="Estado" value={filter} onChange={value => { setFilter(value); setPicked(new Set()); }} options={[...Object.entries(STATUS).map(([key, item]) => [key, item.label, count(key)]), ['', 'Todos', state.data?.rows.length || 0]]}/>
      {can('REGISTRAR') && <div className="rq-actions"><button type="button" className="secondary" onClick={() => setDialog('new')}><Plus size={16}/> Registrar RQ</button>
        <button type="button" className="primary" onClick={() => setDialog('import')}><Upload size={16}/> Cargar RQ</button></div>}
    </div>
    <Loaded state={state}>{data => <>
      {ctx.focus.search && <Notice>Mostrando solo {ctx.focus.search}. <button type="button" className="rq-link" onClick={() => ctx.go('requests')}>Ver todos</button></Notice>}
      {data.total > data.rows.length && <Notice>Se muestran los {num(data.rows.length, 0)} RQ más recientes de {num(data.total, 0)}.</Notice>}
      <DataTable key={view} name="requerimientos" columns={view === 'rq' ? BY_RQ : BY_LINE} rows={view === 'rq' ? rows : lines} groups={view === 'rq' ? ['dest', 'site', 'requester', 'priority', 'status'] : ['code', 'line', 'dest', 'number', 'status']}
        onRow={row => ctx.openRequest(row.rq_id || row.id)} placeholder="Buscar por RQ, SKU, destino…"
        selection={view === 'rq' && can('APROBAR') && ['PENDIENTE', 'APROBADO', 'EN_PROCESAMIENTO', 'PARCIAL'].includes(filter) ? { value: picked, onChange: setPicked } : null}
        empty={filter === 'PENDIENTE' ? 'No hay RQ pendientes de aprobación.' : 'No hay RQ en este estado.'}
        toolbar={<Segmented label="Vista" value={view} onChange={setView} options={[['rq', 'Por RQ'], ['line', 'Por producto']]}/>}/>
      {ids.length > 0 && <div className="rq-selection-bar"><b>{ids.length} RQ seleccionados</b><div className="rq-actions">
        <button type="button" className="secondary" onClick={() => setDialog('annul')}><Ban size={15}/> Anular</button>
        {filter === 'PENDIENTE' && <button type="button" className="secondary" onClick={() => setDialog('approve')}><CheckCheck size={15}/> Aprobar</button>}</div></div>}
    </>}</Loaded>
    {dialog === 'import' && <ImportDialog title="Cargar RQ" subtitle="Una fila por producto. Los RQ ya aprobados no se modifican." url="/api/mrp/requests/import" template="/api/mrp/requests/template" blockOnErrors={false}
      onClose={() => setDialog('')} onDone={out => { ctx.notify(`${out.counts.new} RQ nuevos y ${out.counts.updated} actualizados.`); ctx.bump(); }}>{out => <>
        <Facts items={[['RQ nuevos', out.counts.new, 'good'], ['Actualizados', out.counts.updated], ['Sin cambios', out.counts.same], ['Ya aprobados', out.counts.locked], ['Rechazados', out.rejected, out.rejected ? 'bad' : '']]}/>
        {out.rejected > 0 && <Notice tone="warning">Los RQ con alguna fila errónea no se cargarán, para no registrarlos incompletos. Los demás sí.</Notice>}
        {out.warnings.map(text => <Notice key={text} tone="warning">{text}</Notice>)}
        <DataTable rows={out.results.map((row, id) => ({ ...row, id }))} columns={[{ key: 'rq', label: 'N° RQ' }, { key: 'result', label: 'Resultado' }, { key: 'detail', label: 'Detalle', wide: true }]}/></>}</ImportDialog>}
    {dialog === 'new' && <RequestForm ctx={ctx} onClose={() => setDialog('')}/>}
    {dialog === 'approve' && <ActionDialog title={`Aprobar ${ids.length} RQ`} confirmLabel="Aprobar" size="sm" onClose={() => setDialog('')} onSubmit={async () => { await ctx.run(post('/api/mrp/requests/approve', { ids }), out => `${out.approved} RQ aprobados. Ya están en la bandeja de procesamiento.`); setPicked(new Set()); }}>
      <p className="rq-note">Se aprobarán todas las cantidades solicitadas. Para aprobar una cantidad menor, abre el RQ y edítala.</p></ActionDialog>}
    {dialog === 'annul' && <ReasonDialog title={`Anular ${ids.length} RQ`} subtitle="Se liberan sus reservas. En los RQ ya atendidos en parte, solo se anula el saldo." tone="danger" confirmLabel="Anular" onClose={() => setDialog('')}
      onConfirm={async ({ reason }) => { await ctx.run(post('/api/mrp/requests/annul', { ids, reason }), 'RQ anulados y reservas liberadas.'); setPicked(new Set()); }}/>}
    <datalist id="mrp-dests">{meta.warehouses.map(item => <option key={item.id} value={item.name}/>)}</datalist>
  </div>;
}

// ---------------------------------------------------------------- registro manual
// El maestro es grande: se descarga una vez y se comparte entre formularios durante cinco minutos.
let catalog = null;
export function useProducts() {
  const [data, setData] = useState(null);
  useEffect(() => {
    let alive = true;
    if (!catalog || Date.now() - catalog.at > 300000) catalog = { at: Date.now(), promise: api('/api/products') };
    catalog.promise.then(rows => { if (alive) setData(rows); }).catch(() => { catalog = null; });
    return () => { alive = false; };
  }, []);
  return { data };
}

function RequestForm({ ctx, onClose }) {
  const products = useProducts();
  const byCode = useMemo(() => new Map((products.data || []).map(item => [item.code.toUpperCase(), item])), [products.data]);
  const [head, setHead] = useState({ number: '', issue_date: ctx.meta.today, required_date: '', site: '', dest_name: '', dest_subname: '', requester: ctx.meta.user.name, cost_center: '', priority: 'NORMAL', observations: '', source_warehouse_id: '' });
  const [lines, setLines] = useState([{ code: '', qty: '' }]);
  const set = name => event => setHead(old => ({ ...old, [name]: event.target.value }));
  const setLine = (index, patch) => setLines(old => old.map((line, at) => (at === index ? { ...line, ...patch } : line)));
  return <ActionDialog title="Registrar RQ" subtitle="Quedará pendiente de aprobación." size="xl" confirmLabel="Registrar RQ" onClose={onClose} onSubmit={() => ctx.run(post('/api/mrp/requests', {
    ...head, required_date: head.required_date || null, source_warehouse_id: Number(head.source_warehouse_id) || null, lines: lines.map(line => ({ code: line.code.trim(), qty: Number(line.qty) })) }), out => `${out.number} registrado.`)}>
    <div className="rq-grid">
      <Field label="N° RQ" hint="Vacío = numeración automática"><input value={head.number} onChange={set('number')} maxLength={40}/></Field>
      <Field label="Fecha de emisión" required><input type="date" required value={head.issue_date} onChange={set('issue_date')}/></Field>
      <Field label="Fecha requerida"><input type="date" min={head.issue_date} value={head.required_date} onChange={set('required_date')}/></Field>
      <Field label="Prioridad"><select value={head.priority} onChange={set('priority')}>{PRIORITIES.map(([key, text]) => <option key={key} value={key}>{text}</option>)}</select></Field>
      <Field label="Almacén destino" required><input required list="mrp-dests" value={head.dest_name} onChange={set('dest_name')}/></Field>
      <Field label="Subalmacén"><input value={head.dest_subname} onChange={set('dest_subname')}/></Field>
      <Field label="Sede"><input value={head.site} onChange={set('site')}/></Field>
      <Field label="Almacén que atiende"><select value={head.source_warehouse_id} onChange={set('source_warehouse_id')}><option value="">Según configuración</option>{ctx.meta.warehouses.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
      <Field label="Usuario solicitante"><input value={head.requester} onChange={set('requester')}/></Field>
      <Field label="Centro de costo"><input value={head.cost_center} onChange={set('cost_center')}/></Field>
    </div>
    <div className="table-wrap rq-table mrp-scroll"><table><thead><tr><th>Código SKU</th><th>Descripción</th><th>U.M.</th><th className="rq-num">Cantidad</th><th/></tr></thead><tbody>{lines.map((line, index) => {
      const product = byCode.get(line.code.trim().toUpperCase());
      return <tr key={index}><td><input className="mrp-input" list="mrp-products" required value={line.code} onChange={event => setLine(index, { code: event.target.value })} aria-label={`SKU ${index + 1}`} placeholder="Escribe o elige"/></td>
        <td className="mrp-wide">{product?.description || (line.code && products.data ? <span className="rq-danger-text">No está en el maestro de productos</span> : '—')}</td><td>{product?.unit || '—'}</td>
        <td className="rq-num"><input className="rq-input-sm" type="number" min="0" step="any" required value={line.qty} onChange={event => setLine(index, { qty: event.target.value })} aria-label={`Cantidad ${index + 1}`}/></td>
        <td><button type="button" className="icon-button" disabled={lines.length === 1} onClick={() => setLines(old => old.filter((_, at) => at !== index))} aria-label="Quitar producto"><Trash2 size={15}/></button></td></tr>; })}</tbody></table></div>
    <button type="button" className="secondary mrp-start" onClick={() => setLines(old => [...old, { code: '', qty: '' }])}><Plus size={15}/> Agregar producto</button>
    <Field label="Observaciones"><textarea rows={2} value={head.observations} onChange={set('observations')}/></Field>
    <ProductList products={products.data}/>
  </ActionDialog>;
}

// Sugiere solo las coincidencias de lo que se escribe, no los miles de productos.
export const ProductList = React.memo(function ProductList({ products }) {
  const [text, setText] = useState('');
  useEffect(() => {
    const listen = event => { if (event.target.getAttribute?.('list') === 'mrp-products') setText(event.target.value); };
    document.addEventListener('input', listen);
    return () => document.removeEventListener('input', listen);
  }, []);
  const found = useMemo(() => {
    const words = plain(text).split(/\s+/).filter(Boolean), out = [];
    for (const item of products || []) {
      if (out.length >= 40) break;
      const line = plain(`${item.code} ${item.description}`);
      if (words.every(word => line.includes(word))) out.push(item);
    }
    return out;
  }, [products, text]);
  return <datalist id="mrp-products">{found.map(item => <option key={item.id} value={item.code}>{item.description}</option>)}</datalist>;
});

// ---------------------------------------------------------------- ficha del RQ
export function RequestDetail({ id, ctx, onClose }) {
  const state = useLoad(`/api/mrp/requests/${id}`, ctx.version, ctx.fail);
  const [quantities, setQuantities] = useState({});
  const [dialog, setDialog] = useState('');
  const [busy, setBusy] = useState(false);
  const rq = state.data;
  const act = async (promise, message) => { setBusy(true); try { await ctx.run(promise, message); } catch (error) { ctx.fail(error); } setBusy(false); };
  const pending = rq?.status === 'PENDIENTE', open = rq && !['ATENDIDO', 'ANULADO'].includes(rq.status);
  const columns = [{ key: 'code', label: 'SKU', render: row => <button type="button" className="rq-link" onClick={() => ctx.openSku(row.code)}>{row.code}</button> }, { key: 'description', label: 'Descripción', wide: true, render: row => <>{row.description}{(row.issue || row.partial_ok) && <small className={row.issue ? 'rq-danger-text' : ''}>{row.issue || 'Acepta atención parcial'}</small>}</> },
    { key: 'unit', label: 'U.M.' }, { key: 'requested', label: 'Solicitada', num: true },
    pending && ctx.can('APROBAR') ? { key: 'edit', label: 'Aprobar', num: true, plain: true, render: row => <input className="rq-input-xs" type="number" min="0" max={row.requested} step="any" value={quantities[row.id] ?? row.requested} onChange={event => setQuantities(old => ({ ...old, [row.id]: event.target.value }))} aria-label={`Cantidad aprobada de ${row.code}`}/> } : { key: 'approved', label: 'Aprobada', num: true },
    { key: 'reserved', label: 'Reservada', num: true }, { key: 'attended', label: 'Atendida', num: true }, { key: 'pending', label: 'Pendiente', num: true }, { key: 'available', label: 'Disponible', num: true },
    { key: 'uncovered', label: 'Sin cobertura', num: true, render: row => <span className={row.uncovered > 0 ? 'rq-danger-text' : ''}>{num(row.uncovered)}</span> }, { key: 'value', label: 'Valorizado', num: true, format: money }];
  return <Dialog title={rq ? (/^rq/i.test(rq.number) ? rq.number : `RQ ${rq.number}`) : 'RQ'} subtitle={rq && `${rq.dest}${rq.dest_sub ? ` · ${rq.dest_sub}` : ''}`} onClose={onClose} size="xl" busy={busy} footer={open && <>
    {ctx.can('APROBAR') && <button type="button" className="secondary" onClick={() => setDialog('edit')}><Pencil size={15}/> Modificar datos</button>}
    {ctx.can('APROBAR') && rq.origin !== 'RQ' && <button type="button" className="secondary rq-danger-text" onClick={() => setDialog('annul')}><Ban size={15}/> {rq.status === 'PARCIAL' ? 'Anular saldo' : 'Anular'}</button>}
    {pending && ctx.can('APROBAR') && <button type="button" className="primary" disabled={busy} onClick={() => act(post('/api/mrp/requests/approve', { ids: [id], quantities: Object.fromEntries(Object.entries(quantities).map(([key, value]) => [key, Number(value)])) }), 'RQ aprobado. Ya está en la bandeja de procesamiento.')}><Check size={15}/> Aprobar RQ</button>}
    {!pending && ctx.can('PROCESAR') && <button type="button" className="primary" disabled={busy} onClick={() => act(post('/api/mrp/process', { ids: [id] }), out => describe(out.results[0]))}><PackageCheck size={15}/> Procesar</button>}
  </>}>
    <Loaded state={state}>{() => <div className="rq-stack">
      <div className="rq-actions"><Badge meta={STATUS[rq.status]}/>{rq.coverage && <Badge meta={COVERAGE[rq.coverage]}/>}<PriorityBadge priority={rq.priority}/>{rq.late && <span className="rq-late">Fuera de tiempo</span>}</div>
      <Steps rq={rq}/>
      <InfoGrid items={[['Emisión', date(rq.issue_date)], ['Fecha requerida', date(rq.due_date)], ['Almacén que atiende', rq.source || 'Sin definir'], ['Sede', rq.site], rq.origin === 'RQ' && ['Registrado en', 'Módulo RQ (se anula desde allí)'], ['Solicitante', rq.requester], ['Centro de costo', rq.cost_center], ['Valorizado', money(rq.value)],
        ['Registrado por', rq.created_by], ['Aprobado por', rq.approved_by && `${rq.approved_by} · ${dateTime(rq.approved_at)}`], ['Procesado por', rq.processed_by && `${rq.processed_by} · ${dateTime(rq.processed_at)}`], rq.partial_authorized_by && ['Atención parcial autorizada por', rq.partial_authorized_by], rq.annul_reason && ['Motivo de anulación', rq.annul_reason], ['Observaciones', rq.observations]]}/>
      <DataTable columns={columns} rows={rq.lines} search={rq.lines.length > 10}/>
      {rq.pickings.length > 0 && <><h4 className="rq-subhead">Órdenes de picking</h4><ul className="rq-op-list">{rq.pickings.map(item => <li key={item.id}><b>{item.number}</b> · {{ PENDIENTE: 'En curso', ATENDIDO: 'Atendida', ANULADO: 'Liberada' }[item.status]}{item.order && <> · <button type="button" className="rq-link" onClick={() => ctx.openRq(item.order.id)}>{item.order.number}</button> <StatusBadge status={item.order.status}/></>}
        <small>{item.lines.map(line => `${line.code}: ${num(line.qty)} ${line.unit}${line.lot ? ` (lote ${line.lot})` : ''}`).join(' · ')}</small><small>{item.created_by} · {dateTime(item.created_at)}{item.closed_by && ` → ${item.closed_by} · ${dateTime(item.closed_at)}`}</small></li>)}</ul></>}
      {rq.purchases.length > 0 && <><h4 className="rq-subhead">Compras relacionadas</h4><ul className="rq-op-list">{rq.purchases.map((item, index) => <li key={index}><b>{item.number}</b> · {item.code} · {num(item.qty)} · <Badge meta={PURCHASE[item.status]}/>{item.po_number && <small>OC {item.po_number}{item.eta && `, llega el ${date(item.eta)}`}</small>}</li>)}</ul></>}
      <h4 className="rq-subhead">Trazabilidad</h4>
      <ol className="rq-timeline">{rq.log.map((event, index) => <li key={index}><b>{LOGS[event.action] || event.action}</b>{event.code && ` · ${event.code}`}{event.new && <span className="rq-timeline-status">{label(STATUS, event.new)}</span>}
        <p>{[event.before !== null && event.after !== null && `${num(event.before)} → ${num(event.after)}`, event.reason].filter(Boolean).join(' · ')}</p><small>{event.user} · {dateTime(event.at)}</small></li>)}</ol>
    </div>}</Loaded>
    {dialog === 'annul' && <ReasonDialog title={rq.status === 'PARCIAL' ? 'Anular el saldo pendiente' : `Anular ${rq.number}`} subtitle="Se liberará el stock reservado." tone="danger" confirmLabel="Anular" onClose={() => setDialog('')} onConfirm={({ reason }) => ctx.run(post('/api/mrp/requests/annul', { ids: [id], reason }), 'Anulación registrada.')}/>}
    {dialog === 'edit' && <EditRequest rq={rq} ctx={ctx} onClose={() => setDialog('')}/>}
  </Dialog>;
}

// Recorrido del requerimiento, de su registro a la entrega.
function Steps({ rq }) {
  const live = rq.pickings.filter(item => item.status !== 'ANULADO');
  const at = rq.status === 'ATENDIDO' ? 5 : rq.status === 'PENDIENTE' ? 1 : live.some(item => item.order?.started) ? 3 : live.length ? 3 : 2;
  const list = [['Registrado', rq.created_at], ['Aprobado', rq.approved_at], ['Stock reservado', live[0]?.created_at], ['En preparación', live.some(item => item.order?.started) ? 'Módulo RQ' : null], ['Atendido', rq.attended_at]];
  return <ol className={`mrp-journey${rq.status === 'ANULADO' ? ' off' : ''}`} aria-label="Avance del requerimiento">{list.map(([text, stamp], index) => { const done = index < at; return <li key={text} className={done ? 'done' : index === at ? 'now' : ''} aria-current={index === at ? 'step' : undefined}>
    <span aria-hidden="true">{done ? <Check size={13}/> : index + 1}</span><b>{text}</b><small>{stamp ? (stamp.includes('T') ? dateTime(stamp) : stamp) : index === at && rq.status !== 'ANULADO' ? (index === 2 && rq.processed_at ? 'Espera stock' : 'Sigue') : ''}</small></li>; })}</ol>;
}

function EditRequest({ rq, ctx, onClose }) {
  const [form, setForm] = useState({ priority: rq.priority, required_date: rq.required_date || '', source_warehouse_id: rq.source_id || '', reason: '' });
  const set = name => event => setForm(old => ({ ...old, [name]: event.target.value }));
  return <ActionDialog title={`Modificar ${rq.number}`} size="sm" onClose={onClose} onSubmit={() => ctx.run(api(`/api/mrp/requests/${rq.id}`, { method: 'PATCH', body: JSON.stringify({ reason: form.reason, priority: form.priority !== rq.priority ? form.priority : null,
    required_date: form.required_date && form.required_date !== rq.required_date ? form.required_date : null, source_warehouse_id: Number(form.source_warehouse_id) || null }) }), 'Datos actualizados.')}>
    <Field label="Prioridad"><select value={form.priority} onChange={set('priority')}>{PRIORITIES.map(([key, text]) => <option key={key} value={key}>{text}</option>)}</select></Field>
    <Field label="Fecha requerida"><input type="date" value={form.required_date} onChange={set('required_date')}/></Field>
    <Field label="Almacén que atiende"><select value={form.source_warehouse_id} disabled={rq.origin === 'RQ'} onChange={set('source_warehouse_id')}><option value="">Según configuración</option>{ctx.meta.warehouses.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
    <Field label="Motivo del cambio" required><textarea rows={2} required minLength={3} value={form.reason} onChange={set('reason')}/></Field>
  </ActionDialog>;
}

export function describe(result) {
  if (result.issues.length && !result.reserved) return `${result.rq}: ${result.issues[0]}.`;
  const tail = result.missing ? ` ${result.missing} ${result.missing === 1 ? 'producto pasó' : 'productos pasaron'} a planificación.` : '';
  return result.reserved ? `${result.rq}: ${result.reserved} ${result.reserved === 1 ? 'producto reservado' : 'productos reservados'} (${result.picking}). La orden ya está en la cola del módulo RQ.${tail}` : result.missing ? `${result.rq}: no se reservó stock.${tail}` : `${result.rq}: ya no tiene productos por reservar.`;
}
