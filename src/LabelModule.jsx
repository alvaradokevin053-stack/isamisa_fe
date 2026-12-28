import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight, Check, ChevronLeft, ChevronRight, ClipboardList, ListPlus, MapPin, Minus, Plus, Printer, QrCode, RefreshCw, Ruler, Save, Search,
  Trash2, Truck, X
} from 'lucide-react';
import { codeFromLabelText, getDispatchQrPayload, getQrPayload, labelCode } from './inventoryLabels';
import {
  LABEL_STORAGE as STORAGE, LabelArtwork, LabelPrintSheet, mm, printWhenReady, qrImage, readStorage, useCalibration, useFontsSettled, useLabelFonts, writeStorage
} from './labelPrint';
import { PrintChecklist, PrinterCalibration } from './LabelPrecision';
import {
  LABEL_PRESETS, MAX_LABEL_MM, MIN_LABEL_MM, computeLabelLayout, isValidLabelSize, loadMonochromeLogo,
  orientationOf
} from './labelLayout';
import { api } from './api';
import './labels.css';

const MM_TO_PX = 96 / 25.4;
const PAGE_SIZE = 30;
function normalizeText(value) {
  return String(value ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

const sizeKey = (width, height) => `${width}x${height}`;
const formatMm = value => Number(value).toLocaleString('es-PE', { maximumFractionDigits: 1 });

// ---------- Medida ----------
function SizeThumb({ width, height }) {
  const scale = 22 / Math.max(width, height);
  return <span className="label-size-thumb" aria-hidden="true"><i style={{ width: width * scale, height: height * scale }}/></span>;
}

function SizePicker({ draft, setDraft, size, savedSizes, setSavedSizes, frame, setFrame }) {
  const width = Number(draft.width);
  const height = Number(draft.height);
  const valid = isValidLabelSize(width, height);
  const currentKey = valid ? sizeKey(width, height) : '';
  const knownKeys = new Set([...LABEL_PRESETS.flatMap(group => group.sizes), ...savedSizes].map(item => sizeKey(item.width, item.height)));

  const choose = item => setDraft({ width: String(item.width), height: String(item.height) });
  const save = () => {
    if (!valid || knownKeys.has(currentKey)) return;
    setSavedSizes(current => [...current, { width, height }].slice(-8));
  };

  return <section className="label-step label-size-step" aria-labelledby="label-size-title">
    <header className="label-step-heading">
      <span className="label-step-number">2</span>
      <div><h3 id="label-size-title">Medida de la etiqueta</h3></div>
    </header>
    <div className="label-size-groups">
      {LABEL_PRESETS.map(group => <div className="label-size-group" key={group.group}>
        <span className="label-size-group-title">{group.group}</span>
        <div className="label-size-options">
          {group.sizes.map(item => <button type="button" key={item.name} aria-pressed={currentKey === sizeKey(item.width, item.height)}
            className={currentKey === sizeKey(item.width, item.height) ? 'active' : ''} onClick={() => choose(item)}>
            <SizeThumb {...item}/><span><b>{item.width} × {item.height}</b><small>{item.name}</small></span>
          </button>)}
        </div>
      </div>)}
      {savedSizes.length > 0 && <div className="label-size-group">
        <span className="label-size-group-title">Mis medidas</span>
        <div className="label-size-options">
          {savedSizes.map(item => {
            const key = sizeKey(item.width, item.height);
            return <span className={`label-saved-size ${currentKey === key ? 'active' : ''}`} key={key}>
              <button type="button" aria-pressed={currentKey === key} onClick={() => choose(item)}>
                <SizeThumb {...item}/><span><b>{formatMm(item.width)} × {formatMm(item.height)}</b><small>Guardada</small></span>
              </button>
              <button type="button" className="label-saved-remove" aria-label={`Eliminar medida ${formatMm(item.width)} × ${formatMm(item.height)} mm`}
                onClick={() => setSavedSizes(current => current.filter(saved => sizeKey(saved.width, saved.height) !== key))}><X size={13}/></button>
            </span>;
          })}
        </div>
      </div>}
    </div>

    <div className="label-custom-size">
      <span className="label-size-group-title"><Ruler size={14}/> Dimensiones</span>
      <div className="label-dimension-fields">
        <label className="label-dimension"><span>Ancho</span>
          <input type="number" inputMode="decimal" min={MIN_LABEL_MM} max={MAX_LABEL_MM} step="0.5" value={draft.width}
            aria-invalid={!valid && draft.width !== '' ? 'true' : undefined} onChange={event => setDraft(current => ({ ...current, width: event.target.value }))}/>
          <em>mm</em>
        </label>
        <button type="button" className="label-rotate" onClick={() => setDraft(current => ({ width: current.height, height: current.width }))}
          aria-label="Intercambiar ancho y alto" title="Intercambiar ancho y alto"><ArrowLeftRight size={16}/></button>
        <label className="label-dimension"><span>Alto</span>
          <input type="number" inputMode="decimal" min={MIN_LABEL_MM} max={MAX_LABEL_MM} step="0.5" value={draft.height}
            onChange={event => setDraft(current => ({ ...current, height: event.target.value }))}/>
          <em>mm</em>
        </label>
        <button type="button" className="secondary label-save-size" disabled={!valid || knownKeys.has(currentKey)} onClick={save}>
          {valid && knownKeys.has(currentKey) ? <><Check size={15}/> Guardada</> : <><Save size={15}/> Guardar medida</>}
        </button>
      </div>
      {valid
        ? <p className="label-size-summary">{formatMm(size.width)} × {formatMm(size.height)} mm · {orientationOf(size.width, size.height)}</p>
        : <p className="label-size-error" role="alert">Ingresa un ancho y un alto entre {MIN_LABEL_MM} y {MAX_LABEL_MM} mm.</p>}
      <label className="label-frame-toggle"><input type="checkbox" checked={frame} onChange={event => setFrame(event.target.checked)}/> Borde exterior redondeado</label>
    </div>
  </section>;
}

// ---------- Buscador ----------
function highlightRanges(text, tokens) {
  if (!tokens.length) return [];
  let normalized = '';
  const origin = [];
  let offset = 0;
  for (const char of Array.from(String(text))) {
    // Cada carácter normalizado recuerda su posición en el texto original (las tildes no cuentan).
    for (const piece of char.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()) {
      normalized += piece;
      origin.push([offset, offset + char.length]);
    }
    offset += char.length;
  }
  const marks = [];
  for (const token of tokens) {
    let from = normalized.indexOf(token);
    while (from !== -1 && token) {
      marks.push([origin[from][0], origin[from + token.length - 1][1]]);
      from = normalized.indexOf(token, from + token.length);
    }
  }
  return marks.sort((a, b) => a[0] - b[0]).reduce((merged, range) => {
    const last = merged.at(-1);
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]); else merged.push([...range]);
    return merged;
  }, []);
}

