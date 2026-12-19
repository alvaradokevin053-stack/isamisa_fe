import React, { useMemo, useState } from 'react';
import { AlertTriangle, ArrowDownUp, ArrowRight, Clock, Eye, Flag, Inbox, Loader2, Play, Search } from 'lucide-react';
import { PRIORITY, dateOnly, dateTime, docLabel, duration, limaToday, patch, post, rq } from './rqModel';
import { Empty, Kpi, PriorityBadge, ReasonDialog, Segmented, StatusBadge, usePolling, Waiting } from './RqUi';

export default function RqQueue({ ctx }) {
  const { meta, fail, notify, bump, go, openDetail } = ctx;
  const [rows, setRows] = useState(null);
  const [loadedAt, setLoadedAt] = useState(Date.now());
  const [priority, setPriority] = useState('TODAS');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(null);
  const [dialog, setDialog] = useState(null);
  const supervisor = meta.user.supervisor;

  usePolling(() => rq('/api/rq/queue').then(data => { setRows(data); setLoadedAt(Date.now()); }).catch(fail), 30);
  const reload = () => rq('/api/rq/queue').then(data => { setRows(data); setLoadedAt(Date.now()); bump(); }).catch(fail);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (rows || []).filter(row => (priority === 'TODAS' || row.priority === priority) && (!term ||
      [row.number, row.gr_number, row.nt_number, row.origin.label, row.dest.label, row.requester_user, row.requester_area]
        .some(value => String(value || '').toLowerCase().includes(term))));
  }, [rows, priority, search]);

  if (!rows) return <Waiting text="Cargando la cola de atención…"/>;
  const today = limaToday();
  const counts = Object.fromEntries(Object.keys(PRIORITY).map(key => [key, rows.filter(row => row.priority === key).length]));
  const overdue = rows.filter(row => row.required_date && row.required_date < today).length;
  const oldest = rows.reduce((max, row) => Math.max(max, row.queue_seconds || 0), 0);
  const criticalWaiting = rows.filter(row => row.priority === 'CRITICA');

  async function processRq(row) {
    setBusy(row.id);
    try {
      const result = await post(`/api/rq/${row.id}/process`);
      notify(`${row.number}: picking iniciado y asignado a ti. El cronómetro corre desde ahora.`);
      bump();
      go('picking', { pickingId: result.picking_id });
    } catch (error) { fail(error); reload(); }
    finally { setBusy(null); }
  }

  return <div className="rq-stack">
    <div className="rq-kpis">
      <Kpi icon={Inbox} label="RQ en cola" value={rows.length} hint="Emitidos sin iniciar picking" color="#64748B"/>
      {Object.entries(PRIORITY).map(([key, value]) => <Kpi key={key} icon={Flag} label={value.label} value={counts[key]} color={value.color}
        active={priority === key} onClick={() => setPriority(priority === key ? 'TODAS' : key)} hint={value.hint}/>)}
      <Kpi icon={AlertTriangle} label="Fecha requerida vencida" value={overdue} color="#DC2626"/>
      <Kpi icon={Clock} label="Mayor espera" value={duration(oldest)} color="#CA8A04"/>
    </div>
    {criticalWaiting.length > 0 && <div className="rq-banner danger" role="alert"><AlertTriangle size={18}/>
      <span><b>{criticalWaiting.length} RQ crítico(s) sin atender.</b> Riesgo de paralización: {criticalWaiting.slice(0, 4).map(row => row.number).join(', ')}.</span></div>}
    <div className="rq-toolbar">
      <div className="product-search"><Search size={16}/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Buscar RQ, GR, NT, almacén o solicitante"/></div>
      <Segmented label="Filtrar por prioridad" value={priority} onChange={setPriority}
        options={[['TODAS', 'Todas', rows.length], ...Object.entries(PRIORITY).map(([key, value]) => [key, value.label, counts[key]])]}/>
    </div>
    <p className="rq-note"><ArrowDownUp size={14}/> Orden: prioridad, fecha requerida y antigüedad.</p>
    <div className="table-wrap rq-table rq-sticky"><table>
      <thead><tr><th>#</th><th>RQ</th><th>GR / NT</th><th>Emisión · registro</th><th>Origen → destino</th><th>SKU · líneas</th><th>Prioridad</th><th>En cola</th><th>Requerida</th><th>Estado</th><th></th></tr></thead>
      <tbody>{visible.map((row, index) => {
        const late = row.required_date && row.required_date < today;
        const waited = (row.queue_seconds || 0) + (Date.now() - loadedAt) / 1000;
        return <tr key={row.id} className={row.priority === 'CRITICA' ? 'rq-row-critical' : ''}>
          <td data-label="#"><b>{index + 1}</b>{row.queue_rank && <small title="Posición fijada por supervisor">fijada</small>}</td>
          <td data-label="RQ"><button type="button" className="rq-link" onClick={() => openDetail(row.id)}>{row.number}</button><small>{row.source}</small></td>
          <td data-label="GR / NT">{docLabel(row)}</td>
          <td data-label="Emisión · registro">{dateOnly(row.issue_date)}<small>{dateTime(row.created_at)}</small></td>
          <td data-label="Origen → destino"><span className="rq-route">{row.origin.label}<ArrowRight size={13}/><b>{row.dest.label}</b></span></td>
          <td data-label="SKU · líneas" className="rq-num">{row.skus} · {row.lines}</td>
          <td data-label="Prioridad"><PriorityBadge priority={row.priority}/></td>
          <td data-label="En cola" className="rq-num">{duration(waited)}</td>
          <td data-label="Requerida" className={late ? 'rq-late' : ''}>{dateOnly(row.required_date)}{late && <small>Vencida</small>}</td>
          <td data-label="Estado"><StatusBadge status={row.status}/></td>
          <td className="rq-row-actions">
            {supervisor && <>
              <button type="button" className="secondary compact-btn" title="Cambiar prioridad" onClick={() => setDialog({ kind: 'priority', row })}><Flag size={14}/></button>
              <button type="button" className="secondary compact-btn" title="Fijar posición en la cola" onClick={() => setDialog({ kind: 'rank', row })}><ArrowDownUp size={14}/></button>
            </>}
            <button type="button" className="secondary compact-btn" title="Ver detalle" onClick={() => openDetail(row.id)}><Eye size={14}/></button>
            <button type="button" className="primary rq-process" disabled={busy !== null} onClick={() => processRq(row)}>
              {busy === row.id ? <Loader2 size={15} className="spin"/> : <Play size={15}/>} PROCESAR</button>
          </td>
        </tr>;
      })}
      {!visible.length && <tr><td colSpan={11}><Empty icon={Inbox} title="No hay RQ en cola"/></td></tr>}
      </tbody></table></div>
    {dialog?.kind === 'priority' && <PriorityDialog row={dialog.row} onClose={() => setDialog(null)}
      onSave={async payload => { await patch(`/api/rq/${dialog.row.id}/priority`, payload); notify(`Prioridad de ${dialog.row.number} actualizada.`); reload(); }}/>}
    {dialog?.kind === 'rank' && <ReasonDialog title={`Posición de ${dialog.row.number}`} subtitle="Vacío = orden automático."
      label="Justificación" confirmLabel="Guardar orden"
      extra={<label className="field"><span>Posición en la cola</span><input type="number" min="1" id="rq-rank" defaultValue={dialog.row.queue_rank || ''}/></label>}
      onClose={() => setDialog(null)}
      onConfirm={async ({ reason }) => {
        const value = document.getElementById('rq-rank').value;
        await patch(`/api/rq/${dialog.row.id}/queue-rank`, { rank: value ? Number(value) : null, reason });
        notify('Orden de la cola actualizado.'); reload();
      }}/>}
  </div>;
}

function PriorityDialog({ row, onSave, onClose }) {
  const [value, setValue] = useState(row.priority);
  return <ReasonDialog title={`Prioridad de ${row.number}`} label="Justificación"
    confirmLabel="Cambiar prioridad" onClose={onClose} onConfirm={({ reason }) => onSave({ priority: value, reason })}
    extra={<div className="rq-priority-picker" role="radiogroup" aria-label="Prioridad">{Object.entries(PRIORITY).map(([key, meta]) =>
      <button type="button" key={key} role="radio" aria-checked={value === key} className={value === key ? 'selected' : ''} style={{ '--c': meta.color }}
        onClick={() => setValue(key)}><b>{meta.label}</b><small>{meta.hint}</small></button>)}</div>}/>;
}
