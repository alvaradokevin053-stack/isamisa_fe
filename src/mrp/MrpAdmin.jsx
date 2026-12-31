import React, { useEffect, useState } from 'react';
import { Plus, Save, Trash2, Upload } from 'lucide-react';
import { api } from '../api';
import { Field, Section, Segmented } from '../rq/RqUi';
import { ActionDialog, DataTable, Facts, ImportDialog, Loaded, Notice, useLoad } from './MrpUi';
import { LOGS, PURCHASE, STATUS, TRANSFER, dateTime, num, query } from './mrpModel';
import { ProductList, useProducts } from './MrpRequests';

const KINDS = { RQ: 'Requerimientos', EXISTENCIAS: 'Existencias', CONSUMOS: 'Consumos', PARAMETROS: 'Parámetros' };
const stateName = key => STATUS[key]?.label || PURCHASE[key]?.label || TRANSFER[key]?.label || key;

export function MrpLog({ ctx }) {
  const [tab, setTab] = useState('log');
  const [filter, setFilter] = useState({ q: ctx.focus.search || '', action: '', date_from: '', date_to: '' });
  const [text, setText] = useState(filter.q);
  useEffect(() => { const timer = setTimeout(() => setFilter(old => (old.q === text ? old : { ...old, q: text })), 350); return () => clearTimeout(timer); }, [text]);
  const log = useLoad(`/api/mrp/log${query(filter)}`, ctx.version, ctx.fail);
  const loads = useLoad('/api/mrp/imports', ctx.version, ctx.fail);
  const set = name => event => setFilter(old => ({ ...old, [name]: event.target.value }));
  return <div className="rq-stack"><Segmented label="Vista" value={tab} onChange={setTab} options={[['log', 'Movimientos'], ['loads', 'Cargas de Excel', loads.data?.length]]}/>
    {tab === 'log' ? <><div className="mrp-filters"><Field label="Buscar"><input type="search" value={text} onChange={event => setText(event.target.value)} placeholder="RQ, SKU, OC, usuario, motivo…"/></Field><Field label="Acción"><select value={filter.action} onChange={set('action')}><option value="">Todas</option>{(log.data?.actions || []).map(key => <option key={key} value={key}>{LOGS[key] || key}</option>)}</select></Field>
      <Field label="Desde"><input type="date" value={filter.date_from} onChange={set('date_from')}/></Field><Field label="Hasta"><input type="date" value={filter.date_to} onChange={set('date_to')}/></Field></div>
      <Loaded state={log}>{data => <><DataTable name="trazabilidad" search={false} rows={data.rows} groups={['user', 'action', 'code']} empty="No hay movimientos con estos filtros." columns={[{ key: 'at', label: 'Fecha y hora', format: dateTime }, { key: 'user', label: 'Usuario' }, { key: 'action', label: 'Acción', value: row => LOGS[row.action] || row.action }, { key: 'reference', label: 'Documento' }, { key: 'code', label: 'SKU' }, { key: 'warehouse', label: 'Almacén' }, { key: 'before', label: 'Cantidad anterior', num: true }, { key: 'after', label: 'Cantidad nueva', num: true }, { key: 'old', label: 'Estado anterior', value: row => stateName(row.old) }, { key: 'new', label: 'Estado nuevo', value: row => stateName(row.new) }, { key: 'reason', label: 'Motivo o detalle', wide: true }]}/>{data.rows.length >= 1000 && <p className="rq-note">Se muestran los 1000 más recientes. Usa los filtros para ver anteriores.</p>}</>}</Loaded></>
      : <Loaded state={loads}>{rows => <DataTable name="cargas_excel" rows={rows} empty="Aún no hay cargas." columns={[{ key: 'at', label: 'Fecha y hora', format: dateTime }, { key: 'kind', label: 'Tipo', value: row => KINDS[row.kind] }, { key: 'filename', label: 'Archivo', wide: true }, { key: 'user', label: 'Usuario' }, { key: 'rows', label: 'Filas', num: true }, { key: 'created', label: 'Nuevos', num: true }, { key: 'updated', label: 'Actualizados', num: true }, { key: 'skipped', label: 'Omitidos', num: true }, { key: 'cutoff', label: 'Corte', format: dateTime }, { key: 'summary', label: 'Resultado', wide: true }, { key: 'errors', label: 'Errores', num: true, value: row => row.errors.length }]}/>}</Loaded>}
  </div>;
}

const DAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const ALERTS = { stockout: 'Quiebre de stock próximo', overdue: 'RQ fuera de tiempo', negative: 'Stock negativo o comprometido de más', expiry: 'Lotes por vencer', purchase_late: 'OC con recepción vencida', transfer_late: 'Transferencias demoradas', stale_stock: 'Existencias desactualizadas', gap: 'Sedes que quedan sin cobertura entre envíos' };

export function MrpSettings({ ctx }) {
  const state = useLoad('/api/mrp/settings', ctx.version, ctx.fail);
  const [tab, setTab] = useState('general');
  const admin = ctx.can('CONFIGURAR');
  return <div className="rq-stack">{!admin && <Notice>Puedes ver la configuración, pero solo un usuario autorizado puede cambiarla.</Notice>}
    <Segmented label="Sección" value={tab} onChange={setTab} options={[['general', 'Reglas generales'], ['products', 'Parámetros por SKU'], ['units', 'Unidades de medida'], ['users', 'Permisos']]}/>
    {tab === 'products' ? <Products ctx={ctx} admin={admin}/> : tab === 'units' ? <Units ctx={ctx} admin={admin}/> : <Loaded state={state}>{data => (tab === 'users' ? <Users data={data} ctx={ctx} admin={admin}/> : <General key={JSON.stringify(data.values)} values={data.values} ctx={ctx} admin={admin}/>)}</Loaded>}</div>;
}

const save = (ctx, body, message = 'Configuración guardada.') => ctx.run(api('/api/mrp/settings', { method: 'PUT', body: JSON.stringify(body) }), message);

