import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Database, Download, Eye, FileSpreadsheet, Trash2, Upload } from 'lucide-react';
import { api } from './api';
import { LIST_PAGE_SIZE, PaginationControls } from './AuditControls';
import ProductDirectory from './ProductDirectory';
import ProductFamilies from './ProductFamilies';
import StockBaseDetail, { exportStockExcel, stockDate, StockStatus } from './StockBaseDetail';

const tabs = [['upload', 'Cargar stock'], ['catalog', 'Catálogo'], ['families', 'Líneas'], ['history', 'Historial']];
const dateKey = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima' });
const number = new Intl.NumberFormat('es-PE');
const maximumSelection = 500;
const amount = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 4 });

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

// Un grupo del resumen: se abre para ver qué SKU son.
function ChangeGroup({ label, count, rows, tone = '', render }) {
  if (!count) return null;
  return <details className={`load-group ${tone}`}>
    <summary><strong>{number.format(count)}</strong> <span>{label}</span></summary>
    <ul>{rows.map(row => <li key={row.code}><b>{row.code}</b> <span>{row.description}</span> <em>{render(row)}</em></li>)}</ul>
    {count > rows.length && <small>Se muestran los primeros {rows.length}.</small>}
  </details>;
}

// Qué hará la carga: solo productos nuevos, stock y precio.
function LoadSummary({ preview }) {
  const change = row => `${amount.format(row.before)} → ${amount.format(row.after)}`;
  return <div className="load-summary">
    <div className="load-figures">
      <div><strong>{number.format(preview.new_count)}</strong><span>Productos nuevos</span></div>
      <div><strong>{number.format(preview.stock_count)}</strong><span>Cambian de stock</span></div>
      <div><strong>{number.format(preview.price_count)}</strong><span>Cambian de precio</span></div>
      <div><strong>{number.format(preview.same_count)}</strong><span>Sin cambios</span></div>
    </div>
    <ChangeGroup label={preview.new_count === 1 ? 'producto nuevo' : 'productos nuevos'} count={preview.new_count} rows={preview.new} render={row => `${row.family || 'Sin línea'} · ${amount.format(row.quantity)}`}/>
    <ChangeGroup label="con stock distinto" count={preview.stock_count} rows={preview.stock} render={change}/>
    <ChangeGroup label={`con precio distinto${preview.price_jumps ? ` · ${number.format(preview.price_jumps)} con más de 50 % de variación o cambio de moneda` : ''}`} tone={preview.price_jumps ? 'warn' : ''}
      count={preview.price_count} rows={preview.prices} render={row => `${row.currency_before} ${amount.format(row.before)} → ${row.currency} ${amount.format(row.after)}`}/>
    <ChangeGroup label="con otra línea en el archivo; se mantiene la del sistema" count={preview.kept_count} rows={preview.kept_families}
      render={row => <>Archivo: {row.file_family} → se mantiene <b>{row.family}</b></>}/>
    <ChangeGroup label="con otra unidad en el archivo; se mantiene la del sistema. Revisa que la cantidad corresponda" tone="warn" count={preview.unit_count} rows={preview.units}
      render={row => `Archivo: ${row.file_unit} · Sistema: ${row.unit}`}/>
    <ChangeGroup label="fuera del archivo: sin stock en esta ubicación" tone={preview.missing_with_stock ? 'warn' : ''} count={preview.missing_count} rows={preview.missing} render={change}/>
  </div>;
}

