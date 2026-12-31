import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRightLeft, Download, FileSpreadsheet, Plus, Search, Trash2 } from 'lucide-react';
import { api, apiUpload, apiUrl } from './api';
import { LIST_PAGE_SIZE, PaginationControls } from './AuditControls';

const NO_FAMILY = 'Sin línea';
const number = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 });
const dateTime = new Intl.DateTimeFormat('es-PE', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Lima' });
const symbols = { PEN: 'S/', USD: 'US$', EUR: '€' };
const views = [['products', 'Productos'], ['lines', 'Líneas'], ['changes', 'Cambios realizados']];
const plural = (count, one, many) => `${number.format(count)} ${count === 1 ? one : many}`;
const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body) });

function money(values) {
  const parts = Object.entries(values).map(([currency, value]) => `${symbols[currency] || currency} ${number.format(value)}`);
  return parts.length ? parts.join(' · ') : '—';
}

function useDebounced(value, delay = 300) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}

function SearchBox({ value, onChange, placeholder }) {
  return <div className="product-search"><Search size={17}/>
    <input type="search" value={value} onChange={event => onChange(event.target.value)} placeholder={placeholder} aria-label={placeholder}/></div>;
}

function Dialog({ title, onClose, busy, children }) {
  const dialog = useRef(null);
  useEffect(() => { dialog.current.showModal(); }, []);
  return <dialog ref={dialog} className="stock-dialog family-dialog" aria-label={title}
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <h3>{title}</h3>{children}
  </dialog>;
}

function NewLineDialog({ onClose, onCreated }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    setBusy(true); setError('');
    try { onCreated((await post('/api/families', { name })).family); }
    catch (err) { setError(err.message); setBusy(false); }
  }

  return <Dialog title="Nueva línea" onClose={onClose} busy={busy}>
    <form onSubmit={submit}>
      <label className="field"><span>Nombre de la línea</span>
        <input autoFocus value={name} maxLength={100} required placeholder="Ej.: VÁLVULAS" onChange={event => setName(event.target.value)}/></label>
      {error && <p className="stock-confirm-note" role="alert">{error}</p>}
      <div className="form-actions"><button type="button" className="secondary" disabled={busy} onClick={onClose}>Cancelar</button>
        <button className="primary" disabled={busy || !name.trim()}>{busy ? 'Creando…' : 'Crear línea'}</button></div>
    </form>
  </Dialog>;
}

