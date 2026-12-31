import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, Ban, CheckCircle2, PackageCheck, PackagePlus, Send, ShoppingCart, Truck } from 'lucide-react';
import { api } from '../api';
import { Dialog, Empty, Field, InfoGrid, Kpi, PriorityBadge, ReasonDialog, Segmented } from '../rq/RqUi';
import { ActionDialog, Badge, DataTable, Loaded, Notice, useLoad } from './MrpUi';
import { ABC, ACTION, DAYS, PURCHASE, TRANSFER, compact, date, dateTime, days, money, num } from './mrpModel';

const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body || {}) });
const PRIORITY = { CRITICA: 'Crítica', ALTA: 'Alta', NORMAL: 'Normal', BAJA: 'Baja' };
const priority = { key: 'priority', label: 'Prioridad', value: row => PRIORITY[row.priority], render: row => <PriorityBadge priority={row.priority}/> };
const abc = { key: 'abc', label: 'ABC', render: row => <Badge meta={ABC[row.abc]}/> };
const coverage = { key: 'coverage', label: 'Cobertura', num: true, render: row => (row.coverage_class ? <Badge meta={DAYS[row.coverage_class]}>{days(row.coverage)}</Badge> : <span className="nd" title="Sin consumo registrado o sin historial suficiente">Sin dato</span>) };

