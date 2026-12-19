import React, { useMemo, useState } from 'react';
import { Ban, CalendarDays, Download, Eye, Hourglass, PackageSearch, PlayCircle, Search, UserRound } from 'lucide-react';
import { PENDING_STATE, dateOnly, dateTime, docLabel, duration, exportRows, patch, post, qty, rq } from './rqModel';
import { Dialog, Empty, Field, Kpi, PriorityBadge, ReasonDialog, Segmented, Tag, usePolling, Waiting } from './RqUi';

export default function RqPendings({ ctx }) {
  const { fail, notify, bump, go, openDetail, meta } = ctx;
  const [status, setStatus] = useState('abiertos');
  const [rows, setRows] = useState(null);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(new Set());
  const [dialog, setDialog] = useState(null);
  const load = () => rq(`/api/rq/pendings?status=${status}`).then(setRows).catch(fail);
  usePolling(load, 60, [status]);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (rows || []).filter(row => !term || [row.code, row.rq.number, row.product_code, row.description, row.rq.dest.label, row.rq.gr_number, row.rq.nt_number]
      .some(value => String(value || '').toLowerCase().includes(term)));
  }, [rows, search]);
  if (!rows) return <Waiting text="Cargando pendientes…"/>;
  const openRows = rows.filter(row => row.status === 'ABIERTO');
  const selectedRows = openRows.filter(row => selected.has(row.id));
  const selectedRq = new Set(selectedRows.map(row => row.rq_id));
  const ready = rows.filter(row => row.stock_ready && row.status === 'ABIERTO');

  async function regularize() {
    const rqId = selectedRows[0].rq_id;
    try {
      const result = await post(`/api/rq/${rqId}/regularize`, { pending_ids: selectedRows.map(row => row.id) });
      notify('Picking de regularización iniciado y asignado a ti. Los saldos quedaron reservados.');
      bump(); setSelected(new Set());
      go('picking', { pickingId: result.picking_id });
    } catch (error) { fail(error); load(); }
  }
  function toggle(row) {
    setSelected(current => {
      const next = new Set(current);
      if (next.has(row.id)) next.delete(row.id);
      else {
        // Una regularización por RQ y un pendiente por línea.
        [...next].forEach(id => { const other = rows.find(item => item.id === id); if (other && (other.rq_id !== row.rq_id || other.rq_line_id === row.rq_line_id)) next.delete(id); });
        next.add(row.id);
      }
      return next;
    });
  }

  return <div className="rq-stack">
    <div className="rq-kpis">
      <Kpi icon={Hourglass} label="Pendientes abiertos" value={openRows.length} color="#DC2626" hint="Saldos por línea"/>
      <Kpi icon={PlayCircle} label="En preparación" value={rows.filter(row => row.status === 'EN_PREPARACION').length} color="#2563EB" hint="Reservados en una regularización"/>
      <Kpi icon={PackageSearch} label="Con stock disponible" value={ready.length} color="#16A34A" hint="Se pueden regularizar ahora"/>
      <Kpi icon={CalendarDays} label="Mayor antigüedad" value={duration(Math.max(0, ...openRows.map(row => row.age_seconds || 0)))} color="#CA8A04"/>
    </div>
    <div className="rq-toolbar">
      <div className="product-search"><Search size={16}/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Buscar pendiente, RQ, producto o destino"/></div>
      <Segmented label="Estado del pendiente" value={status} onChange={value => { setRows(null); setSelected(new Set()); setStatus(value); }}
        options={[['abiertos', 'Abiertos'], ['ATENDIDO', 'Atendidos'], ['ANULADO', 'Anulados']]}/>
      <button type="button" className="secondary" onClick={() => exportRows('Pendientes_RQ.xlsx', 'Pendientes', ['Pendiente', 'RQ', 'GR/NT', 'Origen', 'Destino', 'Código', 'Descripción', 'UM', 'Solicitado', 'Preparado', 'Despachado', 'Entregado', 'Saldo', 'Tipo', 'Motivo', 'Estado', 'Generado', 'Responsable', 'Fecha estimada'],
        visible.map(row => [row.code, row.rq.number, docLabel(row.rq), row.rq.origin.label, row.rq.dest.label, row.product_code, row.description, row.unit, row.requested_qty, row.prepared_qty,
          row.dispatched_qty, row.delivered_qty, row.balance, row.kind, row.reason, row.status, dateTime(row.created_at), row.responsible, row.estimated_date])).catch(fail)}><Download size={16}/> Excel</button>
    </div>
    {status === 'abiertos' && <div className="rq-selection-bar">
      <span>{selectedRows.length ? `${selectedRows.length} saldo(s) de ${selectedRows[0].rq.number} seleccionados` : 'Selecciona saldos de un mismo RQ para regularizar.'}</span>
      <button type="button" className="primary" disabled={!selectedRows.length || selectedRq.size !== 1} onClick={regularize}><PlayCircle size={16}/> Regularizar (nuevo picking)</button>
    </div>}
    <div className="table-wrap rq-table rq-sticky"><table>
      <thead><tr>{status === 'abiertos' && <th></th>}<th>Pendiente</th><th>RQ base · GR/NT</th><th>Origen → destino</th><th>Producto</th><th>Solic.</th><th>Prep.</th><th>Desp.</th><th>Entr.</th><th>Saldo</th><th>Motivo</th><th>Antigüedad</th><th>Responsable · fecha est.</th><th>Estado</th><th></th></tr></thead>
      <tbody>{visible.map(row => {
        const state = PENDING_STATE[row.status] || { label: row.status, color: '#64748B' };
        return <tr key={row.id}>
          {status === 'abiertos' && <td><input type="checkbox" className="rq-check" disabled={row.status !== 'ABIERTO'} checked={selected.has(row.id)} onChange={() => toggle(row)} aria-label={`Seleccionar ${row.code}`}/></td>}
          <td data-label="Pendiente"><b>{row.code}</b><small>{row.kind === 'NO_ENTREGADO' ? 'Pendiente de entrega' : 'No preparado'}</small></td>
          <td data-label="RQ"><button type="button" className="rq-link" onClick={() => openDetail(row.rq_id)}>{row.rq.number}</button><small>{docLabel(row.rq)}</small><PriorityBadge priority={row.rq.priority}/></td>
          <td data-label="Ruta">{row.rq.origin.label}<small>→ <b>{row.rq.dest.label}</b></small></td>
          <td data-label="Producto"><b>{row.product_code}</b><small>Ítem {row.item} · {row.description}</small></td>
          <td className="rq-num">{qty(row.requested_qty)}</td><td className="rq-num">{qty(row.prepared_qty)}</td><td className="rq-num">{qty(row.dispatched_qty)}</td><td className="rq-num">{qty(row.delivered_qty)}</td>
          <td data-label="Saldo" className="rq-num"><b>{qty(row.balance)}</b> {row.unit}{row.stock_ready && row.status === 'ABIERTO' && <Tag color="#16A34A">Stock disponible ({qty(row.stock_available)})</Tag>}</td>
          <td data-label="Motivo">{row.reason_code && <b>{row.reason_code}</b>}<small>{row.reason || '—'}</small>{row.annul_reason && <small>Anulación: {row.annul_reason} ({row.annulled_by})</small>}</td>
          <td data-label="Antigüedad">{duration(row.age_seconds)}<small>{dateTime(row.created_at)}</small></td>
          <td data-label="Responsable"><button type="button" className="rq-link" onClick={() => setDialog({ kind: 'plan', row })} disabled={!['ABIERTO', 'EN_PREPARACION'].includes(row.status)}>
            <UserRound size={13}/> {row.responsible || 'Asignar'}</button><small>{row.estimated_date ? dateOnly(row.estimated_date) : 'Sin fecha'}</small></td>
          <td data-label="Estado"><Tag color={state.color}>{state.label}</Tag></td>
          <td className="rq-row-actions">
            <button type="button" className="secondary compact-btn" onClick={() => openDetail(row.rq_id)} title="Ver RQ"><Eye size={14}/></button>
            {row.status === 'ABIERTO' && meta.user.can.annul_pending && <button type="button" className="secondary compact-btn rq-danger-text" title="Anular saldo (requiere aprobación)"
              onClick={() => setDialog({ kind: 'annul', row })}><Ban size={14}/></button>}
          </td>
        </tr>;
      })}
      {!visible.length && <tr><td colSpan={15}><Empty icon={Hourglass} title="Sin pendientes"/></td></tr>}
      </tbody></table></div>
    {dialog?.kind === 'annul' && <ReasonDialog title={`Anular saldo ${dialog.row.code}`} tone="danger" confirmLabel="Anular saldo"
      subtitle={`${qty(dialog.row.balance)} ${dialog.row.unit} de ${dialog.row.product_code}`}
      label="Motivo y aprobación" onClose={() => setDialog(null)}
      onConfirm={async ({ reason }) => { await post(`/api/rq/pendings/${dialog.row.id}/annul`, { reason }); notify(`Saldo ${dialog.row.code} anulado.`); bump(); load(); }}/>}
    {dialog?.kind === 'plan' && <PlanDialog row={dialog.row} onClose={() => setDialog(null)}
      onSave={async body => { await patch(`/api/rq/pendings/${dialog.row.id}`, body); notify('Planificación del pendiente guardada.'); load(); }}/>}
  </div>;
}

