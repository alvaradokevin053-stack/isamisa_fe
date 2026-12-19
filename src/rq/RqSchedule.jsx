import React, { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, Ban, CalendarClock, CalendarPlus, Clock, Eye, FileText, History, Loader2, MapPin, PackageCheck, Truck } from 'lucide-react';
import { dateTime, docLabel, duration, fromLimaInput, limaInput, limaToday, num, post, rq } from './rqModel';
import { Dialog, Empty, Field, Kpi, PriorityBadge, ReasonDialog, Section, Segmented, Tag, usePolling, Waiting } from './RqUi';

export const SCHEDULE_STATE = {
  PROGRAMADO: { label: 'Programado', color: '#CA8A04' }, EN_RUTA: { label: 'En ruta', color: '#EA580C' },
  ENTREGADO: { label: 'Entregado', color: '#16A34A' }, ANULADO: { label: 'Anulado', color: '#94A3B8' },
};

export async function routeSheetPdf(schedule) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' });
  const logo = await fetch('/grupo-isamisa-logo.png').then(r => r.ok ? r.blob() : null).then(blob => blob && new Promise(resolve => {
    const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.readAsDataURL(blob);
  })).catch(() => null);
  if (logo) doc.addImage(logo, 'PNG', 12, 8, 38, 14);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.setTextColor(18, 52, 81);
  doc.text(`Hoja de ruta ${schedule.number}`, 285, 14, { align: 'right' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(40, 40, 40);
  doc.text([`Salida programada: ${dateTime(schedule.scheduled_departure)}   ·   Entrega estimada: ${schedule.estimated_delivery || 'N/D'}`,
    `Unidad: ${schedule.vehicle || 'N/D'}   ·   Conductor: ${schedule.driver || 'N/D'}   ·   Transportista: ${schedule.carrier || 'N/D'}   ·   Modalidad: ${schedule.modality}`,
    `Responsable de programación: ${schedule.created_by}   ·   Registrado: ${dateTime(schedule.created_at)}`], 12, 29);
  const items = schedule.items.filter(item => item.status !== 'RETIRADO');
  autoTable(doc, {
    startY: 44, theme: 'grid', headStyles: { fillColor: [18, 52, 81] }, styles: { fontSize: 8.5 },
    head: [['#', 'RQ', 'GR / NT', 'Origen', 'Destino', 'Dirección de destino', 'Responsable', 'Bultos', 'Peso (kg)', 'Recibido por / firma']],
    body: items.map((item, index) => {
      const packages = schedule.packages.filter(p => p.packing_id === item.packing_id && p.status !== 'INVALIDADO');
      return [index + 1, `${item.rq?.number}${item.op_code ? ` · ${item.op_code}` : ''}`, docLabel(item.rq), item.rq?.origin.label, item.rq?.dest.label,
        item.rq?.dest.address || 'N/D', [item.rq?.dest.responsible, item.rq?.dest.phone].filter(Boolean).join(' · ') || 'N/D', packages.length, num(item.gross_weight, 2), ''];
    }),
    foot: [['', '', '', '', '', '', 'Totales', schedule.totals.packages, num(schedule.totals.weight, 2), '']],
  });
  const y = doc.lastAutoTable.finalY + 8;
  doc.setFontSize(8.5);
  doc.text(`Bultos: ${schedule.packages.filter(p => p.status !== 'INVALIDADO').map(p => p.code).join(', ')}`, 12, y, { maxWidth: 270 });
  doc.line(30, 190, 100, 190); doc.line(190, 190, 260, 190);
  doc.text('Despachado por', 65, 195, { align: 'center' }); doc.text('Conductor / transportista', 225, 195, { align: 'center' });
  doc.save(`Hoja_de_ruta_${schedule.number}.pdf`);
}

export default function RqSchedule({ ctx }) {
  const { fail, notify, bump, go, openDetail, meta } = ctx;
  const [candidates, setCandidates] = useState(null);
  const [schedules, setSchedules] = useState([]);
  const [selected, setSelected] = useState(new Set());
  const [view, setView] = useState('PROGRAMADO');
  const [form, setForm] = useState(() => ({ scheduled_departure: limaInput(Date.now() + 2 * 3600000), estimated_delivery: limaToday(1), modality: 'PROPIO', vehicle: '', driver: '', carrier: '', observations: '' }));
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(null);
  const load = () => Promise.all([rq('/api/rq/schedules/candidates'), rq(`/api/rq/schedules?status=${view}`)])
    .then(([c, s]) => { setCandidates(c); setSchedules(s); }).catch(fail);
  usePolling(load, 45, [view]);

  const groups = useMemo(() => {
    const map = new Map();
    (candidates || []).forEach(row => {
      const key = row.rq.dest.warehouse_id + ':' + (row.rq.dest.subwarehouse_id || '');
      if (!map.has(key)) map.set(key, { key, dest: row.rq.dest, rows: [] });
      map.get(key).rows.push(row);
    });
    return [...map.values()];
  }, [candidates]);
  if (!candidates) return <Waiting/>;
  const chosen = candidates.filter(row => selected.has(row.packing_id));
  const totals = { packages: chosen.reduce((s, r) => s + r.packages, 0), weight: chosen.reduce((s, r) => s + (r.gross_weight || 0), 0) };
  const destinations = new Set(chosen.map(row => row.rq.dest.label));
  const canSchedule = meta.user.can.schedule;

  async function create(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const schedule = await post('/api/rq/schedules', { ...form, packing_ids: [...selected], scheduled_departure: fromLimaInput(form.scheduled_departure) });
      notify(`${schedule.number} registrado: ${schedule.totals.rq} RQ, ${schedule.totals.packages} bulto(s). Estado DESPACHO PROGRAMADO.`);
      setSelected(new Set()); bump(); load();
    } catch (error) { fail(error); }
    finally { setBusy(false); }
  }
  const toggleGroup = group => setSelected(current => {
    const next = new Set(current);
    const all = group.rows.every(row => next.has(row.packing_id));
    group.rows.forEach(row => (all ? next.delete(row.packing_id) : next.add(row.packing_id)));
    return next;
  });

  return <div className="rq-stack">
    <div className="rq-kpis">
      <Kpi icon={PackageCheck} label="Embalados por programar" value={candidates.length} color="#0D9488"/>
      <Kpi icon={CalendarClock} label="Programaciones vigentes" value={view === 'PROGRAMADO' ? schedules.length : '—'} color="#CA8A04"/>
      <Kpi icon={AlertTriangle} label="Programación vencida" value={schedules.filter(s => s.overdue).length} color="#DC2626"/>
      <Kpi icon={Truck} label="Seleccionados" value={`${chosen.length} RQ · ${totals.packages} bultos`} hint={`${num(totals.weight, 2)} kg`} color="#2563EB"/>
    </div>
    <div className="rq-columns wide-left">
      <Section title="RQ embalados" icon={PackageCheck} subtitle="Selecciona uno o varios para consolidar por destino.">
        {groups.length ? groups.map(group => <div key={group.key} className="rq-group">
          <header><label><input type="checkbox" className="rq-check" checked={group.rows.every(row => selected.has(row.packing_id))} onChange={() => toggleGroup(group)}/>
            <MapPin size={15}/><b>{group.dest.label}</b></label><small>{group.dest.address || 'Dirección N/D'} · {group.rows.length} RQ</small></header>
          {group.rows.map(row => <label key={row.packing_id} className={`rq-group-row${selected.has(row.packing_id) ? ' selected' : ''}`}>
            <input type="checkbox" className="rq-check" checked={selected.has(row.packing_id)}
              onChange={() => setSelected(current => { const next = new Set(current); next.has(row.packing_id) ? next.delete(row.packing_id) : next.add(row.packing_id); return next; })}/>
            <span><b>{row.rq.number}{row.op_code && ` · ${row.op_code}`}</b><small>{docLabel(row.rq)} · desde {row.rq.origin.label}</small></span>
            <PriorityBadge priority={row.rq.priority}/>
            <span className="rq-num">{row.packages} bultos<small>{num(row.gross_weight, 2)} kg</small></span>
            <span><small>Embalado hace {duration(row.wait_seconds)}</small><small>{row.temp_location || 'Sin ubicación temporal'}</small></span>
          </label>)}
        </div>) : <Empty icon={PackageCheck} title="No hay RQ embalados por programar"/>}
      </Section>
      <Section title="Nueva programación" icon={CalendarPlus}>
        {!canSchedule ? <p className="rq-note">No tienes permiso para programar despachos.</p> : <form className="rq-form-stack" onSubmit={create}>
          {destinations.size > 1 && <p className="rq-banner warning"><AlertTriangle size={16}/> La programación incluye {destinations.size} destinos: la hoja de ruta los listará por parada.</p>}
          <Field label="Fecha y hora programada de salida" required><input type="datetime-local" required value={form.scheduled_departure} onChange={event => setForm({ ...form, scheduled_departure: event.target.value })}/></Field>
          <Field label="Fecha estimada de entrega"><input type="date" value={form.estimated_delivery} onChange={event => setForm({ ...form, estimated_delivery: event.target.value })}/></Field>
          <Field label="Modalidad"><select value={form.modality} onChange={event => setForm({ ...form, modality: event.target.value })}><option value="PROPIO">Unidad propia</option><option value="TERCERO">Transportista tercero</option><option value="COURIER">Courier</option></select></Field>
          <div className="rq-grid two">
            <Field label="Unidad (placa)"><input value={form.vehicle} onChange={event => setForm({ ...form, vehicle: event.target.value.toUpperCase() })}/></Field>
            <Field label="Conductor"><input value={form.driver} onChange={event => setForm({ ...form, driver: event.target.value })}/></Field>
          </div>
          <Field label="Transportista"><input value={form.carrier} onChange={event => setForm({ ...form, carrier: event.target.value })}/></Field>
          <Field label="Observaciones"><textarea rows={2} value={form.observations} onChange={event => setForm({ ...form, observations: event.target.value })}/></Field>
          <p className="rq-note">Responsable: {meta.user.name}</p>
          <button type="submit" className="primary" disabled={busy || !chosen.length}>{busy ? <Loader2 size={16} className="spin"/> : <CalendarClock size={16}/>} Programar {chosen.length} RQ</button>
        </form>}
      </Section>
    </div>
    <Section title="Agenda de despachos" icon={CalendarClock} actions={<Segmented label="Estado" value={view} onChange={value => setView(value)}
      options={[['PROGRAMADO', 'Programados'], ['EN_RUTA', 'En ruta'], ['ENTREGADO', 'Entregados'], ['ANULADO', 'Anulados']]}/>}>
      {schedules.length ? <div className="table-wrap rq-table"><table>
        <thead><tr><th>Programación</th><th>Salida programada</th><th>Unidad · conductor</th><th>RQ</th><th>Bultos · peso</th><th>Estado</th><th></th></tr></thead>
        <tbody>{schedules.map(schedule => <tr key={schedule.id} className={schedule.overdue ? 'rq-row-critical' : ''}>
          <td data-label="Programación"><b>{schedule.number}</b><small>{schedule.created_by} · {dateTime(schedule.created_at)}</small>{schedule.history.length > 0 && <small><History size={11}/> {schedule.history.length} reprogramación(es)</small>}</td>
          <td data-label="Salida">{dateTime(schedule.scheduled_departure)}{schedule.overdue && <Tag color="#DC2626"><Clock size={11}/> Vencida</Tag>}{schedule.departed_at && <small>Salió {dateTime(schedule.departed_at)}</small>}</td>
          <td data-label="Unidad">{schedule.vehicle || 'N/D'}<small>{schedule.driver || schedule.carrier || 'N/D'}</small></td>
          <td data-label="RQ">{schedule.items.filter(i => i.status !== 'RETIRADO').map(item => <button key={item.id} type="button" className="rq-link block" onClick={() => openDetail(item.rq.id)}>{item.rq.number} <ArrowRight size={11}/> {item.rq.dest.label}</button>)}</td>
          <td data-label="Bultos" className="rq-num">{schedule.totals.packages}<small>{num(schedule.totals.weight, 2)} kg</small></td>
          <td data-label="Estado"><Tag color={SCHEDULE_STATE[schedule.status]?.color}>{SCHEDULE_STATE[schedule.status]?.label}</Tag></td>
          <td className="rq-row-actions">
            <button type="button" className="secondary compact-btn" onClick={() => routeSheetPdf(schedule).catch(fail)} title="Hoja de ruta"><FileText size={14}/> Hoja de ruta</button>
            {schedule.status === 'PROGRAMADO' && canSchedule && <>
              <button type="button" className="secondary compact-btn" onClick={() => setDialog({ kind: 'reschedule', schedule })}><CalendarClock size={14}/> Reprogramar</button>
              <button type="button" className="secondary compact-btn rq-danger-text" onClick={() => setDialog({ kind: 'cancel', schedule })} title="Anular programación"><Ban size={14}/></button>
            </>}
            {['PROGRAMADO', 'EN_RUTA'].includes(schedule.status) && <button type="button" className="primary compact-btn" onClick={() => go('distribucion', { scheduleId: schedule.id })}><Truck size={14}/> Distribución</button>}
            {schedule.history.length > 0 && <button type="button" className="secondary compact-btn" onClick={() => setDialog({ kind: 'history', schedule })}><Eye size={14}/></button>}
          </td>
        </tr>)}</tbody></table></div> : <Empty icon={CalendarClock} title="Sin programaciones en este estado"/>}
    </Section>
    {dialog?.kind === 'reschedule' && <RescheduleDialog schedule={dialog.schedule} onClose={() => setDialog(null)}
      onSave={async body => { await post(`/api/rq/schedules/${dialog.schedule.id}/reschedule`, body); notify(`${dialog.schedule.number} reprogramado; se conserva el historial.`); load(); }}/>}
    {dialog?.kind === 'cancel' && <ReasonDialog title={`Anular ${dialog.schedule.number}`} tone="danger" confirmLabel="Anular programación"
      subtitle="Los bultos vuelven a la bandeja de RQ embalados." onClose={() => setDialog(null)}
      onConfirm={async ({ reason }) => { await post(`/api/rq/schedules/${dialog.schedule.id}/cancel`, { reason }); notify('Programación anulada.'); bump(); load(); }}/>}
    {dialog?.kind === 'history' && <Dialog title={`Historial de ${dialog.schedule.number}`} onClose={() => setDialog(null)} size="sm">
      <ul className="rq-timeline">{dialog.schedule.history.map((entry, index) => <li key={index}><b>{dateTime(entry.previous)} → {dateTime(entry.new)}</b><p>{entry.reason}</p><small>{entry.user} · {dateTime(entry.at)}</small></li>)}</ul>
    </Dialog>}
  </div>;
}