function General({ values, ctx, admin }) {
  const [form, setForm] = useState({ ...values, partial_keywords: values.partial_keywords.join(', ') });
  const [busy, setBusy] = useState(false);
  const [byLine, setByLine] = useState(Object.entries(values.coverage_by_line || {}));
  const set = (name, value) => setForm(old => ({ ...old, [name]: value }));
  const number = (name, label, hint) => <Field key={name} label={label} hint={hint}><input type="number" step="any" min="0" required={!name.endsWith('_rate')} value={form[name] ?? ''} onChange={event => set(name, event.target.value === '' ? null : Number(event.target.value))}/></Field>;
  async function submit(event) {
    event.preventDefault(); setBusy(true);
    const { user_actions: _skip, ...rest } = form;
    try { await save(ctx, { ...rest, partial_keywords: form.partial_keywords.split(',').map(word => word.trim()).filter(Boolean), coverage_by_line: Object.fromEntries(byLine.filter(([name]) => name)) }); } catch (error) { ctx.fail(error); }
    setBusy(false);
  }
  return <form onSubmit={submit}><fieldset className="rq-fieldset rq-stack" disabled={!admin || busy}>
    <Section title="Atención de RQ"><div className="rq-grid">
      <Field label="Almacén que atiende por defecto" hint="Se usa cuando el RQ no lo indica"><select value={form.source_warehouse_id ?? ''} onChange={event => set('source_warehouse_id', Number(event.target.value) || null)}><option value="">El único con existencias</option>{ctx.meta.warehouses.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
      <Field label="Si falta stock de un producto" hint="No aplica a las familias con atención parcial"><select value={form.partial_scope} onChange={event => set('partial_scope', event.target.value)}><option value="RQ">Esperar hasta completar el RQ</option><option value="PRODUCTO">Atender los productos que sí están completos</option></select></Field>
      {number('attention_days', 'Plazo de atención (días)', 'Para RQ sin fecha requerida')}</div>
      <Field label="Familias con atención parcial autorizada" hint="Separa con comas. Basta una parte de la palabra: se busca en la línea, la familia y la descripción del producto."><input value={form.partial_keywords} onChange={event => set('partial_keywords', event.target.value)}/></Field>
      <label className="mrp-option"><input type="checkbox" className="rq-check" checked={form.auto_reserve_on_receipt} onChange={event => set('auto_reserve_on_receipt', event.target.checked)}/><span>Reservar automáticamente al ingresar mercadería<small>Los RQ ya procesados que esperaban ese producto se vuelven a evaluar por prioridad.</small></span></label></Section>
    <Section title="Planificación" subtitle="Valores generales. Cada SKU puede tener los suyos en «Parámetros por SKU»."><div className="rq-grid">{number('analysis_days', 'Período de análisis (días)')}{number('min_history_days', 'Historial mínimo (días)', 'Con menos no se calculan promedios')}{number('lead_time_days', 'Lead Time (días)')}{number('review_days', 'Frecuencia de reposición (días)')}{number('safety_days', 'Stock de seguridad (días de consumo)')}{number('usd_rate', 'Tipo de cambio USD')}{number('eur_rate', 'Tipo de cambio EUR')}</div>
      <Field label="Días laborables"><div className="rq-check-row">{DAYS.map((name, index) => <label key={name} className="rq-day"><input type="checkbox" checked={form.workdays.includes(index)} onChange={() => set('workdays', form.workdays.includes(index) ? form.workdays.filter(day => day !== index) : [...form.workdays, index].sort())}/>{name}</label>)}</div></Field>
      <label className="mrp-option"><input type="checkbox" className="rq-check" checked={form.use_rq_history} onChange={event => set('use_rq_history', event.target.checked)}/><span>Usar las entregas del módulo RQ como historial de consumo<small>Actívalo solo si esas entregas son reales y no se cargaron también en el historial del MRP.</small></span></label></Section>
    <Section title="Clasificaciones"><div className="rq-grid">{number('abc_a', 'Clase A hasta (%)')}{number('abc_b', 'Clase B hasta (% acumulado)')}{number('rotation_high', 'Alta rotación desde (vueltas/año)')}{number('rotation_medium', 'Media rotación desde (vueltas/año)')}{number('idle_days', 'Sin movimiento desde (días)')}</div>
      <div className="table-wrap rq-table mrp-scroll"><table><thead><tr><th>Cobertura por línea</th><th className="rq-num">Crítico hasta</th><th className="rq-num">Preventivo hasta</th><th className="rq-num">Alta desde</th><th/></tr></thead><tbody>
        <tr><td><b>General</b></td>{['coverage_critical', 'coverage_warning', 'coverage_high'].map(name => <td key={name} className="rq-num"><input className="rq-input-xs" type="number" min="0" required value={form[name] ?? ''} onChange={event => set(name, event.target.value === '' ? null : Number(event.target.value))} aria-label={name}/></td>)}<td/></tr>
        {byLine.map(([name, limits], index) => <tr key={index}><td><select className="mrp-input" value={name} onChange={event => setByLine(old => old.map((item, at) => (at === index ? [event.target.value, limits] : item)))} aria-label="Línea"><option value="">Elige una línea</option>{ctx.meta.lines.map(item => <option key={item}>{item}</option>)}</select></td>
          {[0, 1, 2].map(slot => <td key={slot} className="rq-num"><input className="rq-input-xs" type="number" min="0" value={limits[slot]} onChange={event => setByLine(old => old.map((item, at) => (at === index ? [name, limits.map((value, place) => (place === slot ? Number(event.target.value) : value))] : item)))} aria-label={`Límite ${slot + 1} de ${name}`}/></td>)}<td><button type="button" className="icon-button" onClick={() => setByLine(old => old.filter((_, at) => at !== index))} aria-label={`Quitar ${name}`}><Trash2 size={14}/></button></td></tr>)}</tbody></table></div>
      <button type="button" className="secondary mrp-start" onClick={() => setByLine(old => [...old, ['', [form.coverage_critical, form.coverage_warning, form.coverage_high]]])}><Plus size={15}/> Agregar línea</button></Section>
    <Section title="Pronóstico"><div className="rq-grid">{number('forecast_window', 'Períodos del promedio móvil')}{number('forecast_alpha', 'Peso de lo reciente (0,05 a 0,95)', 'Para suavización exponencial y tendencia')}</div></Section>
    <Section title="Alertas"><div className="mrp-options">{Object.entries(ALERTS).map(([key, text]) => <label key={key} className="mrp-inline"><input type="checkbox" className="rq-check" checked={form.alerts[key]} onChange={event => set('alerts', { ...form.alerts, [key]: event.target.checked })}/> {text}</label>)}</div><div className="rq-grid">{number('expiry_alert_days', 'Avisar vencimientos con (días)')}{number('stale_stock_days', 'Stock desactualizado desde (días)')}</div></Section>
    {admin && <button type="submit" className="primary mrp-start"><Save size={16}/> Guardar configuración</button>}
  </fieldset></form>;
}

const BLANK = { code: '', warehouse_id: 0, stock_min: null, stock_max: null, safety_stock: null, reorder_point: null, lead_time_days: null, review_days: null, criticality: '', allow_partial: null };
const LEVELS = [['stock_min', 'Stock mínimo'], ['stock_max', 'Stock máximo'], ['safety_stock', 'Stock de seguridad'], ['reorder_point', 'Punto de reposición'], ['lead_time_days', 'Lead Time (días)'], ['review_days', 'Frecuencia de reposición (días)']];

function Products({ ctx, admin }) {
  const state = useLoad('/api/mrp/params', ctx.version, ctx.fail);
  const [edit, setEdit] = useState(null);
  const [load, setLoad] = useState(false);
  return <><Loaded state={state}>{rows => <DataTable name="parametros_sku" rows={rows} onRow={admin ? setEdit : undefined} empty="Ningún SKU tiene parámetros propios: todos usan las reglas generales." toolbar={admin && <><button type="button" className="secondary" onClick={() => setEdit(BLANK)}><Plus size={15}/> Agregar SKU</button><button type="button" className="secondary" onClick={() => setLoad(true)}><Upload size={15}/> Cargar Excel</button></>}
    columns={[{ key: 'code', label: 'Código SKU', render: row => <b>{row.code}</b> }, { key: 'description', label: 'Descripción', wide: true }, { key: 'warehouse', label: 'Almacén' }, ...LEVELS.map(([key, label]) => ({ key, label, num: true })), { key: 'criticality', label: 'Criticidad', value: row => ({ ALTA: 'Alta', MEDIA: 'Media', BAJA: 'Baja' }[row.criticality]) }, { key: 'allow_partial', label: 'Atención parcial', value: row => (row.allow_partial === null ? 'Según familia' : row.allow_partial ? 'Sí' : 'No') }]}/>}</Loaded>
    {edit && <ParamForm row={edit} ctx={ctx} onClose={() => setEdit(null)}/>}
    {load && <ImportDialog title="Cargar parámetros" url="/api/mrp/params/import" template="/api/mrp/params/template" onClose={() => setLoad(false)} onDone={out => { ctx.notify(`${out.new} SKU actualizados.`); ctx.bump(); }}>{out => <Facts items={[['SKU por actualizar', num(out.new, 0), 'good'], ['Filas', num(out.rows, 0)]]}/>}</ImportDialog>}</>;
}

function ParamForm({ row, ctx, onClose }) {
  const products = useProducts();
  const [form, setForm] = useState(Object.fromEntries(Object.keys(BLANK).map(key => [key, row[key]])));
  const set = name => event => setForm(old => ({ ...old, [name]: event.target.value }));
  return <ActionDialog title={row.code ? `Parámetros de ${row.code}` : 'Parámetros por SKU'} subtitle="Deja vacío lo que deba seguir la regla general." onClose={onClose} onSubmit={() => ctx.run(api('/api/mrp/params', { method: 'PUT', body: JSON.stringify({ ...form, warehouse_id: Number(form.warehouse_id), ...Object.fromEntries(LEVELS.map(([key]) => [key, form[key] === '' || form[key] === null ? null : Number(form[key])])) }) }), 'Parámetros guardados.')}>
    <div className="rq-grid"><Field label="Código SKU" required><input required readOnly={Boolean(row.code)} list="mrp-products" value={form.code} onChange={set('code')}/></Field><Field label="Almacén"><select value={form.warehouse_id} disabled={Boolean(row.code)} onChange={set('warehouse_id')}><option value={0}>Todos</option>{ctx.meta.warehouses.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
      {LEVELS.map(([key, label]) => <Field key={key} label={label}><input type="number" min="0" step="any" value={form[key] ?? ''} onChange={set(key)}/></Field>)}
      <Field label="Criticidad" hint="Independiente de la clase ABC"><select value={form.criticality} onChange={set('criticality')}><option value="">Sin definir</option><option value="ALTA">Alta: indispensable</option><option value="MEDIA">Media</option><option value="BAJA">Baja</option></select></Field>
      <Field label="Atención parcial"><select value={form.allow_partial === null ? '' : String(form.allow_partial)} onChange={event => setForm(old => ({ ...old, allow_partial: event.target.value === '' ? null : event.target.value === 'true' }))}><option value="">Según su familia</option><option value="true">Permitida</option><option value="false">No permitida</option></select></Field></div><ProductList products={products.data}/></ActionDialog>;
}

function Units({ ctx, admin }) {
  const state = useLoad('/api/mrp/units', ctx.version, ctx.fail);
  const [form, setForm] = useState({ code: '', from_unit: '', to_unit: '', factor: '' });
  const set = name => event => setForm(old => ({ ...old, [name]: event.target.value }));
  const act = async (promise, message) => { try { await ctx.run(promise, message); return true; } catch (error) { ctx.fail(error); return false; } };
  return <Section title="Equivalencias" subtitle="Convierten la unidad del RQ a la del almacén. Variantes como UND/UNIDAD o PAR/PARES ya se reconocen solas.">
    {admin && <form className="mrp-filters" onSubmit={async event => { event.preventDefault(); if (await act(api('/api/mrp/units', { method: 'POST', body: JSON.stringify({ ...form, factor: Number(form.factor) }) }), 'Equivalencia registrada.')) setForm({ code: '', from_unit: '', to_unit: '', factor: '' }); }}>
      <Field label="1 unidad de" required><input required placeholder="CAJA" value={form.from_unit} onChange={set('from_unit')}/></Field><Field label="equivale a" required><input required type="number" min="0" step="any" placeholder="12" value={form.factor} onChange={set('factor')}/></Field><Field label="unidades de" required><input required placeholder="UND" value={form.to_unit} onChange={set('to_unit')}/></Field><Field label="Solo para el SKU"><input placeholder="Vacío = todos" value={form.code} onChange={set('code')}/></Field><button type="submit" className="primary"><Plus size={15}/> Agregar</button></form>}
    <Loaded state={state}>{rows => <DataTable rows={rows} search={false} empty="No hay equivalencias registradas." columns={[{ key: 'rule', label: 'Equivalencia', value: row => `1 ${row.from_unit} = ${num(row.factor, 4)} ${row.to_unit}` }, { key: 'code', label: 'SKU', value: row => row.code || 'Todos' }, admin && { key: 'x', label: '', skip: true, render: row => <button type="button" className="icon-button" onClick={() => act(api(`/api/mrp/units/${row.id}`, { method: 'DELETE' }), 'Equivalencia retirada.')} aria-label={`Quitar 1 ${row.from_unit}`}><Trash2 size={15}/></button> }].filter(Boolean)}/>}</Loaded></Section>;
}

function Users({ data, ctx, admin }) {
  const [busy, setBusy] = useState(false);
  const actions = Object.entries(ctx.meta.actions);
  async function toggle(user, action) {
    const next = user.actions.includes(action) ? user.actions.filter(item => item !== action) : [...user.actions, action];
    setBusy(true);
    try { await save(ctx, { user_actions: { ...data.values.user_actions, [user.id]: next } }, `Permisos de ${user.name} actualizados.`); } catch (error) { ctx.fail(error); }
    setBusy(false);
  }
  return <Section title="Permisos por usuario" subtitle="Solo aparecen activos quienes tienen acceso al módulo Abastecimiento. Los administradores pueden todo."><div className="table-wrap rq-table mrp-scroll"><table className="rq-permissions"><thead><tr><th>Usuario</th>{actions.map(([key, label]) => <th key={key} className="mrp-wrap">{label}</th>)}</tr></thead><tbody>{data.users.map(user => <tr key={user.id}><td><b>{user.name}</b><small>{{ ADMIN: 'Administrador', SUPERVISOR: 'Supervisor', USUARIO: 'Usuario' }[user.role]}{!user.has_module && ' · sin acceso al módulo'}</small></td>
    {actions.map(([key, label]) => <td key={key}><input type="checkbox" className="rq-check" checked={user.actions.includes(key)} disabled={!admin || busy || user.role === 'ADMIN' || !user.has_module} onChange={() => toggle(user, key)} aria-label={`${user.name}: ${label}`}/></td>)}</tr>)}</tbody></table></div></Section>;
}