function Highlight({ text, tokens }) {
  const value = String(text ?? '');
  const ranges = highlightRanges(value, tokens);
  if (!ranges.length) return value;
  const parts = [];
  let cursor = 0;
  ranges.forEach(([start, end]) => {
    if (start > cursor) parts.push(value.slice(cursor, start));
    parts.push(<mark key={start}>{value.slice(start, end)}</mark>);
    cursor = end;
  });
  if (cursor < value.length) parts.push(value.slice(cursor));
  return parts;
}

function searchProducts(items, query, family) {
  const term = normalizeText(codeFromLabelText(query));
  const tokens = term.split(/\s+/).filter(Boolean);
  const pool = family ? items.filter(item => item.family === family) : items;
  if (!tokens.length) return { tokens, results: pool };
  const scored = [];
  pool.forEach((item, index) => {
    const { code, description, haystack, words } = item.search;
    if (!tokens.every(token => haystack.includes(token))) return;
    const score = code === term ? 0
      : code.startsWith(term) ? 1
        : description.startsWith(term) ? 2
          : tokens.every(token => words.some(word => word.startsWith(token))) ? 3 : 4;
    scored.push({ item, score, index });
  });
  scored.sort((left, right) => left.score - right.score || left.index - right.index);
  return { tokens, results: scored.map(entry => entry.item) };
}