// ---------------------------------------------------------------- planificación
export function MrpPlanning({ ctx }) {
  const state = useLoad('/api/mrp/planning', ctx.version, ctx.fail);
  const [filter, setFilter] = useState(ctx.focus.filter || '');
  const [picked, setPicked] = useState(new Set());
  const [detail, setDetail] = useState(null);
  const [send, setSend] = useState(false);
  const [move, setMove] = useState(null);
  const all = state.data?.rows || [];
  const rows = useMemo(() => all.filter(row => (!filter || row.action === filter) && (!ctx.focus.search || row.code === ctx.focus.search)), [state.data, filter, ctx.focus.search]); // eslint-disable-line react-hooks/exhaustive-deps
  const chosen = rows.filter(row => picked.has(row.id) && row.suggested > 0);
  const columns = [
    { key: 'code', label: 'Código SKU', render: row => <b>{row.code}</b> }, { key: 'description', label: 'Descripción', wide: true }, { key: 'action', label: 'Acción sugerida', value: row => ACTION[row.action]?.label, render: row => <Badge meta={ACTION[row.action]}/> },
    { key: 'suggested', label: 'Compra sugerida', num: true, sum: true, render: row => <b>{num(row.suggested)}</b> }, { key: 'transfer_qty', label: 'Transferir', num: true, sum: true }, { key: 'missing', label: 'Faltante', num: true, sum: true, render: row => <span className={row.missing ? 'rq-danger-text' : ''}>{num(row.missing)}</span> },
    { key: 'line', more: true, label: 'Línea' }, { key: 'unit', more: true, label: 'U.M.' }, { key: 'warehouse', label: 'Almacén' }, abc, { key: 'criticality', more: true, label: 'Criticidad', value: row => ({ ALTA: 'Alta', MEDIA: 'Media', BAJA: 'Baja' }[row.criticality]) }, { key: 'rq_count', more: true, label: 'RQ asociados', num: true }, { key: 'demand', more: true, label: 'Demanda total', num: true, sum: true }, { key: 'pending', label: 'Demanda pendiente', num: true, sum: true },
    { key: 'reserved', more: true, label: 'Reservado', num: true }, { key: 'available', label: 'Disponible', num: true }, { key: 'others', more: true, label: 'Otros almacenes', num: true }, { key: 'transferable', more: true, label: 'Transferible', num: true, help: 'Lo que otros almacenes pueden ceder sin afectarse' }, { key: 'transit', label: 'En tránsito', num: true }, { key: 'in_process', more: true, label: 'Pendiente de compra', num: true },
    { key: 'daily', label: 'Consumo diario', num: true }, { key: 'monthly', more: true, label: 'Consumo mensual', num: true }, coverage, { key: 'safety', more: true, label: 'Stock de seguridad', num: true }, { key: 'reorder', more: true, label: 'Punto de reposición', num: true }, { key: 'lead', more: true, label: 'Lead Time (días)', num: true },
    { key: 'need_date', more: true, label: 'Fecha de necesidad', format: date }, { key: 'depletion', label: 'Se agota', format: date }, { key: 'suggested_value', label: 'Valor de compra', num: true, sum: true, format: money }, priority,
    { key: 'do', label: '', skip: true, render: row => (row.warehouse_id && row.transfer_qty > 0 && ctx.can('TRANSFERIR') ? <button type="button" className="secondary mrp-small" onClick={() => setMove(row)}><ArrowLeftRight size={14}/> Transferir</button>
      : row.warehouse_id && row.suggested > 0 && ctx.can('PLANIFICAR') ? <button type="button" className="secondary mrp-small" onClick={() => { setPicked(new Set([row.id])); setSend(true); }}><ShoppingCart size={14}/> Comprar</button> : null) }];
  return <Loaded state={state}>{data => <div className="rq-stack">
    {data.history_days === null && <Notice>Aún no hay {data.min_history_days} días de historial. Se planifica con los RQ pendientes y los niveles configurados; el consumo y la cobertura aparecerán al cargar los consumos.</Notice>}
    <div className="rq-kpis">{Object.entries(ACTION).map(([key, item]) => <Kpi key={key} label={item.label} color={item.color} value={num(all.filter(row => row.action === key).length, 0)} active={filter === key} onClick={() => setFilter(old => (old === key ? '' : key))}
      hint={key === 'COMPRAR' || key === 'REPONER' ? compact(all.filter(row => row.action === key).reduce((sum, row) => sum + row.suggested_value, 0)) : undefined}/>)}</div>
    {ctx.focus.search && <Notice>Mostrando solo {ctx.focus.search}. <button type="button" className="rq-link" onClick={() => ctx.go('planning')}>Ver todos</button></Notice>}
    <DataTable name="planificacion" columns={columns} rows={rows} groups={['line', 'warehouse', 'action', 'abc']} onRow={setDetail} empty="No hay productos por planificar." placeholder="Buscar SKU, descripción, línea…" selection={ctx.can('PLANIFICAR') ? { value: picked, onChange: setPicked, can: row => row.suggested > 0 && row.warehouse_id } : null}/>
    {chosen.length > 0 && <div className="rq-selection-bar"><b>{chosen.length} productos · {compact(chosen.reduce((sum, row) => sum + row.suggested_value, 0))}</b><button type="button" className="secondary" onClick={() => setSend(true)}><Send size={15}/> Enviar a necesidades de compra</button></div>}
    {detail && <PlanDetail row={detail} ctx={ctx} onClose={() => setDetail(null)} onTransfer={() => { setMove(detail); setDetail(null); }} onBuy={() => { setPicked(new Set([detail.id])); setDetail(null); setSend(true); }}/>}
    {send && chosen.length > 0 && <BuyDialog rows={chosen} ctx={ctx} onClose={() => setSend(false)} onDone={() => setPicked(new Set())}/>}
    {move && <TransferDialog row={move} ctx={ctx} onClose={() => setMove(null)}/>}
  </div>}</Loaded>;
}

