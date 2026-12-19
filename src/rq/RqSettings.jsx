import React, { useEffect, useState } from 'react';
import { Bell, BellOff, Check, CheckCircle2, Eye, Loader2, Lock, Save, Settings2, ShieldCheck, Tags, Timer, X } from 'lucide-react';
import { dateTime, post, put, rq } from './rqModel';
import { Empty, Field, ReasonDialog, Section, Segmented, Tag, Waiting } from './RqUi';

const DAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const SEVERITY = { ALTA: '#DC2626', MEDIA: '#EA580C', BAJA: '#CA8A04' };
const ALERT_KINDS = {
  RQ_CRITICO: 'RQ crítico sin atender', RQ_EN_COLA: 'RQ en cola por encima del tiempo', FUERA_SLA: 'RQ fuera de SLA',
  PICKING_PROLONGADO: 'Picking prolongado', PACKING_PROLONGADO: 'Packing prolongado', SIN_UBICACION: 'Producto sin ubicación',
  EVIDENCIA_PENDIENTE: 'Evidencia pendiente', ETIQUETAS_PENDIENTES: 'Etiquetas pendientes de impresión', DESPACHO_VENCIDO: 'Despacho programado vencido',
  DIFERENCIA_INVENTARIO: 'Diferencia de inventario', STOCK_DISPONIBLE: 'Stock disponible para pendiente', SOBRECARGA: 'Sobrecarga de almacén',
  BULTO_INCORRECTO: 'Bulto incorrecto en carga',
};
const TOGGLES = [
  ['partial_requires_authorization', 'Atención parcial requiere autorización de supervisor'],
  ['packing_evidence_required', 'Fotografía obligatoria para finalizar packing'],
  ['package_content_required', 'Contenido por bulto obligatorio', 'Registrar qué productos van en cada bulto.'],
  ['operators_can_reprint', 'Operarios pueden reimprimir etiquetas', 'Siempre con motivo.'],
  ['operators_can_schedule', 'Operarios pueden programar despachos'],
  ['supervisors_can_annul', 'Supervisores pueden anular RQ', 'Por defecto solo el administrador anula.'],
  ['auto_close_on_full_delivery', 'Cerrar automáticamente al entregar el 100 %'],
];
const PERMISSIONS = [
  ['Registrar RQ (QR, manual, Excel)', 1, 1, 1], ['Procesar y preparar picking / packing', 1, 1, 1], ['Pausar, reportar incidencias y evidencias', 1, 1, 1],
  ['Cambiar prioridad y orden de cola', 0, 1, 1], ['Reasignar gestor', 0, 1, 1], ['Autorizar atención parcial', 0, 1, 1], ['Reabrir picking / packing', 0, 1, 1],
  ['Reimprimir etiquetas', 'operators_can_reprint', 1, 1], ['Programar despachos', 'operators_can_schedule', 1, 1], ['Autorizar salida parcial', 0, 1, 1],
  ['Anular saldo pendiente', 0, 1, 1], ['Cierre administrativo', 0, 1, 1], ['Anular RQ', 0, 'supervisors_can_annul', 1], ['Configurar SLA y parámetros', 0, 0, 1],
];

