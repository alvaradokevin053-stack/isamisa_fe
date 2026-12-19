import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, Camera, CheckCircle2, ClipboardCheck, FileText, Loader2, MapPin, PackageCheck, ScanLine, Truck, XCircle } from 'lucide-react';
import InventoryScanner from '../InventoryScanner';
import { dateTime, docLabel, num, post, qty, rq } from './rqModel';
import { Dialog, Empty, EvidenceButton, Field, Kpi, Progress, ReasonDialog, Section, Segmented, Tag, usePolling, Waiting } from './RqUi';
import { routeSheetPdf, SCHEDULE_STATE } from './RqSchedule';

export default function RqDistribution({ ctx }) {
  const { focus } = ctx;
  const [scheduleId, setScheduleId] = useState(focus.scheduleId || null);
  if (scheduleId) return <ScheduleWork id={scheduleId} ctx={ctx} onBack={() => setScheduleId(null)}/>;
  return <ScheduleList ctx={ctx} onOpen={setScheduleId}/>;
}

function ScheduleList({ ctx, onOpen }) {
  const { fail, version } = ctx;
  const [view, setView] = useState('PROGRAMADO');
  const [rows, setRows] = useState(null);
  usePolling(() => rq(`/api/rq/schedules?status=${view}`).then(setRows).catch(fail), 40, [view, version]);
  if (!rows) return <Waiting/>;
  return <div className="rq-stack">
    <Section title="Despachos" icon={Truck} 
      actions={<Segmented label="Estado" value={view} onChange={setView} options={[['PROGRAMADO', 'Por cargar'], ['EN_RUTA', 'En ruta'], ['ENTREGADO', 'Entregados']]}/>}>
      {rows.length ? <div className="rq-cards">{rows.map(schedule => {
        const delivered = schedule.items.filter(item => item.delivery).length;
        const active = schedule.items.filter(item => item.status !== 'RETIRADO').length;
        return <button type="button" key={schedule.id} className={`rq-op-card${schedule.overdue ? ' rq-row-critical' : ''}`} onClick={() => onOpen(schedule.id)}>
          <header><b>{schedule.number}</b><Tag color={SCHEDULE_STATE[schedule.status]?.color}>{SCHEDULE_STATE[schedule.status]?.label}</Tag></header>
          <div className="rq-op-meta"><span>Salida {dateTime(schedule.departed_at || schedule.scheduled_departure)}</span>{schedule.overdue && <Tag color="#DC2626">Vencida</Tag>}</div>
          <div className="rq-op-meta"><span><Truck size={13}/> {schedule.vehicle || 'Unidad N/D'} · {schedule.driver || schedule.carrier || 'Conductor N/D'}</span></div>
          <div className="rq-route">{[...new Set(schedule.items.map(item => item.rq?.dest.label))].map(label => <span key={label}><MapPin size={12}/> {label}</span>)}</div>
          {schedule.status === 'PROGRAMADO'
            ? <Progress value={schedule.totals.packages ? schedule.totals.loaded / schedule.totals.packages * 100 : 0} label={`${schedule.totals.loaded}/${schedule.totals.packages} bultos validados`} color="#EA580C"/>
            : <Progress value={active ? delivered / active * 100 : 0} label={`${delivered}/${active} entregas registradas`} color="#16A34A"/>}
        </button>;
      })}</div> : <Empty icon={Truck} title="Sin despachos en este estado"/>}
    </Section>
  </div>;
}