// Elegir destino y motivo: antes de confirmar se ve cuántos SKU cambian y cuáles no se pueden mover.
function ChangeDialog({ selection, count, families, onClose, onDone }) {
  const [family, setFamily] = useState('');
  const [creating, setCreating] = useState(false);
  const [reason, setReason] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const target = useDebounced(family.trim(), creating ? 400 : 0);

  useEffect(() => {
    setResult(null); setError('');
    if (target.length < 2) return undefined;
    let active = true;
    post('/api/families/change', { ...selection, family: target, new_line: creating, dry_run: true })
      .then(data => { if (active) setResult(data); })
      .catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [target, creating, selection]);

  async function submit(event) {
    event.preventDefault();
    setBusy(true); setError('');
    try { onDone(await post('/api/families/change', { ...selection, family: target, new_line: creating, reason })); }
    catch (err) { setError(err.message); setBusy(false); }
  }

  return <Dialog title={`Cambiar de línea · ${plural(count, 'SKU', 'SKU')}`} onClose={onClose} busy={busy}>
    <form onSubmit={submit}>
      {creating
        ? <label className="field"><span>Nombre de la línea nueva</span><input key="new" autoFocus value={family} maxLength={100} placeholder="Ej.: VÁLVULAS" onChange={event => setFamily(event.target.value)}/></label>
        : <label className="field"><span>Pasan a la línea</span><select key="existing" autoFocus value={family} onChange={event => setFamily(event.target.value)}>
          <option value="">Elegir línea</option>
          {families.filter(row => row.family !== NO_FAMILY).map(row => <option key={row.family}>{row.family}</option>)}
        </select></label>}
      <button type="button" className="family-link" onClick={() => { setCreating(value => !value); setFamily(''); }}>
        {creating ? 'Elegir una línea registrada' : '+ Crear una línea nueva'}</button>
      <label className="field"><span>Motivo</span>
        <input value={reason} maxLength={300} placeholder="Ej.: estaba mal clasificado" onChange={event => setReason(event.target.value)}/></label>
      {result && <div className="family-result" role="status">
        <p><b>{number.format(result.changed)}</b> {result.changed === 1 ? 'SKU pasará' : 'SKU pasarán'} a <b>{result.family}</b>.
          {result.same > 0 && ` ${plural(result.same, 'ya está', 'ya están')} en esa línea.`}</p>
        <BlockedList result={result}/>
      </div>}
      {error && <p className="stock-confirm-note" role="alert">{error}</p>}
      <div className="form-actions"><button type="button" className="secondary" disabled={busy} onClick={onClose}>Cancelar</button>
        <button className="primary" disabled={busy || !result?.changed || reason.trim().length < 5}>{busy ? 'Guardando…' : 'Confirmar cambio'}</button></div>
    </form>
  </Dialog>;
}

function BlockedList({ result }) {
  if (!result.blocked_count) return null;
  return <details open={result.blocked_count <= 5}>
    <summary>{plural(result.blocked_count, 'SKU no cambia', 'SKU no cambian')} por un inventario en curso</summary>
    <ul>{result.blocked.map(item => <li key={item.code}><b>{item.code}</b> {item.reason}</li>)}</ul>
    {result.blocked_count > result.blocked.length && <small>Se muestran los primeros {result.blocked.length}.</small>}
  </details>;
}

// Cambio masivo: plantilla llena con los productos del filtro → se sube → se revisa → se confirma.
function ExcelDialog({ filter, onClose, onDone }) {
  const [file, setFile] = useState(null);
  const [result, setResult] = useState(null);
  const [reason, setReason] = useState('');
  const [allowNew, setAllowNew] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const params = new URLSearchParams({ q: filter.q.trim() });
  if (filter.family) params.set('family', filter.family);
  const filtered = Boolean(filter.q.trim() || filter.family);

  function send(chosen, extra = {}) {
    const body = new FormData();
    body.append('file', chosen);
    Object.entries(extra).forEach(([key, value]) => body.append(key, value));
    return apiUpload('/api/families/import', body);
  }

  async function choose(event) {
    const chosen = event.target.files[0];
    event.target.value = '';
    if (!chosen) return;
    setFile(chosen); setResult(null); setAllowNew(false); setError(''); setBusy('Revisando archivo…');
    try { setResult(await send(chosen)); } catch (err) { setError(err.message); } finally { setBusy(''); }
  }

  async function submit(event) {
    event.preventDefault();
    setBusy('Guardando…'); setError('');
    try { onDone(await send(file, { reason, confirm: true, allow_new: allowNew })); }
    catch (err) { setError(err.message); setBusy(''); }
  }

  return <Dialog title="Cambiar líneas con Excel" onClose={onClose} busy={Boolean(busy)}>
    <form onSubmit={submit}>
      <ol className="family-steps">
        <li><span>Descarga la plantilla con {filtered ? 'los productos del filtro actual' : 'todos los productos'}.</span>
          <a className="secondary" href={apiUrl(`/api/families/template?${params}`)} download><Download size={15}/> Descargar plantilla</a></li>
        <li><span>Escribe la línea en <b>LINEA NUEVA</b>, solo en los que cambian. Lo que dejes vacío no se toca.</span></li>
        <li><span>Sube el archivo y revisa el resultado antes de confirmar.</span></li>
      </ol>
      <label className={`stock-file-drop ${busy ? 'disabled' : ''}`}>
        <input type="file" accept=".xlsx" aria-label="Seleccionar Excel de líneas" disabled={Boolean(busy)} onChange={choose}/>
        <FileSpreadsheet size={22}/><strong>{file?.name || 'Seleccionar Excel'}</strong><span>{busy || 'Formato .xlsx'}</span></label>
      {result && <>
        <div className="family-result" role="status">
          <p><b>{number.format(result.changed)}</b> SKU {result.changed === 1 ? 'cambiará' : 'cambiarán'} de línea.{result.same > 0 && ` ${plural(result.same, 'ya está', 'ya están')} en la línea indicada.`}</p>
          {result.families.length > 0 && <details className="plain" open={result.families.length <= 6}><summary>Ver por línea</summary>
            <ul>{result.families.map(row => <li key={row.family}><b>{row.family}</b>{row.new && ' (nueva)'}: {number.format(row.skus)} SKU</li>)}</ul></details>}
          {result.error_count > 0 && <details open={result.error_count <= 5}>
            <summary>{plural(result.error_count, 'fila con error no se aplicará', 'filas con error no se aplicarán')}</summary>
            <ul>{result.errors.map((item, index) => <li key={index}>Fila {item.row}: {item.message}</li>)}</ul>
            {result.error_count > result.errors.length && <small>Se muestran las primeras {result.errors.length}.</small>}</details>}
          <BlockedList result={result}/>
        </div>
        {result.new_families.length > 0 && <label className="load-accept family-accept">
          <input type="checkbox" checked={allowNew} onChange={event => setAllowNew(event.target.checked)}/>
          <span>{result.new_families.length === 1 ? 'Crear la línea nueva' : `Crear ${result.new_families.length} líneas nuevas`}: <b>{result.new_families.slice(0, 8).join(', ')}{result.new_families.length > 8 && '…'}</b>. Revisa que no sea un error de escritura.</span></label>}
        {result.changed > 0 && <label className="field"><span>Motivo</span>
          <input value={reason} maxLength={300} placeholder="Ej.: reordenamiento de líneas" onChange={event => setReason(event.target.value)}/></label>}
      </>}
      {error && <p className="stock-confirm-note" role="alert">{error}</p>}
      <div className="form-actions"><button type="button" className="secondary" disabled={Boolean(busy)} onClick={onClose}>Cancelar</button>
        <button className="primary" disabled={Boolean(busy) || !result?.changed || reason.trim().length < 5 || (result.new_families.length > 0 && !allowNew)}>Confirmar cambios</button></div>
    </form>
  </Dialog>;
}

function ProductsView({ families, revision, filter, setFilter, onChanged, onError }) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [selected, setSelected] = useState(() => new Set());
  const [allFiltered, setAllFiltered] = useState(false);
  const [dialog, setDialog] = useState(null);
  const q = useDebounced(filter.q.trim());
  const header = useRef(null);

  useEffect(() => { setPage(1); setSelected(new Set()); setAllFiltered(false); }, [q, filter.family]);
  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ q, page, page_size: LIST_PAGE_SIZE });
    if (filter.family) params.set('family', filter.family);
    api(`/api/families/products?${params}`).then(result => { if (active) setData(result); })
      .catch(err => { if (active) onError(err.message); });
    return () => { active = false; };
  }, [q, filter.family, page, revision, onError]);

  const rows = data?.rows || [];
  const total = data?.total || 0;
  const pageSelected = rows.length > 0 && rows.every(row => selected.has(row.id));
  const count = allFiltered ? total : selected.size;
  const filtered = Boolean(q || filter.family);
  useEffect(() => { if (header.current) header.current.indeterminate = !allFiltered && !pageSelected && rows.some(row => selected.has(row.id)); });

  function toggle(ids, add) {
    setAllFiltered(false);
    setSelected(previous => {
      const next = new Set(previous);
      ids.forEach(id => add ? next.add(id) : next.delete(id));
      return next;
    });
  }

  function clear() { setSelected(new Set()); setAllFiltered(false); }

  return <>
    <div className="family-filters">
      <SearchBox value={filter.q} onChange={value => setFilter({ ...filter, q: value })} placeholder="Buscar por código, descripción o línea"/>
      <select aria-label="Filtrar por línea" value={filter.family} onChange={event => setFilter({ ...filter, family: event.target.value })}>
        <option value="">Todas las líneas</option>
        {families.map(row => <option key={row.family} value={row.family}>{row.family} ({number.format(row.skus)})</option>)}
      </select>
    </div>
    <div className={`family-selection ${count ? 'active' : ''}`}>
      <span role="status">{count ? <><b>{number.format(count)}</b> SKU {count === 1 ? 'elegido' : 'elegidos'}</> : 'Marca los SKU que cambian de línea'}</span>
      {filtered && !allFiltered && total > rows.length && <button type="button" className="family-link" onClick={() => setAllFiltered(true)}>Elegir los {number.format(total)} del filtro</button>}
      {count > 0 && <button type="button" className="family-link" onClick={clear}>Quitar selección</button>}
      <button type="button" className="primary" disabled={!count}
        onClick={() => setDialog({ count, selection: allFiltered ? { all_filtered: true, q, source: filter.family || null } : { ids: [...selected] } })}>
        <ArrowRightLeft size={16}/> Cambiar de línea</button>
    </div>
    <div className="table-wrap catalog-table family-table"><table>
      <thead><tr><th scope="col"><input ref={header} type="checkbox" aria-label="Elegir los SKU de esta página" checked={allFiltered || pageSelected}
        onChange={event => toggle(rows.map(row => row.id), event.target.checked)}/></th>
        <th scope="col">Producto</th><th scope="col">Línea</th><th scope="col">Stock vigente</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.id}>
        <td><input type="checkbox" aria-label={`Elegir ${row.code}`} checked={allFiltered || selected.has(row.id)} onChange={event => toggle([row.id], event.target.checked)}/></td>
        <td><b>{row.code}</b><small className="table-sub">{row.description}{row.active === 0 && ' · Inactivo'}</small></td>
        <td><span className={`family-tag ${row.family === NO_FAMILY ? 'none' : ''}`}>{row.family}</span></td>
        <td>{number.format(row.stock)} {row.unit}</td></tr>)}
      {data && !rows.length && <tr><td colSpan="4" className="muted">No hay productos con ese filtro.</td></tr>}
      {!data && <tr><td colSpan="4" className="muted">Consultando productos…</td></tr>}</tbody>
    </table></div>
    <PaginationControls page={page} pageSize={LIST_PAGE_SIZE} totalItems={total} onPageChange={setPage} hideWhenSingle numbered/>
    {dialog && <ChangeDialog {...dialog} families={families} onClose={() => setDialog(null)} onDone={result => { setDialog(null); clear(); onChanged(result); }}/>}
  </>;
}