export default function RqSettings({ ctx, alerts, reloadAlerts }) {
  const { meta, fail, notify, focus, openDetail, reloadMeta } = ctx;
  const [section, setSection] = useState(focus.section === 'alertas' ? 'alertas' : 'parametros');
  const [settings, setSettings] = useState(null);
  const [saved, setSaved] = useState(null);
  const [busy, setBusy] = useState(false);
  const [resolving, setResolving] = useState(null);
  const [history, setHistory] = useState(null);
  const [view, setView] = useState('ABIERTA');
  const admin = meta.user.admin;
  useEffect(() => { rq('/api/rq/settings').then(data => { setSettings(data); setSaved(data); }).catch(fail); }, [fail]);
  useEffect(() => {
    if (section !== 'alertas' || view === 'ABIERTA') return;
    rq(`/api/rq/alerts?status=${view}`).then(setHistory).catch(fail);
  }, [section, view, fail]);
  if (!settings) return <Waiting/>;
  const dirty = JSON.stringify(settings) !== JSON.stringify(saved);
  const set = (key, value) => setSettings({ ...settings, [key]: value });
  const setHours = (key, priority, value) => set(key, { ...settings[key], [priority]: value === '' ? '' : Number(value) });

  async function save(event) {
    event.preventDefault();
    const changed = Object.fromEntries(Object.entries(settings).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(saved[key])));
    setBusy(true);
    try {
      const result = await put('/api/rq/settings', { values: changed });
      setSettings(result); setSaved(result);
      notify('Parámetros guardados. El cambio queda auditado.');
      reloadMeta?.(); reloadAlerts();
    } catch (error) { fail(error); }
    finally { setBusy(false); }
  }
  const shown = view === 'ABIERTA' ? alerts : history || [];

  return <div className="rq-stack">
    <Segmented label="Sección" value={section} onChange={setSection} options={[['parametros', 'SLA y parámetros'], ['permisos', 'Permisos'], ['alertas', 'Alertas', alerts.length], ['catalogos', 'Catálogos']]}/>
    {section === 'parametros' && <form onSubmit={save} className="rq-stack">
      {!admin && <p className="rq-banner info"><Lock size={16}/> Solo un administrador puede modificar estos parámetros. Se muestran en modo consulta.</p>}
      <fieldset disabled={!admin || busy} className="rq-stack rq-fieldset">
        <div className="rq-columns">
          <Section title="SLA por prioridad" icon={Timer} subtitle="Horas de registro a entrega, y tiempo máximo en cola antes de alertar.">
            <div className="table-wrap rq-table rq-mini-table"><table>
              <thead><tr><th>Prioridad</th><th>SLA (h)</th><th>Alerta en cola (h)</th></tr></thead>
              <tbody>{meta.priorities.map(priority => <tr key={priority}><td><b>{priority}</b></td>
                <td><input className="rq-input-sm" type="number" min={0.1} step="0.1" required value={settings.sla_hours[priority] ?? ''} onChange={event => setHours('sla_hours', priority, event.target.value)} aria-label={`SLA ${priority}`}/></td>
                <td><input className="rq-input-sm" type="number" min={0.1} step="0.1" required value={settings.queue_alert_hours[priority] ?? ''} onChange={event => setHours('queue_alert_hours', priority, event.target.value)} aria-label={`Cola ${priority}`}/></td></tr>)}</tbody>
            </table></div>
          </Section>
          <Section title="Tiempos estándar y capacidad" icon={Settings2}>
            <div className="rq-grid two">
              <Field label="Picking máximo (min)"><input type="number" min={1} value={settings.picking_max_minutes} onChange={event => set('picking_max_minutes', Number(event.target.value))}/></Field>
              <Field label="Packing máximo (min)"><input type="number" min={1} value={settings.packing_max_minutes} onChange={event => set('packing_max_minutes', Number(event.target.value))}/></Field>
              <Field label="Capacidad de backlog (RQ)"><input type="number" min={1} value={settings.backlog_capacity} onChange={event => set('backlog_capacity', Number(event.target.value))}/></Field>
              <Field label="Meta diaria de RQ preparados" hint="0 = promedio real de los últimos 30 días."><input type="number" min={0} value={settings.daily_target_packed} onChange={event => set('daily_target_packed', Number(event.target.value))}/></Field>
              <Field label="Inicio de jornada (hora)"><input type="number" min={0} max={23} value={settings.workday_start_hour} onChange={event => set('workday_start_hour', Number(event.target.value))}/></Field>
              <Field label="Fin de jornada (hora)"><input type="number" min={1} max={24} value={settings.workday_end_hour} onChange={event => set('workday_end_hour', Number(event.target.value))}/></Field>
            </div>
            <Field label="Días operativos">
              <div className="rq-check-row">{DAYS.map((day, index) => <label key={day} className="rq-day">
                <input type="checkbox" checked={settings.operating_days.includes(index)}
                  onChange={event => set('operating_days', event.target.checked ? [...settings.operating_days, index].sort() : settings.operating_days.filter(d => d !== index))}/>{day}</label>)}</div>
            </Field>
          </Section>
        </div>
        <Section title="Reglas operativas" icon={ShieldCheck}>
          <div className="rq-toggles">{TOGGLES.map(([key, label, hint]) => <label key={key} className="rq-toggle">
            <input type="checkbox" checked={!!settings[key]} onChange={event => set(key, event.target.checked)}/>
            <span><b>{label}</b>{hint && <small>{hint}</small>}</span></label>)}</div>
        </Section>
        <Section title="Etiquetas" icon={Tags} subtitle="Tamaño por defecto.">
          <div className="rq-grid">
            <Field label="Ancho (mm)"><input type="number" min={30} max={210} value={settings.label_width_mm} onChange={event => set('label_width_mm', Number(event.target.value))}/></Field>
            <Field label="Alto (mm)"><input type="number" min={20} max={297} value={settings.label_height_mm} onChange={event => set('label_height_mm', Number(event.target.value))}/></Field>
            <Field label="Impresora predeterminada"><input value={settings.label_printer} onChange={event => set('label_printer', event.target.value)}/></Field>
          </div>
        </Section>
      </fieldset>
      {admin && <div className="rq-sticky-actions">
        <button type="button" className="secondary" disabled={!dirty || busy} onClick={() => setSettings(saved)}><X size={16}/> Descartar</button>
        <button type="submit" className="primary" disabled={!dirty || busy}>{busy ? <Loader2 size={16} className="spin"/> : <Save size={16}/>} Guardar parámetros</button>
      </div>}
    </form>}

    {section === 'permisos' && <Section title="Matriz de permisos" icon={ShieldCheck} subtitle={`Tu perfil: ${meta.user.role_label}. Los perfiles se asignan en Usuarios (Operario = Usuario).`}>
      <div className="table-wrap rq-table"><table className="rq-permissions">
        <thead><tr><th>Acción</th><th>Operario</th><th>Supervisor</th><th>Administrador</th></tr></thead>
        <tbody>{PERMISSIONS.map(([label, ...roles]) => <tr key={label}><td>{label}</td>{roles.map((value, index) => {
          const allowed = typeof value === 'string' ? !!settings[value] : !!value;
          return <td key={index} className={allowed ? 'rq-ok-text' : 'rq-muted'}>{allowed ? <Check size={16} aria-label="Permitido"/> : <X size={16} aria-label="No permitido"/>}
            {typeof value === 'string' && <small>configurable</small>}</td>;
        })}</tr>)}</tbody>
      </table></div>
    </Section>}

    {section === 'alertas' && <Section title="Alertas" icon={Bell} subtitle="Se resuelven solas cuando la condición desaparece."
      actions={<Segmented label="Estado" value={view} onChange={setView} options={[['ABIERTA', 'Abiertas'], ['ATENDIDA', 'Atendidas'], ['RESUELTA', 'Resueltas']]}/>}>
      {view !== 'ABIERTA' && !history ? <Waiting/> : shown.length ? <ul className="rq-alert-list">{shown.map(alert => <li key={alert.id} style={{ '--c': SEVERITY[alert.severity] || '#64748B' }}>
        <span className="rq-alert-sev">{alert.severity}</span>
        <div><b>{ALERT_KINDS[alert.kind] || alert.kind}</b><p>{alert.message}</p>
          <small>{alert.entity}{alert.responsible ? ` · Responsable: ${alert.responsible}` : ''} · desde {dateTime(alert.created_at)}
            {alert.resolved_at ? ` · ${alert.status === 'ATENDIDA' ? 'Atendida' : 'Resuelta'} ${dateTime(alert.resolved_at)} (${alert.resolved_by})` : ''}</small></div>
        <div className="rq-row-actions">
          {alert.rq_id && <button type="button" className="secondary compact-btn" onClick={() => openDetail(alert.rq_id)}><Eye size={14}/> RQ</button>}
          {alert.status === 'ABIERTA' && <button type="button" className="secondary compact-btn" onClick={() => setResolving(alert)}><CheckCircle2 size={14}/> Atender</button>}
        </div>
      </li>)}</ul> : <Empty icon={BellOff} title={view === 'ABIERTA' ? 'Sin alertas abiertas' : 'Sin registros'}/>}
    </Section>}

    {section === 'catalogos' && <div className="rq-columns">
      <Section title="Códigos de incidencia" icon={Tags}>
        <ul className="rq-code-list">{Object.entries(meta.incident_codes).map(([code, label]) => <li key={code}><Tag color="#DC2626">{code}</Tag>{label}</li>)}</ul>
      </Section>
      <Section title="Motivos de pausa y tipos de bulto" icon={Timer}>
        <ul className="rq-code-list">{meta.pause_reasons.map(reason => <li key={reason}><Tag color="#CA8A04">Pausa</Tag>{reason}</li>)}</ul>
        <ul className="rq-code-list">{meta.package_types.map(type => <li key={type}><Tag color="#7C3AED">Bulto</Tag>{type}</li>)}</ul>
      </Section>
    </div>}

    {resolving && <ReasonDialog title="Atender alerta" subtitle={resolving.message} label="Acción tomada" confirmLabel="Marcar como atendida"
      onClose={() => setResolving(null)} onConfirm={async ({ reason }) => { await post(`/api/rq/alerts/${resolving.id}/resolve`, { reason }); notify('Alerta atendida.'); reloadAlerts(); }}/>}
  </div>;
}