export default function MasterData({ products, warehouses, refresh, uploadFile, setError }) {
  const [tab, setTab] = useState('upload');
  const [subwarehouses, setSubwarehouses] = useState([]);
  const [scope, setScope] = useState('');
  const [destination, setDestination] = useState('');
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [accepted, setAccepted] = useState(false);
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
  const [historyPage, setHistoryPage] = useState(1);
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
    setHistoryPage(1);
    closeBase();
  }

  async function validateFile() {
    setPreview(null);
    setAccepted(false);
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
        setNotice(`Base cargada para ${result.warehouse}. ${number.format(result.new_count)} productos nuevos, ${number.format(result.stock_count)} con stock actualizado y ${number.format(result.price_count)} con precio actualizado.`);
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

  const failFamilies = useCallback(message => { setNotice(''); setLocalError(message); }, []);
  const noticeFamilies = useCallback(message => { setLocalError(''); setNotice(message); }, []);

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
    setHistoryPage(1);
  }

  const bases = overview?.bases || [];
  const currentBases = bases.filter(base => base.is_current);
  const history = bases.filter(base => {
    const date = dateKey.format(new Date(base.imported_at));
    return (!filters.status || filters.status === base.status)
      && (!filters.from || date >= filters.from) && (!filters.to || date <= filters.to);
  });
  // Tras eliminar o filtrar puede haber menos páginas que la elegida.
  const currentPage = Math.min(historyPage, Math.max(1, Math.ceil(history.length / LIST_PAGE_SIZE)));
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
    {tab !== 'families' && <div className="stock-scope">
      <LocationSelect label="Filtrar panel, catálogo e historial" placeholder="Todas las ubicaciones" warehouses={warehouses} subwarehouses={subwarehouses}
        value={scope} onChange={changeScope} disabled={busy}/>
    </div>}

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
        <div className="stock-section-heading"><div><h3>Cargar stock</h3><p>Crea los productos nuevos y actualiza stock y precio. La línea, la descripción y la unidad de los que ya existen no cambian.</p></div>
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
          {preview.error_count === 0 && <LoadSummary preview={preview}/>}
          {preview.error_count === 0 && preview.missing_with_stock > 0 && <label className="load-accept">
            <input type="checkbox" checked={accepted} onChange={event => setAccepted(event.target.checked)}/>
            <span>Confirmo que el archivo está completo. {number.format(preview.missing_with_stock)} SKU con stock no vienen en él y quedarán sin stock en esta ubicación.</span>
          </label>}
          <button type="button" className="primary" disabled={busy || preview.error_count > 0 || (preview.missing_with_stock > 0 && !accepted)} onClick={confirmImport}><CheckCircle2 size={16}/> Confirmar carga</button>
        </section>}
      </section>}

      {tab === 'catalog' && <section className="stock-load-workspace stock-catalog">
        <div className="stock-section-heading"><div><h3>{showProducts ? 'Maestro de productos' : 'Bases vigentes'}</h3></div>
          <button type="button" className="secondary" onClick={() => setShowProducts(value => !value)}>{showProducts ? 'Volver a bases vigentes' : 'Gestionar productos'}</button>
        </div>
        {showProducts ? <ProductDirectory refresh={refreshProducts} uploadFile={uploadFile} setError={setError} onNotice={setNotice}/> :
          <BaseTable bases={currentBases} busy={busy} onOpen={showBase} empty={overview ? 'Sin base vigente para el filtro seleccionado.' : 'Consultando bases de stock…'}/>}
      </section>}

      {tab === 'families' && <ProductFamilies onError={failFamilies} onNotice={noticeFamilies} onChanged={() => { void refreshProducts(); }}/>}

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
        <BaseTable history bases={history.slice((currentPage - 1) * LIST_PAGE_SIZE, currentPage * LIST_PAGE_SIZE)} selected={selected} busy={busy} onOpen={showBase}
          onSelect={id => setSelected(values => values.includes(id) ? values.filter(value => value !== id) : [...values, id])}
          empty={overview ? 'No hay bases para los filtros seleccionados.' : 'Consultando historial…'}/>
        <PaginationControls page={currentPage} pageSize={LIST_PAGE_SIZE} totalItems={history.length} onPageChange={setHistoryPage} hideWhenSingle numbered/>
      </section>}
    </>}

    {confirmation && <StockConfirmation confirmation={confirmation} onDismiss={() => setConfirmation(null)} onConfirm={() => {
      setConfirmation(null);
      void confirmation.action();
    }}/>}
  </section>;
}
