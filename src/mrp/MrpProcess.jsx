import React, { useMemo, useState } from 'react';
import { ArrowUpRight, CheckCheck, CircleCheck, PackageCheck, Printer, Undo2 } from 'lucide-react';
import { api } from '../api';
import { Empty, Kpi, PriorityBadge, ReasonDialog, Segmented, StatusBadge } from '../rq/RqUi';
import { Badge, DataTable, Loaded, Notice, useLoad } from './MrpUi';
import { COVERAGE, STATUS, date, dateTime, money, num } from './mrpModel';
import { describe } from './MrpRequests';

const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body) });

export default function MrpProcess({ ctx }) {
  const [tab, setTab] = useState(ctx.focus.tab || 'rq');
  return <div className="rq-stack"><Segmented label="Etapa" value={tab} onChange={setTab} options={[['rq', 'RQ por procesar', ctx.meta.counts.process], ['picking', 'Órdenes en RQ', ctx.meta.counts.pickings]]}/>
    {tab === 'rq' ? <Queue ctx={ctx} onPicking={() => setTab('picking')}/> : <Pickings ctx={ctx}/>}</div>;
}

function Queue({ ctx, onPicking }) {
  const state = useLoad('/api/mrp/requests?status=APROBADO,EN_PROCESAMIENTO,PARCIAL&limit=3000', ctx.version, ctx.fail);
  const [filter, setFilter] = useState('');
  const [picked, setPicked] = useState(new Set());
  const [partial, setPartial] = useState(null);
  const [results, setResults] = useState(null);
  const [busy, setBusy] = useState(false);
  const all = useMemo(() => (state.data?.rows || []).map(row => ({ ...row, reserved: row.lines.filter(line => line.reserved > 0).length, short: row.lines.filter(line => line.uncovered > 0).length,
    waiting: row.lines.some(line => line.pending - line.reserved > 1e-6) })), [state.data]);
  const rows = all.filter(row => (!filter || row.coverage === filter) && (!ctx.focus.search || row.number === ctx.focus.search));
  const ids = rows.filter(row => picked.has(row.id)).map(row => row.id);
  async function process(list, reason = '') {
    setBusy(true);
    try {
      const out = await ctx.run(post('/api/mrp/process', { ids: list, partial_reason: reason }), result => (result.results.length === 1 ? describe(result.results[0]) : `${result.results.length} RQ procesados.`));
      setResults(out.results.length > 1 ? out.results : null); setPicked(new Set());
    } catch (error) { if (reason) throw error; ctx.fail(error); } finally { setBusy(false); }
  }
  const columns = [
    { key: 'number', label: 'N° RQ', render: row => <b>{row.number}</b> }, { key: 'coverage', label: 'Cobertura', value: row => COVERAGE[row.coverage]?.label, render: row => <Badge meta={COVERAGE[row.coverage]}/> },
    { key: 'priority', label: 'Prioridad', render: row => <PriorityBadge priority={row.priority}/> }, { key: 'due_date', label: 'Fecha requerida', render: row => <span className={row.late ? 'rq-late' : ''}>{date(row.due_date)}{row.late && <small>Fuera de tiempo</small>}</span> },
    { key: 'dest', label: 'Destino' }, { key: 'source', more: true, label: 'Almacén que atiende', render: row => row.source || <span className="rq-danger-text">Sin definir</span> },
    { key: 'products', label: 'Productos', num: true, value: row => row.lines.length }, { key: 'reserved', label: 'Reservados', num: true }, { key: 'short', label: 'Sin cobertura', num: true, render: row => <span className={row.short ? 'rq-danger-text' : ''}>{row.short}</span> },
    { key: 'pending_value', more: true, label: 'Valor pendiente', num: true, format: money, sum: true }, { key: 'status', label: 'Estado', value: row => STATUS[row.status].label, render: row => <Badge meta={STATUS[row.status]}/> },
    ctx.can('PROCESAR') && { key: 'action', label: '', skip: true, render: row => (row.waiting ? <div className="rq-row-actions"><button type="button" className="primary mrp-small" disabled={busy} onClick={() => process([row.id])}><PackageCheck size={14}/> Procesar</button>
      {ctx.can('APROBAR') && row.coverage === 'PARCIAL' && !row.partial_authorized_by && <button type="button" className="secondary mrp-small" disabled={busy} onClick={() => setPartial(row)}>Autorizar parcial</button>}</div>
      : <button type="button" className="secondary mrp-small" onClick={onPicking}>Ver picking</button>) },
  ].filter(Boolean);
  return <Loaded state={state}>{() => <>
    <div className="rq-kpis">{Object.entries(COVERAGE).map(([key, item]) => <Kpi key={key} label={item.label} color={item.color} value={all.filter(row => row.coverage === key).length} hint={{ TOTAL: 'Se pueden atender al 100 %', PARCIAL: 'Falta stock de algún producto', NINGUNA: 'Sin stock disponible' }[key]} active={filter === key} onClick={() => setFilter(old => (old === key ? '' : key))}/>)}</div>
    {ctx.focus.search && <Notice>Mostrando solo {ctx.focus.search}. <button type="button" className="rq-link" onClick={() => ctx.go('process')}>Ver todos</button></Notice>}
    {results && <Notice><b>Resultado del procesamiento</b><ul className="rq-error-detail">{results.slice(0, 40).map(result => <li key={result.id}>{describe(result)}</li>)}</ul></Notice>}
    <DataTable name="procesamiento_rq" columns={columns} rows={rows} groups={['dest', 'coverage', 'source']} onRow={row => ctx.openRequest(row.id)} empty="No hay RQ aprobados por procesar." placeholder="Buscar RQ o destino…"
      selection={ctx.can('PROCESAR') ? { value: picked, onChange: setPicked, can: row => row.waiting } : null} rowClass={row => `mrp-cover-${row.coverage}`}/>
    {ids.length > 0 && <div className="rq-selection-bar"><b>{ids.length} RQ seleccionados</b><button type="button" className="secondary" disabled={busy} onClick={() => process(ids)}><CheckCheck size={15}/> Procesar por orden de prioridad</button></div>}
    {partial && <ReasonDialog title={`Atención parcial de ${partial.number}`} subtitle="Se reservará lo disponible de todos sus productos, aunque su familia exija atención completa." confirmLabel="Autorizar y procesar" onClose={() => setPartial(null)} onConfirm={({ reason }) => process([partial.id], reason)}/>}
  </>}</Loaded>;
}

