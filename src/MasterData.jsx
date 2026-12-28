import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Database, Download, Eye, FileSpreadsheet, Trash2, Upload } from 'lucide-react';
import { api } from './api';
import ProductDirectory from './ProductDirectory';
import StockBaseDetail, { exportStockExcel, stockDate, StockStatus } from './StockBaseDetail';

const tabs = [['upload', 'Cargar stock'], ['catalog', 'Catálogo'], ['history', 'Historial']];
const dateKey = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima' });
const number = new Intl.NumberFormat('es-PE');
const maximumSelection = 500;

function locationParams(location) {
  const [warehouse, subwarehouse] = location.split(':');
  const params = new URLSearchParams();
  if (warehouse) params.set('warehouse_id', warehouse);
  if (subwarehouse) params.set('subwarehouse_id', subwarehouse);
  return params;
}

// Solo lista ubicaciones activas: un almacén o subalmacén desactivado se oculta de Data Maestra.
function LocationSelect({ label, placeholder, warehouses, subwarehouses, value, onChange, disabled = false }) {
  return <label className="field">
    <span>{label}</span>
    <select value={value} onChange={event => onChange(event.target.value)} disabled={disabled}>
      <option value="">{placeholder}</option>
      {warehouses.filter(warehouse => warehouse.active).map(warehouse =>
        <optgroup key={warehouse.id} label={`${warehouse.code} · ${warehouse.name}`}>
          <option value={String(warehouse.id)}>{warehouse.name} · Principal</option>
          {subwarehouses.filter(sub => sub.warehouse_id === warehouse.id && sub.active).map(sub =>
            <option key={sub.id} value={`${warehouse.id}:${sub.id}`}>{sub.code} · {sub.name}</option>
          )}
        </optgroup>
      )}
    </select>
  </label>;
}

function Indicators({ summary }) {
  return <div className="master-kpis stock-kpis">
    <div><div><span>Bases de stock</span>{summary && <small>{summary.current} vigentes · {summary.historical} históricas</small>}</div><strong>{summary ? number.format(summary.bases) : '—'}</strong></div>
    <div><span>SKUs totales</span><strong>{summary ? number.format(summary.skus) : '—'}</strong></div>
    <div><span>Inactivos</span><strong>{summary ? number.format(summary.inactive) : '—'}</strong></div>
  </div>;
}

function BaseTable({ bases, history, selected = [], onSelect, onOpen, busy, empty }) {
  if (!bases.length) return <div className="stock-empty">{empty}</div>;
  return <div className="table-wrap catalog-table stock-base-table">
    <table>
      <thead><tr>
        {history && <th scope="col">Seleccionar</th>}
        <th scope="col">Ubicación</th><th scope="col">Base</th><th scope="col">Fecha de carga</th>
        <th scope="col">Versión</th><th scope="col">SKUs</th><th scope="col">Líneas</th>
        {history && <th scope="col">Estado</th>}
        <th scope="col">Acción</th>
      </tr></thead>
      <tbody>{bases.map(base => <tr key={base.id}>
        {history && <td><input type="checkbox" checked={selected.includes(base.id)}
          aria-label={`Seleccionar ${base.warehouse_label}, versión ${base.version}`}
          disabled={busy || base.status === 'deleted' || (selected.length >= maximumSelection && !selected.includes(base.id))}
          onChange={() => onSelect(base.id)}/></td>}
        <td><b>{base.warehouse_name}</b>{base.subwarehouse_name && <small className="table-sub">{base.subwarehouse_name}</small>}</td>
        <td className="stock-filename">{base.import_name}</td><td>{stockDate(base.imported_at)}</td>
        <td>v{base.version}</td><td>{number.format(base.products)}</td><td>{number.format(base.lines)}</td>
        {history && <td><StockStatus status={base.status}/>
          {base.deleted_at && <small className="table-sub">{base.deleted_by} · {stockDate(base.deleted_at)}</small>}
        </td>}
        <td><button type="button" className="secondary compact-btn" disabled={busy} onClick={() => onOpen(base.id)}
          aria-label={`Ver base ${base.warehouse_label}, versión ${base.version}`}><Eye size={15}/> Ver</button></td>
      </tr>)}</tbody>
    </table>
  </div>;
}