function ScheduleWork({ id, ctx, onBack }) {
  const { fail, notify, bump, meta, openDetail } = ctx;
  const [schedule, setSchedule] = useState(null);
  const [code, setCode] = useState('');
  const [log, setLog] = useState([]);
  const [scanner, setScanner] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(null);
  const input = useRef(null);
  const load = useCallback(() => rq(`/api/rq/schedules/${id}`).then(setSchedule).catch(fail), [id, fail]);
  useEffect(() => { load(); }, [load]);

  const scan = useCallback(async value => {
    const text = String(value || '').trim();
    if (!text) return;
    try {
      const result = await post(`/api/rq/schedules/${id}/scan`, { code: text });
      setLog(current => [{ ...result, at: Date.now() }, ...current].slice(0, 30));
      if (result.schedule) setSchedule(result.schedule);
      if (result.level === 'error' && navigator.vibrate) navigator.vibrate([120, 60, 120]);
      return result;
    } catch (error) { fail(error); return null; }
  }, [id, fail]);

  if (!schedule) return <Waiting/>;
  const missing = schedule.totals.packages - schedule.totals.loaded;
  const loading = schedule.status === 'PROGRAMADO';

  async function depart(reason = '') {
    setBusy(true);
    try {
      const result = await post(`/api/rq/schedules/${id}/depart`, { partial_reason: reason });
      setSchedule(result);
      notify(`${schedule.number} en ruta. Salida real registrada por el servidor.`);
      bump();
    } catch (error) { fail(error); throw error; }
    finally { setBusy(false); }
  }

  return <div className="rq-stack">
    <div className="rq-work-head">
      <button type="button" className="audit-back-link" onClick={onBack}><ArrowLeft size={16}/> Despachos</button>
      <div className="rq-title-row"><h3>{schedule.number}</h3><Tag color={SCHEDULE_STATE[schedule.status]?.color}>{SCHEDULE_STATE[schedule.status]?.label}</Tag>
        {schedule.overdue && <Tag color="#DC2626"><AlertTriangle size={12}/> Salida vencida</Tag>}</div>
      <div className="rq-meta-chip-row">
        <span className="rq-meta-chip">Programada {dateTime(schedule.scheduled_departure)}</span>
        {schedule.departed_at && <span className="rq-meta-chip">Salida real {dateTime(schedule.departed_at)} · {schedule.departed_by}</span>}
        <span className="rq-meta-chip"><Truck size={13}/> {schedule.vehicle || 'N/D'} · {schedule.driver || schedule.carrier || 'N/D'}</span>
        <button type="button" className="secondary compact-btn" onClick={() => routeSheetPdf(schedule).catch(fail)}><FileText size={14}/> Hoja de ruta</button>
      </div>
    </div>
    {schedule.partial_departure_reason && <p className="rq-banner warning"><AlertTriangle size={16}/> Salida parcial autorizada: {schedule.partial_departure_reason}</p>}
    <div className="rq-kpis compact">
      <Kpi icon={PackageCheck} label="Bultos programados" value={schedule.totals.packages} color="#0D9488"/>
      <Kpi icon={ScanLine} label="Validados en carga" value={schedule.totals.loaded} color="#2563EB"/>
      <Kpi icon={AlertTriangle} label="Faltantes" value={loading ? missing : 0} color={missing && loading ? '#DC2626' : '#64748B'}/>
      <Kpi icon={Truck} label="Peso" value={`${num(schedule.totals.weight, 2)} kg`} color="#EA580C"/>
    </div>

    {loading && <Section title="Validación de carga" icon={ScanLine} subtitle="Escanea el QR de cada bulto.">
      <form className="rq-toolbar" onSubmit={async event => { event.preventDefault(); await scan(code); setCode(''); input.current?.focus(); }}>
        <input ref={input} autoFocus value={code} onChange={event => setCode(event.target.value)} placeholder="Escanea o digita el código del bulto (RQ-000001-B01)" aria-label="Código del bulto"/>
        <button type="submit" className="primary"><ClipboardCheck size={16}/> Validar</button>
        <button type="button" className="secondary" onClick={() => setScanner(true)}><Camera size={16}/> Cámara</button>
      </form>
      <Progress value={schedule.totals.packages ? schedule.totals.loaded / schedule.totals.packages * 100 : 0} label={`${schedule.totals.loaded} de ${schedule.totals.packages} bultos`} color="#2563EB"/>
      {log.length > 0 && <ul className="rq-scan-log" aria-live="polite">{log.map(entry => <li key={entry.at} className={entry.level}>
        {entry.level === 'success' ? <CheckCircle2 size={15}/> : entry.level === 'warning' ? <AlertTriangle size={15}/> : <XCircle size={15}/>}
        <span>{entry.message}</span><small>{new Date(entry.at).toLocaleTimeString('es-PE', { timeZone: 'America/Lima' })}</small></li>)}</ul>}
      <div className="rq-sticky-actions">
        <button type="button" className="primary" disabled={busy || !schedule.totals.loaded}
          onClick={() => (missing ? setDialog({ kind: 'partial' }) : depart().catch(() => {}))}>
          {busy ? <Loader2 size={16} className="spin"/> : <Truck size={16}/>} Confirmar salida{missing ? ` parcial (${missing} faltante${missing > 1 ? 's' : ''})` : ''}
        </button>
        {missing > 0 && !meta.user.can.partial_departure && <p className="rq-hint">La salida parcial requiere autorización de un supervisor.</p>}
      </div>
    </Section>}

    <Section title="Bultos" icon={PackageCheck}>
      <div className="rq-package-grid">{schedule.packages.map(pkg => <span key={pkg.id}
        className={`rq-package-chip ${pkg.received_at ? 'received' : pkg.dispatched_at ? 'dispatched' : pkg.loaded ? 'loaded' : 'waiting'}`}
        title={pkg.loaded_at ? `Validado ${dateTime(pkg.loaded_at)}` : 'Sin validar'}>
        {pkg.received_at ? <CheckCircle2 size={13}/> : pkg.loaded ? <ScanLine size={13}/> : <PackageCheck size={13}/>}{pkg.code}</span>)}</div>
    </Section>

    <Section title="Entregas por RQ" icon={MapPin} subtitle="Las diferencias generan un pendiente de entrega.">
      <div className="table-wrap rq-table"><table>
        <thead><tr><th>RQ</th><th>Destino</th><th>Bultos</th><th>Estado</th><th>Recepción</th><th></th></tr></thead>
        <tbody>{schedule.items.map(item => <tr key={item.id}>
          <td data-label="RQ"><button type="button" className="rq-link" onClick={() => openDetail(item.rq.id)}>{item.rq.number}</button>{item.op_code && <small>{item.op_code}</small>}<small>{docLabel(item.rq)}</small></td>
          <td data-label="Destino">{item.rq.dest.label}<small>{item.rq.dest.address || ''}</small></td>
          <td data-label="Bultos" className="rq-num">{item.dispatched_packages || schedule.packages.filter(p => p.packing_id === item.packing_id).length}</td>
          <td data-label="Estado"><Tag color={item.status === 'ENTREGADO' ? '#16A34A' : item.status === 'RETIRADO' ? '#94A3B8' : item.status === 'EN_RUTA' ? '#EA580C' : '#CA8A04'}>{item.status.replace('_', ' ')}</Tag></td>
          <td data-label="Recepción">{item.delivery ? <><b>{item.delivery.receiver}</b><small>{dateTime(item.delivery.received_at)} · {item.delivery.packages_received} bulto(s)</small>
            {item.delivery.status !== 'CONFORME' && <Tag color="#DC2626">Con diferencias</Tag>}</> : '—'}</td>
          <td className="rq-row-actions">{item.status === 'EN_RUTA' && !item.delivery &&
            <button type="button" className="primary compact-btn" onClick={() => setDialog({ kind: 'deliver', item })}><ClipboardCheck size={14}/> Registrar recepción</button>}</td>
        </tr>)}</tbody></table></div>
    </Section>

    {scanner && <InventoryScanner onScan={scan} onClose={() => setScanner(false)} title="Validar bulto" subtitle=""
      inputLabel="Código del bulto" submitLabel="Validar" placeholder="RQ-000001-B01"/>}
    {dialog?.kind === 'partial' && <ReasonDialog title="Salida parcial" tone="danger" confirmLabel="Confirmar salida parcial"
      subtitle={`Faltan ${missing} bulto(s); volverán a la bandeja de programación.`} label="Motivo de la salida parcial"
      onClose={() => setDialog(null)} onConfirm={({ reason }) => depart(reason)}/>}
    {dialog?.kind === 'deliver' && <DeliveryDialog item={dialog.item} schedule={schedule} ctx={ctx} onClose={() => setDialog(null)}
      onDone={() => { setDialog(null); load(); bump(); }}/>}
  </div>;
}

