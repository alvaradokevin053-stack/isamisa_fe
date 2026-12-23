import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, ArrowDown, ArrowLeft, ArrowRight, ArrowUpDown, Ban, CalendarDays, CalendarRange, Check, CircleCheck,
  ClipboardCheck, Clock, Gauge, History, Layers, ListOrdered, Lock, Play, Plus, RefreshCw, Repeat, RotateCcw, Save,
  Search, Timer, UserRound, Users, Warehouse, X
} from 'lucide-react';
import { api } from './api';
import { SettingsDialog } from './settingsUi';
import { ProgressMeter } from './AuditProgress';
import AuditEvaluationCriteria, { initialScores, scoreLabels, scorePercent } from './AuditEvaluationCriteria';
import PlanLineProgress, { PlanSegments } from './PlanLineProgress';
import PlanGeneral from './PlanGeneral';

const MODALITIES = [
  { value: 'MES', label: 'Mes calendario', icon: CalendarDays },
  { value: 'DIAS', label: 'Plazo en días', icon: Timer },
  { value: 'RANGO', label: 'Rango de fechas', icon: CalendarRange },
  { value: 'CICLICO', label: 'Cíclico continuo', icon: Repeat }
];
const PLAN_STATUS = {
  ABIERTO: 'En curso', EVALUACION: 'Evaluación final', CERRADO: 'Cerrado', CERRADO_PARCIAL: 'Cierre parcial', ANULADO: 'Anulado'
};
const LINE_STATUS = {
  PENDIENTE: 'Pendiente', EN_CONTEO: 'En conteo', CERRADA: 'Cerrada', INCONCLUSA: 'Inconclusa', NO_CONTADA: 'No contada', SIN_STOCK: 'Sin stock'
};
const TRAMO_STAGE = { EN_PROCESO: 'Conteo', CONCILIACION: 'Conciliación', CIERRE: 'Por cerrar' };
const ORIGIN = { AGREGADA: 'Agregada', ARRASTRE: 'Arrastre' };
const OPEN = ['ABIERTO', 'EVALUACION'];
const MIN_REASON = 10;
const PARALLEL_OPTIONS = [1, 2, 3, 4, 5];
const parallelLabel = value => value === 1 ? '1 · una por una' : `${value} líneas a la vez`;
const parallelOption = value => value === 1 ? 'Una a la vez' : `Hasta ${value} a la vez`;
const LINES_PER_PAGE = 20;
const UPCOMING = 8;
const LINE_FILTERS = [
  ['PROXIMAS', 'En curso y próximas'],
  ['CERRADAS', 'Cerradas', line => line.status === 'CERRADA'],
  ['SIN_CONTAR', 'Sin contar', line => ['INCONCLUSA', 'NO_CONTADA', 'SIN_STOCK'].includes(line.status)],
  ['TODAS', 'Todas', () => true]
];

// Con muchas líneas no se muestran todas: por defecto, la línea en curso y las siguientes del orden.
function filterLines(lines, filter) {
  if (filter === 'PROXIMAS') {
    return lines.filter(line => line.status === 'EN_CONTEO' || line.status === 'PENDIENTE').slice(0, UPCOMING);
  }
  return lines.filter(LINE_FILTERS.find(([key]) => key === filter)[2]);
}

