import React, { useEffect, useRef, useState } from 'react';
import { Eye, RefreshCw, Search, X } from 'lucide-react';
import { api } from './api';
import StockBaseDetail, { stockDate } from './StockBaseDetail';

const quantity = new Intl.NumberFormat('es-PE');
const money = new Intl.NumberFormat('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const defaultCurrencies = ['PEN', 'USD', 'EUR'];

function StockValues({ stock, currencies }) {
  return <>
    <td className="warehouse-stock-number">{stock ? quantity.format(stock.skus) : '—'}</td>
    {currencies.map(currency => <td className="warehouse-stock-number" key={currency}>
      {stock?.valuation[currency] == null ? '—' : money.format(stock.valuation[currency])}
    </td>)}
  </>;
}

function WarehouseStockCard({ warehouse, childrenLocations, summary, currencies, onView, onEdit, onStatus }) {
  const byLocation = new Map(summary?.locations.map(stock => [stock.subwarehouse_id, stock]));
  const locations = [{ ...warehouse, subwarehouseId: null }, ...childrenLocations.map(sub => ({
    ...sub, subwarehouseId: sub.id
  }))];
  const covered = summary?.locations.length || 0;

  return <section className="warehouse-central-card">
    <div className="warehouse-central-heading">
      <div><span className="warehouse-code">{warehouse.code}</span><h3>{warehouse.name}</h3></div>
      <div className="warehouse-row-actions">
        <button type="button" className="secondary compact-btn" onClick={() => onEdit(null, warehouse)}>Editar principal</button>
        <button type="button" className="secondary compact-btn" onClick={() => onStatus(null, warehouse)}>{warehouse.active ? 'Desactivar principal' : 'Activar principal'}</button>
      </div>
    </div>
    <div className="table-wrap warehouse-stock-table"><table aria-label={`Stock de ${warehouse.name}`}>
      <thead><tr><th scope="col">Ubicación</th><th scope="col">Estado</th><th scope="col">SKUs únicos</th>
        {currencies.map(currency => <th scope="col" key={currency}>{currency}</th>)}
        <th scope="col">Base vigente</th><th scope="col">Acciones</th>
      </tr></thead>
      <tbody>
        <tr className="warehouse-stock-total">
          <th scope="row">Consolidado</th><td>—</td><StockValues stock={covered ? summary : null} currencies={currencies}/>
          <td colSpan={2}>{summary ? `${covered} de ${summary.total_locations} ubicaciones` : '—'}</td>
        </tr>
        {locations.map(location => {
          const stock = byLocation.get(location.subwarehouseId);
          const sub = location.subwarehouseId === null ? null : location;
          const label = sub ? `${sub.code} · ${sub.name}` : `${warehouse.code} · Principal`;
          const active = location.active && warehouse.active;
          return <tr key={location.subwarehouseId ?? 'principal'}>
            <th scope="row">{label}</th>
            <td><span className={`product-status ${active ? 'active' : 'inactive'}`}>{active ? 'Activo' : 'Inactivo'}</span></td>
            <StockValues stock={stock} currencies={currencies}/>
            <td>{stock ? <><b>v{stock.version}</b><small className="table-sub">{stockDate(stock.imported_at)}</small></>
              : summary ? 'Sin base vigente' : '—'}</td>
            <td><div className="warehouse-row-actions">
              <button type="button" className="secondary compact-btn" aria-label={`Ver stock de ${label}`}
                disabled={!stock} onClick={() => onView(warehouse.id, location.subwarehouseId)}><Eye size={14}/> Ver stock</button>
              {sub && <>
                <button type="button" className="secondary compact-btn" disabled={!warehouse.active}
                  onClick={() => onStatus(sub, warehouse)}>{sub.active ? 'Desactivar' : 'Activar'}</button>
                <button type="button" className="secondary compact-btn" onClick={() => onEdit(sub, warehouse)}>Editar</button>
              </>}
            </div></td>
          </tr>;
        })}
      </tbody>
    </table></div>
  </section>;
}

export default function WarehouseStockList({ warehouses, subs, query, setQuery, onClose, onEdit, onStatus }) {
  const dialog = useRef(null);
  const [summary, setSummary] = useState(null);
  const [detail, setDetail] = useState(null);
  const [location, setLocation] = useState(null);
  const [revision, setRevision] = useState(0);
  const [summaryError, setSummaryError] = useState('');
  const [detailError, setDetailError] = useState('');

  useEffect(() => { dialog.current.showModal(); }, []);

  useEffect(() => {
    let active = true;
    api('/api/warehouses/stock-summary').then(data => { if (active) setSummary(data); })
      .catch(error => { if (active) setSummaryError(error.message); });
    return () => { active = false; };
  }, [warehouses, subs, revision]);

  useEffect(() => {
    if (!location) return;
    let active = true;
    const queryString = location.subwarehouseId ? `?subwarehouse_id=${location.subwarehouseId}` : '';
    api(`/api/warehouses/${location.warehouseId}/stock${queryString}`).then(data => { if (active) setDetail(data); })
      .catch(error => { if (active) setDetailError(error.message); });
    return () => { active = false; };
  }, [location]);

  function refresh() {
    setSummaryError('');
    setSummary(null);
    setRevision(value => value + 1);
  }

  function openStock(warehouseId, subwarehouseId) {
    setDetail(null);
    setDetailError('');
    setLocation({ warehouseId, subwarehouseId });
  }

  function closeStock() {
    setDetail(null);
    setDetailError('');
    setLocation(null);
    refresh();
  }

  const summaryByWarehouse = new Map(summary?.map(stock => [stock.warehouse_id, stock]));
  const currencies = [...new Set([...defaultCurrencies, ...(summary || []).flatMap(stock => Object.keys(stock.valuation))])];
  const term = query.trim().toLocaleLowerCase('es-PE');
  const nameMatches = item => `${item.code} ${item.name}`.toLocaleLowerCase('es-PE').includes(term);
  const groups = warehouses.map(warehouse => ({ warehouse, children: subs.filter(sub =>
    sub.warehouse_id === warehouse.id && (nameMatches(warehouse) || nameMatches(sub)))
  })).filter(group => nameMatches(group.warehouse) || group.children.length > 0);

  return <dialog className="warehouse-modal warehouse-stock-modal" ref={dialog} aria-labelledby="warehouse-stock-title"
    onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === event.currentTarget) {
      const rect = event.currentTarget.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose();
    } }}>
    <div className="warehouse-modal-header">
      <h2 id="warehouse-stock-title">{location ? 'Stock de la ubicación' : 'Lista de almacenes'}</h2>
      <button type="button" className="icon-button" aria-label="Cerrar lista de almacenes" onClick={onClose}><X size={19}/></button>
    </div>

    {location ? <>
      {detailError && <div className="stock-feedback stock-feedback-error" role="alert">{detailError}</div>}
      {detail ? <StockBaseDetail readOnly detail={detail} onBack={closeStock} onError={setDetailError}/> :
        <div className="warehouse-stock-loading"><button type="button" className="secondary" onClick={closeStock}>Volver al listado</button>
          {!detailError && <p role="status">Consultando stock vigente…</p>}
        </div>}
    </> : <>
      <div className="warehouse-stock-toolbar">
        <label className="warehouse-searchbar"><Search size={16}/><input autoFocus aria-label="Buscar almacén o subalmacén"
          value={query} onChange={event => setQuery(event.target.value)} placeholder="Buscar código o nombre"/></label>
        <button type="button" className="secondary" disabled={!summary && !summaryError} onClick={refresh}><RefreshCw size={15}/> Actualizar stock</button>
      </div>
      {summaryError && <div className="stock-feedback stock-feedback-error" role="alert">No se pudo consultar el stock. {summaryError}</div>}
      {!summary && !summaryError && <p className="muted" role="status">Consultando stock vigente…</p>}
      {groups.length ? groups.map(({ warehouse, children }) => <WarehouseStockCard key={warehouse.id}
        warehouse={warehouse} childrenLocations={children} summary={summaryByWarehouse.get(warehouse.id)} currencies={currencies}
        onView={openStock} onEdit={onEdit} onStatus={onStatus}/>) : <div className="stock-empty">Sin almacenes para esta búsqueda.</div>}
    </>}
  </dialog>;
}
