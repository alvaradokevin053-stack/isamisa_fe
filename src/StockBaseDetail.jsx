import React, { useEffect, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, Download, Plus, Trash2 } from 'lucide-react';
import { api } from './api';

const headers = ['CODIGO', 'LINEA', 'DESCRIPCIÓN', 'U.M', 'CANTIDAD', 'MONEDA', 'COSTO', 'UBICACION', 'LOTE'];
const dateTime = new Intl.DateTimeFormat('es-PE', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Lima' });
const decimal = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 6 });
// Montos valorizados (costo y total) siempre con 2 decimales.
const money = new Intl.NumberFormat('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pageSize = 25;

export function stockDate(value) {
  return dateTime.format(new Date(value));
}

export async function exportStockExcel(lines, filename) {
  const XLSX = await import('xlsx');
  const rows = lines.map(line => [line.code, line.family, line.description, line.unit, line.quantity,
    line.currency, line.unit_cost, line.location, line.lot]);
  const sheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'Stock');
  XLSX.writeFile(book, filename);
}

export function StockStatus({ status }) {
  const labels = { current: 'Vigente', historical: 'Histórica', deleted: 'Eliminada' };
  return <span className={`product-status stock-status-${status}`}>{labels[status]}</span>;
}

function StockLineForm({ products, busy, onCancel, onSave }) {
  const [allProducts, setAllProducts] = useState(products);
  const [productError, setProductError] = useState('');
  const [search, setSearch] = useState('');
  const [form, setForm] = useState({ product_id: '', unit: '', quantity: '', unit_cost: '', currency: 'PEN', location: '', lot: '' });

  useEffect(() => {
    let active = true;
    api('/api/products?include_inactive=true').then(data => { if (active) setAllProducts(data); })
      .catch(err => { if (active) setProductError(err.message); });
    return () => { active = false; };
  }, []);

  function selectProduct(id) {
    const product = allProducts.find(item => String(item.id) === id);
    setForm(value => ({ ...value, product_id: id, unit: product?.unit || '',
      unit_cost: product?.unit_cost ?? '', currency: product?.currency || 'PEN' }));
  }

  function setField(event) {
    const { name, value } = event.target;
    setForm(previous => ({ ...previous, [name]: value }));
  }

  function submit(event) {
    event.preventDefault();
    onSave({ ...form, product_id: Number(form.product_id), quantity: Number(form.quantity),
      unit_cost: Number(form.unit_cost) });
  }

  const term = search.trim().toLocaleLowerCase('es-PE');
  const options = allProducts.filter(item => String(item.id) === form.product_id ||
    `${item.code} ${item.description}`.toLocaleLowerCase('es-PE').includes(term));

  return <form className="stock-add-form" onSubmit={submit}>
    <h4>Agregar SKU a la base</h4>
    {productError && <p className="muted" role="status">{productError}</p>}
    <div className="stock-line-form-grid">
      <label className="field"><span>Buscar producto</span><input type="search" value={search} placeholder="Código o descripción" onChange={event => setSearch(event.target.value)}/></label>
      <label className="field"><span>Producto</span><select required value={form.product_id} onChange={event => selectProduct(event.target.value)}>
        <option value="">{options.length ? 'Seleccionar SKU' : 'Sin productos disponibles'}</option>
        {options.map(item => <option key={item.id} value={item.id}>{item.code} · {item.description}{!item.active ? ' (Inactivo)' : ''}</option>)}
      </select></label>
      <label className="field"><span>Unidad</span><input name="unit" required maxLength={20} value={form.unit} onChange={setField}/></label>
      <label className="field"><span>Cantidad</span><input name="quantity" required type="number" step="any" value={form.quantity} onChange={setField}/></label>
      <label className="field"><span>Costo unitario</span><input name="unit_cost" required type="number" step="any" value={form.unit_cost} onChange={setField}/></label>
      <label className="field"><span>Moneda</span><select name="currency" value={form.currency} onChange={setField}>
        <option value="PEN">PEN · Soles</option><option value="USD">USD · Dólares</option><option value="EUR">EUR · Euros</option>
      </select></label>
      <label className="field"><span>Ubicación</span><input name="location" value={form.location} maxLength={80} onChange={setField}/></label>
      <label className="field"><span>Lote</span><input name="lot" value={form.lot} maxLength={80} onChange={setField}/></label>
    </div>
    <div className="form-actions">
      <button type="submit" className="primary" disabled={busy || !form.product_id}>Agregar SKU</button>
      <button type="button" className="secondary" disabled={busy} onClick={onCancel}>Cancelar</button>
    </div>
  </form>;
}