function LinesView({ families, loading, onOpen, onDelete }) {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const plain = text => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const found = families.filter(row => plain(row.family).includes(plain(q.trim())));
  const current = Math.min(page, Math.max(1, Math.ceil(found.length / LIST_PAGE_SIZE)));
  return <>
    <div className="family-filters"><SearchBox value={q} onChange={value => { setQ(value); setPage(1); }} placeholder="Buscar línea"/></div>
    <div className="table-wrap catalog-table family-table"><table>
      <thead><tr><th scope="col">Línea</th><th scope="col">SKU</th><th scope="col">Con stock</th><th scope="col">Valorizado vigente</th><th scope="col">Acción</th></tr></thead>
      <tbody>{found.slice((current - 1) * LIST_PAGE_SIZE, current * LIST_PAGE_SIZE).map(row => <tr key={row.family}>
        <td><b>{row.family}</b></td><td>{number.format(row.skus)}</td><td>{number.format(row.with_stock)}</td><td>{money(row.values)}</td>
        <td>{row.skus > 0
          ? <button type="button" className="secondary compact-btn" onClick={() => onOpen(row.family)} aria-label={`Ver productos de ${row.family}`}>Ver productos</button>
          : <button type="button" className="secondary compact-btn" onClick={() => onDelete(row.family)} aria-label={`Eliminar línea ${row.family}`}><Trash2 size={14}/> Eliminar</button>}</td></tr>)}
      {!found.length && <tr><td colSpan="5" className="muted">{loading ? 'Consultando líneas…' : 'No hay líneas con ese nombre.'}</td></tr>}</tbody>
    </table></div>
    <PaginationControls page={current} pageSize={LIST_PAGE_SIZE} totalItems={found.length} onPageChange={setPage} hideWhenSingle numbered/>
  </>;
}