const today = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const dateLabel = iso => iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—';
const pctLabel = value => value == null ? '—' : `${Number(value).toLocaleString('es-PE', { maximumFractionDigits: 1 })} %`;
const money = (value, code) => {
  try {
    return new Intl.NumberFormat('es-PE', { style: 'currency', currency: code || 'PEN', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value || 0);
  } catch {
    return `${code} ${Number(value || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
};
const valueSummary = values => Object.entries(values || {}).map(([code, value]) => money(value, code)).join(' · ') || '—';
const totalValue = values => Object.values(values || {}).reduce((total, value) => total + Number(value || 0), 0);
// Suma por moneda del valorizado de varias líneas.
const sumValues = items => items.reduce((total, item) => {
  Object.entries(item.values || {}).forEach(([code, value]) => { total[code] = (total[code] || 0) + Number(value || 0); });
  return total;
}, {});
// «a, b y c»
const listText = items => items.length > 1 ? `${items.slice(0, -1).join(', ')} y ${items.at(-1)}` : items[0] || '';

function addDays(iso, days) {
  const date = new Date(`${iso}T00:00:00`);
  date.setDate(date.getDate() + days);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

// Fechas del plan tal como las calculará el servidor, para mostrarlas antes de crear.
function previewDates(form) {
  if (form.modality === 'MES' && form.month) {
    const [year, month] = form.month.split('-').map(Number);
    const last = new Date(year, month, 0).getDate();
    return [`${form.month}-01`, `${form.month}-${String(last).padStart(2, '0')}`];
  }
  const start = form.start_date || today();
  if (form.modality === 'DIAS' && Number(form.days) > 0) return [start, addDays(start, Number(form.days) - 1)];
  if (form.modality === 'RANGO' && form.start_date && form.end_date) return [form.start_date, form.end_date];
  if (form.modality === 'CICLICO' && Number(form.cycle_days) > 0) return [start, addDays(start, Number(form.cycle_days) - 1)];
  return null;
}

function spanDays([start, end]) {
  return Math.round((new Date(`${end}T00:00:00`) - new Date(`${start}T00:00:00`)) / 86400000) + 1;
}

function locationName(plan, warehouses, subwarehouses) {
  const warehouse = warehouses.find(item => item.id === plan.warehouse_id);
  const sub = subwarehouses.find(item => item.id === plan.subwarehouse_id);
  return `${warehouse?.name || 'Almacén'}${sub ? ` · ${sub.name}` : ''}`;
}

function deadlineLabel(plan) {
  if (!OPEN.includes(plan.status)) return null;
  if (plan.not_started) return `Inicia el ${dateLabel(plan.start_date)}`;
  if (plan.expired) return 'Plazo vencido';
  const left = plan.days_left + 1;
  return left === 1 ? 'Último día' : `${left} días restantes`;
}

function Meter({ value, tone }) {
  return <ProgressMeter className="plan-meter" value={value} tone={tone} aria-hidden="true"/>;
}

export default function AuditPlans({ tab, setTab, planId, setPlanId, draft, clearDraft, warehouses, subwarehouses,
  audits, refresh, openAudit, setError, isAdmin, canSupervise, currentUserId }) {
  if (tab === 'plan' && planId) {
    return <PlanDetail planId={planId} setPlanId={setPlanId} setTab={setTab} warehouses={warehouses}
      subwarehouses={subwarehouses} audits={audits} refresh={refresh} openAudit={openAudit} setError={setError}
      isAdmin={isAdmin} canSupervise={canSupervise} currentUserId={currentUserId}/>;
  }
  return <PlanList setTab={setTab} setPlanId={setPlanId} draft={draft} clearDraft={clearDraft} warehouses={warehouses}
    subwarehouses={subwarehouses} setError={setError} canSupervise={canSupervise}/>;
}

// ---------- Listado ----------

function PlanList({ setTab, setPlanId, draft, clearDraft, warehouses, subwarehouses, setError, canSupervise }) {
  const [plans, setPlans] = useState(null);
  const [showCreate, setShowCreate] = useState(Boolean(draft));
  const [filter, setFilter] = useState('ABIERTOS');

  const load = useCallback(async () => {
    try {
      setPlans(await api('/api/inventory-plans'));
    } catch (error) {
      setError(error.message);
      setPlans([]);
    }
  }, [setError]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (draft) setShowCreate(true); }, [draft]);

  function openPlan(plan) {
    setPlanId(plan.id);
    setTab('plan');
  }

  const rows = plans || [];
  const counts = {
    ABIERTOS: rows.filter(plan => plan.status === 'ABIERTO').length,
    EVALUACION: rows.filter(plan => plan.status === 'EVALUACION').length,
    CERRADOS: rows.filter(plan => plan.status === 'CERRADO' || plan.status === 'CERRADO_PARCIAL').length,
    TODOS: rows.length
  };
  const visible = rows.filter(plan => filter === 'TODOS'
    || (filter === 'ABIERTOS' && plan.status === 'ABIERTO')
    || (filter === 'EVALUACION' && plan.status === 'EVALUACION')
    || (filter === 'CERRADOS' && (plan.status === 'CERRADO' || plan.status === 'CERRADO_PARCIAL')));

  return <section className="audit-operation plan-home">
    <div className="audit-page-heading">
      <div className="audit-heading-main">
        <span className="audit-heading-icon"><Layers size={20}/></span>
        <div><button className="audit-back-link" onClick={() => setTab('inicio')}><ArrowLeft size={15}/> Tomas de inventario</button><h2>Inventarios parciales por línea</h2></div>
      </div>
      <div className="audit-toolbar-actions">
        <button className="secondary" onClick={load}><RefreshCw size={16}/> Actualizar</button>
        <button className="primary" onClick={() => { setShowCreate(value => !value); if (showCreate) clearDraft(); }}>
          {showCreate ? <><X size={16}/> Cancelar</> : <><Plus size={16}/> Nuevo plan</>}</button>
      </div>
    </div>
    {showCreate && <PlanCreate draft={draft} warehouses={warehouses} subwarehouses={subwarehouses} setError={setError} canSupervise={canSupervise}
      onCreated={plan => { clearDraft(); setShowCreate(false); openPlan(plan); }}/>}
    <div className="audit-history-filters">
      <div className="audit-segmented" role="radiogroup" aria-label="Filtrar planes por estado">
        {[['ABIERTOS', 'En curso'], ['EVALUACION', 'Evaluación final'], ['CERRADOS', 'Cerrados'], ['TODOS', 'Todos']].map(([value, label]) =>
          <button key={value} type="button" role="radio" aria-checked={filter === value} className={filter === value ? 'selected' : ''}
            onClick={() => setFilter(value)}>{label}<span>{counts[value]}</span></button>)}
      </div>
    </div>
    <div className="table-wrap audit-table plan-table"><table>
      <thead><tr><th>Plan</th><th>Ubicación</th><th>Plazo</th><th>Avance por líneas</th><th>Líneas en conteo</th><th>Estado</th><th></th></tr></thead>
      <tbody>
        {visible.map(plan => {
          const deadline = deadlineLabel(plan);
          return <tr key={plan.id}>
            <td data-label="Plan"><div className="audit-id-cell"><span className="audit-id-icon"><Layers size={16}/></span><div><b>{plan.number}</b>
              <small>{plan.modality_label}{plan.modality === 'CICLICO' ? ` · ciclo ${plan.cycle_number}` : ''}</small></div></div></td>
            <td data-label="Ubicación">{locationName(plan, warehouses, subwarehouses)}<small>{plan.responsible}</small></td>
            <td data-label="Plazo">{dateLabel(plan.start_date)} – {dateLabel(plan.end_date)}{deadline && <small className={plan.expired ? 'plan-text-bad' : ''}>{deadline}</small>}</td>
            <td data-label="Avance"><div className="plan-progress-cell"><PlanSegments progress={plan.progress} compact/>
              <small><b>{plan.progress.lines_touched ?? 0}/{plan.progress.lines_total}</b> tocadas · {plan.progress.lines_closed ?? plan.progress.lines_done} cerradas
                {plan.progress.lines_counting ? ` · ${plan.progress.lines_counting} en conteo` : ''}</small></div></td>
            <td data-label="Líneas en conteo">{plan.active_lines?.length
              ? plan.active_lines.map(line => <div key={line.id} className="plan-list-active">{line.family}<small>{line.assignee_name} · {line.audit_number}</small></div>)
              : <span className="muted">—</span>}</td>
            <td data-label="Estado"><span className={`audit-state plan-state-${plan.status.toLowerCase()}`}>{PLAN_STATUS[plan.status] || plan.status}</span></td>
            <td className="audit-open-cell"><button className="secondary" onClick={() => openPlan(plan)}>Abrir plan <ArrowRight size={15}/></button></td>
          </tr>;
        })}
        {plans && !visible.length && <tr className="audit-empty-row"><td colSpan="7"><div className="audit-empty-state"><Layers size={22}/><b>No hay planes para mostrar.</b></div></td></tr>}
        {!plans && <tr className="audit-empty-row"><td colSpan="7"><div className="audit-empty-state"><RefreshCw size={20}/><b>Cargando planes…</b></div></td></tr>}
      </tbody>
    </table></div>
  </section>;
}

// ---------- Nuevo plan ----------

function PlanCreate({ draft, warehouses, subwarehouses, setError, onCreated, canSupervise }) {
  const [form, setForm] = useState(() => ({
    warehouse_id: draft?.warehouse_id || '', subwarehouse_id: draft?.subwarehouse_id || '', responsible: draft?.responsible || '',
    observations: draft?.observations || '', modality: 'MES', month: today().slice(0, 7), start_date: today(), end_date: '',
    days: 15, cycle_days: 30, max_idle_days: '', max_parallel: 1
  }));
  const [universe, setUniverse] = useState(null);
  const [order, setOrder] = useState([]);
  const [scope, setScope] = useState('SELECCION');
  const [selected, setSelected] = useState([]);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const set = patch => setForm(current => ({ ...current, ...patch }));
  const locationSubs = subwarehouses.filter(item => item.active && String(item.warehouse_id) === String(form.warehouse_id));
  const dates = previewDates(form);

  useEffect(() => {
    setSelected([]);
    setSearch('');
    if (!form.warehouse_id) { setUniverse(null); setOrder([]); return; }
    let live = true;
    const params = new URLSearchParams({ warehouse_id: form.warehouse_id });
    if (form.subwarehouse_id) params.set('subwarehouse_id', form.subwarehouse_id);
    setUniverse('loading');
    api(`/api/inventory-plans/families?${params}`).then(data => {
      if (!live) return;
      setUniverse(data);
      setOrder(data.families);
    }).catch(error => {
      if (!live) return;
      setUniverse({ error: error.status === 403 || error.status === 404
        ? 'El servidor no reconoce los planes por línea. Reinicia el backend para cargar la versión actualizada.'
        : error.message });
      setOrder([]);
    });
    return () => { live = false; };
  }, [form.warehouse_id, form.subwarehouse_id, reload]);

  function move(index, step, setList = setOrder) {
    setList(current => {
      const next = [...current];
      const target = index + step;
      if (target < 0 || target >= next.length) return current;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  function toggle(item) {
    setSelected(current => current.some(entry => entry.family === item.family)
      ? current.filter(entry => entry.family !== item.family)
      : [...current, item]);
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const payload = {
        warehouse_id: Number(form.warehouse_id), subwarehouse_id: form.subwarehouse_id ? Number(form.subwarehouse_id) : null,
        modality: form.modality, responsible: form.responsible, observations: form.observations,
        scope, families: (scope === 'SELECCION' ? selected : order).map(item => item.family),
        max_parallel: canSupervise ? Number(form.max_parallel) : 1
      };
      if (form.modality === 'MES') payload.month = form.month;
      if (form.modality !== 'MES') payload.start_date = form.start_date || null;
      if (form.modality === 'DIAS') payload.days = Number(form.days);
      if (form.modality === 'RANGO') payload.end_date = form.end_date;
      if (form.modality === 'CICLICO') {
        payload.cycle_days = Number(form.cycle_days);
        if (form.max_idle_days) payload.max_idle_days = Number(form.max_idle_days);
      }
      const plan = await api('/api/inventory-plans', { method: 'POST', body: JSON.stringify(payload) });
      setError(`Plan ${plan.number} creado con ${plan.progress.lines_total} líneas. Inicia la primera línea cuando el equipo esté listo.`);
      onCreated(plan);
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  const ready = Boolean(universe && universe !== 'loading' && !universe.error);
  const blocked = ready && (universe.open_plan || universe.open_audit || !universe.base || !universe.families.length);
  const planLines = scope === 'SELECCION' ? selected : order;
  const totalSkus = ready ? planLines.reduce((total, item) => total + item.sku_count, 0) : 0;
  const term = search.trim().toLocaleLowerCase();
  const available = ready ? universe.families.filter(item => !term || item.family.toLocaleLowerCase().includes(term)) : [];
  const chosen = new Set(selected.map(item => item.family));
  const missing = [!form.warehouse_id && 'el almacén', !form.responsible.trim() && 'el responsable', !dates && 'el plazo',
    form.warehouse_id && ready && !planLines.length && 'elegir al menos una línea'].filter(Boolean);
  const moves = (item, index, list, setList) => <span className="plan-order-moves">
    <button type="button" className="secondary" aria-label={`Subir ${item.family}`} disabled={index === 0} onClick={() => move(index, -1, setList)}><ArrowDown size={14} style={{ transform: 'rotate(180deg)' }}/></button>
    <button type="button" className="secondary" aria-label={`Bajar ${item.family}`} disabled={index === list.length - 1} onClick={() => move(index, 1, setList)}><ArrowDown size={14}/></button>
  </span>;

  return <form className="audit-create-form plan-create-form" onSubmit={submit}>
    <div className="audit-create-heading audit-field-wide"><span className="audit-heading-icon"><Layers size={18}/></span><div><h3>Nuevo plan de inventario por líneas</h3></div></div>
    <label className="field"><span>Almacén</span><select required value={form.warehouse_id} onChange={event => set({ warehouse_id: event.target.value, subwarehouse_id: '' })}>
      <option value="">Seleccionar</option>{warehouses.filter(item => item.active).map(item => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select></label>
    <label className="field"><span>Subalmacén</span><select value={form.subwarehouse_id} onChange={event => set({ subwarehouse_id: event.target.value })}>
      <option value="">Almacén principal</option>{locationSubs.map(item => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select></label>
    <label className="field"><span>Responsable</span><input required maxLength={120} value={form.responsible} onChange={event => set({ responsible: event.target.value })} placeholder="Responsable del plan"/></label>
    <label className="field" title={canSupervise ? undefined : 'Solo administradores y supervisores cuentan líneas en paralelo'}><span>Líneas en conteo</span>
      <select value={canSupervise ? form.max_parallel : 1} disabled={!canSupervise} onChange={event => set({ max_parallel: Number(event.target.value) })}>
      {(canSupervise ? PARALLEL_OPTIONS : [1]).map(value => <option key={value} value={value}>{parallelOption(value)}</option>)}</select></label>

    <fieldset className="plan-modalities audit-field-wide">
      <legend>Plazo del plan</legend>
      {MODALITIES.map(({ value, label, icon: Icon }) => <label key={value} className={form.modality === value ? 'selected' : ''}>
        <input type="radio" name="plan-modality" value={value} checked={form.modality === value} onChange={() => set({ modality: value })}/>
        <span className="plan-modality-icon"><Icon size={17}/></span><b>{label}</b>
      </label>)}
    </fieldset>
    {form.modality === 'MES' && <label className="field"><span>Mes</span><input type="month" required value={form.month} onChange={event => set({ month: event.target.value })}/></label>}
    {form.modality !== 'MES' && <label className="field"><span>Inicio</span><input type="date" required value={form.start_date} min={today()} onChange={event => set({ start_date: event.target.value })}/></label>}
    {form.modality === 'DIAS' && <label className="field"><span>Plazo (días)</span><input type="number" required min="1" max="366" value={form.days} onChange={event => set({ days: event.target.value })}/></label>}
    {form.modality === 'RANGO' && <label className="field"><span>Fin</span><input type="date" required value={form.end_date} min={form.start_date || today()} onChange={event => set({ end_date: event.target.value })}/></label>}
    {form.modality === 'CICLICO' && <>
      <label className="field"><span>Duración del ciclo (días)</span><input type="number" required min="7" max="365" value={form.cycle_days} onChange={event => set({ cycle_days: event.target.value })}/></label>
      <label className="field"><span>Alertar línea sin contar a los (días)</span><input type="number" min="1" max="730" value={form.max_idle_days} placeholder={`${form.cycle_days || '—'} · igual al ciclo`} onChange={event => set({ max_idle_days: event.target.value })}/></label>
    </>}
    <div className="plan-dates-preview">{dates ? <><CalendarRange size={16}/><span>{form.modality === 'CICLICO' ? 'Ciclo 1: del ' : 'Del '}<b>{dateLabel(dates[0])}</b> al <b>{dateLabel(dates[1])}</b> · {spanDays(dates)} días{form.modality === 'CICLICO' ? '. Al cerrarlo se abre el siguiente.' : ''}</span></> : <span className="muted">Completa el plazo</span>}</div>

    <div className="plan-order audit-field-wide">
      <div className="plan-order-head">
        <div><b><ListOrdered size={16}/> Líneas a inventariar</b>
          {!form.warehouse_id && <small>Elige el almacén para ver sus líneas.</small>}</div>
        {ready && universe.families.length > 0 && <div className="audit-segmented plan-scope" role="radiogroup" aria-label="Líneas del plan">
          {[['SELECCION', 'Elegir líneas'], ['TODAS', 'Todas las líneas']].map(([value, label]) =>
            <button key={value} type="button" role="radio" aria-checked={scope === value} className={scope === value ? 'selected' : ''}
              onClick={() => setScope(value)}>{label}</button>)}
        </div>}
      </div>
      {universe === 'loading' && <p className="plan-order-note">Cargando líneas…</p>}
      {universe?.error && <p className="plan-order-note bad" role="alert"><AlertTriangle size={15}/> No se pudieron cargar las líneas: {universe.error}
        <button type="button" className="secondary compact-btn" onClick={() => setReload(value => value + 1)}><RefreshCw size={14}/> Reintentar</button></p>}
      {ready && universe.base && !universe.families.length && <p className="plan-order-note bad"><AlertTriangle size={15}/> La base de stock vigente no tiene SKU con stock.</p>}
      {ready && universe.open_plan && <p className="plan-order-note bad"><AlertTriangle size={15}/> Ya hay un plan abierto en esta ubicación: {universe.open_plan.number}.</p>}
      {ready && universe.open_audit && <p className="plan-order-note bad"><AlertTriangle size={15}/> Hay una toma abierta en esta ubicación ({universe.open_audit.number}). Ciérrala o anúlala primero.</p>}
      {ready && !universe.base && <p className="plan-order-note bad"><AlertTriangle size={15}/> No hay base de stock cargada para esta ubicación.</p>}
      {ready && universe.base?.stale && <p className="plan-order-note warn"><Clock size={15}/> La base de stock tiene {Math.round(universe.base.age_hours)} horas. Actualízala antes de iniciar cada línea.</p>}

      {ready && universe.families.length > 0 && scope === 'SELECCION' && <div className="plan-picker">
        <div className="plan-picker-pane">
          <div className="product-search plan-picker-search"><Search size={15}/><input value={search} onChange={event => setSearch(event.target.value)}
            placeholder={`Buscar entre ${universe.families.length} líneas`} aria-label="Buscar línea"/></div>
          <ul className="plan-picker-list">
            {available.map(item => <li key={item.family}><label className={chosen.has(item.family) ? 'selected' : ''}>
              <input type="checkbox" checked={chosen.has(item.family)} onChange={() => toggle(item)}/>
              <span className="plan-order-name"><b>{item.family}</b><small>{item.sku_count} SKU · {valueSummary(item.values)}</small></span>
            </label></li>)}
            {!available.length && <li className="plan-picker-empty">Ninguna línea coincide con «{search}».</li>}
          </ul>
        </div>
        <div className="plan-picker-pane">
          <div className="plan-picker-title"><b>Orden del plan</b>{selected.length > 0 && <button type="button" onClick={() => setSelected([])}>Quitar todas</button>}</div>
          {selected.length ? <ol className="plan-order-list">
            {selected.map((item, index) => <li key={item.family}>
              <span className="plan-order-pos">{index + 1}</span>
              <span className="plan-order-name"><b>{item.family}</b><small>{item.sku_count} SKU · {valueSummary(item.values)}</small></span>
              {moves(item, index, selected, setSelected)}
              <button type="button" className="secondary plan-order-remove" aria-label={`Quitar ${item.family}`} onClick={() => toggle(item)}><X size={14}/></button>
            </li>)}
          </ol> : <p className="plan-picker-empty"><ListOrdered size={18}/>Marca las líneas a contar.</p>}
        </div>
      </div>}

      {ready && order.length > 0 && scope === 'TODAS' && <>
        <div className="plan-picker-title"><b>Orden del plan</b>
          {order.length > 1 && <button type="button" onClick={() => setOrder(universe.families)}><ArrowUpDown size={14}/> Mayor valor primero</button>}</div>
        <ol className="plan-order-list">
          {order.map((item, index) => <li key={item.family}>
            <span className="plan-order-pos">{index + 1}</span>
            <span className="plan-order-name"><b>{item.family}</b><small>{item.sku_count} SKU · {valueSummary(item.values)}</small></span>
            {moves(item, index, order, setOrder)}
          </li>)}
        </ol>
      </>}
    </div>
    <label className="field audit-field-wide"><span>Observaciones</span><textarea rows="2" maxLength={2000} value={form.observations} onChange={event => set({ observations: event.target.value })}/></label>
    {/* Un solo resumen, preciso, de lo que se va a crear; o de lo que falta para poder crearlo. */}
    {!blocked && <p className={`plan-create-summary audit-field-wide${missing.length ? ' pending' : ''}`} aria-live="polite">
      {missing.length
        ? <><AlertTriangle size={15}/><span>Para crear el plan falta {listText(missing)}.</span></>
        : <><CircleCheck size={15}/><span><b>{planLines.length} {planLines.length === 1 ? 'línea' : 'líneas'} · {totalSkus} SKU · {valueSummary(sumValues(planLines))}</b>
          {' '}del {dateLabel(dates[0])} al {dateLabel(dates[1])}{form.modality === 'CICLICO' ? `, en ciclos de ${form.cycle_days} días` : ''}.
          {' '}{form.max_parallel > 1 ? `Hasta ${form.max_parallel} líneas a la vez, cada una con un gestor distinto` : 'Una línea a la vez'}, en el orden indicado.
          {scope === 'TODAS' && ' Si se carga una base de stock nueva, sus líneas nuevas se suman al final.'}</span></>}
    </p>}
    <button className="primary audit-field-wide audit-create-submit" disabled={busy || !ready || blocked || missing.length > 0}>
      {busy ? 'Creando…' : <>Crear plan <ArrowRight size={16}/></>}</button>
  </form>;
}

// ---------- Detalle ----------

function PlanDetail({ planId, setPlanId, setTab, warehouses, subwarehouses, audits, refresh, openAudit, setError, isAdmin, canSupervise, currentUserId }) {
  const [plan, setPlan] = useState(null);
  const [gestores, setGestores] = useState(null);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(null);
  const [scores, setScores] = useState(initialScores);
  const [notes, setNotes] = useState('');
  const [closeReason, setCloseReason] = useState('');
  const [showLog, setShowLog] = useState(false);
  const [lineFilter, setLineFilter] = useState('PROXIMAS');
  const [linePage, setLinePage] = useState(1);
  const [view, setView] = useState('seguimiento');

  const load = useCallback(async () => {
    try {
      const data = await api(`/api/inventory-plans/${planId}`);
      setPlan(data);
      return data;
    } catch (error) {
      setError(error.message);
      return null;
    }
  }, [planId, setError]);
  useEffect(() => { setPlan(null); load(); }, [load]);
  // Gestores disponibles y quién tiene ya una línea abierta; se recarga al cambiar las líneas en conteo.
  const activeKey = plan?.status === 'ABIERTO' ? (plan.active_lines || []).map(line => `${line.id}:${line.assignee_id}`).join(',') : null;
  useEffect(() => {
    if (activeKey === null) return;
    let live = true;
    api('/api/inventory-plans/gestores').then(rows => { if (live) setGestores(rows); }).catch(error => { if (live) setError(error.message); });
    return () => { live = false; };
  }, [activeKey, setError]);
  useEffect(() => {
    if (!plan?.evaluation) return;
    const saved = new Map((plan.evaluation.scores || []).map(item => [item.key, item.score]));
    setScores(initialScores().map(item => saved.has(item.key) ? { ...item, score: Number(saved.get(item.key)) } : item));
    setNotes(plan.evaluation.observations || '');
  }, [plan?.evaluation?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function act(path, body, message) {
    setBusy(true);
    try {
      const result = await api(`/api/inventory-plans/${planId}${path}`, { method: 'POST', body: JSON.stringify(body || {}) });
      const next = result.plan || result;
      setPlan(next);
      if (message) setError(typeof message === 'function' ? message(result) : message);
      return result;
    } catch (error) {
      setError(error.message);
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function goToAudit(auditId, fallback) {
    let audit = audits.find(item => item.id === auditId) || fallback;
    if (!audit) audit = (await api('/api/audits').catch(() => [])).find(item => item.id === auditId);
    if (audit && await openAudit(audit)) setTab('flujo');
  }

  async function startLine({ lineId, assigneeId, forceReason, extend }) {
    const body = {};
    if (lineId) body.line_id = Number(lineId);
    if (assigneeId) body.assignee_id = Number(assigneeId);
    if (forceReason) body.force_reason = forceReason;
    if (extend) body.extend = true;
    const result = await act('/start', body, data => [`Línea ${data.plan.lines.find(line => line.audit_id === data.audit.id)?.family} iniciada: toma ${data.audit.number}, gestor ${data.audit.responsible}.`, ...data.warnings].join(' '));
    if (!result) return false;
    await refresh();
    // Quien inicia su propia línea pasa directo al conteo; si la asignó a otro gestor, se queda en el plan.
    if (result.audit.assigned_user_id === currentUserId) await goToAudit(result.audit.id, result.audit);
    return true;
  }

  async function saveEvaluation(event) {
    event.preventDefault();
    await act('/evaluation', { scores, observations: notes, auditor: plan.responsible }, 'Evaluación del almacén guardada.');
  }

  async function closePlan() {
    const result = await act('/close', { reason: closeReason }, data => data.next_plan
      ? `Plan cerrado. Se abrió el ciclo siguiente: ${data.next_plan.number}.`
      : 'Plan cerrado.');
    if (result) setCloseReason('');
  }

  if (!plan) return <section className="audit-operation plan-detail"><div className="audit-empty-state plan-loading"><RefreshCw size={20}/><b>Cargando plan…</b></div></section>;

  const progress = plan.progress;
  const open = OPEN.includes(plan.status);
  const missing = plan.lines.filter(line => !['CERRADA', 'SIN_STOCK'].includes(line.status)).length;
  const coverage = progress.skus_pct;
  const evaluationPct = scorePercent(scores);
  const location = locationName(plan, warehouses, subwarehouses);
  const deadline = deadlineLabel(plan);
  const canRecount = isAdmin && open && !plan.expired;
  const filter = !open && lineFilter === 'PROXIMAS' ? 'TODAS' : lineFilter;
  const filtered = filterLines(plan.lines, filter);
  const pages = Math.max(1, Math.ceil(filtered.length / LINES_PER_PAGE));
  const page = Math.min(linePage, pages);
  const shownLines = filtered.slice((page - 1) * LINES_PER_PAGE, page * LINES_PER_PAGE);
  const firstPendingId = plan.lines.find(line => line.status === 'PENDIENTE')?.id;
  const pendingCount = plan.lines.filter(line => line.status === 'EN_CONTEO' || line.status === 'PENDIENTE').length;
  const filterCount = key => key === 'PROXIMAS' ? pendingCount : filterLines(plan.lines, key).length;

  return <section className="audit-operation plan-detail">
    <div className="audit-page-heading audit-workspace-heading">
      <div className="audit-workspace-title">
        <button className="audit-back-link" onClick={() => setTab('planes')}><ArrowLeft size={15}/> Todos los planes</button>
        <div className="audit-title-row"><h2>{plan.number}</h2><span className={`audit-state plan-state-${plan.status.toLowerCase()}`}>{PLAN_STATUS[plan.status] || plan.status}</span></div>
        <div className="audit-meta-chips">
          <span><Warehouse size={14}/>{location}</span>
          <span><CalendarRange size={14}/>{dateLabel(plan.start_date)} – {dateLabel(plan.end_date)}{deadline ? ` · ${deadline}` : ''}</span>
          <span>{plan.modality === 'CICLICO' ? <Repeat size={14}/> : <Timer size={14}/>}{plan.modality_label}{plan.modality === 'CICLICO' ? ` · ciclo ${plan.cycle_number}` : ''}</span>
          <span><UserRound size={14}/>{plan.responsible}</span>
          <span><Users size={14}/>{parallelLabel(plan.max_parallel || 1)}</span>
        </div>
      </div>
      <div className="audit-toolbar-actions">
        <button className="secondary" onClick={load} disabled={busy}><RefreshCw size={16}/> Actualizar</button>
        {canSupervise && open && !plan.expired && <button className="secondary" disabled={busy} onClick={() => setDialog({ kind: 'add' })}><Plus size={16}/> Agregar línea</button>}
        {isAdmin && open && <button className="secondary audit-cancel-button" onClick={() => setDialog({ kind: 'cancel' })}><Ban size={16}/> Anular plan</button>}
      </div>
    </div>

    <div className="plan-view-tabs audit-segmented" role="tablist" aria-label="Vista del plan">
      {[['seguimiento', 'Seguimiento'], ['general', 'Inventario general']].map(([key, label]) =>
        <button key={key} type="button" role="tab" aria-selected={view === key} className={view === key ? 'selected' : ''}
          onClick={() => setView(key)}>{label}{key === 'general' && <span>{progress.lines_closed ?? progress.lines_done}/{progress.lines_total - (progress.lines_without_stock || 0)}</span>}</button>)}
    </div>

    {view === 'general' && <PlanGeneral planId={plan.id} location={location} setError={setError} onOpenAudit={id => goToAudit(id)}/>}

    {view === 'seguimiento' && <>
    {plan.alerts?.length > 0 && <div className="plan-alerts">{plan.alerts.map(alert =>
      <p key={alert.text} className={`plan-alert ${alert.tone}`}><AlertTriangle size={16}/>{alert.text}</p>)}</div>}

    <section className="plan-progress-board" aria-label="Avance por líneas">
      <div className="plan-progress-board-head">
        <small>Avance por líneas</small>
        <strong>{progress.lines_done}<span>/{progress.lines_total}</span> <em>resueltas · {pctLabel(progress.lines_pct)}</em></strong>
      </div>
      <PlanLineProgress progress={progress}/>
    </section>

    <div className="plan-kpis plan-kpis-3">
      <div className="plan-kpi">
        <small>SKU contados</small>
        <strong>{progress.skus_done}<span>/{progress.skus_total}</span></strong>
        <Meter value={progress.skus_pct}/>
        <em>{pctLabel(progress.skus_pct)}</em>
      </div>
      <div className="plan-kpi">
        <small>Valor cubierto</small>
        {progress.values.length ? progress.values.map(row => <div className="plan-kpi-money" key={row.currency}>
          <span><b>{pctLabel(row.pct)}</b> {row.currency}</span><Meter value={row.pct}/><em>{money(row.done, row.currency)} de {money(row.total, row.currency)}</em>
        </div>) : <strong>—</strong>}
      </div>
      <div className="plan-kpi">
        <small>ERI {missing && plan.status !== 'CERRADO' ? 'parcial' : 'del plan'}</small>
        <strong>{pctLabel(progress.eri)}</strong>
        <em>{progress.exact} exactos de {progress.counted} contados{missing ? ` · cobertura ${pctLabel(coverage)}` : ''}</em>
      </div>
    </div>

    <CountingPanel plan={plan} isAdmin={isAdmin} canSupervise={canSupervise} currentUserId={currentUserId} gestores={gestores} busy={busy}
      onStart={startLine} onOpen={line => goToAudit(line.audit_id)} onReassign={line => setDialog({ kind: 'assign', line })}
      onParallel={value => act('/parallel', { max_parallel: value }, `Líneas en paralelo: ${parallelLabel(value)}.`)}/>

    <div className="plan-lines">
      <div className="plan-lines-head">
        <h4 className="audit-subheading"><ListOrdered size={16}/> Líneas del plan</h4>
        <div className="audit-segmented" role="radiogroup" aria-label="Filtrar líneas">
          {LINE_FILTERS.filter(([key]) => open || key !== 'PROXIMAS').map(([key, label]) =>
            <button key={key} type="button" role="radio" aria-checked={filter === key} className={filter === key ? 'selected' : ''}
              onClick={() => { setLineFilter(key); setLinePage(1); }}>{label}<span>{filterCount(key)}</span></button>)}
        </div>
      </div>
      <div className="table-wrap audit-table plan-lines-table"><table>
        <thead><tr><th>#</th><th>Línea</th><th>SKU</th><th>Valor</th><th>Estado</th><th>ERI</th><th></th></tr></thead>
        <tbody>{!shownLines.length && <tr className="audit-empty-row"><td colSpan="7"><div className="audit-empty-state compact"><b>No hay líneas en este filtro.</b></div></td></tr>}
        {shownLines.map(line => <tr key={line.id} data-status={line.status.toLowerCase()} className={line.status === 'EN_CONTEO' ? 'plan-line-current' : undefined}>
          <td data-label="#"><span className="plan-order-pos">{line.position}</span></td>
          <td data-label="Línea"><b>{line.family}</b>
            <span className="plan-line-tags">
              {ORIGIN[line.origin] && <i>{ORIGIN[line.origin]}</i>}
              {line.postponed && <i title={line.postpone_reason}>Pospuesta</i>}
              {line.recount && <i title={line.recount_reason}>Reconteo</i>}
            </span>
            {line.audit_number && <small>{line.audit_number}{line.status === 'EN_CONTEO' && TRAMO_STAGE[line.audit_status] ? ` · ${TRAMO_STAGE[line.audit_status]}` : ''}
              {line.assignee_name && ['EN_CONTEO', 'CERRADA'].includes(line.status) ? ` · Gestor ${line.assignee_name}` : ''}</small>}
          </td>
          <td data-label="SKU">{line.sku_count}</td>
          <td data-label="Valor" className="plan-line-value">{valueSummary(line.values)}</td>
          <td data-label="Estado"><span className={`plan-line-state line-${line.status.toLowerCase()}`}>{LINE_STATUS[line.status] || line.status}</span>
            {line.closed_at && line.status === 'CERRADA' && <small>{new Date(line.closed_at).toLocaleDateString('es-PE')}</small>}</td>
          <td data-label="ERI">{line.eri == null ? <span className="muted">—</span> : <b>{pctLabel(line.eri)}</b>}</td>
          <td className="plan-line-actions">
            {line.status === 'EN_CONTEO' && <button className="secondary compact-btn" onClick={() => goToAudit(line.audit_id)}>
              {isAdmin || line.assignee_id === currentUserId ? <>Continuar <ArrowRight size={14}/></> : 'Ver toma'}</button>}
            {line.status === 'CERRADA' && line.audit_id && <button className="secondary compact-btn" onClick={() => goToAudit(line.audit_id)}>Ver toma</button>}
            {line.id === firstPendingId && plan.status === 'ABIERTO' && !line.postponed && !plan.expired &&
              <button className="secondary compact-btn" disabled={busy} onClick={() => setDialog({ kind: 'postpone', line })}><ArrowDown size={14}/> Posponer</button>}
            {line.status === 'CERRADA' && canRecount && <button className="secondary compact-btn" disabled={busy} onClick={() => setDialog({ kind: 'recount', line })}><RotateCcw size={14}/> Recontar</button>}
          </td>
        </tr>)}</tbody>
      </table></div>
      {filter === 'PROXIMAS' && pendingCount > UPCOMING && <p className="plan-lines-more">
        y {pendingCount - UPCOMING} líneas más por contar · <button type="button" onClick={() => { setLineFilter('TODAS'); setLinePage(1); }}>Ver todas</button></p>}
      {pages > 1 && <div className="plan-pager">
        <button type="button" className="secondary compact-btn" disabled={page === 1} onClick={() => setLinePage(page - 1)}>Anterior</button>
        <span>Página {page} de {pages} · {filtered.length} líneas</span>
        <button type="button" className="secondary compact-btn" disabled={page === pages} onClick={() => setLinePage(page + 1)}>Siguiente</button>
      </div>}
    </div>

    {plan.status === 'EVALUACION' && <section className="audit-stage plan-final">
      <div className="audit-stage-heading">
        <div className="audit-heading-main"><span className="audit-heading-icon"><ClipboardCheck size={19}/></span><div><h3>Evaluación del almacén y cierre del plan</h3></div></div>
        {plan.evaluation && <span className="audit-evaluation-score"><CircleCheck size={15}/> Guardada · {Number(plan.evaluation.score_percent).toFixed(1)}%</span>}
      </div>
      <form className="audit-evaluation-form" onSubmit={saveEvaluation}>
        <div className="audit-evaluation-result">
          <div><span>Resultado de la evaluación</span><small>Promedio {(evaluationPct / 20).toFixed(1)} de 5 · {scoreLabels[Math.min(5, Math.max(1, Math.round(evaluationPct / 20)))]}</small></div>
          <strong>{evaluationPct.toFixed(1)}%</strong>
          <div className="audit-evaluation-meter" aria-hidden="true"><span style={{ width: `${evaluationPct}%` }}/></div>
        </div>
        <AuditEvaluationCriteria scores={scores} setScores={setScores} name={`plan-${plan.id}`}/>
        <label className="field audit-evaluation-notes"><span>Observaciones de la evaluación</span><textarea rows="3" value={notes} onChange={event => setNotes(event.target.value)}/></label>
        {missing > 0 && <label className="field audit-evaluation-notes plan-close-reason"><span>Motivo del cierre parcial · {missing} {missing === 1 ? 'línea queda' : 'líneas quedan'} sin contar</span>
          <textarea rows="2" maxLength={500} value={closeReason} onChange={event => setCloseReason(event.target.value)}
            placeholder={plan.modality === 'CICLICO' ? 'Las líneas sin contar pasan primero al siguiente ciclo' : 'Explica por qué el plan cierra sin todas las líneas'}/></label>}
        <div className="audit-action-footer audit-sticky-footer">
          <span>{plan.evaluation ? (missing ? `Cierre parcial · cobertura ${pctLabel(coverage)} de SKU` : 'Todas las líneas cerradas') : 'Guarda la evaluación para cerrar el plan'}</span>
          <div>
            <button className="secondary" type="submit" disabled={busy}><Save size={16}/> Guardar evaluación</button>
            <button className="primary" type="button" disabled={busy || !plan.evaluation || (missing > 0 && closeReason.trim().length < MIN_REASON)} onClick={closePlan}>
              <Lock size={16}/> {missing ? 'Cerrar plan parcial' : 'Cerrar plan'}</button>
          </div>
        </div>
      </form>
    </section>}

    {!open && <ClosedSummary plan={plan} setPlanId={setPlanId}/>}
    </>}

    <div className="plan-log">
      <button type="button" className="plan-log-toggle" aria-expanded={showLog} onClick={() => setShowLog(value => !value)}>
        <History size={16}/> Bitácora del plan <span>{plan.events.length}</span></button>
      {showLog && <ol>{plan.events.map(event => <li key={event.id}>
        <time>{new Date(event.created_at).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })}</time>
        <span>{event.details}</span><small>{event.actor}</small>
      </li>)}</ol>}
    </div>

    {dialog?.kind === 'assign' && <AssignDialog line={dialog.line} gestores={gestores || []} busy={busy} onClose={() => setDialog(null)}
      onSubmit={async assigneeId => {
        const result = await act(`/lines/${dialog.line.id}/assign`, { assignee_id: assigneeId }, data =>
          `${dialog.line.family} reasignada a ${data.active_lines.find(line => line.id === dialog.line.id)?.assignee_name}.`);
        if (result) { setDialog(null); await refresh(); }
      }}/>}

    {dialog?.kind === 'add' && <AddLineDialog plan={plan} setError={setError} onClose={() => setDialog(null)}
      onSubmit={async body => {
        // El error se muestra dentro del diálogo: el mensaje de la página queda oculto detrás de él.
        try {
          const data = await api(`/api/inventory-plans/${planId}/lines`, { method: 'POST', body: JSON.stringify(body) });
          const line = data.lines.find(item => item.family.toLocaleLowerCase() === body.family.toLocaleLowerCase());
          setPlan(data);
          setDialog(null);
          setError(`${line?.family || body.family} se agregó al plan en la posición ${line?.position}.`);
          return null;
        } catch (error) {
          return error.message;
        }
      }}/>}

    {dialog && !['assign', 'add'].includes(dialog.kind) && <ReasonDialog dialog={dialog} plan={plan} busy={busy} onClose={() => setDialog(null)} onSubmit={async reason => {
      const { kind, line } = dialog;
      const result = kind === 'cancel'
        ? await act('/cancel', { reason }, 'Plan anulado. Las líneas cerradas se conservan.')
        : kind === 'postpone'
          ? await act(`/lines/${line.id}/postpone`, { reason }, `${line.family} pasó al final del orden.`)
          : await act(`/lines/${line.id}/recount`, { reason }, `${line.family} se recontará a continuación.`);
      if (result) {
        setDialog(null);
        if (kind === 'cancel') await refresh();
      }
    }}/>}
  </section>;
}

// Líneas en conteo (cada una con su gestor) e inicio de la siguiente. Administradores y supervisores abren otra
// línea en paralelo, la delegan a cualquier gestor, la reasignan y cambian el límite; los demás usuarios inician
// su propia línea cuando no queda ninguna en conteo.
function CountingPanel({ plan, isAdmin, canSupervise, currentUserId, gestores, busy, onStart, onOpen, onReassign, onParallel }) {
  const [lineId, setLineId] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [forceReason, setForceReason] = useState('');
  if (plan.status !== 'ABIERTO') return null;
  const active = plan.active_lines || [];
  const max = plan.max_parallel || 1;
  const pending = plan.lines.filter(line => line.status === 'PENDIENTE');
  // Sugerida: la siguiente del orden que no comparte ubicaciones con las líneas en conteo.
  const suggested = plan.lines.find(line => line.id === (plan.suggested_line_id ?? plan.next_line_id)) || pending[0];
  const conflictsOf = line => (line && plan.conflicts?.[String(line.id)]) || [];
  const myOpen = gestores?.find(gestor => gestor.id === currentUserId)?.open_audit;
  const pickedLine = pending.some(line => String(line.id) === lineId) ? lineId : '';
  const target = pickedLine ? pending.find(line => String(line.id) === pickedLine) : suggested;
  const crossings = conflictsOf(target);
  const reason = forceReason.trim().replace(/\s+/g, ' ');
  const skipped = suggested && plan.suggested_line_id && plan.suggested_line_id !== plan.next_line_id;
  // Con líneas en conteo, iniciar otra es abrirla en paralelo; con el límite lleno, se amplía en uno.
  const parallel = active.length > 0;
  const extend = parallel && plan.slots_free === 0;
  let blocked = null;
  if (plan.not_started) blocked = `El plan inicia el ${dateLabel(plan.start_date)}.`;
  else if (plan.expired) blocked = 'Plazo vencido: no se pueden iniciar líneas nuevas.';
  else if (!pending.length) blocked = active.length ? 'No quedan líneas por iniciar.' : null;
  else if (parallel && !canSupervise) blocked = `Al cerrar ${active.length === 1 ? 'la línea en conteo' : 'las líneas en conteo'} se inicia la siguiente. Abrir otra en paralelo es de un administrador o supervisor.`;
  else if (extend && max >= PARALLEL_OPTIONS.at(-1)) blocked = `Se alcanzó el máximo de ${max} líneas en conteo a la vez. Cierra una para iniciar otra.`;
  else if (!canSupervise && myOpen) blocked = `Ya tienes la toma ${myOpen.number} en curso. Ciérrala antes de iniciar otra línea.`;
  if (!active.length && !blocked && !pending.length) return null;

  return <section className="plan-counting" aria-label="Líneas en conteo">
    <div className="plan-counting-head">
      <h4 className="audit-subheading"><Users size={16}/> Líneas en conteo <span>{active.length}/{max}</span></h4>
      {canSupervise && <label className="plan-parallel-edit"><span>En paralelo</span>
        <select value={max} disabled={busy} onChange={event => onParallel(Number(event.target.value))}>
          {PARALLEL_OPTIONS.map(value => <option key={value} value={value}>{parallelLabel(value)}</option>)}</select></label>}
    </div>
    {active.length > 0 && <ul className="plan-active-list">
      {active.map(line => {
        const mine = line.assignee_id === currentUserId;
        const pct = line.skus_total ? line.skus_counted / line.skus_total * 100 : 0;
        return <li key={line.id} className={mine ? 'mine' : undefined}>
          <span className="plan-order-pos">{line.position}</span>
          <div className="plan-active-main">
            <b>{line.family}</b>
            <small><UserRound size={13}/> {line.assignee_name}{mine ? ' (tú)' : ''} · {line.audit_number} · {TRAMO_STAGE[line.audit_status] || 'En curso'}</small>
            <div className="plan-active-progress"><Meter value={pct}/><em>{line.skus_counted}/{line.skus_total} SKU contados</em></div>
          </div>
          <div className="plan-active-actions">
            {canSupervise && <button type="button" className="secondary compact-btn" disabled={busy} onClick={() => onReassign(line)}><Repeat size={14}/> Reasignar</button>}
            <button type="button" className={mine ? 'primary compact-btn' : 'secondary compact-btn'} onClick={() => onOpen(line)}>
              {mine || isAdmin ? <>Continuar <ArrowRight size={14}/></> : 'Ver toma'}</button>
          </div>
        </li>;
      })}
    </ul>}
    {plan.locations_known === false && active.length > 0 && max > 1 && <p className="plan-counting-note">
      <AlertTriangle size={15}/>La base de stock no tiene ubicaciones: el sistema no puede detectar líneas que compartan racks o pasillos.</p>}
    {blocked ? <p className="plan-counting-note"><Clock size={15}/>{blocked}</p> : suggested && <form className="plan-start-form" onSubmit={async event => {
      event.preventDefault();
      if (crossings.length && (!canSupervise || reason.length < MIN_REASON)) return;
      // Con cruces se envía la línea elegida, para que el servidor no escoja otra.
      const started = await onStart({ lineId: crossings.length ? String(target.id) : pickedLine, assigneeId,
        forceReason: crossings.length ? reason : '', extend });
      if (started) { setLineId(''); setForceReason(''); }
    }}>
      <label className="field"><span>Línea</span><select value={pickedLine} disabled={busy} onChange={event => { setLineId(event.target.value); setForceReason(''); }}>
        <option value="">Siguiente sugerida: {suggested.family}{skipped ? ' (sin cruces)' : ''}</option>
        {pending.map(line => <option key={line.id} value={line.id}>{line.position}. {line.family} · {line.sku_count} SKU{conflictsOf(line).length ? ' · comparte ubicaciones' : ''}</option>)}
      </select></label>
      {parallel && <b className="plan-start-title audit-field-wide"><Plus size={15}/> Abrir otra línea en paralelo{extend ? ` · el límite pasa a ${max + 1}` : ''}</b>}
      {canSupervise ? <label className="field"><span>Gestor</span><select value={assigneeId} disabled={busy || !gestores} onChange={event => setAssigneeId(event.target.value)}>
        <option value="">Yo</option>
        {(gestores || []).filter(gestor => gestor.id !== currentUserId).map(gestor => <option key={gestor.id} value={gestor.id}>
          {gestor.name}{gestor.open_audit ? ` · ya cuenta ${gestor.open_audit.number}` : ''}</option>)}
      </select></label> : <div className="field plan-start-self"><span>Gestor</span><b>Tú</b></div>}
      <button className="primary" disabled={busy || (crossings.length > 0 && (!canSupervise || reason.length < MIN_REASON))}>
        {parallel ? <Plus size={16}/> : <Play size={16}/>} {busy ? 'Iniciando…' : crossings.length ? 'Iniciar igual' : parallel ? 'Abrir en paralelo' : 'Iniciar línea'}</button>
      {crossings.length > 0 && <div className="plan-crossing" role="alert">
        <b><AlertTriangle size={15}/> {target.family} comparte ubicaciones con líneas en conteo</b>
        <ul>{crossings.map(item => <li key={item.line_id}>
          {item.count} {item.count === 1 ? 'ubicación' : 'ubicaciones'} ({item.locations.join(', ')}{item.count > item.locations.length ? '…' : ''}) con <b>{item.family}</b>, en conteo por {item.assignee_name}.
        </li>)}</ul>
        {canSupervise ? <label className="field"><span>Motivo para iniciarla igual (queda en la bitácora)</span>
          <textarea rows="2" maxLength={500} value={forceReason} disabled={busy} onChange={event => setForceReason(event.target.value)}
            placeholder="Ej.: el gestor de Aceros ya terminó el rack R-02"/>
          <small className={reason && reason.length < MIN_REASON ? 'plan-field-hint bad' : 'plan-field-hint'}>Mínimo {MIN_REASON} caracteres.</small></label>
          : <small>Elige otra línea o espera a que se cierre la que está en esas ubicaciones. Un administrador o supervisor puede autorizar el inicio.</small>}
      </div>}
      <small className="plan-field-hint">El stock de sistema se toma al iniciar.{parallel ? ' No se abren en paralelo líneas que compartan ubicaciones.' : ''}</small>
    </form>}
  </section>;
}

function AssignDialog({ line, gestores, busy, onClose, onSubmit }) {
  const options = gestores.filter(gestor => gestor.id !== line.assignee_id);
  const [assignee, setAssignee] = useState(options[0]?.id ? String(options[0].id) : '');
  return <SettingsDialog title={`Reasignar ${line.family}`} busy={busy} onClose={onClose}
    description={`Hoy la cuenta ${line.assignee_name}. El nuevo gestor sigue el conteo donde quedó; el cambio queda en la bitácora.`}
    footer={<>
      <button type="button" className="secondary" disabled={busy} onClick={onClose}>Volver</button>
      <button type="submit" form="plan-assign-form" className="primary" disabled={busy || !assignee}>{busy ? 'Guardando…' : 'Reasignar línea'}</button>
    </>}>
    <form id="plan-assign-form" onSubmit={event => { event.preventDefault(); if (assignee) onSubmit(Number(assignee)); }}>
      <label className="settings-field">
        <span>Nuevo gestor</span>
        <select value={assignee} disabled={busy} onChange={event => setAssignee(event.target.value)} autoFocus>
          {options.map(gestor => <option key={gestor.id} value={gestor.id}>{gestor.name}{gestor.open_audit ? ` · ya cuenta ${gestor.open_audit.number}` : ''}</option>)}
        </select>
        {!options.length && <small className="settings-field-error">No hay otros gestores con acceso a Toma de inventario.</small>}
      </label>
    </form>
  </SettingsDialog>;
}

// Agrega a un plan en curso una línea de la base de stock vigente que no estaba en el plan.
function AddLineDialog({ plan, setError, onClose, onSubmit }) {
  const [families, setFamilies] = useState(null);
  const [search, setSearch] = useState('');
  const [family, setFamily] = useState('');
  const [placement, setPlacement] = useState('FINAL');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const listRef = useRef(null);
  const reasonRef = useRef(null);
  useEffect(() => {
    let live = true;
    const params = new URLSearchParams({ warehouse_id: plan.warehouse_id });
    if (plan.subwarehouse_id) params.set('subwarehouse_id', plan.subwarehouse_id);
    api(`/api/inventory-plans/families?${params}`).then(data => {
      const known = new Set(plan.lines.map(line => line.family.trim().toLocaleLowerCase()));
      if (live) setFamilies(data.families.filter(item => !known.has(item.family.trim().toLocaleLowerCase())));
    }).catch(error => { if (live) { setError(error.message); setFamilies([]); } });
    return () => { live = false; };
  }, [plan.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const term = search.trim().toLocaleLowerCase();
  const shown = (families || []).filter(item => !term || item.family.toLocaleLowerCase().includes(term));
  const picked = (families || []).find(item => item.family === family);
  const clean = reason.trim().replace(/\s+/g, ' ');
  const nextPending = plan.lines.find(line => line.status === 'PENDIENTE');
  // El botón siempre responde: si falta algo, dice qué y lleva al campo.
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    if (!picked) {
      setProblem({ field: 'family', text: families?.length ? 'Elige la línea que vas a agregar.' : 'No hay líneas disponibles para agregar.' });
      listRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      listRef.current?.querySelector('input')?.focus({ preventScroll: true });
      return;
    }
    if (clean.length < MIN_REASON) {
      setProblem({ field: 'reason', text: `Escribe el motivo: al menos ${MIN_REASON} caracteres (llevas ${clean.length}).` });
      reasonRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      reasonRef.current?.focus({ preventScroll: true });
      return;
    }
    setProblem(null);
    setBusy(true);
    const failure = await onSubmit({ family: picked.family, placement, reason: clean });
    setBusy(false);
    if (failure) setProblem({ field: 'server', text: failure });
  }
  return <SettingsDialog title="Agregar línea al plan" busy={busy} onClose={onClose}
    description="Solo líneas con stock en la base vigente que aún no están en el plan. Queda en la bitácora."
    footer={<>
      <button type="button" className="secondary" disabled={busy} onClick={onClose}>Volver</button>
      <button type="submit" form="plan-add-form" className="primary" disabled={busy}>{busy ? 'Guardando…' : 'Agregar línea'}</button>
    </>}>
    <form id="plan-add-form" className="plan-add-form" noValidate onSubmit={submit}>
      {problem && <p className="settings-error" role="alert">{problem.text}</p>}
      <label className="settings-field">
        <span>Línea{picked ? <>: <b>{picked.family}</b></> : ''}</span>
        <input type="search" value={search} placeholder="Buscar línea" disabled={busy || !families?.length} onChange={event => setSearch(event.target.value)}/>
      </label>
      <div ref={listRef} className={`plan-add-list${problem?.field === 'family' ? ' invalid' : ''}`} role="radiogroup" aria-label="Líneas disponibles">
        {!families && <p className="muted">Cargando líneas de la base vigente…</p>}
        {families && !families.length && <p className="muted">Todas las líneas con stock de la base vigente ya están en el plan.</p>}
        {families && families.length > 0 && !shown.length && <p className="muted">Ninguna línea coincide con la búsqueda.</p>}
        {shown.map(item => <label key={item.family} className={item.family === family ? 'selected' : ''}>
          <input type="radio" name="plan-add-family" checked={item.family === family} disabled={busy} onChange={() => { setFamily(item.family); if (problem?.field === 'family') setProblem(null); }}/>
          <b>{item.family}</b><small>{item.sku_count} SKU · {valueSummary(item.values)}</small>
        </label>)}
      </div>
      <fieldset className="plan-add-placement">
        <legend>Orden</legend>
        <label><input type="radio" name="plan-add-placement" checked={placement === 'FINAL'} disabled={busy} onChange={() => setPlacement('FINAL')}/> Al final <small>posición {plan.lines.length + 1}</small></label>
        <label><input type="radio" name="plan-add-placement" checked={placement === 'SIGUIENTE'} disabled={busy} onChange={() => setPlacement('SIGUIENTE')}/> Como la siguiente
          <small>{nextPending ? `antes de ${nextPending.family}` : 'no quedan pendientes'}</small></label>
      </fieldset>
      <label className="settings-field">
        <span>Motivo · obligatorio</span>
        <textarea ref={reasonRef} rows={2} maxLength={500} value={reason} disabled={busy} aria-invalid={problem?.field === 'reason'}
          placeholder="Ej.: la línea faltaba en el plan del almacén"
          onChange={event => { setReason(event.target.value); if (problem?.field === 'reason') setProblem(null); }}/>
        <small className={clean.length && clean.length < MIN_REASON ? 'settings-field-error' : ''}>
          {clean.length < MIN_REASON ? `Mínimo ${MIN_REASON} caracteres.` : `${clean.length} / 500`}</small>
      </label>
    </form>
  </SettingsDialog>;
}

function ClosedSummary({ plan, setPlanId }) {
  const annulled = plan.status === 'ANULADO';
  const when = annulled ? plan.cancelled_at : plan.closed_at;
  const who = annulled ? plan.cancelled_by : plan.closed_by;
  const reason = annulled ? plan.cancel_reason : plan.close_reason;
  return <div className={`plan-closed${annulled ? ' annulled' : ''}`}>
    <span className="audit-heading-icon">{annulled ? <Ban size={19}/> : <Check size={19}/>}</span>
    <div>
      <b>{PLAN_STATUS[plan.status]}{when ? ` el ${new Date(when).toLocaleDateString('es-PE', { dateStyle: 'medium' })}` : ''}{who ? ` por ${who}` : ''}</b>
      {reason && <p>{reason}</p>}
      {plan.evaluation && <small><Gauge size={13}/> Evaluación del almacén {Number(plan.evaluation.score_percent).toFixed(1)}%</small>}
    </div>
    {plan.modality === 'CICLICO' && !annulled && <NextCycleLink plan={plan} setPlanId={setPlanId}/>}
  </div>;
}

function NextCycleLink({ plan, setPlanId }) {
  const [following, setFollowing] = useState(null);
  useEffect(() => {
    let live = true;
    api(`/api/inventory-plans?warehouse_id=${plan.warehouse_id}`).then(rows => {
      if (live) setFollowing(rows.find(row => row.series_id === plan.series_id && row.cycle_number === plan.cycle_number + 1) || null);
    }).catch(() => {});
    return () => { live = false; };
  }, [plan.id, plan.warehouse_id, plan.series_id, plan.cycle_number]);
  if (!following) return null;
  return <button className="secondary" onClick={() => setPlanId(following.id)}>Ciclo {following.cycle_number}: {following.number} <ArrowRight size={15}/></button>;
}

const DIALOGS = {
  cancel: plan => ({
    title: `Anular ${plan.number}`, confirm: 'Anular plan', danger: true,
    description: 'Las líneas ya cerradas siguen siendo válidas. Las líneas en conteo se anulan y, si es cíclico, no se crea el siguiente ciclo.',
    placeholder: 'Explica por qué se anula el plan'
  }),
  postpone: (plan, line) => ({
    title: `Posponer ${line.family}`, confirm: 'Posponer línea',
    description: 'La línea pasa al final del orden. Solo se puede posponer una vez.',
    placeholder: 'Ej.: zona bloqueada por descarga de mercadería'
  }),
  recount: (plan, line) => ({
    title: `Recontar ${line.family}`, confirm: 'Programar reconteo',
    description: 'La línea entra como la siguiente del orden. Su nuevo conteo reemplaza al anterior en el ERI.',
    placeholder: 'Explica por qué se recuenta la línea'
  })
};

function ReasonDialog({ dialog, plan, busy, onClose, onSubmit }) {
  const [reason, setReason] = useState('');
  const config = useMemo(() => DIALOGS[dialog.kind](plan, dialog.line), [dialog, plan]);
  const clean = reason.trim().replace(/\s+/g, ' ');
  return <SettingsDialog title={config.title} description={config.description} busy={busy} onClose={onClose}
    footer={<>
      <button type="button" className="secondary" disabled={busy} onClick={onClose}>Volver</button>
      <button type="submit" form="plan-reason-form" className={`primary${config.danger ? ' settings-danger' : ''}`} disabled={busy || clean.length < MIN_REASON}>
        {busy ? 'Guardando…' : config.confirm}</button>
    </>}>
    <form id="plan-reason-form" onSubmit={event => { event.preventDefault(); if (clean.length >= MIN_REASON) onSubmit(clean); }}>
      <label className="settings-field">
        <span>Motivo</span>
        <textarea rows={3} maxLength={500} value={reason} required autoFocus disabled={busy} placeholder={config.placeholder}
          onChange={event => setReason(event.target.value)}/>
        <small className={clean.length && clean.length < MIN_REASON ? 'settings-field-error' : ''}>
          {clean.length < MIN_REASON ? `Mínimo ${MIN_REASON} caracteres.` : `${clean.length} / 500`}</small>
      </label>
    </form>
  </SettingsDialog>;
}