function PlanDetail({ row, ctx, onClose, onTransfer, onBuy }) {
  const step = (label, value, sign = '') => <li><span>{label}</span><b>{sign}{num(value)}</b></li>;
  return <Dialog title={`${row.code} · ${ACTION[row.action]?.label || 'Sin acción'}`} subtitle={row.description} onClose={onClose} size="lg" footer={<><button type="button" className="secondary" onClick={() => { onClose(); ctx.openSku(row.code); }}>Ver existencias y kardex</button>
    {row.transfer_qty > 0 && row.warehouse_id && ctx.can('TRANSFERIR') && <button type="button" className="secondary" onClick={onTransfer}><ArrowLeftRight size={15}/> Solicitar transferencia</button>}{row.suggested > 0 && row.warehouse_id && ctx.can('PLANIFICAR') && <button type="button" className="primary" onClick={onBuy}><ShoppingCart size={15}/> Enviar a compras</button>}</>}>
    <div className="rq-stack"><div className="rq-columns">
      <section><h4 className="rq-subhead">Faltante inmediato</h4><ul className="mrp-sum">{step('Demanda aprobada pendiente', row.pending)}{step('Ya reservado', row.reserved, '− ')}{step('Stock disponible', Math.max(0, row.available), '− ')}<li className="total"><span>Faltante</span><b>{num(row.missing)} {row.unit}</b></li></ul></section>
      <section><h4 className="rq-subhead">Cómo se cubre</h4><ul className="mrp-sum">{step('En camino (OC y tránsito)', row.transit)}{step('Compras y transferencias en trámite', row.in_process)}{step('Transferencia sugerida', row.transfer_qty)}<li className="total"><span>Compra sugerida</span><b>{num(row.suggested)} {row.unit}</b></li></ul></section></div>
      <InfoGrid items={[['Consumo promedio diario', row.daily === null ? 'Sin historial suficiente' : num(row.daily, 3)], ['Cobertura', days(row.coverage)], ['Stock de seguridad', num(row.safety)], ['Punto de reposición', num(row.reorder)], ['Lead Time', days(row.lead)], ['Se agota', date(row.depletion)], ['Stock máximo', num(row.stock_max)]]}/>
      {row.daily !== null && row.suggested > 0 && <p className="rq-note">La compra sugerida incluye la demanda pendiente, el consumo proyectado hasta la siguiente reposición y el stock de seguridad. Los RQ pendientes no se suman dos veces.</p>}
      {row.origins.length > 0 && <><h4 className="rq-subhead">Almacenes con excedente</h4><ul className="rq-op-list">{row.origins.map(item => <li key={item.warehouse_id}><b>{item.warehouse}</b> puede ceder {num(item.transferable)} de {num(item.available)} {row.unit}</li>)}</ul></>}
      {row.incoming.length > 0 && <><h4 className="rq-subhead">Ingresos previstos</h4><ul className="rq-op-list">{row.incoming.map((item, index) => <li key={index}><b>{item.ref}</b> · {num(item.qty)} {row.unit} · {item.eta ? `llega el ${date(item.eta)}` : 'sin fecha de llegada'}</li>)}</ul></>}
      {row.requests.length > 0 && <><h4 className="rq-subhead">RQ que lo solicitan</h4><DataTable search={false} rowKey="line_id" rows={row.requests} onRow={item => { onClose(); ctx.openRequest(item.rq_id); }} columns={[{ key: 'rq', label: 'N° RQ' }, { key: 'dest', label: 'Destino' }, { key: 'pending', label: 'Pendiente', num: true }, { key: 'reserved', label: 'Reservado', num: true }, { key: 'due', label: 'Fecha requerida', format: date }, priority]}/></>}</div>
  </Dialog>;
}

function BuyDialog({ rows, ctx, onClose, onDone, derive = false }) {
  const [quantities, setQuantities] = useState({});
  return <ActionDialog title={derive ? 'Derivar a Compras' : 'Enviar a necesidades de compra'} subtitle="Revisa las cantidades antes de confirmar." confirmLabel={derive ? 'Derivar a Compras' : 'Enviar'} size="lg" onClose={onClose}
    onSubmit={async () => { await ctx.run(post('/api/mrp/purchases', { derive, items: rows.map(row => ({ warehouse_id: row.warehouse_id, code: row.code, qty: Number(quantities[row.id] ?? row.suggested) })) }), out => `${out.numbers.length} ${out.numbers.length === 1 ? 'necesidad' : 'necesidades'} ${derive ? (out.numbers.length === 1 ? 'derivada a Compras' : 'derivadas a Compras') : (out.numbers.length === 1 ? 'registrada' : 'registradas')}.`); onDone?.(); }}>
    <div className="table-wrap rq-table mrp-scroll"><table><thead><tr><th>SKU</th><th>Descripción</th><th>Almacén</th><th className="rq-num">Faltante</th><th className="rq-num">Sugerido</th><th className="rq-num">A comprar</th></tr></thead><tbody>{rows.map(row => <tr key={row.id}><td><b>{row.code}</b></td><td className="mrp-wide">{row.description}</td><td>{row.warehouse}</td><td className="rq-num">{num(row.missing)}</td><td className="rq-num">{num(row.suggested)} {row.unit}</td>
      <td className="rq-num"><input className="rq-input-sm" type="number" min="0" step="any" required value={quantities[row.id] ?? row.suggested} onChange={event => setQuantities(old => ({ ...old, [row.id]: event.target.value }))} aria-label={`Comprar de ${row.code}`}/></td></tr>)}</tbody></table></div></ActionDialog>;
}