function RescheduleDialog({ schedule, onSave, onClose }) {
  const [form, setForm] = useState({ scheduled_departure: limaInput(schedule.scheduled_departure), estimated_delivery: schedule.estimated_delivery, vehicle: schedule.vehicle, driver: schedule.driver });
  return <ReasonDialog title={`Reprogramar ${schedule.number}`} subtitle="La fecha anterior queda en el historial." label="Motivo de la reprogramación" confirmLabel="Reprogramar"
    onClose={onClose} onConfirm={({ reason }) => onSave({ ...form, scheduled_departure: fromLimaInput(form.scheduled_departure), reason })}
    extra={<>
      <Field label="Nueva salida" required><input type="datetime-local" required value={form.scheduled_departure} onChange={event => setForm({ ...form, scheduled_departure: event.target.value })}/></Field>
      <Field label="Entrega estimada"><input type="date" value={form.estimated_delivery} onChange={event => setForm({ ...form, estimated_delivery: event.target.value })}/></Field>
      <div className="rq-grid two"><Field label="Unidad"><input value={form.vehicle} onChange={event => setForm({ ...form, vehicle: event.target.value.toUpperCase() })}/></Field>
        <Field label="Conductor"><input value={form.driver} onChange={event => setForm({ ...form, driver: event.target.value })}/></Field></div>
    </>}/>;
}
