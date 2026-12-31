import React, { useMemo, useState } from 'react';
import { Lock, LockOpen, PackageSearch, SlidersHorizontal, Undo2, Upload } from 'lucide-react';
import { api } from '../api';
import { Dialog, Field, InfoGrid, Kpi, ReasonDialog, Segmented } from '../rq/RqUi';
import { ActionDialog, DataTable, Facts, ImportDialog, Loaded, Notice, useLoad } from './MrpUi';
import { MOVES, compact, date, dateTime, money, num, query } from './mrpModel';
import { ProductList, useProducts } from './MrpRequests';

const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body) });
const limaNow = () => new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 16);

export default function MrpStock({ ctx }) {
  const [view, setView] = useState('place');
  const [warehouse, setWarehouse] = useState('');
  const [zero, setZero] = useState(false);
  const [filter, setFilter] = useState(ctx.focus.filter || '');
  const [dialog, setDialog] = useState(ctx.focus.open || '');
  const state = useLoad(`/api/mrp/stock${query({ warehouse_id: warehouse, consolidated: view === 'all', include_zero: zero })}`, ctx.version, ctx.fail);
  const tests = { negative: row => row.registered < 0, reserved: row => row.reserved > 0, blocked: row => row.blocked > 0, low: row => row.stock_min !== null && row.available < row.stock_min };
  const rows = useMemo(() => (state.data?.rows || []).filter(row => (!filter || tests[filter](row)) && (!ctx.focus.search || row.code === ctx.focus.search)).map(row => ({ ...row, id: `${row.warehouse_id}|${row.sub_id}|${row.code}` })), [state.data, filter, ctx.focus.search]); // eslint-disable-line react-hooks/exhaustive-deps
  const totals = state.data?.totals;
  const columns = [
    { key: 'code', label: 'Código SKU', render: row => <><b>{row.code}</b>{row.duplicated && <small className="rq-warn-text">Repetido en la base</small>}</> }, { key: 'line', more: true, label: 'Línea' }, ctx.meta.families.length > 0 && { key: 'family', more: true, label: 'Familia' },
    { key: 'description', label: 'Descripción', wide: true }, { key: 'unit', more: true, label: 'U.M.' }, view === 'place' && { key: 'warehouse', label: 'Almacén' }, view === 'place' && { key: 'sub', more: true, label: 'Subalmacén' },
    view === 'all' && { key: 'warehouses', label: 'Almacenes con stock', num: true },
    { key: 'registered', label: 'Registrado', num: true, sum: true, help: 'Existencias registradas en el almacén', render: row => <span className={row.registered < 0 ? 'rq-danger-text' : ''}>{num(row.registered)}</span> },
    { key: 'reserved', label: 'Reservado', num: true, sum: true, help: 'Comprometido para un RQ o transferencia, aún sin despachar' }, { key: 'blocked', more: true, label: 'Bloqueado', num: true, sum: true, help: 'Bloqueado o vencido' },
    { key: 'available', label: 'Disponible', num: true, sum: true, help: 'Registrado − reservado − bloqueado', render: row => <b className={row.available < 0 ? 'rq-danger-text' : ''}>{num(row.available)}</b> },
    { key: 'transit', label: 'En tránsito', num: true, sum: true }, { key: 'stock_min', label: 'Mínimo', num: true }, { key: 'stock_max', more: true, label: 'Máximo', num: true }, { key: 'safety', more: true, label: 'Seguridad', num: true },
    { key: 'unit_cost', more: true, label: 'Costo unitario', num: true, format: value => num(value, 4) }, { key: 'value', label: 'Valorizado', num: true, sum: true, format: money },
    { key: 'lots', more: true, label: 'Lotes', num: true }, { key: 'expiry', more: true, label: 'Vence', format: date }, { key: 'updated_at', more: true, label: 'Actualizado', format: dateTime },
  ].filter(Boolean);
  const card = (key, label, value, color) => <Kpi label={label} value={num(value, 0)} color={color} active={filter === key} onClick={() => setFilter(old => (old === key ? '' : key))}/>;
  return <div className="rq-stack">
    <div className="mrp-actions"><Segmented label="Vista" value={view} onChange={setView} options={[['place', 'Por almacén'], ['all', 'Consolidado']]}/>
      {ctx.can('EXISTENCIAS') && <div className="rq-actions"><button type="button" className="secondary" onClick={() => setDialog('adjust')}><SlidersHorizontal size={15}/> Ajustar o bloquear</button>
        <button type="button" className="secondary" onClick={() => setDialog('history')}><Upload size={15}/> Cargar consumos</button><button type="button" className="primary" onClick={() => setDialog('import')}><Upload size={15}/> Cargar existencias</button></div>}</div>
    <Loaded state={state}>{data => <>
      <div className="rq-kpis"><Kpi label="Valorizado" value={compact(totals.value)}/><Kpi label="SKU con existencias" value={num(totals.skus, 0)}/>{card('reserved', 'Con reserva', totals.reserved, '#7C3AED')}{card('blocked', 'Bloqueados', totals.blocked, '#B45309')}{card('negative', 'Con stock negativo', totals.negative, '#DC2626')}{card('low', 'Bajo el mínimo', data.rows.filter(tests.low).length, '#EA580C')}</div>
      {data.currencies_without_rate.length > 0 && <Notice tone="warning">Hay productos en {data.currencies_without_rate.join(' y ')} sin tipo de cambio; no suman al valorizado. Regístralo en Configuración.</Notice>}
      {ctx.focus.search && <Notice>Mostrando solo {ctx.focus.search}. <button type="button" className="rq-link" onClick={() => ctx.go('stock')}>Ver todos</button></Notice>}
      <DataTable key={view} name="existencias" columns={columns} rows={rows} groups={['line', 'warehouse'].filter(key => view === 'place' || key !== 'warehouse')} onRow={row => ctx.openSku(row.code)} placeholder="Buscar SKU, descripción, línea…" empty="No hay existencias con este filtro."
        toolbar={<>{view === 'place' && <label className="mrp-group">Almacén<select value={warehouse} onChange={event => setWarehouse(event.target.value)}><option value="">Todos</option>{ctx.meta.warehouses.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
          <label className="mrp-inline"><input type="checkbox" className="rq-check" checked={zero} onChange={event => setZero(event.target.checked)}/> Incluir SKU en cero{!zero && data.hidden_zero > 0 && ` (${num(data.hidden_zero, 0)})`}</label></>}/>
    </>}</Loaded>
    {dialog === 'import' && <StockImport ctx={ctx} onClose={() => setDialog('')}/>}
    {dialog === 'adjust' && <Adjust ctx={ctx} onClose={() => setDialog('')}/>}
    {dialog === 'history' && <ImportDialog title="Cargar consumos históricos" subtitle="Despachos o consumos de meses anteriores: son la base del ABC, la cobertura y el pronóstico. No mueven stock." url="/api/mrp/history/import" template="/api/mrp/history/template"
      onClose={() => setDialog('')} onDone={out => { ctx.notify(`${num(out.new, 0)} registros de consumo cargados.`); ctx.bump(); }}>{out => <><Facts items={[['Registros nuevos', num(out.new, 0), 'good'], ['Ya cargados', num(out.repeated, 0)], ['SKU', num(out.skus, 0)]]}/>{out.from && <p className="rq-note">Del {date(out.from)} al {date(out.to)}.</p>}</>}</ImportDialog>}
  </div>;
}

function StockImport({ ctx, onClose }) {
  const only = ctx.meta.warehouses.length === 1 ? String(ctx.meta.warehouses[0].id) : '';
  const [form, setForm] = useState({ warehouse_id: only, subwarehouse_id: '', cutoff: limaNow() });
  const [keep, setKeep] = useState(new Set());
  const subs = ctx.meta.warehouses.find(item => String(item.id) === form.warehouse_id)?.subs || [];
  return <ImportDialog title="Cargar existencias del ERP" subtitle="Reemplaza la base vigente de cada almacén incluido. También se verá en Data maestras." url="/api/mrp/stock/import" template="/api/mrp/stock/template" ready={Boolean(form.cutoff)}
    form={(confirm, preview) => ({ ...form, cutoff: `${form.cutoff}:00-05:00`, keep_ids: confirm ? [...keep].join(',') : '', expected: confirm ? preview.expected : '' })} onClose={onClose} onDone={() => { ctx.notify('Existencias actualizadas.'); ctx.bump(); }}
    fields={reset => { const set = name => event => { setForm(old => ({ ...old, [name]: event.target.value, ...(name === 'warehouse_id' ? { subwarehouse_id: '' } : {}) })); setKeep(new Set()); reset(); }; return <div className="rq-grid">
      <Field label="Almacén" hint="Se usa cuando el Excel no trae la columna Almacén"><select value={form.warehouse_id} onChange={set('warehouse_id')}><option value="">Según el Excel</option>{ctx.meta.warehouses.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
      {subs.length > 0 && <Field label="Subalmacén"><select value={form.subwarehouse_id} onChange={set('subwarehouse_id')}><option value="">Almacén general</option>{subs.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>}
      <Field label="Fecha y hora de corte" required hint="Cuándo se generó el reporte en el ERP"><input type="datetime-local" max={limaNow()} value={form.cutoff} onChange={set('cutoff')}/></Field></div>; }}>{out => <>
      <Facts items={[['Filas', num(out.rows, 0)], ['SKU que cambian', num(out.difference_count, 0)], ['Con stock negativo', num(out.places.reduce((sum, place) => sum + place.negative, 0), 0)], ['Repetidos (se suman)', num(out.duplicate_count, 0), out.duplicate_count ? 'bad' : '']]}/>
      {out.places.map(place => <p key={place.warehouse + place.sub} className="rq-note"><b>{place.warehouse}{place.sub && ` / ${place.sub}`}:</b> {num(place.lines, 0)} productos. {place.previous ? `Reemplaza a «${place.previous}».` : 'Primera carga.'}{place.removed > 0 && ` ${num(place.removed, 0)} SKU vigentes no vienen en el archivo y quedarán en cero.`}</p>)}
      {out.absorbed.length > 0 && <><Notice tone="warning"><b>{out.absorbed.length} movimientos del MRP son anteriores al corte.</b> Se asume que el ERP ya los incluye y dejarán de contarse. Marca los que el ERP todavía no registró.</Notice>
        <div className="table-wrap rq-table mrp-scroll mrp-short"><table><thead><tr><th>Falta en el ERP</th><th>Movimiento</th><th>SKU</th><th className="rq-num">Cantidad</th><th>Documento</th><th>Fecha</th></tr></thead><tbody>{out.absorbed.map(move => <tr key={move.id}><td><input type="checkbox" className="rq-check" checked={keep.has(move.id)} aria-label={`El ERP no registró ${move.reference} ${move.code}`}
          onChange={() => setKeep(old => { const next = new Set(old); if (!next.delete(move.id)) next.add(move.id); return next; })}/></td><td>{MOVES[move.kind]}</td><td>{move.code}</td><td className="rq-num">{num(move.qty)}</td><td>{move.reference}</td><td>{dateTime(move.at)}</td></tr>)}</tbody></table></div></>}
      {out.difference_count > 0 && <details className="mrp-details"><summary>Ver diferencias con el stock actual</summary><DataTable rows={out.differences.map((row, id) => ({ ...row, id }))} columns={[{ key: 'code', label: 'SKU' }, { key: 'warehouse', label: 'Almacén' }, { key: 'before', label: 'Antes', num: true }, { key: 'after', label: 'Después', num: true }, { key: 'delta', label: 'Diferencia', num: true }]}/></details>}
    </>}</ImportDialog>;
}

function Adjust({ ctx, onClose, code = '' }) {
  const products = useProducts();
  const [form, setForm] = useState({ kind: 'adjust', sign: '1', code, qty: '', lot: '', reason: '', warehouse_id: String(ctx.meta.warehouses[0]?.id || ''), subwarehouse_id: '' });
  const set = name => event => setForm(old => ({ ...old, [name]: event.target.value }));
  const subs = ctx.meta.warehouses.find(item => String(item.id) === form.warehouse_id)?.subs || [];
  const product = (products.data || []).find(item => item.code.toUpperCase() === form.code.trim().toUpperCase());
  return <ActionDialog title="Ajustar o bloquear stock" subtitle="Queda registrado en el kardex con tu usuario y el motivo." onClose={onClose} confirmLabel="Registrar" onSubmit={() => ctx.run(post(`/api/mrp/stock/${form.kind}`, {
    warehouse_id: Number(form.warehouse_id), subwarehouse_id: Number(form.subwarehouse_id) || null, code: form.code.trim(), lot: form.lot, qty: Number(form.qty) * (form.kind === 'adjust' ? Number(form.sign) : 1), reason: form.reason }), form.kind === 'adjust' ? 'Ajuste registrado.' : 'Stock bloqueado.')}>
    <Segmented label="Tipo" value={form.kind} onChange={kind => setForm(old => ({ ...old, kind }))} options={[['adjust', 'Ajustar cantidad'], ['block', 'Bloquear stock']]}/>
    <div className="rq-grid"><Field label="Código SKU" required hint={product?.description}><input required list="mrp-products" value={form.code} onChange={set('code')}/></Field>
      <Field label="Almacén" required><select required value={form.warehouse_id} onChange={set('warehouse_id')}>{ctx.meta.warehouses.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
      {subs.length > 0 && <Field label="Subalmacén"><select value={form.subwarehouse_id} onChange={set('subwarehouse_id')}><option value="">Almacén general</option>{subs.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>}
      {form.kind === 'adjust' && <Field label="Movimiento"><select value={form.sign} onChange={set('sign')}><option value="1">Aumentar</option><option value="-1">Disminuir</option></select></Field>}
      <Field label={`Cantidad${product ? ` (${product.unit})` : ''}`} required><input required type="number" min="0" step="any" value={form.qty} onChange={set('qty')}/></Field><Field label="Lote"><input value={form.lot} onChange={set('lot')}/></Field></div>
    <Field label="Motivo" required><textarea rows={2} required minLength={3} value={form.reason} onChange={set('reason')}/></Field><ProductList products={products.data}/>
  </ActionDialog>;
}

export function StockDetail({ code, ctx, onClose }) {
  const state = useLoad(`/api/mrp/stock/${encodeURIComponent(code)}`, ctx.version, ctx.fail);
  const [revert, setRevert] = useState(null);
  const [block, setBlock] = useState(null);
  const data = state.data;
  return <Dialog title={code} subtitle={data?.description} onClose={onClose} size="xl"><Loaded state={state}>{() => <div className="rq-stack">
    <InfoGrid items={[['Línea', data.line], ['U.M.', data.unit]]}/>
    <DataTable search={false} rows={data.warehouses.map(row => ({ ...row, id: row.warehouse_id }))} empty="Este SKU no tiene existencias en ningún almacén." columns={[{ key: 'warehouse', label: 'Almacén' }, { key: 'registered', label: 'Registrado', num: true }, { key: 'reserved', label: 'Reservado', num: true }, { key: 'blocked', label: 'Bloqueado', num: true }, { key: 'available', label: 'Disponible', num: true, render: row => <b>{num(row.available)}</b> },
      { key: 'lots', label: 'Lotes', plain: true, wide: true, render: row => row.lots.filter(lot => lot.lot).map(lot => <span key={`${lot.sub_id}${lot.lot}`} className={`rq-loc${lot.expired ? ' rq-danger-text' : ''}`}>{lot.lot}: {num(lot.registered)}{lot.expiry && ` · ${lot.expired ? 'venció' : 'vence'} ${date(lot.expiry)}`}</span>) }]}/>
    {data.reservations.length > 0 && <><h4 className="rq-subhead"><Lock size={13}/> Reservas activas</h4><ul className="rq-op-list">{data.reservations.map((item, index) => <li key={index}><b>{item.ref}</b> · {num(item.qty)} {data.unit} para {item.dest}{item.lot && ` · lote ${item.lot}`}<small>{item.warehouse} · {item.by} · {dateTime(item.at)}</small></li>)}</ul></>}
    {data.blocks.length > 0 && <><h4 className="rq-subhead">Bloqueos</h4><ul className="rq-op-list">{data.blocks.map(item => <li key={item.id} className="mrp-row"><span><b>{num(item.qty)} {data.unit}</b>{item.lot && ` · lote ${item.lot}`} · {item.reason}<small>{item.warehouse} · {item.by} · {dateTime(item.at)}</small></span>{ctx.can('EXISTENCIAS') && <button type="button" className="secondary mrp-small" onClick={() => setBlock(item)}><LockOpen size={14}/> Liberar</button>}</li>)}</ul></>}
    <h4 className="rq-subhead"><PackageSearch size={13}/> Kardex</h4>
    <DataTable name={`kardex_${code}`} search={data.kardex.length > 15} rows={data.kardex.map((row, index) => ({ ...row, key: index }))} rowKey="key" empty="Sin movimientos." rowClass={row => (row.counts ? '' : 'mrp-dim')} columns={[{ key: 'at', label: 'Fecha', format: dateTime }, { key: 'kind', label: 'Movimiento', value: row => MOVES[row.kind], render: row => <>{MOVES[row.kind]}{row.reversed && <small>Revertido</small>}{!row.counts && <small>Ya incluido en la base del ERP</small>}</> },
      { key: 'warehouse', label: 'Almacén' }, { key: 'reference', label: 'Documento' }, { key: 'lot', label: 'Lote' }, { key: 'qty', label: 'Cantidad', num: true, render: row => <span className={row.qty < 0 ? 'rq-danger-text' : 'rq-ok-text'}>{row.qty > 0 && '+'}{num(row.qty)}</span> }, { key: 'balance', label: 'Saldo', num: true }, { key: 'user', label: 'Usuario' }, { key: 'reason', label: 'Motivo', wide: true },
      { key: 'x', label: '', skip: true, render: row => row.reversible && ctx.can('REVERTIR') && <button type="button" className="secondary mrp-small" onClick={() => setRevert(row)}><Undo2 size={13}/> Revertir</button> }]}/>
  </div>}</Loaded>
    {revert && <ReasonDialog title={`Revertir ${MOVES[revert.kind].toLowerCase()}`} subtitle={`${revert.reference} · ${num(revert.qty)} ${data.unit}. El movimiento se conserva y se compensa con otro.`} tone="danger" confirmLabel="Revertir" onClose={() => setRevert(null)} onConfirm={({ reason }) => ctx.run(post(`/api/mrp/movements/${revert.id}/revert`, { reason }), 'Movimiento revertido.')}/>}
    {block && <ReasonDialog title="Liberar bloqueo" confirmLabel="Liberar" onClose={() => setBlock(null)} onConfirm={({ reason }) => ctx.run(post(`/api/mrp/blocks/${block.id}/release`, { reason }), 'Stock liberado.')}/>}
  </Dialog>;
}
