import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft, ArrowRight, Boxes, CheckCheck, Eye, FileText, Loader2, Package, PackageOpen, Pause, Play, RotateCcw, Save, Scale, ShieldCheck,
} from 'lucide-react';
import { dateTime, docLabel, duration, post, put, qty, rq } from './rqModel';
import {
  Empty, EvidenceButton, EvidenceGallery, Field, LiveTimer, PriorityBadge, ReasonDialog, Section, StatusBadge, Tag, usePolling, Waiting,
} from './RqUi';
import { DocumentDialog, PlacesPanel } from './RqPicking';
import RqLabelsPanel from './RqLabelsPanel';

export default function RqPacking({ ctx }) {
  const { focus, setFocus, fail, notify, bump } = ctx;
  const [starting, setStarting] = useState(false);
  useEffect(() => {
    if (!focus.startPicking) return;
    setStarting(true);
    post(`/api/rq/pickings/${focus.startPicking}/packing`)
      .then(result => { notify(result.resumed ? 'Packing retomado.' : 'Packing iniciado: se registró tu usuario y la hora de inicio.'); bump(); setFocus({ packingId: result.packing_id }); })
      .catch(error => { fail(error); setFocus({}); })
      .finally(() => setStarting(false));
  }, [focus.startPicking]); // eslint-disable-line react-hooks/exhaustive-deps
  if (starting) return <Waiting text="Iniciando packing…"/>;
  if (focus.packingId) return <PackingForm id={focus.packingId} ctx={ctx} onBack={() => setFocus({})}/>;
  return <PackingTray ctx={ctx}/>;
}

function PackingTray({ ctx }) {
  const { fail, setFocus, meta, notify, bump, openDetail } = ctx;
  const [data, setData] = useState(null);
  const [authorize, setAuthorize] = useState(null);
  const load = useCallback(() => rq('/api/rq/packing-tray').then(result => setData({
    ...result, active: result.active.map(row => ({ ...row, _loadedAt: Date.now() })),
  })).catch(fail), [fail]);
  usePolling(load, 30);
  if (!data) return <Waiting/>;
  return <div className="rq-stack">
    <Section title={`Listos para embalar (${data.ready.length})`} icon={PackageOpen}>
      {data.ready.length ? <div className="rq-cards">{data.ready.map(row => <article key={row.picking_id} className="rq-op-card" style={{ '--c': '#7C3AED' }}>
        <header><b>{row.rq.number}{row.op_code && <small> · {row.op_code}</small>}</b><PriorityBadge priority={row.rq.priority}/></header>
        <p className="rq-route">{row.rq.origin.label}<ArrowRight size={13}/><b>{row.rq.dest.label}</b></p>
        <div className="rq-op-meta"><span>Picking: {row.picker}</span><span>Preparado: {qty(row.prepared_qty)}</span><span>Espera {duration(row.wait_seconds)}</span></div>
        {row.partial && <Tag color="#CA8A04">Atención parcial</Tag>}
        <footer>
          <button type="button" className="secondary compact-btn" onClick={() => openDetail(row.rq.id)}><Eye size={14}/></button>
          {row.needs_authorization ? (meta.user.can.authorize_partial
            ? <button type="button" className="primary" onClick={() => setAuthorize(row)}><ShieldCheck size={15}/> Autorizar parcial</button>
            : <Tag color="#CA8A04"><ShieldCheck size={12}/> Espera autorización</Tag>)
            : <button type="button" className="primary" onClick={() => setFocus({ startPicking: row.picking_id })}><Play size={15}/> INICIAR PACKING</button>}
        </footer>
      </article>)}</div> : <Empty icon={PackageOpen} title="Nada pendiente de embalar"/>}
    </Section>
    <Section title={`Packing en curso (${data.active.length})`} icon={Package}>
      {data.active.length ? <div className="rq-cards">{data.active.map(row => <article key={row.id} className="rq-op-card" style={{ '--c': row.status === 'PACKING_PAUSADO' ? '#CA8A04' : '#7C3AED' }}>
        <header><b>{row.rq.number}{row.op_code && <small> · {row.op_code}</small>}</b><StatusBadge status={row.status}/></header>
        <p className="rq-route">{row.rq.origin.label}<ArrowRight size={13}/><b>{row.rq.dest.label}</b></p>
        <div className="rq-op-meta"><span>{row.user}</span></div>
        <LiveTimer op={row} compact/>
        <footer><button type="button" className="primary" onClick={() => setFocus({ packingId: row.id })}><Play size={15}/> {row.user_id === meta.user.id ? 'Continuar' : 'Abrir'}</button></footer>
      </article>)}</div> : <Empty icon={Package} title="Sin packing en curso"/>}
    </Section>
    {authorize && <ReasonDialog title={`Autorizar atención parcial · ${authorize.rq.number}`} label="Justificación" confirmLabel="Autorizar"
      onClose={() => setAuthorize(null)} onConfirm={async ({ reason }) => { await post(`/api/rq/pickings/${authorize.picking_id}/authorize-partial`, { reason }); notify('Atención parcial autorizada.'); bump(); load(); }}/>}
  </div>;
}

