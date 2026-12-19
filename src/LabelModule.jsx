import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeftRight, Check, ListPlus, MapPin, Minus, Plus, Printer, QrCode, RefreshCw, Ruler, Save, Search, Trash2, X
} from 'lucide-react';
import QRCode from 'qrcode';
import { codeFromLabelText, getQrPayload } from './inventoryLabels';
import {
  LABEL_PRESETS, MAX_LABEL_MM, MIN_LABEL_MM, computeLabelLayout, isValidLabelSize, loadMonochromeLogo,
  orientationOf, resetTextMeasurements
} from './labelLayout';
import { api } from './api';
import './labels.css';

const MM_TO_PX = 96 / 25.4;
const PAGE_SIZE = 30;
const STORAGE = { size: 'isamisa:labels:size', saved: 'isamisa:labels:saved-sizes', frame: 'isamisa:labels:frame' };

function readStorage(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value ?? fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* almacenamiento no disponible */ }
}

function normalizeText(value) {
  return String(value ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

const sizeKey = (width, height) => `${width}x${height}`;
const formatMm = value => Number(value).toLocaleString('es-PE', { maximumFractionDigits: 1 });
const mm = value => `${value}mm`;
const place = box => ({ left: mm(box.x), top: mm(box.y), width: mm(box.width), height: mm(box.height) });

// Las medidas de texto dependen de la fuente: se recalculan cuando Montserrat termina de cargar.
function useLabelFonts() {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    if (!document.fonts?.load) return undefined;
    Promise.all([document.fonts.load('800 20px Montserrat'), document.fonts.load('700 20px Montserrat')])
      .then(() => document.fonts.ready)
      .then(() => { if (active) { resetTextMeasurements(); setVersion(value => value + 1); } })
      .catch(() => {});
    return () => { active = false; };
  }, []);
  return version;
}

// ---------- Etiqueta ----------
function LabelArtwork({ layout, code, unit, location, qrCode, logo }) {
  const border = mm(layout.stroke);
  const radius = mm(layout.radius);
  const { description, sku } = layout;
  return <article className="label-sheet" data-orientation={layout.orientation}
    style={{ width: mm(layout.width), height: mm(layout.height) }}>
    {layout.frame && <div className="label-frame" style={{ ...place(layout.frame), borderWidth: mm(layout.stroke * 1.3), borderRadius: mm(layout.frame.radius) }}/>}
    <div className="label-logo" style={place(layout.logo)}>{logo && <img src={logo} alt="Grupo Isamisa"/>}</div>
    <div className="label-box label-sku" style={{ ...place(sku.box), borderWidth: border, borderRadius: radius }}>
      <small style={{ fontSize: mm(sku.caption) }}>SKU</small>
      <b style={{ fontSize: mm(sku.value) }}>{code}</b>
    </div>
    <div className="label-rule" style={place(layout.rule)}/>
    <div className="label-accent" style={place(description.accent)}/>
    <strong className="label-description" style={{ left: mm(description.x), top: mm(description.y), fontSize: mm(description.size), lineHeight: description.lineHeight }}>
      {description.lines.map((line, index) => <span key={index}>{line}</span>)}
    </strong>
    <div className="label-box label-unit" style={{ ...place(layout.unit.box), borderWidth: border, borderRadius: radius, padding: mm(layout.unit.padding) }}>
      <small style={{ fontSize: mm(layout.unit.caption) }}>U.M.</small>
      <b style={{ fontSize: mm(layout.unit.value) }}>{unit || '—'}</b>
    </div>
    <div className="label-box label-location" style={{ ...place(layout.location.box), borderWidth: border, borderRadius: radius, padding: mm(layout.location.padding) }}>
      <MapPin style={{ width: mm(layout.location.pin), height: mm(layout.location.pin) }} strokeWidth={2.4} aria-hidden="true"/>
      <b style={{ fontSize: mm(layout.location.value) }}>{location || '—'}</b>
    </div>
    {qrCode
      ? <img className="label-qr" src={qrCode} alt={`QR del producto ${code}`} style={place(layout.qr)}/>
      : <div className="label-qr label-qr-pending" style={place(layout.qr)}><QrCode/></div>}
  </article>;
}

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

