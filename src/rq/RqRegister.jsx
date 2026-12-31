import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft, ArrowRight, Ban, CheckCircle2, Download, Eye, FileSpreadsheet, FileUp, Info, Link2, Loader2, Plus, QrCode, Save, ScanLine,
  Trash2, TriangleAlert, Truck, Upload, Warehouse,
} from 'lucide-react';
import { api } from '../api';
import InventoryScanner from '../InventoryScanner';
import { PRIORITY, dateTime, docLabel, downloadBlob, post, rq } from './rqModel';
import { Empty, Field, PriorityBadge, Section, StatusBadge, Tag, Waiting } from './RqUi';

const PLACE = { warehouse_code: '', subwarehouse_code: '', sede: '', address: '', department: '', province: '', district: '', responsible: '', phone: '', area: '', cost_center: '' };
const emptyLine = item => ({ item, code: '', description: '', unit: 'UND', qty: '' });
const emptyDoc = () => ({
  doc_type: 'GR', doc_series: '', doc_number: '', issuer_ruc: '', nt_number: '', issue_date: '', transfer_start_date: '',
  transfer_reason: '', related_documents: '', origin: { ...PLACE }, dest: { ...PLACE },
  sender: { name: '', ruc: '', address: '' }, recipient: { name: '', ruc: '', address: '' },
  transport: { modality: '', carrier: '', carrier_ruc: '', driver: '', license: '', plate: '' }, cargo: { weight: '', description: '' },
  requester_area: '', requester_user: '', cost_center: '', priority: 'NORMAL', required_date: '', observations: '', lines: [emptyLine(1)],
});

const TEMPLATE_COLUMNS = [
  ['Tipo documento', 'GR o NT', 14], ['Serie', 'Serie de la GR (p. ej., T001)', 10], ['Correlativo', 'Número del documento (texto: conserva ceros)', 14],
  ['RUC emisor', '', 14], ['NT', 'Nota de transferencia relacionada', 12], ['Fecha emisión', 'AAAA-MM-DD', 13], ['Fecha inicio traslado', 'AAAA-MM-DD', 13],
  ['Motivo traslado', '', 22], ['Documentos relacionados', '', 20],
  ['Almacén origen', 'Código del maestro de almacenes', 12], ['Subalmacén origen', 'Código del subalmacén', 12], ['Sede origen', '', 14],
  ['Dirección origen', '', 28], ['Departamento origen', '', 12], ['Provincia origen', '', 12], ['Distrito origen', '', 12],
  ['Responsable origen', '', 18], ['Teléfono origen', '', 12],
  ['Almacén destino', 'Código del maestro de almacenes', 12], ['Subalmacén destino', 'Código del subalmacén', 12], ['Sede destino', '', 14],
  ['Dirección destino', '', 28], ['Departamento destino', '', 12], ['Provincia destino', '', 12], ['Distrito destino', '', 12],
  ['Responsable destino', '', 18], ['Teléfono destino', '', 12], ['Área destino', '', 14], ['Centro costos destino', '', 14],
  ['Remitente', 'Razón social', 22], ['RUC remitente', '', 13], ['Destinatario', 'Razón social', 22], ['RUC destinatario', '', 13],
  ['Modalidad', 'Propio / Público', 12], ['Transportista', '', 20], ['RUC transportista', '', 13], ['Conductor', '', 18], ['Licencia', '', 12],
  ['Placa', '', 10], ['Peso', 'Peso documentario (kg)', 10], ['Área solicitante', '', 16], ['Solicitante', '', 18], ['Centro de costos', '', 14],
  ['Prioridad', 'CRITICA, ALTA, NORMAL o BAJA', 11], ['Fecha requerida', 'AAAA-MM-DD', 13], ['Observaciones', '', 24],
  ['Ítem', 'Una fila por línea; repite los datos del documento', 8], ['ID línea', '', 10], ['Código', 'Código del producto (texto)', 14],
  ['Descripción', '', 30], ['UM', 'UND, PAR, GAL…', 8], ['Cantidad', 'Mayor que cero', 10],
];
const TEXT_COLUMNS = new Set(['Serie', 'Correlativo', 'RUC emisor', 'NT', 'Almacén origen', 'Subalmacén origen', 'Almacén destino', 'Subalmacén destino',
  'RUC remitente', 'RUC destinatario', 'RUC transportista', 'Código', 'ID línea', 'Teléfono origen', 'Teléfono destino', 'Placa', 'Licencia']);

