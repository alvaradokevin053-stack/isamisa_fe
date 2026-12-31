import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle, Ban, Clock, Download, Eye, FileSpreadsheet, FileText, History, Lock, MapPin, Package, Search, Truck, X,
} from 'lucide-react';
import {
  EVENT_LABELS, PENDING_STATE, STATUS, dateOnly, dateTime, docLabel, duration, exportRows, limaToday, nd, num, post, qty, rq,
} from './rqModel';
import { Empty, EvidenceGallery, Field, FlowSteps, InfoGrid, PriorityBadge, ReasonDialog, Section, Segmented, StatusBadge, Tag, Waiting } from './RqUi';
import { DocumentDialog, PlacesPanel } from './RqPicking';
import RqLabelsPanel from './RqLabelsPanel';

const EMPTY = { q: '', status: '', priority: '', date_from: limaToday(-30), date_to: limaToday(), origin_id: '', dest_id: '' };

export default function RqHistory({ ctx }) {
  const { fail, openDetail, version, meta } = ctx;
  const [filters, setFilters] = useState(EMPTY);
  const [applied, setApplied] = useState(EMPTY);
  const [rows, setRows] = useState(null);
  const [warehouses, setWarehouses] = useState([]);
  useEffect(() => { rq('/api/warehouses').then(setWarehouses).catch(() => {}); }, []);
  useEffect(() => {
    const params = new URLSearchParams(Object.entries(applied).filter(([, value]) => value !== ''));
    params.set('limit', '1000');
    setRows(null);
    rq(`/api/rq?${params}`).then(setRows).catch(error => { fail(error); setRows([]); });
  }, [applied, version, fail]);

  function exportExcel() {
    exportRows(`RQ_historico_${limaToday()}.xlsx`, 'Histórico',
      ['RQ', 'Documento', 'Fecha registro', 'Registrado por', 'Origen', 'Destino', 'Prioridad', 'Fecha requerida', 'Estado', 'Líneas', 'SKU',
        'Solicitado', 'Preparado', 'Entregado', 'Bultos', 'Peso (kg)', 'Pendientes abiertos', 'Incidencias', 'Gestor picking', 'Cierre'],
      rows.map(row => [row.number, docLabel(row), dateTime(row.created_at), row.created_by, row.origin.label, row.dest.label, row.priority,
        row.required_date, row.status_label, row.lines, row.skus, row.requested_qty, row.prepared_qty, row.delivered_qty, row.packages,
        row.weight, row.open_pendings, row.incidents, row.picking?.user || '', row.closed_at ? `${dateTime(row.closed_at)} (${row.close_kind})` : '']))
      .catch(fail);
  }
  const set = key => event => setFilters({ ...filters, [key]: event.target.value });

  return <div className="rq-stack">
    <Section title="Búsqueda de RQ" icon={Search}>
      <form className="rq-grid rq-filters" onSubmit={event => { event.preventDefault(); setApplied(filters); }}>
        <Field label="RQ, GR, NT, solicitante o producto" wide><input value={filters.q} onChange={set('q')} placeholder="RQ-000012, T001-345, NT 889…"/></Field>
        <Field label="Desde"><input type="date" value={filters.date_from} onChange={set('date_from')}/></Field>
        <Field label="Hasta"><input type="date" value={filters.date_to} onChange={set('date_to')}/></Field>
        <Field label="Estado"><select value={filters.status} onChange={set('status')}><option value="">Todos</option>
          {Object.entries(meta.statuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></Field>
        <Field label="Prioridad"><select value={filters.priority} onChange={set('priority')}><option value="">Todas</option>
          {meta.priorities.map(priority => <option key={priority}>{priority}</option>)}</select></Field>
        <Field label="Origen"><select value={filters.origin_id} onChange={set('origin_id')}><option value="">Todos</option>
          {warehouses.map(w => <option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}</select></Field>
        <Field label="Destino"><select value={filters.dest_id} onChange={set('dest_id')}><option value="">Todos</option>
          {warehouses.map(w => <option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}</select></Field>
        <div className="rq-toolbar end">
          <button type="button" className="secondary" onClick={() => { setFilters(EMPTY); setApplied(EMPTY); }}><X size={15}/> Limpiar</button>
          <button type="submit" className="primary"><Search size={15}/> Buscar</button>
        </div>
      </form>
    </Section>
    <Section title="Resultados" icon={History} subtitle={rows ? `${rows.length} RQ${rows.length === 1000 ? ' (máximo mostrado; acota los filtros)' : ''}` : ''}
      actions={rows?.length > 0 && <button type="button" className="secondary" onClick={exportExcel}><FileSpreadsheet size={16}/> Exportar Excel</button>}>
      {!rows ? <Waiting/> : rows.length ? <div className="table-wrap rq-table"><table>
        <thead><tr><th>RQ</th><th>Documento</th><th>Registro</th><th>Origen → destino</th><th>Prioridad</th><th>Estado</th><th>Avance</th><th></th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.id}>
          <td data-label="RQ"><button type="button" className="rq-link" onClick={() => openDetail(row.id)}><b>{row.number}</b></button><small>{row.source}</small></td>
          <td data-label="Documento">{docLabel(row)}<small>{row.requester_area || row.requester_user || ''}</small></td>
          <td data-label="Registro">{dateTime(row.created_at)}<small>{row.created_by}</small></td>
          <td data-label="Ruta">{row.origin.label}<small>→ {row.dest.label}</small></td>
          <td data-label="Prioridad"><PriorityBadge priority={row.priority}/></td>
          <td data-label="Estado"><StatusBadge status={row.status}/>{row.open_pendings > 0 && <Tag color="#CA8A04">{row.open_pendings} pendiente(s)</Tag>}</td>
          <td data-label="Avance" className="rq-num">{qty(row.delivered_qty)} / {qty(row.requested_qty)}<small>{row.packages} bulto(s) · {num(row.weight, 2)} kg</small></td>
          <td className="rq-row-actions"><button type="button" className="secondary compact-btn" onClick={() => openDetail(row.id)}><Eye size={14}/> Ficha</button></td>
        </tr>)}</tbody></table></div> : <Empty icon={Search} title="Sin resultados" text="Ajusta el período o los filtros."/>}
    </Section>
  </div>;
}

const DETAIL_TABS = [['resumen', 'Resumen'], ['trazabilidad', 'Trazabilidad'], ['documentos', 'Documentos'], ['evidencias', 'Evidencias'],
  ['etiquetas', 'Etiquetas'], ['pendientes', 'Pendientes'], ['incidencias', 'Incidencias']];

export function RqDetail({ id, ctx, onClose }) {
  const { fail, notify, bump, meta } = ctx;
  const [detail, setDetail] = useState(null);
  const [tab, setTab] = useState('resumen');
  const [dialog, setDialog] = useState(null);
  const load = useCallback(() => rq(`/api/rq/${id}`).then(setDetail).catch(error => { fail(error); onClose?.(); }), [id, fail, onClose]);
  useEffect(() => { load(); }, [load]);
  if (!detail) return <Waiting/>;
  const open = !['CERRADO', 'ANULADO'].includes(detail.status);
  const counts = { documentos: detail.documents.length, evidencias: detail.evidences.length, etiquetas: detail.labels_data.length,
    pendientes: detail.pendings.length, incidencias: detail.incidents.length, trazabilidad: detail.events.length };

  return <div className="rq-detail">
    <header className="rq-detail-head">
      <div>
        <div className="rq-title-row"><h3>{detail.number}</h3><StatusBadge status={detail.status}/><PriorityBadge priority={detail.priority}/></div>
        <p>{docLabel(detail)} · registrado {dateTime(detail.created_at)} por {detail.created_by} · origen {detail.source}{detail.mrp && ctx.openMrp && <> · <button type="button" className="rq-link" onClick={() => ctx.openMrp(detail.mrp.id)}>Ver {detail.mrp.number} en el MRP</button></>}</p>
      </div>
      <div className="rq-toolbar">
        <button type="button" className="secondary compact-btn" onClick={() => detailPdf(detail).catch(fail)}><Download size={14}/> PDF</button>
        <button type="button" className="secondary compact-btn" onClick={() => detailExcel(detail).catch(fail)}><FileSpreadsheet size={14}/> Excel</button>
        {detail.closable && <button type="button" className="primary compact-btn" onClick={() => setDialog('close')}><Lock size={14}/> Cerrar RQ</button>}
        {open && meta.user.can.annul && <button type="button" className="secondary compact-btn rq-danger-text" onClick={() => setDialog('annul')}><Ban size={14}/> Anular</button>}
      </div>
    </header>
    <FlowSteps status={detail.status}/>
    {detail.status === 'ANULADO' && <p className="rq-banner danger"><Ban size={16}/> Anulado por {detail.annulled_by} el {dateTime(detail.annulled_at)}: {detail.annul_reason}</p>}
    {detail.status === 'CERRADO' && <p className="rq-banner success"><Lock size={16}/> Cerrado el {dateTime(detail.closed_at)} ({detail.close_kind}).</p>}
    <Segmented label="Secciones de la ficha" value={tab} onChange={setTab} options={DETAIL_TABS.map(([key, label]) => [key, label, counts[key]])}/>

    {tab === 'resumen' && <div className="rq-stack">
      <PlacesPanel rq={detail}/>
      <InfoGrid items={[['Fecha de emisión', dateOnly(detail.issue_date)], ['Fecha requerida', dateOnly(detail.required_date)],
        ['Inicio de traslado', dateOnly(detail.transfer_start_date)], ['Motivo de traslado', detail.transfer_reason],
        ['Área solicitante', detail.requester_area], ['Usuario solicitante', detail.requester_user], ['Centro de costos', detail.cost_center],
        ['RUC emisor', detail.issuer_ruc], ['Documentos relacionados', detail.related_documents],
        ['Remitente', detail.sender?.name], ['Destinatario', detail.recipient?.name],
        ['Modalidad de transporte', detail.transport?.modality], ['Transportista', detail.transport?.carrier], ['Placa', detail.transport?.plate], ['Conductor', detail.transport?.driver],
        ['Peso bruto declarado', detail.cargo?.weight], ['Observaciones', detail.observations]]}/>
      <div className="table-wrap rq-table rq-mini-table"><table>
        <thead><tr><th>Ítem</th><th>Código</th><th>Descripción</th><th>UM</th><th>Solicitado</th><th>Preparado</th><th>Despachado</th><th>Entregado</th><th>Anulado</th>
          <th title="Solicitado − preparado − anulado">No preparado</th><th title="Preparado − despachado">Pend. despacho</th><th title="Despachado − entregado">Pend. entrega</th></tr></thead>
        <tbody>{detail.detail.map(line => <tr key={line.id}>
          <td>{line.item}</td><td>{line.code}{line.master_mismatch && <AlertTriangle size={12} className="rq-warn-text" aria-label="Difiere del maestro"/>}</td>
          <td>{line.description}</td><td>{line.unit}</td><td className="rq-num">{qty(line.requested_qty)}</td><td className="rq-num">{qty(line.prepared_qty)}</td>
          <td className="rq-num">{qty(line.dispatched_qty)}</td><td className="rq-num">{qty(line.delivered_qty)}</td><td className="rq-num">{qty(line.annulled_qty)}</td>
          <td className={`rq-num${line.not_prepared_qty ? ' rq-warn-text' : ''}`}>{qty(line.not_prepared_qty)}</td>
          <td className={`rq-num${line.pending_dispatch_qty ? ' rq-warn-text' : ''}`}>{qty(line.pending_dispatch_qty)}</td>
          <td className={`rq-num${line.pending_delivery_qty ? ' rq-warn-text' : ''}`}>{qty(line.pending_delivery_qty)}</td>
        </tr>)}</tbody></table></div>
      <OperationsSummary detail={detail}/>
    </div>}

    {tab === 'trazabilidad' && <Timeline detail={detail}/>}
    {tab === 'documentos' && <div className="rq-stack">
      <div className="table-wrap rq-table rq-mini-table"><table><thead><tr><th>Tipo</th><th>Referencia</th><th>Archivo / valor</th><th>Registrado</th><th></th></tr></thead>
        <tbody>{detail.documents.map(doc => <tr key={doc.id}><td>{doc.kind}</td><td>{nd(doc.reference)}</td><td>{doc.filename || <code className="rq-raw">{doc.raw_value}</code>}</td>
          <td>{doc.created_by}<small>{dateTime(doc.created_at)}</small></td>
          <td>{doc.has_file && <button type="button" className="secondary compact-btn" onClick={() => setDialog('doc')}><FileText size={14}/> Ver</button>}</td></tr>)}</tbody></table></div>
      <button type="button" className="secondary" onClick={() => setDialog('doc')}><FileText size={15}/> Ver / adjuntar documento original</button>
    </div>}
    {tab === 'evidencias' && <EvidenceGallery evidences={detail.evidences}/>}
    {tab === 'etiquetas' && <div className="rq-stack">
      <RqLabelsPanel labels={detail.labels_data} ctx={ctx} onPrinted={load} title="Etiquetas vigentes"/>
      <div className="table-wrap rq-table rq-mini-table"><table><thead><tr><th>Bulto</th><th>Estado</th><th>Versiones</th><th>Impresiones</th><th>Despacho / recepción</th></tr></thead>
        <tbody>{detail.packages.map(pkg => <tr key={pkg.id}><td><b>{pkg.code}</b><small>{pkg.weight ? `${num(pkg.weight, 2)} kg` : ''}</small></td>
          <td><Tag color={pkg.status === 'INVALIDADO' ? '#94A3B8' : pkg.status === 'ENTREGADO' ? '#16A34A' : pkg.status === 'DESPACHADO' ? '#EA580C' : '#0D9488'}>{pkg.status}</Tag></td>
          <td>{pkg.labels.map(label => <small key={label.id}>v{label.version} · {label.status}{label.invalidated_reason ? ` (${label.invalidated_reason})` : ''}</small>)}</td>
          <td>{pkg.labels.flatMap(label => label.prints).map((print, index) => <small key={index}>{print.kind} · {print.user} · {dateTime(print.created_at)}{print.reason ? ` · ${print.reason}` : ''}</small>)}
            {!pkg.labels.some(label => label.prints.length) && '—'}</td>
          <td>{pkg.dispatched_at ? <small>Salida {dateTime(pkg.dispatched_at)}</small> : '—'}{pkg.received_at && <small>Recibido {dateTime(pkg.received_at)}</small>}</td></tr>)}</tbody></table></div>
    </div>}
    {tab === 'pendientes' && (detail.pendings.length ? <div className="table-wrap rq-table rq-mini-table"><table>
      <thead><tr><th>Código</th><th>Tipo</th><th>Ítem</th><th>Producto</th><th>Cantidad</th><th>Atendido</th><th>Anulado</th><th>Saldo</th><th>Motivo</th><th>Estado</th><th>Antigüedad</th></tr></thead>
      <tbody>{detail.pendings.map(p => <tr key={p.id}><td><b>{p.code}</b></td><td>{p.kind.replace('_', ' ')}</td><td>{p.item}</td><td>{p.product_code}<small>{p.description}</small></td>
        <td className="rq-num">{qty(p.qty)}</td><td className="rq-num">{qty(p.attended_qty)}</td><td className="rq-num">{qty(p.annulled_qty)}</td><td className="rq-num"><b>{qty(p.balance)}</b></td>
        <td>{p.reason_code}<small>{p.reason}{p.annul_reason ? ` · Anulado: ${p.annul_reason}` : ''}</small></td>
        <td><Tag color={PENDING_STATE[p.status]?.color}>{PENDING_STATE[p.status]?.label || p.status}</Tag></td><td>{duration(p.age_seconds)}</td></tr>)}</tbody></table></div>
      : <Empty icon={Clock} title="Sin pendientes"/>)}
    {tab === 'incidencias' && (detail.incidents.length ? <div className="table-wrap rq-table rq-mini-table"><table>
      <thead><tr><th>Código</th><th>Incidencia</th><th>Etapa</th><th>Ítem</th><th>Detalle</th><th>Registrado</th></tr></thead>
      <tbody>{detail.incidents.map(inc => <tr key={inc.id}><td><Tag color="#DC2626">{inc.code}</Tag></td><td>{inc.label}</td><td>{inc.stage}</td><td>{nd(inc.item)}</td>
        <td>{inc.detail}</td><td>{inc.user}<small>{dateTime(inc.created_at)}</small></td></tr>)}</tbody></table></div>
      : <Empty icon={AlertTriangle} title="Sin incidencias"/>)}

    {dialog === 'doc' && <DocumentDialog rq={detail} onClose={() => setDialog(null)} fail={fail} onUploaded={load}/>}
    {dialog === 'close' && <ReasonDialog title={`Cerrar ${detail.number}`} label="Comentario de cierre" confirmLabel="Cerrar RQ definitivamente"
      subtitle="El cierre es definitivo."
      onClose={() => setDialog(null)} onConfirm={async ({ reason }) => { await post(`/api/rq/${detail.id}/close`, { reason }); notify(`${detail.number} cerrado.`); bump(); load(); }}/>}
    {dialog === 'annul' && <ReasonDialog title={`Anular ${detail.number}`} tone="danger" confirmLabel="Anular RQ"
      subtitle="El registro se conserva para consulta." onClose={() => setDialog(null)}
      onConfirm={async ({ reason }) => { await post(`/api/rq/${detail.id}/annul`, { reason }); notify(`${detail.number} anulado.`); bump(); load(); }}/>}
  </div>;
}

function OperationsSummary({ detail }) {
  if (!detail.pickings.length && !detail.schedules.length) return null;
  return <div className="rq-columns">
    <Section title="Operaciones" icon={Package}>
      <ul className="rq-op-list">{detail.pickings.map(picking => {
        const packing = detail.packings.find(p => p.picking_id === picking.id);
        return <li key={picking.id}>
          <b>Picking {picking.op_code || `#${picking.sequence}`}</b> · {picking.user} · <StatusBadge status={picking.status === 'FINALIZADO' ? 'PICKING_FINALIZADO' : picking.status} label={picking.status.replace('_', ' ')}/>
          <small>Inicio {dateTime(picking.started_at)} · fin {dateTime(picking.finished_at)} · efectivo {duration(picking.effective_seconds)} · pausas {duration(picking.paused_seconds)}</small>
          {picking.partial && <small>Parcial{picking.partial_authorized_by ? `, autorizado por ${picking.partial_authorized_by} (${dateTime(picking.partial_authorized_at)})` : ', pendiente de autorización'}</small>}
          {packing && <small>Packing {packing.user} · {packing.status} · {packing.packages_count} bulto(s) · {num(packing.gross_weight, 2)} kg · efectivo {duration(packing.effective_seconds)}</small>}
        </li>;
      })}</ul>
    </Section>
    <Section title="Despachos" icon={Truck}>
      {detail.schedules.length ? <ul className="rq-op-list">{detail.schedules.map(s => {
        const delivery = detail.deliveries.find(d => d.schedule_item_id === s.item_id);
        return <li key={s.item_id}><b>{s.number}</b> · {s.status.replace('_', ' ')}
          <small>Programado {dateTime(s.scheduled_departure)} · salida {dateTime(s.departed_at)} · {s.vehicle || 'N/D'} · {s.driver || 'N/D'}</small>
          {s.history.length > 0 && <small>{s.history.length} reprogramación(es)</small>}
          {delivery && <small><MapPin size={11}/> Recibido por {delivery.receiver} el {dateTime(delivery.received_at)} ({delivery.status})</small>}
        </li>;
      })}</ul> : <Empty icon={Truck} title="Aún sin programación"/>}
    </Section>
  </div>;
}

function Timeline({ detail }) {
  const first = detail.events[0]?.created_at;
  return <ol className="rq-timeline">{detail.events.map((event, index) => {
    const previous = detail.events[index - 1]?.created_at;
    const gap = previous ? (new Date(event.created_at) - new Date(previous)) / 1000 : null;
    return <li key={event.id} className={event.event === 'ANULACION' || event.event === 'INCIDENCIA' ? 'danger' : event.event === 'CIERRE' ? 'success' : ''}>
      <b>{EVENT_LABELS[event.event] || event.event}</b>
      {event.to_status && <span className="rq-timeline-status">{STATUS[event.from_status]?.label || event.from_status || '—'} → {STATUS[event.to_status]?.label || event.to_status}</span>}
      {event.details && <p>{event.details}</p>}
      <small>{dateTime(event.created_at, true)} · {event.user}{gap !== null && gap > 0 ? ` · +${duration(gap)}` : ''}{first && index ? ` · T+${duration((new Date(event.created_at) - new Date(first)) / 1000)}` : ''}</small>
    </li>;
  })}</ol>;
}

async function detailExcel(detail) {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  const sheet = (name, rows) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), name);
  sheet('Ficha', [['RQ', detail.number], ['Documento', docLabel(detail)], ['Estado', detail.status_label], ['Prioridad', detail.priority],
    ['Origen', detail.origin.label], ['Destino', detail.dest.label], ['Registrado', dateTime(detail.created_at)], ['Registrado por', detail.created_by],
    ['Fecha requerida', detail.required_date], ['Cierre', detail.closed_at ? dateTime(detail.closed_at) : '']]);
  sheet('Detalle', [['Ítem', 'Código', 'Descripción', 'UM', 'Solicitado', 'Preparado', 'Despachado', 'Entregado', 'Anulado', 'No preparado', 'Pend. despacho', 'Pend. entrega'],
    ...detail.detail.map(l => [l.item, l.code, l.description, l.unit, l.requested_qty, l.prepared_qty, l.dispatched_qty, l.delivered_qty, l.annulled_qty,
      l.not_prepared_qty, l.pending_dispatch_qty, l.pending_delivery_qty])]);
  sheet('Trazabilidad', [['Fecha-hora (Lima)', 'Evento', 'De', 'A', 'Usuario', 'Detalle'],
    ...detail.events.map(e => [dateTime(e.created_at, true), EVENT_LABELS[e.event] || e.event, e.from_status, e.to_status, e.user, e.details])]);
  sheet('Pendientes', [['Código', 'Tipo', 'Ítem', 'Producto', 'Cantidad', 'Saldo', 'Motivo', 'Estado'],
    ...detail.pendings.map(p => [p.code, p.kind, p.item, p.product_code, p.qty, p.balance, `${p.reason_code} ${p.reason}`, p.status])]);
  sheet('Bultos', [['Bulto', 'Estado', 'Peso', 'Salida', 'Recepción'], ...detail.packages.map(p => [p.code, p.status, p.weight, dateTime(p.dispatched_at), dateTime(p.received_at)])]);
  XLSX.writeFile(wb, `${detail.number}.xlsx`);
}