// ---------------------------------------------------------------- compras
const OPEN = ['PENDIENTE_DERIVACION', 'DERIVADO', 'EN_GESTION', 'OC_EMITIDA', 'PENDIENTE_RECEPCION', 'RECEPCION_PARCIAL'];
const ORDERED = ['OC_EMITIDA', 'PENDIENTE_RECEPCION', 'RECEPCION_PARCIAL'];
const STAGES = [['NECESIDAD_IDENTIFICADA', 'Identificadas', []], ['PENDIENTE_DERIVACION', 'Por derivar', ['PENDIENTE_DERIVACION']], ['GESTION', 'En Compras', ['DERIVADO', 'EN_GESTION']], ['OC', 'Por recibir', ORDERED], ['FIN', 'Recibidas y cerradas', ['RECEPCION_TOTAL', 'CERRADO', 'ANULADO']]];

export function MrpPurchases({ ctx }) {
  const state = useLoad('/api/mrp/purchases', ctx.version, ctx.fail);
  const [stage, setStage] = useState('NECESIDAD_IDENTIFICADA');
  const [picked, setPicked] = useState(new Set());
  const [dialog, setDialog] = useState(null);
  const open = ctx.can('PLANIFICAR');
  const identified = stage === 'NECESIDAD_IDENTIFICADA';
  const data = state.data || { rows: [], identified: [] };
  const inStage = key => (key === 'NECESIDAD_IDENTIFICADA' ? data.identified : data.rows.filter(row => STAGES.find(([name]) => name === key)[2].includes(row.status)));
  const rows = inStage(stage);
  const chosen = rows.filter(row => picked.has(row.id));
  const act = async (path, message) => { try { await ctx.run(post(path, { ids: chosen.map(row => row.id) }), message); setPicked(new Set()); } catch (error) { ctx.fail(error); } };
  const base = [{ key: 'code', label: 'Código SKU', render: row => <b>{row.code}</b> }, { key: 'description', label: 'Descripción', wide: true }, { key: 'unit', label: 'U.M.' }, { key: 'line', label: 'Línea' }, { key: 'warehouse', label: 'Recibe' }];
  const columns = identified ? [...base, { key: 'pending', label: 'Solicitada', num: true }, { key: 'available', label: 'Disponible', num: true }, { key: 'missing', label: 'Faltante', num: true }, { key: 'suggested', label: 'Sugerida', num: true, sum: true, render: row => <b>{num(row.suggested)}</b> }, { key: 'suggested_value', label: 'Valor estimado', num: true, sum: true, format: money },
    { key: 'rqs', label: 'RQ asociados', wide: true, value: row => row.requests.map(item => item.rq).join(', ') }, { key: 'dests', label: 'Solicitan', wide: true, value: row => [...new Set(row.requests.map(item => item.dest))].join(', ') }, abc, { key: 'monthly', label: 'Consumo mensual', num: true }, coverage, { key: 'need_date', label: 'Fecha máxima', format: date }, priority]
    : [{ key: 'number', label: 'N°', render: row => <b>{row.number}</b> }, ...base, { key: 'status', label: 'Estado', value: row => PURCHASE[row.status].label, render: row => <Badge meta={PURCHASE[row.status]}/> }, { key: 'demand', label: 'Solicitada', num: true }, { key: 'missing', label: 'Faltante', num: true }, { key: 'suggested', label: 'Sugerida', num: true }, { key: 'qty', label: 'A comprar', num: true, sum: true },
      { key: 'po_number', label: 'N° OC' }, { key: 'po_date', label: 'Emisión OC', format: date }, { key: 'eta', label: 'Recepción programada', render: row => <span className={row.late ? 'rq-late' : ''}>{date(row.eta)}{row.late && <small>Vencida</small>}</span> }, { key: 'purchased', label: 'Comprada', num: true, sum: true }, { key: 'received', label: 'Recibida', num: true, sum: true }, { key: 'pending', label: 'Pendiente', num: true, sum: true }, { key: 'value', label: 'Valor', num: true, sum: true, format: money },
      { key: 'rqs', label: 'RQ asociados', wide: true, value: row => row.requests.map(item => item.rq).join(', ') }, { key: 'dest', label: 'Solicitan', wide: true, value: row => row.dests.join(', ') }, abc, { key: 'coverage', label: 'Cobertura (días)', num: true }, { key: 'due_date', label: 'Fecha máxima', format: date }, priority,
      open && { key: 'x', label: '', skip: true, render: row => <div className="rq-row-actions">{ORDERED.includes(row.status) && <button type="button" className="primary mrp-small" onClick={() => setDialog({ type: 'receive', row })}><PackagePlus size={14}/> Recibir</button>}{['RECEPCION_PARCIAL', 'RECEPCION_TOTAL'].includes(row.status) && <button type="button" className="secondary mrp-small" onClick={() => setDialog({ type: 'close', row })}>Cerrar</button>}
        {OPEN.includes(row.status) && !row.received && <button type="button" className="icon-button" onClick={() => setDialog({ type: 'annul', row })} aria-label={`Anular ${row.number}`} title="Anular"><Ban size={15}/></button>}</div> }].filter(Boolean);
  return <Loaded state={state}>{() => <div className="rq-stack">
    <Segmented label="Etapa" value={stage} onChange={value => { setStage(value); setPicked(new Set()); }} options={STAGES.map(([key, label]) => [key, label, inStage(key).length])}/>
    {identified && rows.length > 0 && <Notice>Son las compras que sugiere la planificación. Nada se deriva hasta que lo autorices.</Notice>}
    <DataTable key={stage} name="necesidades_compra" columns={columns} rows={rows} groups={identified ? ['line', 'warehouse', 'abc'] : ['line', 'po_number', 'status', 'warehouse']} selection={open && stage !== 'FIN' ? { value: picked, onChange: setPicked } : null} empty="No hay necesidades en esta etapa."/>
    {chosen.length > 0 && <div className="rq-selection-bar"><b>{chosen.length} seleccionadas</b><div className="rq-actions">
      {identified && <button type="button" className="secondary" onClick={() => setDialog({ type: 'buy' })}><Send size={15}/> Derivar a Compras</button>}{stage === 'PENDIENTE_DERIVACION' && <button type="button" className="secondary" onClick={() => act('/api/mrp/purchases/derive', 'Necesidades derivadas a Compras.')}><Send size={15}/> Derivar a Compras</button>}
      {stage === 'GESTION' && chosen.every(row => row.status === 'DERIVADO') && <button type="button" className="secondary" onClick={() => act('/api/mrp/purchases/manage', 'En gestión de compra.')}>Iniciar gestión</button>}{['GESTION', 'OC'].includes(stage) && <button type="button" className="secondary" onClick={() => setDialog({ type: 'order' })}>{stage === 'OC' ? 'Corregir OC' : 'Registrar OC'}</button>}</div></div>}
    {dialog?.type === 'buy' && <BuyDialog derive rows={chosen} ctx={ctx} onClose={() => setDialog(null)} onDone={() => setPicked(new Set())}/>}
    {dialog?.type === 'order' && <OrderDialog rows={chosen} ctx={ctx} onClose={() => setDialog(null)} onDone={() => setPicked(new Set())}/>}
    {dialog?.type === 'receive' && <ReceiveDialog row={dialog.row} ctx={ctx} onClose={() => setDialog(null)}/>}
    {dialog?.type === 'close' && <ReasonDialog title={`Cerrar ${dialog.row.number}`} subtitle={dialog.row.pending > 0 ? `Quedan ${num(dialog.row.pending)} ${dialog.row.unit} sin recibir. Volverán a planificación si aún hacen falta.` : 'La recepción está completa.'} label="Comentario" confirmLabel="Cerrar" onClose={() => setDialog(null)} onConfirm={({ reason }) => ctx.run(post(`/api/mrp/purchases/${dialog.row.id}/close`, { reason }), 'Necesidad cerrada.')}/>}
    {dialog?.type === 'annul' && <ReasonDialog title={`Anular ${dialog.row.number}`} subtitle="La necesidad volverá a planificación si aún hace falta." tone="danger" confirmLabel="Anular" onClose={() => setDialog(null)} onConfirm={({ reason }) => ctx.run(post(`/api/mrp/purchases/${dialog.row.id}/annul`, { reason }), 'Necesidad anulada.')}/>}
  </div>}</Loaded>;
}