async function downloadTemplate() {
  const { default: ExcelJS } = await import('exceljs');
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('RQ', { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = TEMPLATE_COLUMNS.map(([header, , width]) => ({ header, key: header, width,
    style: TEXT_COLUMNS.has(header) ? { numFmt: '@' } : {} }));
  sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF123451' } };
  TEMPLATE_COLUMNS.forEach(([, note], index) => { if (note) sheet.getRow(1).getCell(index + 1).note = note; });
  const example = book.addWorksheet('Ejemplo');
  example.columns = TEMPLATE_COLUMNS.map(([header, , width]) => ({ header, key: header, width }));
  example.addRow({ 'Tipo documento': 'GR', Serie: 'T001', Correlativo: '00012345', NT: '000125', 'Fecha emisión': '2026-12-17', 'Motivo traslado': 'Traslado entre establecimientos',
    'Almacén origen': '1001', 'Almacén destino': '1002', 'Dirección destino': 'Av. Ejemplo 123', Prioridad: 'NORMAL', 'Ítem': 1, 'Código': '000125',
    'Descripción': 'Filtro de aceite', UM: 'UND', Cantidad: 20 });
  example.addRow({ 'Tipo documento': 'GR', Serie: 'T001', Correlativo: '00012345', NT: '000125', 'Almacén origen': '1001', 'Almacén destino': '1002',
    Prioridad: 'NORMAL', 'Ítem': 2, 'Código': '000342', 'Descripción': 'Guantes', UM: 'PAR', Cantidad: 15 });
  const help = book.addWorksheet('Instrucciones');
  help.columns = [{ header: 'Columna', key: 'c', width: 26 }, { header: 'Indicaciones', key: 'n', width: 70 }];
  help.addRow({ c: 'Agrupación', n: 'Cada fila es una línea de producto. Las filas con el mismo tipo, serie y correlativo forman un documento.' });
  help.addRow({ c: 'Obligatorias', n: 'Tipo documento, Correlativo, Almacén origen, Almacén destino, Código, Descripción, UM y Cantidad.' });
  help.addRow({ c: 'Duplicados', n: 'Un documento ya registrado (por QR, Excel o manual) se rechaza. Una GR con la NT de un RQ existente se vincula sin crear otro RQ.' });
  help.addRow({ c: 'Códigos', n: 'Las columnas de códigos tienen formato texto para conservar ceros iniciales.' });
  TEMPLATE_COLUMNS.forEach(([header, note]) => note && help.addRow({ c: header, n: note }));
  const buffer = await book.xlsx.writeBuffer();
  downloadBlob(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'Plantilla_RQ.xlsx');
}

export default function RqRegister({ ctx }) {
  const { fail, notify, bump, openDetail } = ctx;
  const [view, setView] = useState('inicio');
  const [prefill, setPrefill] = useState(null);
  const [scanner, setScanner] = useState(false);
  const [recent, setRecent] = useState(null);
  const [imports, setImports] = useState([]);
  const [scanResult, setScanResult] = useState(null);
  const [masters, setMasters] = useState({ warehouses: [], subs: [], products: [] });

  const loadLists = useCallback(() => {
    rq('/api/rq?limit=12').then(setRecent).catch(fail);
    rq('/api/rq/imports').then(setImports).catch(() => {});
  }, [fail]);
  useEffect(() => { loadLists(); }, [loadLists]);
  useEffect(() => {
    Promise.all([api('/api/warehouses'), api('/api/subwarehouses'), api('/api/products').catch(() => [])])
      .then(([warehouses, subs, products]) => setMasters({ warehouses, subs, products })).catch(fail);
  }, [fail]);

  const handleScan = useCallback(async raw => {
    try {
      const result = await post('/api/rq/scan', { raw });
      setScanner(false);
      if (result.duplicate) {
        setScanResult({ tone: 'warning', text: result.message, rq: result.rq });
      } else if (result.found) {
        setScanResult({ tone: 'success', text: result.message, rq: result.rq });
        notify(result.message); bump(); loadLists();
      } else {
        const parsed = result.parsed || {};
        setScanResult({ tone: 'info', text: result.message });
        if (parsed.doc_number || parsed.format === 'URL_OPACA') {
          setPrefill({ ...emptyDoc(), doc_type: parsed.doc_type || 'GR', doc_series: parsed.doc_series || '', doc_number: parsed.doc_number || '',
            issuer_ruc: parsed.issuer_ruc || '', nt_number: parsed.nt_number || '', raw_qr: raw });
          setView('manual');
        }
      }
      return '';
    } catch (error) { return error.message; }
  }, [notify, bump, loadLists]);

  if (view === 'manual') return <ManualForm masters={masters} prefill={prefill} ctx={ctx}
    onBack={() => { setView('inicio'); setPrefill(null); }} onDone={() => { setView('inicio'); setPrefill(null); loadLists(); }}/>;
  if (view === 'excel') return <ExcelImport ctx={ctx} onBack={() => { setView('inicio'); loadLists(); }}/>;

  return <div className="rq-stack">
    <div className="action-tiles rq-tiles">
      <button type="button" className="action-tile featured" onClick={() => { setScanResult(null); setScanner(true); }}><span className="action-art"><QrCode size={22}/></span>
        <span><b>Escanear QR de GR / NT</b><small>Cámara, móvil o lector externo</small></span></button>
      <button type="button" className="action-tile" onClick={() => { setPrefill(null); setView('manual'); }}><span className="action-art"><Plus size={22}/></span>
        <span><b>Registro manual</b><small>Documento, almacenes y productos</small></span></button>
      <button type="button" className="action-tile" onClick={() => setView('excel')}><span className="action-art"><FileUp size={22}/></span>
        <span><b>Carga masiva Excel</b><small>Vista previa, validación y confirmación</small></span></button>
      <button type="button" className="action-tile" onClick={() => downloadTemplate().catch(fail)}><span className="action-art"><Download size={22}/></span>
        <span><b>Descargar plantilla</b><small>Columnas reconocidas y ejemplo</small></span></button>
    </div>
    {scanResult && <div className={`rq-banner ${scanResult.tone}`} role="status"><Info size={18}/><span>{scanResult.text}</span>
      {scanResult.rq && <button type="button" className="secondary compact-btn" onClick={() => openDetail(scanResult.rq.id)}><Eye size={14}/> Ver {scanResult.rq.number}</button>}</div>}
    <div className="rq-columns">
      <Section title="Últimos registros" icon={CheckCircle2}>
        {!recent ? <Waiting/> : recent.length ? <ul className="rq-list">{recent.map(row => <li key={row.id}>
          <button type="button" className="rq-list-main" onClick={() => openDetail(row.id)}>
            <b>{row.number}</b><span>{docLabel(row)} · {row.origin.label} → {row.dest.label}</span>
            <small>{dateTime(row.created_at)} · {row.created_by} · {row.source}</small>
          </button>
          <div className="rq-list-side"><PriorityBadge priority={row.priority}/><StatusBadge status={row.status}/></div>
        </li>)}</ul> : <Empty title="Sin registros"/>}
      </Section>
      <Section title="Cargas Excel" icon={FileSpreadsheet}>
        {imports.length ? <ul className="rq-list">{imports.slice(0, 10).map(row => <li key={row.id}>
          <div className="rq-list-main static"><b>{row.filename}</b><span>{row.total_rows} filas · {row.documents_ok} correctos · {row.documents_rejected} rechazados</span>
            <small>{dateTime(row.created_at)} · {row.created_by}</small></div>
          <div className="rq-list-side"><Tag color={row.status === 'CONFIRMADA' ? '#16A34A' : row.status === 'DESCARTADA' ? '#94A3B8' : '#CA8A04'}>{row.status.replace('_', ' ')}</Tag></div>
        </li>)}</ul> : <Empty icon={FileSpreadsheet} title="Sin cargas"/>}
      </Section>
    </div>
    {scanner && <InventoryScanner onScan={handleScan} onClose={() => setScanner(false)} title="Escanear GR o NT" subtitle="" inputLabel="Contenido del QR o número de documento"
      submitLabel="Registrar documento" placeholder="Ej.: T001-00012345, NT 000125 o lectura del lector"/>}
  </div>;
}

function ManualForm({ masters, prefill, ctx, onBack, onDone }) {
  const { fail, notify, bump, openDetail } = ctx;
  const [doc, setDoc] = useState(() => prefill || emptyDoc());
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState([]);
  const [duplicate, setDuplicate] = useState(null);
  const productByCode = useMemo(() => new Map(masters.products.map(product => [product.code, product])), [masters.products]);
  const set = patch => setDoc(current => ({ ...current, ...patch }));
  const setGroup = (group, patch) => setDoc(current => ({ ...current, [group]: { ...current[group], ...patch } }));
  const setLine = (index, patch) => setDoc(current => ({ ...current, lines: current.lines.map((line, i) => i === index ? { ...line, ...patch } : line) }));
  const errorFor = field => problems.find(problem => problem.field === field)?.message;

  function pickProduct(index, code) {
    const product = productByCode.get(code.trim());
    setLine(index, product ? { code, description: product.description, unit: product.unit || 'UND' } : { code });
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true); setProblems([]); setDuplicate(null);
    try {
      const payload = { ...doc, lines: doc.lines.filter(line => line.code || line.qty).map(line => ({ ...line, qty: Number(line.qty) })) };
      const result = await post('/api/rq', payload);
      if (file) {
        const form = new FormData();
        form.append('kind', doc.doc_type); form.append('reference', `${doc.doc_series}-${doc.doc_number}`); form.append('file', file);
        await post(`/api/rq/${result.rq.id}/documents`, form).catch(error => fail(`El RQ se registró, pero no se pudo adjuntar el archivo: ${error.message}`));
      }
      notify(result.linked ? result.message : `${result.message}${result.warnings?.length ? ` Revisa ${result.warnings.length} diferencia(s) con el maestro.` : ''}`);
      bump();
      onDone();
      openDetail(result.rq.id);
    } catch (error) {
      if (error.status === 409 && error.detail?.rq_id) setDuplicate(error.detail);
      if (Array.isArray(error.detail?.errors)) setProblems(error.detail.errors);
      fail(error);
    } finally { setBusy(false); }
  }

  const place = (key, title, icon, highlight) => {
    const value = doc[key];
    const subs = masters.subs.filter(sub => masters.warehouses.find(w => w.code === value.warehouse_code)?.id === sub.warehouse_id && sub.active);
    return <Section title={title} icon={icon} className={highlight ? 'rq-destination' : ''}>
      <div className="rq-grid">
        <Field label="Almacén" required error={errorFor(`${key}.warehouse_code`)}><select required value={value.warehouse_code}
          onChange={event => setGroup(key, { warehouse_code: event.target.value, subwarehouse_code: '' })}>
          <option value="">Seleccionar</option>{masters.warehouses.filter(w => w.active).map(w => <option key={w.id} value={w.code}>{w.code} · {w.name}</option>)}</select></Field>
        <Field label="Subalmacén" error={errorFor(`${key}.subwarehouse_code`)}><select value={value.subwarehouse_code} onChange={event => setGroup(key, { subwarehouse_code: event.target.value })}>
          <option value="">Almacén principal</option>{subs.map(sub => <option key={sub.id} value={sub.code}>{sub.code} · {sub.name}</option>)}</select></Field>
        <Field label="Sede"><input value={value.sede} onChange={event => setGroup(key, { sede: event.target.value })}/></Field>
        <Field label="Dirección" wide><input value={value.address} onChange={event => setGroup(key, { address: event.target.value })}/></Field>
        <Field label="Departamento"><input value={value.department} onChange={event => setGroup(key, { department: event.target.value })}/></Field>
        <Field label="Provincia"><input value={value.province} onChange={event => setGroup(key, { province: event.target.value })}/></Field>
        <Field label="Distrito"><input value={value.district} onChange={event => setGroup(key, { district: event.target.value })}/></Field>
        <Field label="Responsable"><input value={value.responsible} onChange={event => setGroup(key, { responsible: event.target.value })}/></Field>
        <Field label="Teléfono"><input value={value.phone} inputMode="tel" onChange={event => setGroup(key, { phone: event.target.value })}/></Field>
        <Field label="Área"><input value={value.area} onChange={event => setGroup(key, { area: event.target.value })}/></Field>
        <Field label="Centro de costos"><input value={value.cost_center} onChange={event => setGroup(key, { cost_center: event.target.value })}/></Field>
      </div>
    </Section>;
  };

  return <form className="rq-stack" onSubmit={submit}>
    <div className="rq-subhead">
      <button type="button" className="audit-back-link" onClick={onBack}><ArrowLeft size={15}/> Registro de RQ</button>
      <h3>{doc.raw_qr ? 'Completar registro desde QR' : 'Registro manual de RQ'}</h3>
      {doc.raw_qr && <Tag color="#2563EB"><QrCode size={12}/> QR leído: {doc.raw_qr.slice(0, 60)}</Tag>}
    </div>
    {duplicate && <div className="rq-banner warning"><TriangleAlert size={18}/><span>{duplicate.message}</span>
      <button type="button" className="secondary compact-btn" onClick={() => openDetail(duplicate.rq_id)}><Eye size={14}/> Ver RQ</button></div>}
    <Section title="Identificación y documentación" icon={QrCode}>
      <div className="rq-grid">
        <Field label="Tipo" required><select value={doc.doc_type} onChange={event => set({ doc_type: event.target.value })}><option value="GR">Guía de remisión (GR)</option><option value="NT">Nota de transferencia (NT)</option></select></Field>
        {doc.doc_type === 'GR' && <Field label="Serie" required error={errorFor('doc_series')}><input required value={doc.doc_series} onChange={event => set({ doc_series: event.target.value.toUpperCase() })} placeholder="T001"/></Field>}
        <Field label={doc.doc_type === 'GR' ? 'Correlativo' : 'Número de NT'} required error={errorFor('doc_number')}><input required value={doc.doc_number} onChange={event => set({ doc_number: event.target.value })}/></Field>
        {doc.doc_type === 'GR' && <Field label="NT relacionada u orden del MRP"><input value={doc.nt_number} placeholder="NT, RQ-000123 o PK-000123" title="Si la guía es de una orden que envió el MRP, escribe su número: se vincula y no se duplica" onChange={event => set({ nt_number: event.target.value })}/></Field>}
        <Field label="RUC emisor"><input value={doc.issuer_ruc} inputMode="numeric" onChange={event => set({ issuer_ruc: event.target.value })}/></Field>
        <Field label="Fecha de emisión" error={errorFor('issue_date')}><input type="date" value={doc.issue_date} onChange={event => set({ issue_date: event.target.value })}/></Field>
        <Field label="Inicio de traslado"><input type="date" value={doc.transfer_start_date} onChange={event => set({ transfer_start_date: event.target.value })}/></Field>
        <Field label="Motivo de traslado"><input value={doc.transfer_reason} onChange={event => set({ transfer_reason: event.target.value })}/></Field>
        <Field label="Documentos relacionados"><input value={doc.related_documents} onChange={event => set({ related_documents: event.target.value })}/></Field>
        <Field label="Archivo original (PDF o foto)"><input type="file" accept="application/pdf,image/*" onChange={event => setFile(event.target.files?.[0] || null)}/></Field>
      </div>
    </Section>
    <div className="rq-columns">
      {place('origin', 'Origen', Warehouse)}
      {place('dest', 'Destino', Truck, true)}
    </div>
    <div className="rq-columns">
      <Section title="Remitente y destinatario" icon={Link2}>
        <div className="rq-grid">
          <Field label="Remitente (razón social)"><input value={doc.sender.name} onChange={event => setGroup('sender', { name: event.target.value })}/></Field>
          <Field label="RUC remitente"><input value={doc.sender.ruc} onChange={event => setGroup('sender', { ruc: event.target.value })}/></Field>
          <Field label="Dirección remitente" wide><input value={doc.sender.address} onChange={event => setGroup('sender', { address: event.target.value })}/></Field>
          <Field label="Destinatario (razón social)"><input value={doc.recipient.name} onChange={event => setGroup('recipient', { name: event.target.value })}/></Field>
          <Field label="RUC destinatario"><input value={doc.recipient.ruc} onChange={event => setGroup('recipient', { ruc: event.target.value })}/></Field>
          <Field label="Dirección destinatario" wide><input value={doc.recipient.address} onChange={event => setGroup('recipient', { address: event.target.value })}/></Field>
        </div>
      </Section>
      <Section title="Transporte y carga" icon={Truck}>
        <div className="rq-grid">
          <Field label="Modalidad"><select value={doc.transport.modality} onChange={event => setGroup('transport', { modality: event.target.value })}><option value="">N/D</option><option>PRIVADO</option><option>PÚBLICO</option></select></Field>
          <Field label="Transportista"><input value={doc.transport.carrier} onChange={event => setGroup('transport', { carrier: event.target.value })}/></Field>
          <Field label="RUC transportista"><input value={doc.transport.carrier_ruc} onChange={event => setGroup('transport', { carrier_ruc: event.target.value })}/></Field>
          <Field label="Conductor"><input value={doc.transport.driver} onChange={event => setGroup('transport', { driver: event.target.value })}/></Field>
          <Field label="Licencia"><input value={doc.transport.license} onChange={event => setGroup('transport', { license: event.target.value })}/></Field>
          <Field label="Placa"><input value={doc.transport.plate} onChange={event => setGroup('transport', { plate: event.target.value.toUpperCase() })}/></Field>
          <Field label="Peso documentario (kg)"><input type="number" min="0" step="any" value={doc.cargo.weight} onChange={event => setGroup('cargo', { weight: event.target.value })}/></Field>
          <Field label="Descripción de la carga"><input value={doc.cargo.description} onChange={event => setGroup('cargo', { description: event.target.value })}/></Field>
        </div>
      </Section>
    </div>
    <Section title="Solicitante y planificación" icon={Info}>
      <div className="rq-grid">
        <Field label="Área solicitante"><input value={doc.requester_area} onChange={event => set({ requester_area: event.target.value })}/></Field>
        <Field label="Usuario solicitante"><input value={doc.requester_user} onChange={event => set({ requester_user: event.target.value })}/></Field>
        <Field label="Centro de costos"><input value={doc.cost_center} onChange={event => set({ cost_center: event.target.value })}/></Field>
        <Field label="Prioridad" required><select value={doc.priority} onChange={event => set({ priority: event.target.value })}>{Object.entries(PRIORITY).map(([key, meta]) => <option key={key} value={key}>{meta.label} · {meta.hint}</option>)}</select></Field>
        <Field label="Fecha requerida"><input type="date" value={doc.required_date} onChange={event => set({ required_date: event.target.value })}/></Field>
        <Field label="Observaciones" wide><textarea rows={2} value={doc.observations} onChange={event => set({ observations: event.target.value })}/></Field>
      </div>
    </Section>
    <Section title="Productos" icon={ScanLine} actions={<button type="button" className="secondary compact-btn" onClick={() => set({ lines: [...doc.lines, emptyLine(doc.lines.length + 1)] })}><Plus size={14}/> Agregar línea</button>}>
      <datalist id="rq-products">{masters.products.slice(0, 4000).map(product => <option key={product.id} value={product.code}>{product.description}</option>)}</datalist>
      <div className="table-wrap rq-table"><table>
        <thead><tr><th>Ítem</th><th>Código</th><th>Descripción</th><th>UM</th><th>Cantidad</th><th>Maestro</th><th></th></tr></thead>
        <tbody>{doc.lines.map((line, index) => {
          const product = productByCode.get(line.code.trim());
          const lineErrors = problems.filter(problem => problem.line === index + 1);
          return <tr key={index} className={lineErrors.length ? 'rq-row-error' : ''}>
            <td data-label="Ítem"><input className="rq-input-xs" type="number" min="1" value={line.item} onChange={event => setLine(index, { item: Number(event.target.value) })}/></td>
            <td data-label="Código"><input list="rq-products" value={line.code} onChange={event => pickProduct(index, event.target.value)} required placeholder="Código"/></td>
            <td data-label="Descripción"><input value={line.description} onChange={event => setLine(index, { description: event.target.value })} required/></td>
            <td data-label="UM"><input className="rq-input-sm" value={line.unit} onChange={event => setLine(index, { unit: event.target.value.toUpperCase() })} required/></td>
            <td data-label="Cantidad"><input className="rq-input-sm" type="number" min="0" step="any" value={line.qty} onChange={event => setLine(index, { qty: event.target.value })} required/></td>
            <td data-label="Maestro">{line.code ? product ? <Tag color="#16A34A">En maestro</Tag> : <Tag color="#CA8A04" title="Se registrará como excepción">No registrado</Tag> : '—'}
              {lineErrors.map(problem => <small key={problem.message} className="rq-field-error">{problem.message}</small>)}</td>
            <td><button type="button" className="icon-button" aria-label="Quitar línea" disabled={doc.lines.length === 1}
              onClick={() => set({ lines: doc.lines.filter((_, i) => i !== index) })}><Trash2 size={15}/></button></td>
          </tr>;
        })}</tbody></table></div>
    </Section>
    {problems.length > 0 && <div className="rq-banner danger" role="alert"><TriangleAlert size={18}/><div><b>Corrige los datos observados:</b>
      <ul>{problems.map((problem, index) => <li key={index}>{problem.line ? `Línea ${problem.line}: ` : ''}{problem.message}</li>)}</ul></div></div>}
    <div className="rq-sticky-actions">
      <button type="button" className="secondary" onClick={onBack} disabled={busy}>Cancelar</button>
      <button type="submit" className="primary" disabled={busy}>{busy ? <Loader2 size={16} className="spin"/> : <Save size={16}/>} Registrar RQ y enviar a cola</button>
    </div>
  </form>;
}

function ExcelImport({ ctx, onBack }) {
  const { fail, notify, bump } = ctx;
  const [preview, setPreview] = useState(null);
  const [excluded, setExcluded] = useState(new Set());
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [expanded, setExpanded] = useState(null);
  // La vista previa es temporal en el servidor: si se sale de la carga sin confirmar, se descarta.
  const pendingId = useRef(null);
  useEffect(() => { pendingId.current = preview?.import_id ?? null; }, [preview]);
  useEffect(() => () => {
    if (pendingId.current != null) post(`/api/rq/imports/${pendingId.current}/discard`).catch(() => {});
  }, []);

  async function upload(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true); setResult(null);
    try {
      const form = new FormData();
      form.append('file', file);
      const data = await post('/api/rq/imports/preview', form);
      setPreview(data);
      setExcluded(new Set());
    } catch (error) { fail(error); }
    finally { setBusy(false); }
  }
  async function confirm() {
    setBusy(true);
    try {
      const data = await post(`/api/rq/imports/${preview.import_id}/confirm`, { exclude: [...excluded] });
      setResult(data); setPreview(null); notify(data.message); bump();
    } catch (error) {
      // Vista previa vencida o reemplazada desde otra pestaña: hay que volver a subir el archivo.
      if (error.status === 404 || error.status === 410) {
        setPreview(null);
        fail(new Error('La vista previa expiró. Vuelve a subir el Excel para revisarlo y confirmarlo.'));
      } else fail(error);
    }
    finally { setBusy(false); }
  }
  async function discard() {
    await post(`/api/rq/imports/${preview.import_id}/discard`).catch(() => {});
    setPreview(null);
  }

  const valid = preview?.documents.filter(doc => !doc.errors.length && !excluded.has(doc.doc_key)) || [];
  return <div className="rq-stack">
    <div className="rq-subhead">
      <button type="button" className="audit-back-link" onClick={onBack}><ArrowLeft size={15}/> Registro de RQ</button>
      <h3>Carga masiva Excel</h3>
      <div className="rq-actions">
        <button type="button" className="secondary" onClick={() => downloadTemplate().catch(fail)}><Download size={16}/> Plantilla</button>
        <label className={`primary rq-file-button${busy ? ' disabled' : ''}`}>{busy ? <Loader2 size={16} className="spin"/> : <Upload size={16}/>} Subir Excel
          <input type="file" accept=".xlsx,.xlsm" onChange={upload} disabled={busy}/></label>
      </div>
    </div>
    <ol className="rq-steps-hint"><li className={!preview && !result ? 'now' : 'done'}>Sube el archivo</li><li className={preview ? 'now' : result ? 'done' : ''}>Revisa la vista previa</li><li className={result ? 'now' : ''}>Confirma la importación</li></ol>
    {!preview && !result && <Empty icon={FileSpreadsheet} title="Aún no hay un archivo cargado" text="Nada se guarda hasta que confirmes."/>}
    {preview && <>
      <div className="rq-banner info"><FileSpreadsheet size={16}/><span><b>Vista previa temporal de {preview.filename}.</b> El Excel se guarda en el servidor solo al confirmar; si subes otro, reemplaza a este. Se descarta sola a las {new Date(preview.expires_at).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}.</span></div>
      <div className="rq-kpis compact">
        <div className="rq-kpi"><span className="rq-kpi-label">Filas leídas</span><strong>{preview.total_rows}</strong></div>
        <div className="rq-kpi" style={{ '--c': '#16A34A' }}><span className="rq-kpi-label">Documentos válidos</span><strong>{preview.documents.filter(doc => !doc.errors.length).length}</strong></div>
        <div className="rq-kpi" style={{ '--c': '#DC2626' }}><span className="rq-kpi-label">Observados</span><strong>{preview.documents.filter(doc => doc.errors.length).length}</strong></div>
        <div className="rq-kpi" style={{ '--c': '#2563EB' }}><span className="rq-kpi-label">A importar</span><strong>{valid.length}</strong></div>
      </div>
      {preview.structure_errors.map((error, index) => <div className="rq-banner warning" key={index}><TriangleAlert size={16}/><span>{error.message}</span></div>)}
      <div className="table-wrap rq-table"><table>
        <thead><tr><th>Importar</th><th>Documento</th><th>Origen → destino</th><th>Prioridad</th><th>Líneas</th><th>Filas</th><th>Resultado</th></tr></thead>
        <tbody>{preview.documents.map(doc => {
          const blocked = doc.errors.length > 0;
          return <React.Fragment key={doc.doc_key || doc.label}>
            <tr className={blocked ? 'rq-row-error' : ''}>
              <td data-label="Importar"><input type="checkbox" disabled={blocked} checked={!blocked && !excluded.has(doc.doc_key)} aria-label={`Importar ${doc.label}`}
                onChange={() => setExcluded(current => { const next = new Set(current); next.has(doc.doc_key) ? next.delete(doc.doc_key) : next.add(doc.doc_key); return next; })}/></td>
              <td data-label="Documento"><b>{doc.label}</b>{doc.nt_number && <small>NT {doc.nt_number}</small>}</td>
              <td data-label="Origen → destino">{doc.origin.warehouse_name || doc.origin.warehouse_code || '—'} <ArrowRight size={12}/> <b>{doc.dest.warehouse_name || doc.dest.warehouse_code || '—'}</b></td>
              <td data-label="Prioridad">{doc.priority ? <PriorityBadge priority={doc.priority}/> : '—'}</td>
              <td data-label="Líneas" className="rq-num">{doc.lines}</td>
              <td data-label="Filas">{doc.rows[0]}{doc.rows.length > 1 ? `–${doc.rows.at(-1)}` : ''}</td>
              <td data-label="Resultado">{blocked ? <button type="button" className="rq-link danger" onClick={() => setExpanded(expanded === doc.doc_key ? null : doc.doc_key)}><Ban size={13}/> {doc.errors.length} error(es)</button>
                : doc.link_to ? <Tag color="#2563EB">Se vincula a {doc.link_to}</Tag> : <Tag color="#16A34A">Válido</Tag>}
                {doc.warnings.length > 0 && <small title={doc.warnings.join('\n')}>{doc.warnings.length} diferencia(s) con el maestro</small>}</td>
            </tr>
            {(expanded === doc.doc_key || (blocked && preview.documents.length <= 3)) && blocked && <tr className="rq-error-detail"><td colSpan={7}>
              <table className="rq-mini-table"><thead><tr><th>Fila</th><th>Columna</th><th>Error</th></tr></thead>
                <tbody>{doc.errors.map((error, index) => <tr key={index}><td>{error.row}</td><td>{error.column || '—'}</td><td>{error.message}</td></tr>)}</tbody></table>
            </td></tr>}
          </React.Fragment>;
        })}</tbody></table></div>
      <div className="rq-sticky-actions">
        <button type="button" className="secondary" onClick={discard} disabled={busy}>Descartar carga</button>
        <button type="button" className="primary" onClick={confirm} disabled={busy || !valid.length}>{busy ? <Loader2 size={16} className="spin"/> : <CheckCircle2 size={16}/>} Confirmar importación ({valid.length})</button>
      </div>
    </>}
    {result && <Section title="Resultado de la importación" icon={CheckCircle2}>
      <p className="rq-note"><b>{result.message}</b></p>
      {result.created.length > 0 && <p>RQ creados: {result.created.join(', ')}</p>}
      {result.linked.length > 0 && <p>Documentos vinculados a: {result.linked.join(', ')}</p>}
      {result.rejected.length > 0 && <table className="rq-mini-table"><thead><tr><th>Documento</th><th>Motivo</th></tr></thead>
        <tbody>{result.rejected.map((row, index) => <tr key={index}><td>{row.document}</td><td>{row.message}</td></tr>)}</tbody></table>}
    </Section>}
  </div>;
}