async function detailPdf(detail) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.setTextColor(18, 52, 81);
  doc.text(`Ficha ${detail.number}`, 14, 16);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(40, 40, 40);
  doc.text(`${docLabel(detail)} · Estado: ${detail.status_label} · Prioridad: ${detail.priority} · Generado: ${dateTime(new Date().toISOString())} (hora de Lima)`, 14, 22);
  autoTable(doc, { startY: 27, theme: 'plain', styles: { fontSize: 8.5, cellPadding: 1 }, body: [
    ['Origen', detail.origin.label, 'Destino', detail.dest.label],
    ['Dirección destino', detail.dest.address || 'N/D', 'Responsable', detail.dest.responsible || 'N/D'],
    ['Registrado', `${dateTime(detail.created_at)} · ${detail.created_by}`, 'Fecha requerida', detail.required_date || 'N/D'],
    ['Solicitante', [detail.requester_area, detail.requester_user].filter(Boolean).join(' · ') || 'N/D', 'Cierre', detail.closed_at ? dateTime(detail.closed_at) : '—'],
  ] });
  autoTable(doc, { theme: 'grid', headStyles: { fillColor: [18, 52, 81] }, styles: { fontSize: 7.5 },
    head: [['Ítem', 'Código', 'Descripción', 'UM', 'Solic.', 'Prep.', 'Desp.', 'Entr.', 'Anul.']],
    body: detail.detail.map(l => [l.item, l.code, l.description, l.unit, qty(l.requested_qty), qty(l.prepared_qty), qty(l.dispatched_qty), qty(l.delivered_qty), qty(l.annulled_qty)]) });
  autoTable(doc, { theme: 'striped', headStyles: { fillColor: [100, 116, 139] }, styles: { fontSize: 7.5 },
    head: [['Fecha-hora', 'Evento', 'Usuario', 'Detalle']],
    body: detail.events.map(e => [dateTime(e.created_at, true), EVENT_LABELS[e.event] || e.event, e.user, e.details]) });
  doc.save(`Ficha_${detail.number}.pdf`);
}