function OrderDialog({ rows, ctx, onClose, onDone }) {
  const first = rows[0];
  const [form, setForm] = useState({ po_number: first.po_number || '', po_date: first.po_date || ctx.meta.today, eta: first.eta || '' });
  const [quantities, setQuantities] = useState({});
  const set = name => event => setForm(old => ({ ...old, [name]: event.target.value }));
  return <ActionDialog title="Orden de compra" subtitle={`${rows.length} ${rows.length === 1 ? 'producto' : 'productos'} en la misma OC`} size="lg" onClose={onClose} onSubmit={async () => { await ctx.run(post('/api/mrp/purchases/order', { ids: rows.map(row => row.id), ...form, eta: form.eta || null, quantities: Object.fromEntries(rows.map(row => [row.id, Number(quantities[row.id] ?? (row.purchased || row.qty))])) }), 'OC registrada.'); onDone(); }}>
    <div className="rq-grid"><Field label="N° OC" required><input required maxLength={40} value={form.po_number} onChange={set('po_number')}/></Field><Field label="Fecha de emisión" required><input type="date" required value={form.po_date} onChange={set('po_date')}/></Field><Field label="Recepción programada"><input type="date" min={form.po_date} value={form.eta} onChange={set('eta')}/></Field></div>
    <div className="table-wrap rq-table mrp-scroll"><table><thead><tr><th>SKU</th><th>Descripción</th><th className="rq-num">Autorizada</th><th className="rq-num">Comprada</th></tr></thead><tbody>{rows.map(row => <tr key={row.id}><td><b>{row.code}</b></td><td className="mrp-wide">{row.description}</td><td className="rq-num">{num(row.qty)} {row.unit}</td><td className="rq-num"><input className="rq-input-sm" type="number" min="0" step="any" required value={quantities[row.id] ?? (row.purchased || row.qty)} onChange={event => setQuantities(old => ({ ...old, [row.id]: event.target.value }))} aria-label={`Comprada de ${row.code}`}/></td></tr>)}</tbody></table></div></ActionDialog>;
}