function Pickings({ ctx }) {
  const state = useLoad('/api/mrp/pickings', ctx.version, ctx.fail);
  const [release, setRelease] = useState(null);
  return <><Loaded state={state}>{rows => (!rows.length ? <Empty icon={CircleCheck} title="No hay órdenes en curso" text="Al procesar un RQ con stock, su orden pasa sola a la cola del módulo RQ y aquí ves su avance hasta que sale."/> : <div className="rq-cards">{rows.map(row => <article key={row.id} className="rq-section mrp-picking">
    <header><div><b>{row.number}</b><small>{row.rq} · {row.dest}</small></div><PriorityBadge priority={row.priority}/></header>
    {row.order && <div className="mrp-order"><StatusBadge status={row.order.status}/><span>{row.order.number}{row.order.gr_number && ` · GR ${row.order.gr_number}`}{row.order.user && ` · ${row.order.user}`}</span></div>}
    <ul>{row.lines.map((line, index) => <li key={index}><span><b>{line.code}</b> {line.description}<small>{[line.sub, line.lot && `Lote ${line.lot}`].filter(Boolean).join(' · ')}</small></span><strong>{num(line.qty)} {line.unit}</strong></li>)}</ul>
    <small className="rq-note">{row.warehouse} · {row.created_by} · {dateTime(row.created_at)}</small>
    <div className="rq-actions">{row.order && <button type="button" className="primary" onClick={() => ctx.openRq(row.order.id)}><ArrowUpRight size={15}/> Ver en RQ</button>}
      <button type="button" className="icon-button" onClick={() => printPicking(row)} aria-label={`Imprimir ${row.number}`} title="Imprimir"><Printer size={16}/></button>
      {ctx.can('PROCESAR') && row.order?.source === 'MRP' && !row.order.started && <button type="button" className="icon-button" onClick={() => setRelease(row)} aria-label={`Liberar ${row.number}`} title="Liberar la reserva"><Undo2 size={16}/></button>}</div></article>)}</div>)}
    </Loaded>
    {release && <ReasonDialog title={`Liberar ${release.number}`} subtitle="El stock volverá a estar disponible, la orden saldrá de la cola del módulo RQ y el requerimiento quedará pendiente." confirmLabel="Liberar reserva" onClose={() => setRelease(null)} onConfirm={({ reason }) => ctx.run(post(`/api/mrp/pickings/${release.id}/release`, { reason }), 'Reserva liberada.')}/>}
  </>;
}

const safe = value => String(value ?? '').replace(/[&<>"]/g, sign => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[sign]));
function printPicking(row) {
  const page = window.open('', '_blank', 'width=820,height=900');
  if (!page) return;
  page.document.write(`<!doctype html><html lang="es"><title>${safe(row.number)}</title><style>body{font:13px system-ui,sans-serif;margin:32px;color:#17263a}h1{font-size:20px;margin:0}table{width:100%;border-collapse:collapse;margin:18px 0}th,td{border:1px solid #cbd5e1;padding:8px;text-align:left}th{background:#eef3f9}td:nth-last-child(-n+2){text-align:right}.f{display:flex;gap:60px;margin-top:70px}.f div{flex:1;border-top:1px solid #17263a;padding-top:6px;text-align:center}</style>
    <h1>Orden de picking ${safe(row.number)}</h1><p>RQ ${safe(row.rq)} · Destino: ${safe(row.dest)}<br>Almacén: ${safe(row.warehouse)} · Generada por ${safe(row.created_by)}, ${safe(dateTime(row.created_at))}</p>
    <table><tr><th>SKU</th><th>Descripción</th><th>Ubicación / lote</th><th>Cantidad</th><th>Entregado</th></tr>${row.lines.map(line => `<tr><td>${safe(line.code)}</td><td>${safe(line.description)}</td><td>${safe([line.sub, line.lot].filter(Boolean).join(' / '))}</td><td>${safe(num(line.qty))} ${safe(line.unit)}</td><td></td></tr>`).join('')}</table>
    <div class="f"><div>Preparado por</div><div>Recibido por</div></div></html>`);
  page.document.close();
  page.focus();
  page.print();
}