function PackingForm({ id, ctx, onBack }) {
  const { fail, notify, bump, meta, openDetail, go } = ctx;
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [detail, setDetail] = useState(false);
  const [packages, setPackages] = useState({});
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(null);

  const apply = useCallback(result => {
    setData({ ...result, _loadedAt: Date.now() });
    setForm({ packages_count: result.packages_count || '', gross_weight: result.gross_weight ?? '', package_type: result.package_type || '',
      temp_location: result.temp_location || '', observations: result.observations || '' });
    const map = {};
    result.packages.filter(p => p.status === 'VIGENTE').forEach(p => {
      map[p.seq] = { weight: p.weight ?? '', contents: Object.fromEntries(p.contents.map(c => [c.rq_line_id, c.qty])) };
    });
    setPackages(map);
    setDetail(current => current || result.packages.some(p => p.weight || p.contents.length) || meta.settings.package_content_required);
  }, [meta.settings.package_content_required]);
  const load = useCallback(() => rq(`/api/rq/packings/${id}`).then(apply).catch(fail), [id, apply, fail]);
  useEffect(() => { load(); }, [load]);

  const active = useMemo(() => (data?.packages || []).filter(p => p.status === 'VIGENTE'), [data]);
  if (!data || !form) return <Waiting text="Abriendo el packing…"/>;
  const editable = data.status === 'EN_PACKING' && (data.user_id === meta.user.id || meta.user.supervisor);
  const header = data.rq;
  const countChanged = Number(form.packages_count || 0) !== active.length;
  const totals = Object.fromEntries(data.prepared.map(line => [line.id, active.reduce((sum, p) => sum + Number(packages[p.seq]?.contents?.[line.id] || 0), 0)]));
  const weightSum = active.reduce((sum, p) => sum + Number(packages[p.seq]?.weight || 0), 0);

  async function save(quiet) {
    setBusy(true);
    try {
      const body = { ...form, packages_count: Number(form.packages_count || 0), gross_weight: form.gross_weight === '' ? null : Number(form.gross_weight) };
      if (detail && !countChanged) body.packages = active.map(p => ({ seq: p.seq, weight: packages[p.seq]?.weight === '' || packages[p.seq]?.weight === undefined ? null : Number(packages[p.seq].weight),
        contents: Object.entries(packages[p.seq]?.contents || {}).filter(([, value]) => Number(value) > 0).map(([lineId, value]) => ({ rq_line_id: Number(lineId), qty: Number(value) })) }));
      const result = await put(`/api/rq/packings/${id}`, body);
      apply(result);
      if (!quiet) notify(countChanged ? 'Avance guardado. Las etiquetas se regeneraron con la nueva numeración.' : 'Avance de packing guardado.');
      return true;
    } catch (error) { fail(error); return false; }
    finally { setBusy(false); }
  }
  async function finish() {
    if (editable && !(await save(true))) return;
    try {
      const result = await post(`/api/rq/packings/${id}/finish`);
      apply(result); bump();
      notify('Packing finalizado: el RQ quedó EMBALADO y disponible para programación.');
    } catch (error) { fail(error); }
  }
  const setPackage = (seq, patch) => setPackages(current => ({ ...current, [seq]: { ...current[seq], ...patch } }));

  return <div className="rq-stack rq-workspace" data-stage="packing">
    <div className="rq-work-head">
      <div>
        <button type="button" className="audit-back-link" onClick={onBack}><ArrowLeft size={15}/> Bandeja de packing</button>
        <div className="rq-title-row"><h3>{header.number}{data.op_code && <small> · {data.op_code}</small>}</h3>
          <StatusBadge status={data.status === 'FINALIZADO' ? 'EMBALADO' : data.status}/><PriorityBadge priority={header.priority}/></div>
        <p className="rq-route">{docLabel(header)} · {header.origin.label}<ArrowRight size={13}/><b>{header.dest.label}</b></p>
      </div>
      <LiveTimer op={data}/>
    </div>
    <div className="rq-action-bar" role="toolbar" aria-label="Acciones de packing">
      <button type="button" className="secondary" onClick={() => setDialog('doc')}><FileText size={16}/> VER GR / NT</button>
      {editable && <>
        <button type="button" className="secondary" onClick={() => save()} disabled={busy}>{busy ? <Loader2 size={16} className="spin"/> : <Save size={16}/>} GUARDAR AVANCE</button>
        <button type="button" className="secondary" onClick={() => setDialog('pause')}><Pause size={16}/> PAUSAR</button>
        <EvidenceButton rqId={header.id} stage="PACKING" operationId={data.id} label="REGISTRAR EVIDENCIA" setError={fail} onDone={() => { notify('Evidencia registrada.'); load(); }}/>
        <button type="button" className="primary rq-finish" onClick={finish} disabled={busy}><CheckCheck size={16}/> FINALIZAR PACKING</button>
      </>}
      {data.status === 'PACKING_PAUSADO' && <button type="button" className="primary" onClick={async () => { try { await post(`/api/rq/packings/${id}/resume`); bump(); load(); } catch (error) { fail(error); } }}><Play size={16}/> REANUDAR</button>}
      {data.status === 'FINALIZADO' && <button type="button" className="primary" onClick={() => go('programacion')}><ArrowRight size={16}/> Ir a programación</button>}
      {data.status === 'FINALIZADO' && meta.user.can.reopen && <button type="button" className="secondary" onClick={() => setDialog('reopen')}><RotateCcw size={16}/> Reabrir</button>}
      <button type="button" className="secondary" onClick={() => openDetail(header.id)}><Eye size={16}/> Ficha</button>
    </div>
    {data.status === 'PACKING_PAUSADO' && <div className="rq-banner warning"><Pause size={18}/><span><b>Packing en pausa:</b> {data.pause_reason} desde {dateTime(data.pause_started_at)}.</span></div>}
    <PlacesPanel rq={header}/>
    <div className="rq-columns">
      <Section title="Embalaje" icon={Boxes}>
        <div className="rq-grid">
          <Field label="Cantidad de bultos" required hint={countChanged && active.length ? 'Al guardar se invalidan las etiquetas afectadas y se regeneran.' : undefined}>
            <input type="number" min="1" step="1" value={form.packages_count} disabled={!editable} onChange={event => setForm({ ...form, packages_count: event.target.value })}/></Field>
          <Field label="Peso bruto total (kg)" required><input type="number" min="0" step="any" value={form.gross_weight} disabled={!editable} onChange={event => setForm({ ...form, gross_weight: event.target.value })}/></Field>
          <Field label="Tipo de embalaje" required><select value={form.package_type} disabled={!editable} onChange={event => setForm({ ...form, package_type: event.target.value })}>
            <option value="">Seleccionar</option>{meta.package_types.map(type => <option key={type}>{type}</option>)}</select></Field>
          <Field label="Ubicación temporal"><input value={form.temp_location} disabled={!editable} placeholder="Zona de consolidación / despacho" onChange={event => setForm({ ...form, temp_location: event.target.value })}/></Field>
          <Field label="Observaciones / cuidados de manipulación" wide><textarea rows={2} value={form.observations} disabled={!editable} onChange={event => setForm({ ...form, observations: event.target.value })}/></Field>
        </div>
        <label className="rq-check-row"><input type="checkbox" checked={detail} disabled={!editable || meta.settings.package_content_required} onChange={event => setDetail(event.target.checked)}/>
          Registrar peso y contenido por bulto {meta.settings.package_content_required && <Tag color="#DC2626">Obligatorio</Tag>}</label>
      </Section>
      <Section title="Productos preparados (heredados)" icon={Package}>
        <table className="rq-mini-table"><thead><tr><th>Ítem</th><th>Código</th><th>Descripción</th><th>UM</th><th>Preparado</th><th>No preparado</th></tr></thead>
          <tbody>{data.prepared.map(line => <tr key={line.id}><td>{line.item}</td><td>{line.code}</td><td>{line.description}</td><td>{line.unit}</td>
            <td className="rq-num"><b>{qty(line.prepared_in_operation)}</b></td><td className="rq-num">{line.not_prepared_qty ? <span className="rq-warn-text">{qty(line.not_prepared_qty)}</span> : '—'}</td></tr>)}</tbody></table>
        {header.pendings.some(p => ['ABIERTO', 'EN_PREPARACION'].includes(p.status)) && <p className="rq-note">Los saldos no preparados quedan pendientes en el RQ base.</p>}
      </Section>
    </div>
    {detail && active.length > 0 && <Section title="Detalle por bulto" icon={Scale} subtitle={countChanged ? 'Guarda la nueva cantidad de bultos antes de registrar su detalle.' : `Suma de pesos: ${qty(weightSum)} kg de ${qty(form.gross_weight || 0)} kg.`}>
      <div className="table-wrap rq-table"><table>
        <thead><tr><th>Producto</th>{active.map((p, index) => <th key={p.id}>{p.code.split('-').slice(-1)[0]}<small>{index + 1}/{active.length}</small></th>)}<th>Total / preparado</th></tr></thead>
        <tbody>
          <tr><td><b>Peso (kg)</b></td>{active.map(p => <td key={p.id}><input type="number" className="rq-input-sm" min="0" step="any" disabled={!editable || countChanged}
            value={packages[p.seq]?.weight ?? ''} onChange={event => setPackage(p.seq, { weight: event.target.value })}/></td>)}<td className="rq-num">{qty(weightSum)}</td></tr>
          {data.prepared.map(line => <tr key={line.id}><td>{line.code}<small>{line.description}</small></td>
            {active.map(p => <td key={p.id}><input type="number" className="rq-input-sm" min="0" step="any" disabled={!editable || countChanged}
              value={packages[p.seq]?.contents?.[line.id] ?? ''} onChange={event => setPackage(p.seq, { contents: { ...(packages[p.seq]?.contents || {}), [line.id]: event.target.value } })}/></td>)}
            <td className={`rq-num ${Math.abs(totals[line.id] - line.prepared_in_operation) > 1e-6 ? 'rq-warn-text' : 'rq-ok-text'}`}>{qty(totals[line.id])} / {qty(line.prepared_in_operation)}</td></tr>)}
        </tbody></table></div>
    </Section>}
    <Section>
      {countChanged && active.length > 0 && <div className="rq-banner warning"><Boxes size={16}/><span>La cantidad de bultos cambió. Guarda para regenerar las etiquetas.</span></div>}
      <RqLabelsPanel labels={data.labels_data} ctx={ctx} onPrinted={load} disabled={countChanged}/>
      {data.packages.some(p => p.status === 'INVALIDADO') && <p className="rq-note">Bultos invalidados (no se reutilizan sus identificadores): {data.packages.filter(p => p.status === 'INVALIDADO').map(p => p.code).join(', ')}.</p>}
    </Section>
    <Section title={`Evidencias de packing (${data.evidences.length})`} icon={Eye}><EvidenceGallery evidences={data.evidences}/></Section>
    {dialog === 'doc' && <DocumentDialog rq={header} onClose={() => setDialog(null)} fail={fail} onUploaded={load}/>}
    {dialog === 'pause' && <ReasonDialog title="Pausar packing" label="Motivo de pausa" options={meta.pause_reasons} confirmLabel="Pausar" onClose={() => setDialog(null)}
      onConfirm={async payload => { await post(`/api/rq/packings/${id}/pause`, payload); notify('Packing en pausa.'); bump(); load(); }}/>}
    {dialog === 'reopen' && <ReasonDialog title="Reabrir packing" subtitle="Solo si ningún bulto está programado o despachado." label="Motivo" tone="danger" confirmLabel="Reabrir"
      onClose={() => setDialog(null)} onConfirm={async ({ reason }) => { await post(`/api/rq/packings/${id}/reopen`, { reason }); notify('Packing reabierto y registrado en la bitácora.'); bump(); load(); }}/>}
  </div>;
}