function SubSelect({ ctx, warehouse, value, onChange }) {
  const subs = ctx.meta.warehouses.find(item => item.id === warehouse)?.subs || [];
  return subs.length > 0 && <Field label="Subalmacén"><select value={value} onChange={event => onChange(event.target.value)}><option value="">Almacén general</option>{subs.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>;
}

function ReceiveDialog({ row, ctx, onClose }) {
  const [form, setForm] = useState({ qty: row.pending, lot: '', expiry: '', document: '', sub: '', in_erp: false });
  const set = name => event => setForm(old => ({ ...old, [name]: event.target.value }));
  return <ActionDialog title={`Recibir ${row.code}`} subtitle={`OC ${row.po_number} · pendiente ${num(row.pending)} ${row.unit}`} confirmLabel="Registrar ingreso" onClose={onClose} onSubmit={() => ctx.run(post(`/api/mrp/purchases/${row.id}/receive`, { qty: Number(form.qty), lot: form.lot, expiry: form.expiry || null, document: form.document, subwarehouse_id: Number(form.sub) || null, in_erp: form.in_erp }),
    out => `Ingreso registrado.${out.served.length ? ` Se reservó stock para ${out.served.join(', ')}.` : ''}`)}>
    <div className="rq-grid"><Field label={`Cantidad (${row.unit})`} required><input type="number" min="0" max={row.pending} step="any" required value={form.qty} onChange={set('qty')}/></Field><Field label="Guía o documento"><input value={form.document} onChange={set('document')}/></Field><Field label="Lote"><input value={form.lot} onChange={set('lot')}/></Field><Field label="Fecha de vencimiento"><input type="date" value={form.expiry} onChange={set('expiry')}/></Field><SubSelect ctx={ctx} warehouse={row.warehouse_id} value={form.sub} onChange={sub => setForm(old => ({ ...old, sub }))}/></div>
    <label className="mrp-option"><input type="checkbox" className="rq-check" checked={form.in_erp} onChange={event => setForm(old => ({ ...old, in_erp: event.target.checked }))}/><span>El stock que cargué del ERP ya incluye este ingreso<small>Márcalo para no sumarlo dos veces.</small></span></label></ActionDialog>;
}

// ---------------------------------------------------------------- transferencias
export function MrpTransfers({ ctx }) {
  const state = useLoad('/api/mrp/transfers', ctx.version, ctx.fail);
  const [tab, setTab] = useState('suggest');
  const [dialog, setDialog] = useState(null);
  const data = state.data || { rows: [], suggestions: [] };
  const live = data.rows.filter(row => ['SOLICITADA', 'APROBADA', 'EN_TRANSITO'].includes(row.status)), done = data.rows.filter(row => !live.includes(row));
  const act = async (row, verb, message) => { try { await ctx.run(post(`/api/mrp/transfers/${row.id}/${verb}`), message); } catch (error) { ctx.fail(error); } };
  const card = row => <article key={row.id} className="rq-section mrp-picking"><header><div><b>{row.number}</b><small>{row.from} → {row.to}</small></div><Badge meta={TRANSFER[row.status]}/></header>
    <ul>{row.lines.map(line => <li key={line.id}><span><b>{line.code}</b> {line.description}</span><strong>{num(line.received ?? line.qty)}{line.received !== null && line.received !== line.qty && ` de ${num(line.qty)}`} {line.unit}</strong></li>)}</ul>
    <small className={row.late ? 'rq-late' : 'rq-note'}>{row.eta && `Llegada prevista: ${date(row.eta)}${row.late ? ' (vencida)' : ''} · `}{row.created_by} · {dateTime(row.created_at)}</small>{(row.annul_reason || row.reason) && <small className="rq-note">{row.annul_reason || row.reason}</small>}
    {ctx.can('TRANSFERIR') && live.includes(row) && <div className="rq-actions">{row.status === 'SOLICITADA' && <button type="button" className="primary" onClick={() => act(row, 'approve', 'Transferencia aprobada. El stock quedó reservado en el origen.')}><CheckCircle2 size={15}/> Aprobar</button>}{row.status === 'APROBADA' && <button type="button" className="primary" onClick={() => act(row, 'dispatch', 'Despacho confirmado. Los productos están en tránsito.')}><Truck size={15}/> Confirmar despacho</button>}
      {row.status === 'EN_TRANSITO' ? <button type="button" className="primary" onClick={() => setDialog({ type: 'receive', row })}><PackageCheck size={15}/> Confirmar recepción</button> : <button type="button" className="secondary rq-danger-text" onClick={() => setDialog({ type: 'annul', row })}><Ban size={15}/> Anular</button>}</div>}</article>;
  return <Loaded state={state}>{() => <div className="rq-stack">
    <Segmented label="Etapa" value={tab} onChange={setTab} options={[['suggest', 'Sugeridas', data.suggestions.length], ['live', 'En curso', live.length], ['done', 'Terminadas', done.length]]}/>
    {ctx.meta.warehouses.filter(item => item.has_stock).length < 2 && tab === 'suggest' && <Notice>Se necesitan existencias en al menos dos almacenes activos para sugerir transferencias.</Notice>}
    {tab === 'suggest' ? <DataTable name="transferencias_sugeridas" rows={data.suggestions} empty="No hay faltantes que otro almacén pueda cubrir." columns={[{ key: 'code', label: 'Código SKU', render: row => <b>{row.code}</b> }, { key: 'description', label: 'Descripción', wide: true }, { key: 'warehouse', label: 'Almacén con necesidad' }, { key: 'missing', label: 'Faltante', num: true }, { key: 'origin', label: 'Almacenes con excedente', wide: true, value: row => row.origins.map(item => `${item.warehouse}: ${num(item.transferable)}`).join(' · ') }, { key: 'transfer_qty', label: 'Sugerido', num: true, render: row => <b>{num(row.transfer_qty)} {row.unit}</b> }, { key: 'need_date', label: 'Fecha de necesidad', format: date }, priority,
      ctx.can('TRANSFERIR') && { key: 'x', label: '', skip: true, render: row => <button type="button" className="primary mrp-small" onClick={() => setDialog({ type: 'new', row })}>Solicitar</button> }].filter(Boolean)}/>
      : (tab === 'live' ? live : done).length ? <div className="rq-cards">{(tab === 'live' ? live : done).map(card)}</div> : <Empty icon={ArrowLeftRight} title={tab === 'live' ? 'No hay transferencias en curso' : 'Aún no hay transferencias terminadas'}/>}
    {dialog?.type === 'new' && <TransferDialog row={dialog.row} ctx={ctx} onClose={() => setDialog(null)}/>}{dialog?.type === 'receive' && <ReceiveTransfer row={dialog.row} ctx={ctx} onClose={() => setDialog(null)}/>}
    {dialog?.type === 'annul' && <ReasonDialog title={`Anular ${dialog.row.number}`} tone="danger" confirmLabel="Anular" onClose={() => setDialog(null)} onConfirm={({ reason }) => ctx.run(post(`/api/mrp/transfers/${dialog.row.id}/annul`, { reason }), 'Transferencia anulada.')}/>}
  </div>}</Loaded>;
}

function TransferDialog({ row, ctx, onClose }) {
  const [form, setForm] = useState({ from: String(row.origins[0].warehouse_id), qty: Math.min(row.transfer_qty, row.origins[0].transferable), eta: '', reason: '' });
  const origin = row.origins.find(item => String(item.warehouse_id) === form.from);
  const set = name => event => setForm(old => ({ ...old, [name]: event.target.value }));
  return <ActionDialog title={`Transferir ${row.code}`} subtitle={`${row.description} · hacia ${row.warehouse}`} confirmLabel="Solicitar transferencia" onClose={onClose} onSubmit={() => ctx.run(post('/api/mrp/transfers', { from_warehouse_id: Number(form.from), to_warehouse_id: row.warehouse_id, eta: form.eta || null, reason: form.reason, lines: [{ code: row.code, qty: Number(form.qty) }] }), out => `${out.number} solicitada. Falta aprobarla.`)}>
    <div className="rq-grid"><Field label="Desde"><select value={form.from} onChange={event => { const next = row.origins.find(item => String(item.warehouse_id) === event.target.value); setForm(old => ({ ...old, from: event.target.value, qty: Math.min(row.transfer_qty, next.transferable) })); }}>{row.origins.map(item => <option key={item.warehouse_id} value={item.warehouse_id}>{item.warehouse}</option>)}</select></Field>
      <Field label={`Cantidad (${row.unit})`} required hint={`Puede ceder hasta ${num(origin.transferable)}`}><input type="number" min="0" max={origin.transferable} step="any" required value={form.qty} onChange={set('qty')}/></Field><Field label="Llegada prevista"><input type="date" min={ctx.meta.today} value={form.eta} onChange={set('eta')}/></Field></div>
    <Field label="Observaciones"><textarea rows={2} value={form.reason} onChange={set('reason')}/></Field></ActionDialog>;
}

function ReceiveTransfer({ row, ctx, onClose }) {
  const [quantities, setQuantities] = useState({});
  const [form, setForm] = useState({ sub: '', reason: '' });
  const short = row.lines.some(line => Number(quantities[line.id] ?? line.qty) < line.qty);
  return <ActionDialog title={`Recibir ${row.number}`} subtitle={`${row.from} → ${row.to}`} confirmLabel="Confirmar recepción" onClose={onClose} onSubmit={() => ctx.run(post(`/api/mrp/transfers/${row.id}/receive`, { subwarehouse_id: Number(form.sub) || null, reason: form.reason, quantities: Object.fromEntries(row.lines.map(line => [line.id, Number(quantities[line.id] ?? line.qty)])) }), out => `Recepción confirmada.${out.served.length ? ` Se reservó stock para ${out.served.join(', ')}.` : ''}`)}>
    {row.lines.map(line => <Field key={line.id} label={`${line.code} · ${line.description}`} hint={`Despachado: ${num(line.qty)} ${line.unit}`}><input type="number" min="0" max={line.qty} step="any" required value={quantities[line.id] ?? line.qty} onChange={event => setQuantities(old => ({ ...old, [line.id]: event.target.value }))}/></Field>)}
    <SubSelect ctx={ctx} warehouse={row.to_id} value={form.sub} onChange={sub => setForm(old => ({ ...old, sub }))}/>{short && <Field label="Motivo de la diferencia" required><textarea rows={2} required minLength={3} value={form.reason} onChange={event => setForm(old => ({ ...old, reason: event.target.value }))}/></Field>}</ActionDialog>;
}