export default function StockBaseDetail({ detail, products, busy, readOnly = false, onBack, onConfirm, onMutate, onDeleteBase, onError }) {
  const { base, lines, current_base: currentBase } = detail;
  const [filters, setFilters] = useState({ query: '', location: '', lot: '' });
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const basePath = `/api/stock-imports/${base.id}`;
  const editable = base.is_current && !readOnly;

  function setFilter(name, value) {
    setPage(1);
    setFilters(previous => ({ ...previous, [name]: value }));
  }

  async function addLine(payload) {
    const saved = await onMutate(`${basePath}/lines`, { method: 'POST', body: JSON.stringify(payload) },
      result => `Se agregó ${result.code} a la base.`);
    if (saved) {
      setAdding(false);
      setFilters({ query: '', location: '', lot: '' });
      setPage(1);
    }
  }

  function removeLine(line) {
    const context = [line.location && `ubicación ${line.location}`, line.lot && `lote ${line.lot}`].filter(Boolean).join(', ');
    onConfirm({ title: 'Eliminar línea de stock', message: `Se retirará la línea de ${line.code}${context ? ` (${context})` : ''} de esta base.`,
      label: 'Eliminar línea', danger: true,
      action: () => onMutate(`${basePath}/lines/${line.id}`, { method: 'DELETE' }, `Se eliminó una línea de ${line.code}.`) });
  }

  function removeSku({ id, code }) {
    const count = lines.filter(line => line.code === code).length;
    onConfirm({ title: 'Retirar SKU de la base', message: `Se retirarán ${count} ${count === 1 ? 'línea' : 'líneas'} de ${code}, en todas sus ubicaciones y lotes de esta base.`,
      note: 'La ficha del producto se conserva en el maestro.', label: 'Retirar SKU', danger: true,
      action: () => onMutate(`${basePath}/lines/${id}/sku`, { method: 'DELETE' },
        result => `Se retiraron ${result.deleted} líneas de ${code}.`) });
  }

  function activateBase() {
    onConfirm({ title: 'Activar versión histórica', message: `La versión v${base.version} quedará vigente para ${base.warehouse_label}.`,
      note: currentBase ? `La versión v${currentBase.version} pasará al historial.` : '', label: 'Activar base',
      action: () => onMutate(`${basePath}/activate`, { method: 'POST' }, `La versión v${base.version} está vigente.`) });
  }

  const matches = lines.filter(line => {
    const text = `${line.code} ${line.description}`.toLocaleLowerCase('es-PE');
    return text.includes(filters.query.trim().toLocaleLowerCase('es-PE'))
      && (!filters.location || line.location === filters.location) && (!filters.lot || line.lot === filters.lot);
  });
  const locations = [...new Set(lines.map(line => line.location).filter(Boolean))].sort();
  const lots = [...new Set(lines.map(line => line.lot).filter(Boolean))].sort();
  const pages = Math.max(1, Math.ceil(matches.length / pageSize));
  const currentPage = Math.min(pages, page);
  const offset = (currentPage - 1) * pageSize;
  const valuation = new Map();
  for (const line of lines) valuation.set(line.currency, (valuation.get(line.currency) || 0) + line.total);

  return <section className="stock-load-workspace stock-base-detail" aria-labelledby="stock-base-title">
    <button type="button" className="secondary compact-btn stock-back" disabled={busy} onClick={onBack}><ArrowLeft size={15}/> Volver al listado</button>
    <div className="stock-section-heading">
      <div><StockStatus status={base.status}/><h3 id="stock-base-title" className="stock-filename">{base.import_name}</h3>
        <p>{base.warehouse_label} · v{base.version} · {stockDate(base.imported_at)}</p>
        {base.deleted_at && <p>Eliminada por {base.deleted_by} el {stockDate(base.deleted_at)}</p>}
      </div>
      <div className="stock-detail-actions">
        <button type="button" className="secondary" disabled={lines.length === 0}
          onClick={() => exportStockExcel(lines, `Stock_${base.id}_v${base.version}.xlsx`).catch(err => onError(err.message))}><Download size={16}/> Excel</button>
        {editable && <button type="button" className="primary" disabled={busy || adding} onClick={() => setAdding(true)}><Plus size={16}/> Agregar SKU</button>}
        {!readOnly && base.status === 'historical' && <button type="button" className="primary" disabled={busy || !base.location_active || lines.length === 0} onClick={activateBase}>Activar versión</button>}
      </div>
    </div>

    <div className="valuation-kpis">
      <div className="value-card"><span>SKUs</span><strong>{decimal.format(base.products)}</strong></div>
      <div className="value-card"><span>Líneas</span><strong>{decimal.format(base.lines)}</strong></div>
      {[...valuation].map(([currency, total]) => <div className="value-card" key={currency}><span>Valorización · {currency}</span><strong>{money.format(total)}</strong></div>)}
    </div>

    {editable && adding && <StockLineForm products={products} busy={busy} onCancel={() => setAdding(false)} onSave={addLine}/>}

    <div className="stock-history-filters">
      <label className="field"><span>Buscar SKU</span><input type="search" value={filters.query} placeholder="Código o descripción" onChange={event => setFilter('query', event.target.value)}/></label>
      <label className="field"><span>Ubicación de stock</span><select value={filters.location} onChange={event => setFilter('location', event.target.value)}>
        <option value="">Todas las ubicaciones</option>{locations.map(location => <option key={location}>{location}</option>)}
      </select></label>
      <label className="field"><span>Lote</span><select value={filters.lot} onChange={event => setFilter('lot', event.target.value)}>
        <option value="">Todos los lotes</option>{lots.map(lot => <option key={lot}>{lot}</option>)}
      </select></label>
    </div>

    {matches.length ? <>
      <div className="table-wrap catalog-table stock-lines-table"><table>
        <thead><tr><th scope="col">SKU / Descripción</th><th scope="col">Línea</th><th scope="col">U.M.</th>
          <th scope="col">Cantidad</th><th scope="col">Ubicación</th><th scope="col">Lote</th>
          <th scope="col">Moneda</th><th scope="col">Costo</th><th scope="col">Total</th>{editable && <th scope="col">Acciones</th>}
        </tr></thead>
        <tbody>{matches.slice(offset, offset + pageSize).map(line => <tr key={line.id}>
          <td><b>{line.code}</b><small className="table-sub">{line.description}</small></td><td>{line.family || '—'}</td>
          <td>{line.unit}</td><td>{decimal.format(line.quantity)}</td><td>{line.location || '—'}</td><td>{line.lot || '—'}</td>
          <td>{line.currency}</td><td>{money.format(line.unit_cost)}</td><td>{money.format(line.total)}</td>
          {editable && <td><div className="stock-line-actions">
            <button type="button" className="secondary compact-btn" disabled={busy} onClick={() => removeLine(line)} aria-label={`Eliminar línea de ${line.code}${line.lot ? `, lote ${line.lot}` : ''}`}>Eliminar línea</button>
            <button type="button" className="secondary compact-btn" disabled={busy} onClick={() => removeSku(line)} aria-label={`Retirar SKU ${line.code}`}>Retirar SKU</button>
          </div></td>}
        </tr>)}</tbody>
      </table></div>
      <div className="stock-pagination">
        <span>{decimal.format(offset + 1)}–{decimal.format(Math.min(matches.length, offset + pageSize))} de {decimal.format(matches.length)} líneas</span>
        <div><button type="button" className="secondary compact-btn" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)} aria-label="Página anterior"><ChevronLeft size={16}/></button>
          <button type="button" className="secondary compact-btn" disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)} aria-label="Página siguiente"><ChevronRight size={16}/></button></div>
      </div>
    </> : <div className="stock-empty">{lines.length ? 'Ninguna línea coincide con los filtros.' : 'Esta base no tiene líneas de stock.'}</div>}

    {!readOnly && base.status !== 'deleted' && <div className="stock-delete-section">
      <button type="button" className="stock-danger" disabled={busy} onClick={() => onDeleteBase([base])}><Trash2 size={16}/> Eliminar base completa</button>
    </div>}
  </section>;
}