function ProductSearch({ products, families, ready, loading, emptyMessage, queuedByCode, onAdd, onAddMany }) {
  const [query, setQuery] = useState('');
  const [family, setFamily] = useState('');
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [active, setActive] = useState(0);
  const [notice, setNotice] = useState('');
  const deferredQuery = useDeferredValue(query);
  const listRef = useRef(null);
  const { tokens, results } = useMemo(() => searchProducts(products, deferredQuery, family), [products, deferredQuery, family]);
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
      const code = normalizeText(codeFromLabelText(query));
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
          placeholder={ready ? 'Ej.: SV0902, planos indep, cable 2.5' : 'Primero selecciona un almacén'}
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

// ---------- Módulo ----------
export default function LabelModule({ warehouses, products, setError }) {
  const fontVersion = useLabelFonts();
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
  const location = selectedWarehouse ? {
    code: selectedSubwarehouse?.code || selectedWarehouse.code,
    label: `${selectedWarehouse.code} · ${selectedWarehouse.name}${selectedSubwarehouse ? ` / ${selectedSubwarehouse.code} · ${selectedSubwarehouse.name}` : ''}`
  } : null;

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
    return Array.from(unique.values()).map(product => {
      const fields = [product.code, product.description, product.family, product.unit, product.brand, product.model, product.category, product.alternate_code]
        .map(normalizeText).filter(Boolean);
      const haystack = fields.join(' ');
      return { ...product, search: { code: normalizeText(product.code), description: normalizeText(product.description), haystack, words: haystack.split(/\s+/) } };
    });
  }, [inventory, catalogByCode]);

  const families = useMemo(() => [...new Set(inventoryProducts.map(product => product.family).filter(Boolean))]
    .sort((left, right) => left.localeCompare(right, 'es')), [inventoryProducts]);

  const queuedByCode = useMemo(() => {
    const counts = new Map();
    for (const item of queue) if (item.location.code === location?.code) counts.set(item.product.code, (counts.get(item.product.code) || 0) + item.quantity);
    return counts;
  }, [queue, location?.code]);

  // Diseño de cada producto de la cola (una vez por producto, no por copia).
  const layouts = useMemo(() => {
    const result = new Map();
    for (const item of queue) {
      result.set(item.key, computeLabelLayout({
        width: size.width, height: size.height, frame,
        code: item.product.code, description: item.product.description, unit: item.product.unit, location: item.location.code
      }));
    }
    return result;
    // fontVersion vuelve a medir cuando carga la fuente.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queue, size.width, size.height, frame, fontVersion]);

  const qrPayloadKey = useMemo(() => [...new Set(queue.map(item => getQrPayload(item.product, item.location)))].join('\n'), [queue]);
  useEffect(() => {
    let active = true;
    const payloads = qrPayloadKey ? qrPayloadKey.split('\n') : [];
    setGeneratorError('');
    Promise.all(payloads.map(async payload => {
      if (qrCodes[payload]) return [payload, qrCodes[payload]];
      const svg = await QRCode.toString(payload, { type: 'svg', errorCorrectionLevel: 'M', margin: 1, color: { dark: '#000000', light: '#ffffff' } });
      return [payload, `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`];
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
  const qrReady = queue.every(item => qrCodes[getQrPayload(item.product, item.location)]);
  const canPrint = queue.length > 0 && qrReady && sizeValid && !generatorError;

  function addProduct(product) {
    if (!location) return 0;
    const key = `${warehouseId}:${subwarehouseId || 'main'}:${normalizeText(product.code)}`;
    const existing = queue.find(item => item.key === key);
    const copies = (existing?.quantity || 0) + 1;
    setQueue(current => current.some(item => item.key === key)
      ? current.map(item => item.key === key ? { ...item, quantity: item.quantity + 1 } : item)
      : [...current, { key, product, location, quantity: 1 }]);
    setPreviewKey(key);
    return copies;
  }

  function addMany(items) {
    if (!location) return;
    setQueue(current => {
      const next = [...current];
      for (const product of items) {
        const key = `${warehouseId}:${subwarehouseId || 'main'}:${normalizeText(product.code)}`;
        if (!next.some(item => item.key === key)) next.push({ key, product, location, quantity: 1 });
      }
      return next;
    });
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
    if (queue.length > 1 && !window.confirm('¿Quitar todos los productos de la cola de impresión?')) return;
    setQueue([]);
    setPreviewKey('');
  }

  const printLabels = queue.flatMap(item => Array.from({ length: item.quantity }, (_, index) => ({ ...item, printKey: `${item.key}-${index}` })));

  return <section className="panel label-module">
    <div className="label-module-heading">
      <div><h2>Generador de etiquetas</h2></div>
      <QrCode size={22}/>
    </div>

    <section className="label-step label-location-step" aria-labelledby="label-location-title">
      <header className="label-step-heading">
        <span className="label-step-number">1</span>
        <div><h3 id="label-location-title">Ubicación</h3></div>
      </header>
      <div className="label-location-selectors">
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
        {inventory
          ? <div className="label-inventory-status">
            <b><MapPin size={14}/> Ubicación en etiqueta: {location?.code}</b>
            <span>Stock vigente v{inventory.version} · {inventory.products.toLocaleString('es-PE')} productos · {new Date(inventory.imported_at).toLocaleDateString('es-PE')}</span>
          </div>
          : inventoryError ? <div className="label-inventory-status is-warning"><b>Sin stock vigente</b><span>{inventoryError}</span></div> : null}
      </div>
    </section>

    <SizePicker draft={draft} setDraft={setDraft} size={size} savedSizes={savedSizes} setSavedSizes={setSavedSizes} frame={frame} setFrame={setFrame}/>

    <div className="label-workspace">
      <ProductSearch products={inventoryProducts} families={families} ready={Boolean(inventory)} loading={inventoryLoading}
        emptyMessage={!warehouseId ? 'Selecciona un almacén.' : inventoryLoading ? 'Cargando productos…' : inventoryError}
        queuedByCode={queuedByCode} onAdd={addProduct} onAddMany={addMany}/>

      <aside className="label-side">
        <section className="label-step label-preview-panel" aria-labelledby="label-preview-title">
          <header className="label-step-heading">
            <span className="label-step-number">4</span>
            <div><h3 id="label-preview-title">Vista previa e impresión</h3>
              <p>{formatMm(size.width)} × {formatMm(size.height)} mm · {orientationOf(size.width, size.height)}{previewItem ? ` · ${previewItem.product.code}` : ''}</p></div>
          </header>
          {previewItem && previewLayout
            ? <div className="label-preview-stage">
              <div className="label-preview-canvas" style={{ width: `${size.width * previewScale}mm`, height: `${size.height * previewScale}mm` }}>
                <div className="label-preview-scaled" style={{ width: mm(size.width), height: mm(size.height), transform: `scale(${previewScale})` }}>
                  <LabelArtwork layout={previewLayout} code={previewItem.product.code} unit={previewItem.product.unit} location={previewItem.location.code}
                    qrCode={qrCodes[getQrPayload(previewItem.product, previewItem.location)]} logo={logo}/>
                </div>
              </div>
            </div>
            : <div className="label-empty label-preview-empty"><QrCode size={26}/>Agrega un producto para ver su etiqueta.</div>}
          {generatorError && <p className="label-error" role="alert">{generatorError}</p>}
        </section>

        <section className="label-step label-queue-panel" aria-labelledby="label-queue-title">
          <div className="label-queue-heading">
            <div><h3 id="label-queue-title">Cola de impresión</h3>
              <span>{queuedCount} {queuedCount === 1 ? 'etiqueta' : 'etiquetas'} · {queue.length} {queue.length === 1 ? 'producto' : 'productos'}</span></div>
            {queue.length > 0 && <button type="button" className="secondary compact-btn" onClick={clearQueue}><Trash2 size={14}/> Vaciar</button>}
          </div>
          {queue.length
            ? <ul className="label-queue-list">{queue.map(item => <li className={`label-queue-item ${previewItem?.key === item.key ? 'active' : ''}`} key={item.key}>
              <button type="button" className="label-queue-product" onClick={() => setPreviewKey(item.key)} aria-pressed={previewItem?.key === item.key}>
                <b>{item.product.description || item.product.code}</b><small>{item.product.code} · {item.location.code}</small>
              </button>
              <div className="label-quantity" role="group" aria-label={`Copias de ${item.product.code}`}>
                <button type="button" onClick={() => setQuantity(item.key, item.quantity - 1)} disabled={item.quantity <= 1} aria-label="Una copia menos"><Minus size={13}/></button>
                <input type="number" min="1" max="999" value={item.quantity} onChange={event => setQuantity(item.key, event.target.value)} aria-label={`Cantidad de copias para ${item.product.code}`}/>
                <button type="button" onClick={() => setQuantity(item.key, item.quantity + 1)} aria-label="Una copia más"><Plus size={13}/></button>
              </div>
              <button type="button" className="label-remove-button" onClick={() => removeProduct(item.key)} aria-label={`Quitar ${item.product.code}`}><Trash2 size={15}/></button>
            </li>)}</ul>
            : <div className="label-empty">La cola está vacía.</div>}
          <button type="button" className="primary label-print-button" disabled={!canPrint} onClick={() => { if (canPrint) window.print(); }}>
            <Printer size={16}/> Imprimir {queuedCount ? `${queuedCount} ${queuedCount === 1 ? 'etiqueta' : 'etiquetas'}` : ''}
          </button>
          {!sizeValid && queue.length > 0 && <p className="label-error">Corrige la medida para imprimir.</p>}
        </section>
      </aside>
    </div>

    {createPortal(<div className="label-print-area label-print-root" aria-hidden="true">
      <style>{`@media print { @page { size: ${size.width}mm ${size.height}mm; margin: 0; } }`}</style>
      {printLabels.map(item => <LabelArtwork key={item.printKey} layout={layouts.get(item.key)} code={item.product.code} unit={item.product.unit}
        location={item.location.code} qrCode={qrCodes[getQrPayload(item.product, item.location)]} logo={logo}/>)}
    </div>, document.body)}
  </section>;
}