function ChangesView({ revision, onError }) {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const search = useDebounced(q.trim());
  useEffect(() => { setPage(1); }, [search]);
  useEffect(() => {
    let active = true;
    api(`/api/families/changes?${new URLSearchParams({ q: search, page, page_size: LIST_PAGE_SIZE })}`)
      .then(result => { if (active) setData(result); }).catch(err => { if (active) onError(err.message); });
    return () => { active = false; };
  }, [search, page, revision, onError]);
  return <>
    <div className="family-filters"><SearchBox value={q} onChange={setQ} placeholder="Buscar por SKU, línea o usuario"/></div>
    <div className="table-wrap catalog-table family-table"><table>
      <thead><tr><th scope="col">Fecha</th><th scope="col">Producto</th><th scope="col">Cambio</th><th scope="col">Motivo</th><th scope="col">Usuario</th></tr></thead>
      <tbody>{data?.rows.map(row => <tr key={row.id}>
        <td>{dateTime.format(new Date(row.created_at))}</td>
        <td><b>{row.code}</b><small className="table-sub">{row.description}</small></td>
        <td>{row.from_family} → <b>{row.to_family}</b></td>
        <td>{row.reason}<small className="table-sub">{row.origin}</small></td><td>{row.created_by}</td></tr>)}
      {!data?.rows.length && <tr><td colSpan="5" className="muted">{data ? 'Todavía no hay cambios de línea.' : 'Consultando cambios…'}</td></tr>}</tbody>
    </table></div>
    <PaginationControls page={page} pageSize={LIST_PAGE_SIZE} totalItems={data?.total || 0} onPageChange={setPage} hideWhenSingle numbered/>
  </>;
}