function PlanDialog({ row, onSave, onClose }) {
  const [form, setForm] = useState({ responsible: row.responsible || '', estimated_date: row.estimated_date || '' });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  return <ReasonDialogShell title={`Planificar ${row.code}`} onClose={onClose} busy={busy} problem={problem}
    onSubmit={async () => { setBusy(true); try { await onSave(form); onClose(); } catch (error) { setProblem(error.message); setBusy(false); } }}>
    <Field label="Responsable"><input value={form.responsible} onChange={event => setForm({ ...form, responsible: event.target.value })}/></Field>
    <Field label="Fecha estimada de atención"><input type="date" value={form.estimated_date} onChange={event => setForm({ ...form, estimated_date: event.target.value })}/></Field>
  </ReasonDialogShell>;
}

function ReasonDialogShell({ title, onClose, onSubmit, busy, problem, children }) {
  return <Dialog title={title} onClose={onClose} busy={busy} size="sm">
    <form className="rq-form-stack" onSubmit={event => { event.preventDefault(); onSubmit(); }}>
      {children}
      {problem && <p className="rq-error">{problem}</p>}
      <div className="rq-dialog-foot inline"><button type="button" className="secondary" onClick={onClose}>Cancelar</button><button type="submit" className="primary" disabled={busy}>Guardar</button></div>
    </form>
  </Dialog>;
}