function StockConfirmation({ confirmation, onDismiss, onConfirm }) {
  const dialog = useRef(null);

  useEffect(() => { dialog.current.showModal(); }, []);

  return <dialog ref={dialog} className="stock-dialog" aria-labelledby="stock-dialog-title"
    aria-describedby="stock-dialog-message" onCancel={event => { event.preventDefault(); onDismiss(); }}>
    <h3 id="stock-dialog-title">{confirmation.title}</h3>
    <p id="stock-dialog-message">{confirmation.message}</p>
    {confirmation.bases && <ul className="stock-confirm-list">
      {confirmation.bases.map(base => <li key={base.id}>
        <strong>{base.warehouse_label} · v{base.version}</strong>
        <small>{base.import_name} · {number.format(base.lines)} líneas{base.is_current ? ' · Vigente' : ''}</small>
      </li>)}
    </ul>}
    {confirmation.note && <p className="stock-confirm-note">{confirmation.note}</p>}
    <div className="form-actions">
      <button type="button" autoFocus className="secondary" onClick={onDismiss}>Cancelar</button>
      <button type="button" className={confirmation.danger ? 'stock-danger' : 'primary'} onClick={onConfirm}>{confirmation.label}</button>
    </div>
  </dialog>;
}

export default function MasterData({ products, warehouses, refresh, uploadFile, setError }) {
  const [tab, setTab] = useState('upload');
  const [subwarehouses, setSubwarehouses] = useState([]);
  const [scope, setScope] = useState('');
  const [destination, setDestination] = useState('');
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [importedId, setImportedId] = useState(null);
  const [overview, setOverview] = useState(null);
  const [detailId, setDetailId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setLocalError] = useState('');
  const [selected, setSelected] = useState([]);
  const [filters, setFilters] = useState({ from: '', to: '', status: '' });
  const [confirmation, setConfirmation] = useState(null);
  const [showProducts, setShowProducts] = useState(false);
  const fileInput = useRef(null);

  useEffect(() => {
    let active = true;
    api('/api/subwarehouses').then(items => { if (active) setSubwarehouses(items); })
      .catch(err => { if (active) setLocalError(err.message); });
    return () => { active = false; };
  }, [warehouses]);

  useEffect(() => {
    let active = true;
    api(`/api/stock-imports/overview?${locationParams(scope)}`)
      .then(data => { if (active) setOverview(data); })
      .catch(err => { if (active) setLocalError(err.message); });
    return () => { active = false; };
  }, [scope, revision]);

  useEffect(() => {
    if (!detailId) return;
    let active = true;
    api(`/api/stock-imports/${detailId}`).then(data => { if (active) setDetail(data); })
      .catch(err => { if (active) setLocalError(err.message); });
    return () => { active = false; };
  }, [detailId, revision]);

  async function run(action) {
    setBusy(true);
    setLocalError('');
    setNotice('');
    try {
      await action();
      return true;
    } catch (err) {
      setLocalError(err.message);
      if (err.status === 409) setRevision(value => value + 1);
      return false;
    } finally {
      setBusy(false);
    }
  }

  function showBase(id, nextTab) {
    if (nextTab) setTab(nextTab);
    setDetail(null);
    setDetailId(id);
    setShowProducts(false);
    setLocalError('');
  }

  function closeBase() {
    setDetailId(null);
    setDetail(null);
  }

  function changeTab(nextTab) {
    closeBase();
    setShowProducts(false);
    setTab(nextTab);
    setLocalError('');
    setNotice('');
  }

  function changeScope(value) {
    setScope(value);
    setOverview(null);
    setSelected([]);
    closeBase();
  }

  async function validateFile() {
    setPreview(null);
    setImportedId(null);
    await run(async () => {
      if (!file.name.toLowerCase().endsWith('.xlsx')) throw new Error('Selecciona un archivo Excel .xlsx.');
      setPreview(await uploadFile(`/api/stock-imports/preview?${locationParams(destination)}`, file));
    });
  }

  async function confirmImport() {
    await run(async () => {
      const params = locationParams(destination);
      params.set('expected_current_id', preview.current_base?.id ?? 0);
      params.set('expected_version', preview.next_version);
      try {
        const result = await uploadFile(`/api/stock-imports?${params}`, file);
        setNotice(`Base cargada para ${result.warehouse}. Se registraron ${number.format(result.added)} líneas.${result.kept_count ? ` Se mantuvo la línea corregida en inventario de ${number.format(result.kept_count)} SKU.` : ''}`);
        setImportedId(result.import_id);
        setPreview(null);
        setFile(null);
        fileInput.current.value = '';
        setRevision(value => value + 1);
        await refresh();
      } catch (err) {
        if (err.status === 409) setPreview(null);
        throw err;
      }
    });
  }

  async function mutate(path, options, success) {
    return run(async () => {
      const result = await api(path, options);
      setRevision(value => value + 1);
      setNotice(typeof success === 'function' ? success(result) : success);
    });
  }

  async function refreshProducts() {
    await refresh();
    setRevision(value => value + 1);
  }

  function requestBaseDeletion(bases) {
    const lines = bases.reduce((total, base) => total + base.lines, 0);
    const hasCurrent = bases.some(base => base.is_current);
    setConfirmation({
      title: bases.length === 1 ? 'Eliminar base completa' : 'Eliminar bases seleccionadas',
      message: `Vas a dar de baja ${bases.length === 1 ? 'una base' : `${bases.length} bases`} con ${number.format(lines)} líneas de stock.`,
      bases,
      note: hasCurrent ? 'Las ubicaciones afectadas quedarán sin base vigente. Las auditorías se conservan.' : 'Las bases quedarán registradas en el historial como eliminadas.',
      label: bases.length === 1 ? 'Eliminar base' : 'Eliminar bases',
      danger: true,
      action: async () => {
        const done = await mutate('/api/stock-imports/delete', {
          method: 'POST', body: JSON.stringify({ ids: bases.map(base => base.id),
            current_ids: bases.filter(base => base.is_current).map(base => base.id) })
        }, result => `${result.deleted} ${result.deleted === 1 ? 'base eliminada' : 'bases eliminadas'}.`);
        if (done) setSelected([]);
      }
    });
  }

  function changeHistoryFilter(name, value) {
    setFilters(previous => ({ ...previous, [name]: value }));
    setSelected([]);
  }

  const bases = overview?.bases || [];
  const currentBases = bases.filter(base => base.is_current);
  const history = bases.filter(base => {
    const date = dateKey.format(new Date(base.imported_at));
    return (!filters.status || filters.status === base.status)
      && (!filters.from || date >= filters.from) && (!filters.to || date <= filters.to);
  });
  const selectedBases = history.filter(base => selected.includes(base.id) && base.status !== 'deleted');

  return <section className="panel product-master stock-master">
    <div className="master-header">
      <div className="panel-title"><div><h2>Data Maestra</h2><p>Stock por almacén y subalmacén</p></div><Database size={19}/></div>
      <nav className="master-tabs" aria-label="Secciones de Data Maestra">
        {tabs.map(([key, label]) => <button type="button" key={key} className={key === tab ? 'active' : ''}
          aria-current={key === tab ? 'page' : undefined} disabled={busy} onClick={() => changeTab(key)}>{label}</button>)}
      </nav>
    </div>
    <Indicators summary={overview?.summary}/>
    <div className="stock-scope">
      <LocationSelect label="Filtrar panel, catálogo e historial" placeholder="Todas las ubicaciones" warehouses={warehouses} subwarehouses={subwarehouses}
        value={scope} onChange={changeScope} disabled={busy}/>
    </div>

    {error && <div className="stock-feedback stock-feedback-error" role="alert">{error}</div>}
    {notice && <div className="stock-feedback stock-feedback-success" role="status">
      <CheckCircle2 size={17}/><span>{notice}</span>
      {tab === 'upload' && importedId && <button type="button" className="secondary compact-btn" onClick={() => showBase(importedId, 'catalog')}><Eye size={15}/> Ver base</button>}
    </div>}

    {detailId ? (detail ? <StockBaseDetail key={detailId} detail={detail} products={products} busy={busy}
      onBack={closeBase} onConfirm={setConfirmation} onMutate={mutate} onDeleteBase={requestBaseDeletion}
      onError={setLocalError}/> : <div className="stock-load-workspace">
        <button type="button" className="secondary" onClick={closeBase}>Volver</button>
        {!error && <p className="muted" role="status">Cargando base…</p>}
      </div>) : <>
      {tab === 'upload' && <section className="stock-load-workspace">
        <div className="stock-section-heading"><div><h3>Cargar stock</h3></div>
          <button type="button" className="secondary" onClick={() => exportStockExcel([], 'Plantilla_DM_Stock.xlsx').catch(err => setLocalError(err.message))}><Download size={16}/> Descargar plantilla</button>
        </div>
        <div className="stock-load-grid">
          <LocationSelect label="Almacén o subalmacén de destino" placeholder="Seleccionar destino" warehouses={warehouses} subwarehouses={subwarehouses}
            value={destination} disabled={busy} onChange={value => { setDestination(value); setPreview(null); }}/>
          <label className={`stock-file-drop ${!destination || busy ? 'disabled' : ''}`}>
            <input ref={fileInput} type="file" accept=".xlsx" aria-label="Seleccionar Excel de stock" disabled={!destination || busy}
              onChange={event => { setFile(event.target.files[0] || null); setPreview(null); setLocalError(''); }}/>
            <FileSpreadsheet size={22}/><strong>{file?.name || 'Seleccionar Excel de stock'}</strong><span>Formato .xlsx</span>
          </label>
        </div>
        <div className="stock-upload-actions">
          <button type="button" className="primary" disabled={busy || !destination || !file} onClick={validateFile}><Upload size={16}/> Validar archivo</button>
          {busy && <span className="muted" role="status">Procesando archivo…</span>}
        </div>
        {preview && <section className="stock-preview" aria-label="Vista previa de carga">
          <div className="stock-section-heading"><div><h3>Resultado de la validación</h3>
            <p>{number.format(preview.skus)} SKUs únicos · {number.format(preview.lines)} líneas válidas · {number.format(preview.error_count)} errores</p>
          </div><span className={`product-status ${preview.error_count ? 'stock-status-deleted' : 'stock-status-current'}`}>
            {preview.error_count ? 'Requiere correcciones' : 'Archivo válido'}</span></div>
          {preview.error_count > 0 ? <>
            <ul className="stock-preview-errors">{preview.errors.map((item, index) => <li key={index}>{item}</li>)}</ul>
            {preview.error_count > preview.errors.length && <p className="muted">Se muestran los primeros {preview.errors.length} errores.</p>}
          </> : <p>{preview.current_base ? `La versión v${preview.current_base.version} pasará al historial. ` : ''}La versión v{preview.next_version} quedará vigente.</p>}
          {preview.kept_count > 0 && <details className="stock-preview-kept">
            <summary>{number.format(preview.kept_count)} SKU {preview.kept_count === 1 ? 'mantiene su línea corregida' : 'mantienen su línea corregida'} en inventario; no se usa la del archivo</summary>
            <ul>{preview.kept_families.map(item => <li key={item.code}><b>{item.code}</b> Archivo: {item.file_family || 'sin línea'} → se mantiene <b>{item.family}</b></li>)}</ul>
            {preview.kept_count > preview.kept_families.length && <p className="muted">Se muestran los primeros {preview.kept_families.length}.</p>}
          </details>}
          <button type="button" className="primary" disabled={busy || preview.error_count > 0} onClick={confirmImport}><CheckCircle2 size={16}/> Confirmar carga</button>
        </section>}
      </section>}

      {tab === 'catalog' && <section className="stock-load-workspace stock-catalog">
        <div className="stock-section-heading"><div><h3>{showProducts ? 'Maestro de productos' : 'Bases vigentes'}</h3></div>
          <button type="button" className="secondary" onClick={() => setShowProducts(value => !value)}>{showProducts ? 'Volver a bases vigentes' : 'Gestionar productos'}</button>
        </div>
        {showProducts ? <ProductDirectory products={products} refresh={refreshProducts} uploadFile={uploadFile} setError={setError}/> :
          <BaseTable bases={currentBases} busy={busy} onOpen={showBase} empty={overview ? 'Sin base vigente para el filtro seleccionado.' : 'Consultando bases de stock…'}/>}
      </section>}

      {tab === 'history' && <section className="stock-history-workspace">
        <div className="stock-section-heading"><div><h3>Historial de bases</h3></div>
          <button type="button" className="stock-danger" disabled={busy || selectedBases.length === 0}
            onClick={() => requestBaseDeletion(selectedBases)}><Trash2 size={16}/> Eliminar seleccionadas{selectedBases.length > 0 && ` (${selectedBases.length})`}</button>
        </div>
        <div className="stock-history-filters">
          <label className="field"><span>Desde</span><input type="date" value={filters.from} max={filters.to || undefined} onChange={event => changeHistoryFilter('from', event.target.value)}/></label>
          <label className="field"><span>Hasta</span><input type="date" value={filters.to} min={filters.from || undefined} onChange={event => changeHistoryFilter('to', event.target.value)}/></label>
          <label className="field"><span>Estado</span><select value={filters.status} onChange={event => changeHistoryFilter('status', event.target.value)}>
            <option value="">Todos los estados</option><option value="current">Vigentes</option><option value="historical">Históricas</option><option value="deleted">Eliminadas</option>
          </select></label>
        </div>
        {selected.length >= maximumSelection && <p className="muted">La selección admite hasta {maximumSelection} bases por operación.</p>}
        <BaseTable history bases={history} selected={selected} busy={busy} onOpen={showBase}
          onSelect={id => setSelected(values => values.includes(id) ? values.filter(value => value !== id) : [...values, id])}
          empty={overview ? 'No hay bases para los filtros seleccionados.' : 'Consultando historial…'}/>
      </section>}
    </>}

    {confirmation && <StockConfirmation confirmation={confirmation} onDismiss={() => setConfirmation(null)} onConfirm={() => {
      setConfirmation(null);
      void confirmation.action();
    }}/>}
  </section>;
}