export default function ProductFamilies({ onError, onNotice, onChanged }) {
  const [view, setView] = useState('products');
  const [families, setFamilies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState({ q: '', family: '' });
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [revision, setRevision] = useState(0);
  const fail = useCallback(message => onError(message), [onError]);

  useEffect(() => {
    let active = true;
    api('/api/families').then(data => { if (active) setFamilies(data.families); }).catch(err => { if (active) fail(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [revision, fail]);

  function changed(result) {
    onNotice(`${plural(result.changed, 'SKU pasó', 'SKU pasaron')} ${result.family ? `a la línea ${result.family}` : 'a su nueva línea'}.${result.blocked_count ? ` ${plural(result.blocked_count, 'SKU no cambió', 'SKU no cambiaron')} por un inventario en curso.` : ''}`);
    setRevision(value => value + 1);
    onChanged();
  }

  async function remove(family) {
    try {
      await post('/api/families/delete', { name: family });
      onNotice(`Línea ${family} eliminada.`);
      setRevision(value => value + 1);
    } catch (err) { fail(err.message); }
  }

  return <section className="stock-load-workspace family-workspace">
    <div className="stock-section-heading"><div><h3>Líneas de productos</h3><p>Lo que cambies aquí se mantiene en las próximas cargas de stock.</p></div>
      <div className="family-actions">
        <a className="secondary" href={apiUrl('/api/families/export')} download><Download size={16}/> Descargar Excel</a>
        <button type="button" className="secondary" onClick={() => setImporting(true)}><FileSpreadsheet size={16}/> Cambiar con Excel</button>
        <button type="button" className="secondary" onClick={() => setCreating(true)}><Plus size={16}/> Nueva línea</button>
      </div></div>
    <div className="audit-segmented family-views" role="group" aria-label="Ver">{views.map(([key, label]) =>
      <button type="button" key={key} className={view === key ? 'selected' : ''} aria-pressed={view === key} onClick={() => setView(key)}>{label}</button>)}</div>
    {view === 'products' && <ProductsView families={families} revision={revision} filter={filter} setFilter={setFilter} onChanged={changed} onError={fail}/>}
    {view === 'lines' && <LinesView families={families} loading={loading} onDelete={remove}
      onOpen={family => { setFilter({ q: '', family }); setView('products'); }}/>}
    {view === 'changes' && <ChangesView revision={revision} onError={fail}/>}
    {importing && <ExcelDialog filter={filter} onClose={() => setImporting(false)} onDone={result => { setImporting(false); changed(result); }}/>}
    {creating && <NewLineDialog onClose={() => setCreating(false)} onCreated={family => {
      setCreating(false); setRevision(value => value + 1); setView('lines');
      onNotice(`Línea ${family} creada. Ya puedes pasarle productos.`);
    }}/>}
  </section>;
}