function ProductSearch({ products, families, ready, loading, emptyMessage, placeholder, queuedByCode, onAdd, onAddMany }) {
  const [query, setQuery] = useState('');
  const [family, setFamily] = useState('');
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [active, setActive] = useState(0);
  const [notice, setNotice] = useState('');
  const deferredQuery = useDeferredValue(query);
  const listRef = useRef(null);
  // Un QR "código - descripción" escaneado se busca por su código.
  const codeSet = useMemo(() => new Set(products.map(product => product.search.code)), [products]);
  const resolveQuery = text => {
    const raw = codeFromLabelText(text);
    return (raw.includes(' - ') && labelCode(raw, candidate => codeSet.has(normalizeText(candidate)))) || raw;
  };
  const { tokens, results } = useMemo(() => searchProducts(products, resolveQuery(deferredQuery), family),
    // resolveQuery depende solo de codeSet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [products, codeSet, deferredQuery, family]);
  const shown = results.slice(0, visible);
  const filtered = Boolean(deferredQuery.trim() || family);

  useEffect(() => { setVisible(PAGE_SIZE); setActive(0); }, [deferredQuery, family, products]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  function add(product, { clear = false } = {}) {
    const copies = onAdd(product);
    setNotice(`${product.code} agregado · ${copies} ${copies === 1 ? 'copia' : 'copias'} en cola`);
    if (clear) setQuery('');
  }

  function keyDown(event) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!shown.length) return;
      setActive(current => (current + (event.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      // Un lector de códigos escribe el SKU (o el QR de otra etiqueta) y pulsa Enter: se agrega y se limpia.
      const code = normalizeText(resolveQuery(query));
      const exact = products.find(item => item.search.code === code);
      if (exact) add(exact, { clear: true });
      else if (shown[active]) add(shown[active]);
    } else if (event.key === 'Escape' && query) {
      event.preventDefault();
      setQuery('');
    }
  }

  function addAll() {
    const items = results.slice(0, 500);
    if (items.length > 50 && !window.confirm(`¿Agregar ${items.length} productos a la cola de impresión?`)) return;
    onAddMany(items);
    setNotice(`${items.length} productos agregados a la cola${results.length > 500 ? ' (máximo 500 por vez)' : ''}`);
  }

  const activeId = shown[active] ? `label-result-${active}` : undefined;
  return <section className="label-step label-product-picker" aria-labelledby="label-products-title">
    <header className="label-step-heading">
      <span className="label-step-number">3</span>
      <div><h3 id="label-products-title">Productos</h3></div>
    </header>
    <div className="label-search-bar">
      <div className="label-search">
        <Search size={17}/>
        <input value={query} disabled={!ready} onChange={event => setQuery(event.target.value)} onKeyDown={keyDown}
          placeholder={ready ? 'Ej.: SV0902, planos indep, cable 2.5' : placeholder}
          aria-label="Buscar productos" role="combobox" aria-expanded={ready && shown.length > 0}
          aria-controls="label-results" aria-activedescendant={activeId} autoComplete="off" spellCheck="false"/>
        {loading && <RefreshCw className="label-spin" size={16}/>}
        {query && <button type="button" className="label-search-clear" onClick={() => setQuery('')} aria-label="Limpiar búsqueda"><X size={15}/></button>}
      </div>
      <select value={family} disabled={!ready || !families.length} onChange={event => setFamily(event.target.value)} aria-label="Filtrar por familia">
        <option value="">Todas las familias</option>
        {families.map(item => <option key={item} value={item}>{item}</option>)}
      </select>
    </div>

    {!ready
      ? <div className="label-empty">{emptyMessage}</div>
      : <>
        <div className="label-results-toolbar">
          <span>{loading ? 'Cargando productos…' : `${results.length.toLocaleString('es-PE')} ${results.length === 1 ? 'producto' : 'productos'}${filtered ? (results.length === 1 ? ' encontrado' : ' encontrados') : ' en stock'}`}</span>
          {filtered && results.length > 1 && <button type="button" className="secondary compact-btn" onClick={addAll}><ListPlus size={15}/> Agregar todos</button>}
        </div>
        <p className="label-search-notice" role="status" aria-live="polite">{notice}</p>
        <ul className="label-search-results" id="label-results" role="listbox" aria-label="Resultados" ref={listRef}>
          {shown.map((product, index) => {
            const queued = queuedByCode.get(product.code) || 0;
            return <li key={product.code} id={`label-result-${index}`} data-index={index} role="option" aria-selected={index === active}
              className={`label-search-result ${index === active ? 'active' : ''}`} onMouseEnter={() => setActive(index)} onClick={() => add(product)}>
              <div className="label-result-text">
                <b><Highlight text={product.description || product.code} tokens={tokens}/></b>
                <span><code><Highlight text={product.code} tokens={tokens}/></code> · {product.unit || 'Sin U.M.'}{product.family ? <> · <Highlight text={product.family} tokens={tokens}/></> : null}</span>
              </div>
              <div className="label-result-side">
                <small>Stock {Number(product.quantity || 0).toLocaleString('es-PE', { maximumFractionDigits: 2 })}</small>
                {queued > 0 && <em>×{queued} en cola</em>}
              </div>
              <span className="label-add-button" aria-hidden="true"><Plus size={16}/></span>
            </li>;
          })}
        </ul>
        {!loading && !results.length && <div className="label-empty">No se encontraron productos.</div>}
        {results.length > shown.length && <button type="button" className="secondary label-more" onClick={() => setVisible(current => current + PAGE_SIZE)}>
          Mostrar {Math.min(PAGE_SIZE, results.length - shown.length)} más · quedan {(results.length - shown.length).toLocaleString('es-PE')}
        </button>}
      </>}
  </section>;
}

// Texto de búsqueda ya normalizado de un producto.
function withSearch(product) {
  const fields = [product.code, product.description, product.family, product.unit, product.brand, product.model, product.category, product.alternate_code]
    .map(normalizeText).filter(Boolean);
  const haystack = fields.join(' ');
  return { ...product, search: { code: normalizeText(product.code), description: normalizeText(product.description), haystack, words: haystack.split(/\s+/) } };
}

// ---------- Tipo de etiqueta ----------
// STOCK DE ALMACÉN: etiqueta de inventario con la ubicación del almacén. STOCK DE TRÁNSITO: mismos campos (almacén, subalmacén y
// productos con stock vigente) más el N° de RQ, que va impreso en el recuadro de ubicación: el producto es de salida inmediata.
// El tipo no se recuerda: cada vez que se abre el panel empieza en SELECCIONAR.
const LABEL_TYPES = [
  { id: 'stock', name: 'STOCK DE ALMACÉN', hint: 'Producto en stock · imprime su ubicación', Icon: MapPin },
  { id: 'rq', name: 'STOCK DE TRÁNSITO', hint: 'Salida inmediata · imprime el N° de RQ', Icon: ClipboardList },
  { id: 'dispatch', name: 'DESPACHOS', hint: 'Una etiqueta por bulto · destino, origen y N° de RQ', Icon: Truck }
];
const MAX_PACKAGES = 999;
const todayText = () => new Date().toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' });

// DESPACHOS: la etiqueta de producto con otros títulos. BULTO n/N en el recuadro de SKU, el nombre del almacén de
// DESTINO como descripción, ORIGEN (código) en el de U.M., el N° de RQ con título chico y letra menor que ORIGEN en el
// de ubicación, y la fecha de emisión debajo del QR. Cada bulto lleva su propio QR.
const DISPATCH_RQ_SCALE = 0.7;
const DISPATCH_RQ_LABEL = 'N° RQ';
function dispatchLayout(item, settings) {
  const { dispatch, quantity } = item;
  // Todos los bultos se miden con el número más ancho posible: así el «1/3» y el «3/3» salen del mismo tamaño.
  const widest = String(quantity).replace(/\d/g, '8');
  return computeLabelLayout({
    ...settings, code: `${widest}/${widest}`, description: dispatch.destination.name,
    unit: dispatch.origin.code, location: dispatch.rq, locationKind: 'rq', locationLabel: DISPATCH_RQ_LABEL, locationScale: DISPATCH_RQ_SCALE,
    unitLabel: 'ORIGEN', heading: 'DESTINO', qrNote: true
  });
}
function dispatchArt(item, bulto) {
  const { dispatch, quantity } = item;
  return {
    code: `${bulto}/${quantity}`, unit: dispatch.origin.code, location: dispatch.rq, locationKind: 'rq', locationLabel: DISPATCH_RQ_LABEL,
    // Fecha de emisión: la del día en que se imprime la etiqueta.
    skuLabel: 'BULTO', unitLabel: 'ORIGEN', heading: 'DESTINO', qrNote: todayText(), qrAlt: `QR del bulto ${bulto} de ${quantity}`
  };
}
// Textos del QR de cada etiqueta de la cola: uno por producto, o uno por bulto en un despacho.
const itemPayloads = item => item.kind === 'dispatch'
  ? Array.from({ length: item.quantity }, (_, index) => getDispatchQrPayload(item.dispatch, index + 1, item.quantity))
  : [getQrPayload(item.product, item.location)];
const RQ_MAX_LENGTH = 30;
const rqText = value => String(value ?? '').toLocaleUpperCase('es-PE').slice(0, RQ_MAX_LENGTH);

function LabelTypeSelect({ value, onChange }) {
  const current = LABEL_TYPES.find(type => type.id === value);
  return <div className={`label-type-row ${current ? '' : 'is-empty'}`}>
    <label className="field label-type-field">
      <span>Tipo de etiqueta</span>
      <select value={current?.id || ''} onChange={event => onChange(event.target.value)} aria-invalid={!current ? 'true' : undefined}>
        <option value="" disabled>SELECCIONAR</option>
        {LABEL_TYPES.map(type => <option key={type.id} value={type.id}>{type.name}</option>)}
      </select>
    </label>
    <p className="label-type-hint">{current ? <><current.Icon size={14}/>{current.hint}</> : 'Elige qué vas a etiquetar para continuar.'}</p>
  </div>;
}

// ---------- Módulo ----------
export default function LabelModule({ warehouses, products, setError }) {
  const fontVersion = useLabelFonts();
  const [labelType, setLabelType] = useState('');
  const hasType = Boolean(labelType);
  const [rqNumber, setRqNumber] = useState('');
  const [destinationId, setDestinationId] = useState('');
  const [packageCount, setPackageCount] = useState('1');
  const [previewBulto, setPreviewBulto] = useState(1);
  const [dispatchNotice, setDispatchNotice] = useState('');
  const isRq = labelType === 'rq';
  const isDispatch = labelType === 'dispatch';
  const rqCode = rqNumber.trim();
  const rqSequence = useRef(0);
  const [subwarehouses, setSubwarehouses] = useState([]);
  const [warehouseId, setWarehouseId] = useState('');
  const [subwarehouseId, setSubwarehouseId] = useState('');
  const [inventory, setInventory] = useState(null);
  const [inventoryLoading, setInventoryLoading] = useState(false);
  const [inventoryError, setInventoryError] = useState('');
  const [draft, setDraft] = useState(() => {
    const saved = readStorage(STORAGE.size, null);
    return isValidLabelSize(saved?.width, saved?.height) ? { width: String(saved.width), height: String(saved.height) } : { width: '100', height: '50' };
  });
  const [savedSizes, setSavedSizes] = useState(() => readStorage(STORAGE.saved, []).filter(item => isValidLabelSize(item?.width, item?.height)));
  const [frame, setFrame] = useState(() => readStorage(STORAGE.frame, true) !== false);
  const [queue, setQueue] = useState([]);
  const [previewKey, setPreviewKey] = useState('');
  const [qrCodes, setQrCodes] = useState({});
  const [logo, setLogo] = useState('');
  const [generatorError, setGeneratorError] = useState('');

  const parsedWidth = Number(draft.width);
  const parsedHeight = Number(draft.height);
  const sizeValid = isValidLabelSize(parsedWidth, parsedHeight);
  const lastValidSize = useRef({ width: 100, height: 50 });
  if (sizeValid) lastValidSize.current = { width: parsedWidth, height: parsedHeight };
  const size = lastValidSize.current;

  useEffect(() => { if (sizeValid) writeStorage(STORAGE.size, { width: parsedWidth, height: parsedHeight }); }, [sizeValid, parsedWidth, parsedHeight]);
  useEffect(() => { writeStorage(STORAGE.saved, savedSizes); }, [savedSizes]);
  useEffect(() => { writeStorage(STORAGE.frame, frame); }, [frame]);
  useEffect(() => { let active = true; loadMonochromeLogo().then(src => { if (active) setLogo(src); }); return () => { active = false; }; }, []);

  useEffect(() => {
    let active = true;
    api('/api/subwarehouses')
      .then(data => { if (active) setSubwarehouses(data); })
      .catch(error => { if (active) setError(`No se pudieron cargar los subalmacenes: ${error.message}`); });
    return () => { active = false; };
  }, [setError]);

  const activeWarehouses = warehouses.filter(warehouse => warehouse.active !== 0);
  const activeSubwarehouses = subwarehouses.filter(subwarehouse =>
    String(subwarehouse.warehouse_id) === String(warehouseId) && subwarehouse.active !== 0
  );
  const selectedWarehouse = activeWarehouses.find(warehouse => String(warehouse.id) === String(warehouseId));
  const selectedSubwarehouse = activeSubwarehouses.find(subwarehouse => String(subwarehouse.id) === String(subwarehouseId));
  const stockLocation = selectedWarehouse ? {
    code: selectedSubwarehouse?.code || selectedWarehouse.code,
    label: `${selectedWarehouse.code} · ${selectedWarehouse.name}${selectedSubwarehouse ? ` / ${selectedSubwarehouse.code} · ${selectedSubwarehouse.name}` : ''}`
  } : null;
  // En una etiqueta de requerimiento el recuadro de ubicación lleva el N° de RQ; `place` guarda la ubicación de origen.
  const location = isRq
    ? (stockLocation && rqCode ? { kind: 'rq', code: rqCode, label: `RQ ${rqCode}`, place: stockLocation.code } : null)
    : stockLocation;

  // Despacho: origen (el almacén elegido), destino, N° de RQ y cantidad de bultos.
  const destination = activeWarehouses.find(warehouse => String(warehouse.id) === String(destinationId));
  const packages = Number(packageCount);
  const packagesValid = Number.isInteger(packages) && packages >= 1 && packages <= MAX_PACKAGES;
  const dispatchProblem = !selectedWarehouse ? 'Elige el almacén de origen.'
    : !destination ? 'Elige el almacén de destino.'
      : !rqCode ? 'Ingresa el N° de RQ.'
        : !packagesValid ? `Indica de 1 a ${MAX_PACKAGES} bultos.` : '';

  useEffect(() => {
    if (!warehouseId) {
      setInventory(null);
      setInventoryError('');
      setInventoryLoading(false);
      return undefined;
    }
    let active = true;
    const params = new URLSearchParams({ warehouse_id: warehouseId });
    if (subwarehouseId) params.set('subwarehouse_id', subwarehouseId);
    setInventory(null);
    setInventoryError('');
    setInventoryLoading(true);
    api(`/api/stock-imports/current?${params.toString()}`)
      .then(data => {
        if (!active) return;
        setInventory(data.exists ? data : null);
        if (!data.exists) setInventoryError('Sin stock vigente para esta ubicación.');
      })
      .catch(error => { if (active) setInventoryError(`No se pudo cargar el inventario: ${error.message}`); })
      .finally(() => { if (active) setInventoryLoading(false); });
    return () => { active = false; };
  }, [warehouseId, subwarehouseId]);

  const catalogByCode = useMemo(() => new Map(products.map(product => [normalizeText(product.code), product])), [products]);

  // Un producto por SKU (suma el stock de sus lotes), con su texto de búsqueda ya normalizado.
  const inventoryProducts = useMemo(() => {
    const unique = new Map();
    for (const line of inventory?.lines || []) {
      const code = String(line.code || '').trim();
      if (!code) continue;
      const key = normalizeText(code);
      const existing = unique.get(key);
      if (existing) { existing.quantity += Number(line.quantity) || 0; continue; }
      const catalog = catalogByCode.get(key);
      unique.set(key, {
        ...catalog, ...line, code,
        description: line.description || catalog?.description || '',
        unit: line.unit || catalog?.unit || '',
        family: line.family || catalog?.family || '',
        quantity: Number(line.quantity) || 0
      });
    }
    return Array.from(unique.values()).map(withSearch);
  }, [inventory, catalogByCode]);

  const families = useMemo(() => [...new Set(inventoryProducts.map(product => product.family).filter(Boolean))]
    .sort((left, right) => left.localeCompare(right, 'es')), [inventoryProducts]);

  const queuedByCode = useMemo(() => {
    const counts = new Map();
    for (const item of queue) {
      if (item.kind !== 'dispatch' && item.location.code === location?.code && (item.location.kind === 'rq') === isRq) {
        counts.set(item.product.code, (counts.get(item.product.code) || 0) + item.quantity);
      }
    }
    return counts;
  }, [queue, location?.code, isRq]);

  // Diseño de cada producto de la cola (una vez por producto, no por copia).
  const layouts = useMemo(() => {
    const result = new Map();
    for (const item of queue) {
      result.set(item.key, item.kind === 'dispatch' ? dispatchLayout(item, { width: size.width, height: size.height, frame }) : computeLabelLayout({
        width: size.width, height: size.height, frame,
        code: item.product.code, description: item.product.description, unit: item.product.unit, location: item.location.code,
        locationKind: item.location.kind
      }));
    }
    return result;
    // fontVersion vuelve a medir cuando carga la fuente.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queue, size.width, size.height, frame, fontVersion]);

  const qrPayloadKey = useMemo(() => [...new Set(queue.flatMap(itemPayloads))].join('\n'), [queue]);
  useEffect(() => {
    let active = true;
    const payloads = qrPayloadKey ? qrPayloadKey.split('\n') : [];
    setGeneratorError('');
    Promise.all(payloads.map(async payload => {
      if (qrCodes[payload]) return [payload, qrCodes[payload]];
      return [payload, await qrImage(payload)];
    }))
      .then(entries => { if (active) setQrCodes(Object.fromEntries(entries)); })
      .catch(error => { if (active) setGeneratorError(`No se pudo generar el QR: ${error.message}`); });
    return () => { active = false; };
    // qrCodes se reutiliza como caché; solo se regenera cuando cambian los contenidos.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qrPayloadKey]);

  const previewItem = queue.find(item => item.key === previewKey) || queue[0] || null;
  const previewLayout = previewItem ? layouts.get(previewItem.key) : null;
  const previewScale = Math.min(3.2, 460 / (size.width * MM_TO_PX), 340 / (size.height * MM_TO_PX));
  const queuedCount = queue.reduce((total, item) => total + item.quantity, 0);
  const dispatchCount = queue.filter(item => item.kind === 'dispatch').length;
  const productCount = queue.length - dispatchCount;
  const qrReady = queue.every(item => itemPayloads(item).every(payload => qrCodes[payload]));
  // Bulto que se ve en la vista previa de un despacho (1 a N).
  const previewIsDispatch = previewItem?.kind === 'dispatch';
  const shownBulto = previewIsDispatch ? Math.min(Math.max(1, previewBulto), previewItem.quantity) : 1;
  const previewArt = !previewItem ? null : previewIsDispatch ? dispatchArt(previewItem, shownBulto) : {
    code: previewItem.product.code, unit: previewItem.product.unit, location: previewItem.location.code, locationKind: previewItem.location.kind
  };
  const previewQr = !previewItem ? '' : qrCodes[previewIsDispatch
    ? getDispatchQrPayload(previewItem.dispatch, shownBulto, previewItem.quantity) : getQrPayload(previewItem.product, previewItem.location)];
  const fontsReady = useFontsSettled();
  // La hoja de impresión se monta solo al imprimir: así no se mezcla con otra hoja (por ejemplo, la de prueba).
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    if (!printing) return;
    printWhenReady().finally(() => setPrinting(false));
  }, [printing]);
  const calibration = useCalibration();
  const rqMissing = queue.some(item => item.location?.kind === 'rq' && !item.location.code.trim());
  const canPrint = queue.length > 0 && qrReady && sizeValid && fontsReady && !generatorError && !rqMissing;

  // Stock: una entrada por almacén/subalmacén y SKU. Requerimientos: una por N° de RQ y SKU; su clave no depende del
  // RQ porque este se puede corregir en la cola.
  const stockKey = product => `${warehouseId}:${subwarehouseId || 'main'}:${normalizeText(product.code)}`;
  const sameLabel = (item, product) => item.kind === 'dispatch' ? false : isRq
    ? item.location.kind === 'rq' && item.location.code.trim() === rqCode && normalizeText(item.product.code) === normalizeText(product.code)
    : item.key === stockKey(product);
  const newKey = product => {
    if (!isRq) return stockKey(product);
    rqSequence.current += 1;
    return `rq:${rqSequence.current}`;
  };

  function addProduct(product) {
    if (!location) return 0;
    const existing = queue.find(item => sameLabel(item, product));
    if (existing) {
      setQueue(current => current.map(item => item.key === existing.key ? { ...item, quantity: item.quantity + 1 } : item));
      setPreviewKey(existing.key);
      return existing.quantity + 1;
    }
    const key = newKey(product);
    setQueue(current => [...current, { key, product, location, quantity: 1 }]);
    setPreviewKey(key);
    return 1;
  }

  function addMany(items) {
    if (!location) return;
    setQueue(current => {
      const next = [...current];
      for (const product of items) {
        if (!next.some(item => sameLabel(item, product))) next.push({ key: newKey(product), product, location, quantity: 1 });
      }
      return next;
    });
  }

  // Un despacho por RQ, origen y destino: si ya está en la cola, se actualiza su cantidad de bultos.
  function addDispatch() {
    if (dispatchProblem) return;
    const dispatch = {
      rq: rqCode, origin: { code: selectedWarehouse.code, name: selectedWarehouse.name },
      destination: { code: destination.code, name: destination.name }
    };
    const existing = queue.find(item => item.kind === 'dispatch' && item.dispatch.rq === dispatch.rq
      && item.dispatch.origin.code === dispatch.origin.code && item.dispatch.destination.code === dispatch.destination.code);
    if (existing) {
      setQueue(current => current.map(item => item.key === existing.key ? { ...item, quantity: packages, dispatch } : item));
      setPreviewKey(existing.key);
      setDispatchNotice(`Despacho ${dispatch.rq} actualizado: ${packages} ${packages === 1 ? 'bulto' : 'bultos'}.`);
    } else {
      rqSequence.current += 1;
      const key = `dispatch:${rqSequence.current}`;
      setQueue(current => [...current, { key, kind: 'dispatch', dispatch, quantity: packages }]);
      setPreviewKey(key);
      setDispatchNotice(`Despacho ${dispatch.rq} agregado: ${packages} ${packages === 1 ? 'etiqueta' : 'etiquetas'} en cola.`);
    }
    setPreviewBulto(1);
  }

  function setItemRq(key, value) {
    setQueue(current => current.map(item => item.key === key ? { ...item, location: { ...item.location, code: rqText(value), label: `RQ ${rqText(value).trim()}` } } : item));
  }

  function setQuantity(key, value) {
    const quantity = Math.min(999, Math.max(1, Number.parseInt(value, 10) || 1));
    setQueue(current => current.map(item => item.key === key ? { ...item, quantity } : item));
  }

  function removeProduct(key) {
    setQueue(current => current.filter(item => item.key !== key));
    if (previewKey === key) setPreviewKey('');
  }

  function clearQueue() {
    if (queue.length > 1 && !window.confirm('¿Quitar todo de la cola de impresión?')) return;
    setQueue([]);
    setPreviewKey('');
  }

  const printLabels = queue.map(item => item.kind === 'dispatch'
    ? { key: item.key, pages: Array.from({ length: item.quantity }, (_, index) => ({
      layout: layouts.get(item.key), art: dispatchArt(item, index + 1), qr: qrCodes[getDispatchQrPayload(item.dispatch, index + 1, item.quantity)]
    })) }
    : { ...item, layout: layouts.get(item.key), qr: qrCodes[getQrPayload(item.product, item.location)] });

  return <section className="panel label-module">
    <div className="label-module-heading">
      <div><h2>Generador de etiquetas</h2></div>
      <QrCode size={22}/>
    </div>

    <section className="label-step label-location-step" aria-labelledby="label-location-title">
      <header className="label-step-heading">
        <span className="label-step-number">1</span>
        <div><h3 id="label-location-title">{!hasType ? 'Tipo de etiqueta' : isDispatch ? 'Tipo de etiqueta y datos del despacho'
          : isRq ? 'Tipo de etiqueta, ubicación y N° de RQ' : 'Tipo de etiqueta y ubicación'}</h3></div>
      </header>
      <LabelTypeSelect value={labelType} onChange={setLabelType}/>
      {!hasType ? null : isDispatch ? <div className="label-location-selectors label-dispatch-fields">
        <label className="field">
          <span>Almacén de origen</span>
          <select value={warehouseId} onChange={event => { setWarehouseId(event.target.value); setSubwarehouseId(''); }}>
            <option value="">Selecciona el origen</option>
            {activeWarehouses.map(warehouse => <option key={warehouse.id} value={warehouse.id}>{warehouse.code} · {warehouse.name}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Almacén de destino</span>
          <select value={destinationId} onChange={event => setDestinationId(event.target.value)}>
            <option value="">Selecciona el destino</option>
            {activeWarehouses.map(warehouse => <option key={warehouse.id} value={warehouse.id}>{warehouse.code} · {warehouse.name}</option>)}
          </select>
        </label>
        <label className="field">
          <span>N° de RQ</span>
          <input value={rqNumber} onChange={event => setRqNumber(rqText(event.target.value))} maxLength={RQ_MAX_LENGTH}
            placeholder="Ej.: RQ-000123" autoComplete="off" spellCheck="false"/>
        </label>
        <label className="field">
          <span>Bultos</span>
          <input type="number" inputMode="numeric" min="1" max={MAX_PACKAGES} step="1" value={packageCount}
            aria-invalid={!packagesValid ? 'true' : undefined} onChange={event => setPackageCount(event.target.value)}/>
        </label>
      </div>
      : <div className={`label-location-selectors ${isRq ? 'label-rq-fields' : ''}`}>
        <label className="field">
          <span>Almacén</span>
          <select value={warehouseId} onChange={event => { setWarehouseId(event.target.value); setSubwarehouseId(''); }}>
            <option value="">Selecciona un almacén</option>
            {activeWarehouses.map(warehouse => <option key={warehouse.id} value={warehouse.id}>{warehouse.code} · {warehouse.name}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Subalmacén</span>
          <select value={subwarehouseId} onChange={event => setSubwarehouseId(event.target.value)} disabled={!warehouseId || !activeSubwarehouses.length}>
            <option value="">{warehouseId && !activeSubwarehouses.length ? 'Sin subalmacenes' : 'Almacén principal'}</option>
            {activeSubwarehouses.map(subwarehouse => <option key={subwarehouse.id} value={subwarehouse.id}>{subwarehouse.code} · {subwarehouse.name}</option>)}
          </select>
        </label>
        {isRq && <label className="field">
          <span>N° de RQ</span>
          <input value={rqNumber} onChange={event => setRqNumber(rqText(event.target.value))} maxLength={RQ_MAX_LENGTH}
            placeholder="Ej.: RQ-000123" autoComplete="off" spellCheck="false"/>
        </label>}
        {inventory
          ? <div className={`label-inventory-status ${isRq && !rqCode ? 'is-warning' : ''}`}>
            <b>{!isRq ? <><MapPin size={14}/> Ubicación en etiqueta: {location?.code}</>
              : rqCode ? <><ClipboardList size={14}/> RQ en etiqueta: {rqCode}</> : 'Falta el N° de RQ'}</b>
            <span>Stock vigente v{inventory.version} · {inventory.products.toLocaleString('es-PE')} productos · {new Date(inventory.imported_at).toLocaleDateString('es-PE')}</span>
          </div>
          : inventoryError ? <div className="label-inventory-status is-warning"><b>Sin stock vigente</b><span>{inventoryError}</span></div> : null}
      </div>}
    </section>

    <SizePicker draft={draft} setDraft={setDraft} size={size} savedSizes={savedSizes} setSavedSizes={setSavedSizes} frame={frame} setFrame={setFrame}/>

    <div className="label-workspace">
      {isDispatch
        ? <section className="label-step label-dispatch-panel" aria-labelledby="label-dispatch-title">
          <header className="label-step-heading">
            <span className="label-step-number">3</span>
            <div><h3 id="label-dispatch-title">Despacho</h3></div>
          </header>
          <dl className="label-dispatch-summary">
            <div><dt>Destino</dt><dd>{destination ? `${destination.code} · ${destination.name}` : '—'}</dd></div>
            <div><dt>Origen</dt><dd>{selectedWarehouse ? `${selectedWarehouse.code} · ${selectedWarehouse.name}` : '—'}</dd></div>
            <div><dt>N° de RQ</dt><dd>{rqCode || '—'}</dd></div>
            <div><dt>Bultos</dt><dd>{packagesValid ? `${packages} · ${packages === 1 ? 'una etiqueta' : `numeradas 1/${packages} a ${packages}/${packages}`}` : '—'}</dd></div>
            <div><dt>Emisión</dt><dd>{todayText()}</dd></div>
          </dl>
          {dispatchProblem
            ? <p className="label-dispatch-problem" role="status">{dispatchProblem}</p>
            : <p className="label-search-notice" role="status" aria-live="polite">{dispatchNotice}</p>}
          <button type="button" className="primary label-dispatch-add" disabled={Boolean(dispatchProblem)} onClick={addDispatch}>
            <Truck size={16}/> Agregar despacho a la cola{packagesValid && !dispatchProblem ? ` · ${packages} ${packages === 1 ? 'etiqueta' : 'etiquetas'}` : ''}
          </button>
        </section>
        : <ProductSearch products={inventoryProducts} families={families} ready={Boolean(hasType && inventory && location)} loading={hasType && inventoryLoading}
          emptyMessage={!hasType ? 'Selecciona el tipo de etiqueta.' : !warehouseId ? 'Selecciona un almacén.' : inventoryLoading ? 'Cargando productos…'
            : inventoryError || (isRq && !rqCode ? 'Ingresa el N° de RQ.' : '')}
          placeholder={!hasType ? 'Primero selecciona el tipo de etiqueta' : !warehouseId || !inventory ? 'Primero selecciona un almacén' : 'Primero ingresa el N° de RQ'}
          queuedByCode={queuedByCode} onAdd={addProduct} onAddMany={addMany}/>}

      <aside className="label-side">
        <section className="label-step label-preview-panel" aria-labelledby="label-preview-title">
          <header className="label-step-heading">
            <span className="label-step-number">4</span>
            <div><h3 id="label-preview-title">Vista previa e impresión</h3>
              <p>{formatMm(size.width)} × {formatMm(size.height)} mm · {orientationOf(size.width, size.height)}{previewItem
                ? ` · ${previewIsDispatch ? `${previewItem.dispatch.rq} · bulto ${shownBulto} de ${previewItem.quantity}` : previewItem.product.code}` : ''}</p></div>
          </header>
          {previewItem && previewLayout
            ? <div className="label-preview-stage">
              <div className="label-preview-canvas" style={{ width: `${size.width * previewScale}mm`, height: `${size.height * previewScale}mm` }}>
                <div className="label-preview-scaled" style={{ width: mm(size.width), height: mm(size.height), transform: `scale(${previewScale})` }}>
                  <LabelArtwork layout={previewLayout} {...previewArt} qrCode={previewQr} logo={logo}/>
                </div>
              </div>
            </div>
            : <div className="label-empty label-preview-empty"><QrCode size={26}/>{isDispatch ? 'Agrega un despacho para ver sus etiquetas.' : 'Agrega un producto para ver su etiqueta.'}</div>}
          {previewIsDispatch && previewItem.quantity > 1 && <div className="label-bulto-pager" role="group" aria-label="Bulto en vista previa">
            <button type="button" className="secondary compact-btn" disabled={shownBulto <= 1} onClick={() => setPreviewBulto(shownBulto - 1)}
              aria-label="Bulto anterior"><ChevronLeft size={15}/></button>
            <span>Bulto {shownBulto} de {previewItem.quantity}</span>
            <button type="button" className="secondary compact-btn" disabled={shownBulto >= previewItem.quantity} onClick={() => setPreviewBulto(shownBulto + 1)}
              aria-label="Bulto siguiente"><ChevronRight size={15}/></button>
          </div>}
          {generatorError && <p className="label-error" role="alert">{generatorError}</p>}
        </section>

        <section className="label-step label-queue-panel" aria-labelledby="label-queue-title">
          <div className="label-queue-heading">
            <div><h3 id="label-queue-title">Cola de impresión</h3>
              <span>{[`${queuedCount} ${queuedCount === 1 ? 'etiqueta' : 'etiquetas'}`,
                (productCount || !dispatchCount) && `${productCount} ${productCount === 1 ? 'producto' : 'productos'}`,
                dispatchCount && `${dispatchCount} ${dispatchCount === 1 ? 'despacho' : 'despachos'}`].filter(Boolean).join(' · ')}</span></div>
            {queue.length > 0 && <button type="button" className="secondary compact-btn" onClick={clearQueue}><Trash2 size={14}/> Vaciar</button>}
          </div>
          {queue.length
            ? <ul className="label-queue-list">{queue.map(item => item.kind === 'dispatch'
              ? <li className={`label-queue-item ${previewItem?.key === item.key ? 'active' : ''}`} key={item.key}>
                <button type="button" className="label-queue-product" onClick={() => { setPreviewKey(item.key); setPreviewBulto(1); }} aria-pressed={previewItem?.key === item.key}>
                  <b><Truck size={12}/> {item.dispatch.destination.code} · {item.dispatch.destination.name}</b>
                  <small>{item.dispatch.rq} · desde {item.dispatch.origin.code} · {item.quantity} {item.quantity === 1 ? 'bulto' : 'bultos'}</small>
                </button>
                <div className="label-quantity" role="group" aria-label={`Bultos del despacho ${item.dispatch.rq}`}>
                  <button type="button" onClick={() => setQuantity(item.key, item.quantity - 1)} disabled={item.quantity <= 1} aria-label="Un bulto menos"><Minus size={13}/></button>
                  <input type="number" min="1" max={MAX_PACKAGES} value={item.quantity} onChange={event => setQuantity(item.key, event.target.value)} aria-label={`Bultos del despacho ${item.dispatch.rq}`}/>
                  <button type="button" onClick={() => setQuantity(item.key, item.quantity + 1)} aria-label="Un bulto más"><Plus size={13}/></button>
                </div>
                <button type="button" className="label-remove-button" onClick={() => removeProduct(item.key)} aria-label={`Quitar el despacho ${item.dispatch.rq}`}><Trash2 size={15}/></button>
              </li>
              : <li className={`label-queue-item ${previewItem?.key === item.key ? 'active' : ''}`} key={item.key}>
              {item.location.kind === 'rq'
                ? <div className="label-queue-main">
                  <button type="button" className="label-queue-product" onClick={() => setPreviewKey(item.key)} aria-pressed={previewItem?.key === item.key}>
                    <b>{item.product.description || item.product.code}</b><small>{item.product.code}{item.location.place ? ` · ${item.location.place}` : ''}</small>
                  </button>
                  <label className="label-queue-rq"><ClipboardList size={12}/>
                    <input value={item.location.code} onChange={event => setItemRq(item.key, event.target.value)} onFocus={() => setPreviewKey(item.key)}
                      maxLength={RQ_MAX_LENGTH} placeholder="N° de RQ" aria-label={`N° de RQ de ${item.product.code}`}
                      aria-invalid={!item.location.code.trim() ? 'true' : undefined} autoComplete="off" spellCheck="false"/>
                  </label>
                </div>
                : <button type="button" className="label-queue-product" onClick={() => setPreviewKey(item.key)} aria-pressed={previewItem?.key === item.key}>
                  <b>{item.product.description || item.product.code}</b><small>{item.product.code} · {item.location.code}</small>
                </button>}
              <div className="label-quantity" role="group" aria-label={`Copias de ${item.product.code}`}>
                <button type="button" onClick={() => setQuantity(item.key, item.quantity - 1)} disabled={item.quantity <= 1} aria-label="Una copia menos"><Minus size={13}/></button>
                <input type="number" min="1" max="999" value={item.quantity} onChange={event => setQuantity(item.key, event.target.value)} aria-label={`Cantidad de copias para ${item.product.code}`}/>
                <button type="button" onClick={() => setQuantity(item.key, item.quantity + 1)} aria-label="Una copia más"><Plus size={13}/></button>
              </div>
              <button type="button" className="label-remove-button" onClick={() => removeProduct(item.key)} aria-label={`Quitar ${item.product.code}`}><Trash2 size={15}/></button>
            </li>)}</ul>
            : <div className="label-empty">La cola está vacía.</div>}
          <button type="button" className="primary label-print-button" disabled={!canPrint || printing} onClick={() => { if (canPrint) setPrinting(true); }}>
            <Printer size={16}/> Imprimir {queuedCount ? `${queuedCount} ${queuedCount === 1 ? 'etiqueta' : 'etiquetas'}` : ''}
          </button>
          {!sizeValid && queue.length > 0 && <p className="label-error">Corrige la medida para imprimir.</p>}
          {rqMissing && <p className="label-error">Completa el N° de RQ de cada producto para imprimir.</p>}
          {sizeValid && <PrintChecklist width={size.width} height={size.height}/>}
          <PrinterCalibration width={size.width} height={size.height} disabled={!sizeValid}/>
        </section>
      </aside>
    </div>

    {printing && printLabels.length > 0 && <LabelPrintSheet labels={printLabels} logo={logo} settings={{ ...size, frame }} calibration={calibration}/>}
  </section>;
}