function DeliveryDialog({ item, schedule, ctx, onClose, onDone }) {
  const { fail, notify } = ctx;
  const [detail, setDetail] = useState(null);
  const [form, setForm] = useState({ receiver: item.rq.dest.responsible || '', packages_received: item.dispatched_packages || 0, observations: '' });
  const [received, setReceived] = useState({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [evidences, setEvidences] = useState(0);
  useEffect(() => {
    rq(`/api/rq/${item.rq.id}`).then(data => {
      setDetail(data);
      setReceived(Object.fromEntries(Object.entries(item.dispatched || {}).map(([lineId, value]) => [lineId, String(value)])));
    }).catch(fail);
  }, [item, fail]);
  const lines = detail ? detail.detail.filter(line => item.dispatched?.[line.id] !== undefined) : [];
  const differences = lines.filter(line => Number(received[line.id] ?? 0) !== Number(item.dispatched[line.id])).length
    + (Number(form.packages_received) !== Number(item.dispatched_packages) ? 1 : 0);

  async function submit(event) {
    event.preventDefault();
    setBusy(true); setProblem('');
    try {
      await post(`/api/rq/schedule-items/${item.id}/deliver`, {
        ...form, packages_received: Number(form.packages_received),
        lines: lines.map(line => ({ rq_line_id: line.id, received_qty: Number(received[line.id] || 0) })),
      });
      notify(differences ? `Recepción de ${item.rq.number} registrada con diferencias: se generó pendiente e incidencia.` : `Recepción conforme de ${item.rq.number}.`);
      onDone();
    } catch (error) { setProblem(error.message); setBusy(false); }
  }
  return <Dialog title={`Recepción de ${item.rq.number}`} subtitle={`${schedule.number} · destino ${item.rq.dest.label}`} onClose={onClose} busy={busy} size="lg">
    {!detail ? <Waiting/> : <form className="rq-form-stack" onSubmit={submit}>
      <div className="rq-grid two">
        <Field label="Recibido por (nombre y cargo)" required><input required minLength={2} value={form.receiver} onChange={event => setForm({ ...form, receiver: event.target.value })}/></Field>
        <Field label={`Bultos recibidos (despachados: ${item.dispatched_packages})`} required>
          <input type="number" min={0} required value={form.packages_received} onChange={event => setForm({ ...form, packages_received: event.target.value })}/></Field>
      </div>
      <div className="table-wrap rq-table rq-mini-table"><table>
        <thead><tr><th>Ítem</th><th>Código</th><th>Descripción</th><th>UM</th><th>Despachado</th><th>Recibido</th></tr></thead>
        <tbody>{lines.map(line => {
          const sent = item.dispatched[line.id];
          const diff = Number(received[line.id] ?? 0) !== Number(sent);
          return <tr key={line.id} className={diff ? 'rq-highlight' : ''}>
            <td>{line.item}</td><td>{line.code}</td><td>{line.description}</td><td>{line.unit}</td><td className="rq-num">{qty(sent)}</td>
            <td><input className="rq-input-sm" type="number" min={0} step="any" required value={received[line.id] ?? ''}
              onChange={event => setReceived({ ...received, [line.id]: event.target.value })} aria-label={`Recibido ítem ${line.item}`}/></td>
          </tr>;
        })}</tbody></table></div>
      {differences > 0 && <p className="rq-banner warning"><AlertTriangle size={16}/> {differences} diferencia(s): se creará pendiente NO ENTREGADO e incidencia INC-011.</p>}
      <Field label="Observaciones"><textarea rows={2} value={form.observations} onChange={event => setForm({ ...form, observations: event.target.value })}/></Field>
      <div className="rq-toolbar"><EvidenceButton rqId={item.rq.id} stage="RECEPCION" operationId={schedule.id} label="Foto / cargo firmado"
        onDone={() => setEvidences(count => count + 1)} setError={setProblem}/>{evidences > 0 && <span className="rq-ok-text">{evidences} evidencia(s) adjunta(s)</span>}</div>
      {problem && <p className="rq-error" role="alert">{problem}</p>}
      <div className="rq-dialog-foot inline">
        <button type="button" className="secondary" onClick={onClose} disabled={busy}>Cancelar</button>
        <button type="submit" className="primary" disabled={busy}>{busy ? <Loader2 size={16} className="spin"/> : <ClipboardCheck size={16}/>} Registrar recepción</button>
      </div>
    </form>}
  </Dialog>;
}
