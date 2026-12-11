import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box, MapPin, Package, Plus, Printer, QrCode, RefreshCw, Search, Trash2 } from 'lucide-react';
import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';
import { api } from './api';

const labelTypes = [
  { id: 'physical', name: 'Producto físico', icon: Package, sizes: [
    { id: '32x25', width: 32, height: 25, name: 'Compacta' },
    { id: '50x25', width: 50, height: 25, name: 'Estándar' }
  ] },
  { id: 'master', name: 'Caja master / embalaje', icon: Box, sizes: [
    { id: '75x50', width: 75, height: 50, name: 'Caja' },
    { id: '100x50', width: 100, height: 50, name: 'Logística' },
    { id: '100x100', width: 100, height: 100, name: 'Caja grande' },
    { id: '100x150', width: 100, height: 150, name: 'Envío / embalaje' }
  ] }
];

const labelProfiles = {
  '32x25': { qr: 8, qrInset: 0.25, barcode: 14, logo: 3, code: 6, description: 6, descriptionMin: 4, descriptionLines: 2, unit: 7, caption: 5, location: 4, gap: 0.5, padding: 0.8, infoPadding: 0.3 },
  '50x25': { qr: 8, qrInset: 0.35, barcode: 14, logo: 3, code: 6, description: 7, descriptionMin: 4.5, descriptionLines: 2, unit: 8, caption: 6, location: 5, gap: 0.7, padding: 1, infoPadding: 0.5 },
  '75x50': { qr: 16, qrInset: 0.8, barcode: 22, logo: 6, code: 9, description: 12, descriptionMin: 7, descriptionLines: 2, unit: 12, caption: 8, location: 8, gap: 1.5, padding: 2, infoPadding: 1 },
  '100x50': { qr: 18, qrInset: 0.9, barcode: 24, logo: 6, code: 10, description: 14, descriptionMin: 8, descriptionLines: 2, unit: 14, caption: 9, location: 9, gap: 1.1, padding: 1.8, infoPadding: 0.7 },
  '100x100': { qr: 30, qrInset: 1.5, barcode: 36, logo: 10, code: 14, description: 20, descriptionMin: 10, descriptionLines: 4, unit: 19, caption: 12, location: 12, gap: 3, padding: 4, infoPadding: 2 },
  '100x150': { qr: 38, qrInset: 2, barcode: 42, logo: 12, code: 16, description: 24, descriptionMin: 12, descriptionLines: 5, unit: 23, caption: 14, location: 14, gap: 4, padding: 5, infoPadding: 2.5 }
};

function normalizeText(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

function getQrPayload(product, location) {
  return JSON.stringify({
    type: 'inventory-product',
    code: product.code,
    description: product.description || '',
    unit: product.unit || '',
    location: { code: location.code, name: location.label }
  });
}

function getBarcodePayload(product, location) {
  return [product.code, product.unit || '', location.code || ''].map(value =>
    String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, '')
  ).join('|');
}

function Barcode({ value, height, onError }) {
  const svgRef = useRef(null);

  useEffect(() => {
    if (!svgRef.current) return;
    try {
      JsBarcode(svgRef.current, value, {
        format: 'CODE128',
        lineColor: '#111827',
        width: 0.8,
        height,
        displayValue: false,
        margin: 0
      });
    } catch (error) {
      onError(`No se pudo generar el código de barras: ${error.message}`);
    }
  }, [value, height, onError]);

  return <svg ref={svgRef} className="label-barcode-svg" role="img" aria-label={`Código de barras ${value}`} />;
}

function LabelArtwork({ product, location, size, qrCode, onBarcodeError }) {
  const profile = labelProfiles[size.id];
  const barcodeValue = getBarcodePayload(product, location);
  const description = product.description || 'Producto sin descripción';
  const descriptionLength = Math.max(1, Array.from(description).length);
  const descriptionWidth = Math.max(1, (size.width - profile.padding * 2 - 2) * 96 / 25.4);
  const descriptionCapacity = descriptionWidth / (profile.description * 0.54) * profile.descriptionLines;
  const descriptionSize = Math.max(profile.descriptionMin, profile.description * Math.min(1, descriptionCapacity / descriptionLength));

  return <article
    className="label-sheet"
    data-size={size.id}
    style={{
      width: `${size.width}mm`,
      height: `${size.height}mm`,
      '--label-qr-size': `${profile.qr}mm`,
      '--label-qr-inset': `${profile.qrInset}mm`,
      '--label-barcode-height': `${profile.barcode}px`,
      '--label-logo-height': `${profile.logo}mm`,
      '--label-code-size': `${profile.code}px`,
      '--label-description-size': `${descriptionSize}px`,
      '--label-description-lines': profile.descriptionLines,
      '--label-unit-size': `${profile.unit}px`,
      '--label-caption-size': `${profile.caption}px`,
      '--label-location-size': `${profile.location}px`,
      '--label-gap': `${profile.gap}mm`,
      '--label-padding': `${profile.padding}mm`,
      '--label-info-padding': `${profile.infoPadding}mm`
    }}
  >
    <div className="label-heading">
      <img src="/grupo-isamisa-logo.png" alt="Grupo Isamisa"/>
    <div className="label-sku" title={product.code}><small>SKU</small><b>{product.code}</b></div>
    </div>
  <strong className="label-description" title={description}>{description}</strong>
    <div className="label-meta-grid">
      <div className="label-info-card label-info-unit"><small>U.M.</small><b>{product.unit || '—'}</b></div>
      <div className="label-info-card label-info-location">
        <small>UBICACIÓN</small>
        <span title={location.label}><MapPin/>{location.code}</span>
      </div>
    </div>
    <div className="label-code-row">
      <div className="label-qr-box">
        {qrCode
          ? <img className="label-qr" src={qrCode} alt={`QR del producto ${product.code}`}/>
          : <div className="label-qr label-qr-pending"><QrCode size={16}/></div>}
        <small>QR</small>
      </div>
      <div className="label-barcode-box">
        <div className="label-barcode-heading"><span>CODE 128</span></div>
        <div className="label-barcode">
          <Barcode value={barcodeValue} height={profile.barcode} onError={onBarcodeError}/>
        </div>
      </div>
    </div>
  </article>;
}

export default function LabelModule({ warehouses, products, setError }) {
  const [subwarehouses, setSubwarehouses] = useState([]);
  const [warehouseId, setWarehouseId] = useState('');
  const [subwarehouseId, setSubwarehouseId] = useState('');
  const [inventory, setInventory] = useState(null);
  const [inventoryLoading, setInventoryLoading] = useState(false);
  const [inventoryError, setInventoryError] = useState('');
  const [query, setQuery] = useState('');
  const [labelType, setLabelType] = useState('physical');
  const [sizeId, setSizeId] = useState('50x25');
  const [queue, setQueue] = useState([]);
  const [previewKey, setPreviewKey] = useState('');
  const [qrCodes, setQrCodes] = useState({});
  const [generatorError, setGeneratorError] = useState('');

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
  const currentType = labelTypes.find(type => type.id === labelType);
  const selectedSize = currentType.sizes.find(size => size.id === sizeId) || currentType.sizes[0];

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
        if (active) {
          setInventory(data.exists ? data : null);
          if (!data.exists) setInventoryError('No hay una carga de stock vigente para esta ubicación.');
        }
      })
      .catch(error => {
        if (active) setInventoryError(`No se pudo cargar el inventario: ${error.message}`);
      })
      .finally(() => { if (active) setInventoryLoading(false); });
    return () => { active = false; };
  }, [warehouseId, subwarehouseId]);

  const catalogByCode = useMemo(() => new Map(products.map(product =>
    [normalizeText(product.code), product]
  )), [products]);

  const inventoryProducts = useMemo(() => {
    const uniqueProducts = new Map();
    for (const line of inventory?.lines || []) {
      const code = String(line.code || '').trim();
      if (!code) continue;
      const key = normalizeText(code);
      const catalogProduct = catalogByCode.get(key);
      if (uniqueProducts.has(key)) continue;
      uniqueProducts.set(key, {
        ...catalogProduct,
        ...line,
        code,
        description: line.description || catalogProduct?.description || '',
        unit: line.unit || catalogProduct?.unit || ''
      });
    }
    return Array.from(uniqueProducts.values());
  }, [inventory, catalogByCode]);

  const searchResults = useMemo(() => {
    const term = normalizeText(query);
    if (!term) return inventoryProducts.slice(0, 12);
    return inventoryProducts.map((product, index) => {
      const code = normalizeText(product.code);
      const description = normalizeText(product.description);
      const fields = [
        code, description, normalizeText(product.family), normalizeText(product.unit),
        normalizeText(product.brand), normalizeText(product.model),
        normalizeText(product.category), normalizeText(product.alternate_code)
      ];
      const score = code === term ? 0
        : code.startsWith(term) ? 1
          : description.startsWith(term) ? 2
            : fields.some(field => field.startsWith(term)) ? 3
              : fields.some(field => field.includes(term)) ? 4 : -1;
      return { product, index, score };
    }).filter(result => result.score >= 0)
      .sort((left, right) => left.score - right.score || left.index - right.index)
      .slice(0, 12)
      .map(result => result.product);
  }, [inventoryProducts, query]);

  const previewItem = queue.find(item => item.key === previewKey) || queue[0] || null;
  const previewScale = Math.min(
    3,
    420 / (selectedSize.width * 96 / 25.4),
    520 / (selectedSize.height * 96 / 25.4)
  );
  const previewWidth = selectedSize.width * previewScale;
  const previewHeight = selectedSize.height * previewScale;
  const queuedCount = queue.reduce((total, item) => total + item.quantity, 0);
  const printLabels = queue.flatMap(item => Array.from({ length: item.quantity }, (_, index) => ({
    ...item, printKey: `${item.key}-${index}`
  })));
  const qrPayloads = [...new Set(queue.map(item => getQrPayload(item.product, item.location)))];

  useEffect(() => {
    let active = true;
    setQrCodes({});
    setGeneratorError('');
    if (!qrPayloads.length) return undefined;
    Promise.all(qrPayloads.map(async payload => [
      payload,
      await QRCode.toDataURL(payload, { errorCorrectionLevel: 'M', margin: 1, width: 256 })
    ]))
      .then(entries => { if (active) setQrCodes(Object.fromEntries(entries)); })
      .catch(error => { if (active) setGeneratorError(`No se pudo generar el QR: ${error.message}`); });
    return () => { active = false; };
  }, [queue]);

  function addProduct(product) {
    if (!location) return;
    const key = `${warehouseId}:${subwarehouseId || 'main'}:${normalizeText(product.code)}`;
    setQueue(current => {
      const existing = current.find(item => item.key === key);
      if (existing) return current.map(item => item.key === key ? { ...item, quantity: item.quantity + 1 } : item);
      return [...current, { key, product, location, quantity: 1 }];
    });
    setPreviewKey(key);
  }

  function updateQuantity(key, value) {
    const quantity = Math.max(1, Number.parseInt(value, 10) || 1);
    setQueue(current => current.map(item => item.key === key ? { ...item, quantity } : item));
  }

  function removeProduct(key) {
    setQueue(current => {
      const remaining = current.filter(item => item.key !== key);
      if (previewKey === key) setPreviewKey(remaining[0]?.key || '');
      return remaining;
    });
  }

  function changeLabelType(typeId) {
    const nextType = labelTypes.find(type => type.id === typeId);
    setLabelType(typeId);
    setSizeId(typeId === 'physical' ? '50x25' : '100x50');
    if (!nextType) setGeneratorError('El tipo de etiqueta seleccionado no es válido.');
  }

  function printLabelsNow() {
    if (!queue.length || !qrPayloads.every(payload => qrCodes[payload]) || generatorError) return;
    window.print();
  }

  const reportBarcodeError = useCallback(message => setGeneratorError(current => current || message), []);

  return <section className="panel label-module">
    <div className="label-module-heading">
      <div><h2>Generador de etiquetas</h2></div>
      <QrCode size={22}/>
    </div>

    <div className="label-location-selectors">
      <label className="field">
        <span>Almacén</span>
        <select value={warehouseId} onChange={event => { setWarehouseId(event.target.value); setSubwarehouseId(''); }}>
          <option value="">Selecciona un almacén</option>
          {activeWarehouses.map(warehouse => <option key={warehouse.id} value={warehouse.id}>{warehouse.code} · {warehouse.name}</option>)}
        </select>
      </label>
      <label className="field">
        <span>Ubicación</span>
        <select value={subwarehouseId} onChange={event => setSubwarehouseId(event.target.value)} disabled={!warehouseId}>
          <option value="">Almacén principal</option>
          {activeSubwarehouses.map(subwarehouse => <option key={subwarehouse.id} value={subwarehouse.id}>{subwarehouse.code} · {subwarehouse.name}</option>)}
        </select>
      </label>
      {inventory && <div className="label-inventory-status">
        <b>Stock vigente · versión {inventory.version}</b>
        <span>{inventory.products} productos · {new Date(inventory.imported_at).toLocaleDateString('es-PE')}</span>
      </div>}
    </div>

    <div className="label-type-picker" role="group" aria-label="Tipo de etiqueta">
      {labelTypes.map(type => {
        const Icon = type.icon;
        return <button key={type.id} type="button" className={labelType === type.id ? 'active' : ''} onClick={() => changeLabelType(type.id)}>
          <Icon size={17}/><span>{type.name}</span>
        </button>;
      })}
    </div>
    <div className="label-size-picker">
      <span>Medida predeterminada</span>
      {currentType.sizes.map(size => <button key={size.id} type="button" className={selectedSize.id === size.id ? 'active' : ''} onClick={() => setSizeId(size.id)}>
        <b>{size.width} × {size.height} mm</b><small>{size.name}</small>
      </button>)}
    </div>

    <div className="label-workspace">
      <section className="label-product-picker">
        <div className="label-search">
          <Search size={17}/>
          <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Buscar por código, descripción, familia o U.M." aria-label="Buscar productos"/>
          {inventoryLoading && <RefreshCw className="label-spin" size={16}/>}
        </div>
        {!warehouseId
          ? <div className="label-empty">Selecciona un almacén para consultar sus productos vigentes.</div>
          : inventoryError
            ? <div className="label-empty">{inventoryError}</div>
            : <div className="label-search-results">
              {searchResults.map(product => <div className="label-search-result" key={product.code}>
                <div><b>{product.description || product.code}</b><span>{product.code} · {product.unit || 'Sin U.M.'}</span></div>
                <button type="button" className="label-add-button" onClick={() => addProduct(product)} disabled={!location} aria-label={`Agregar ${product.code}`}><Plus size={16}/></button>
              </div>)}
              {!inventoryLoading && inventory && !searchResults.length && <div className="label-empty">No se encontraron productos para la búsqueda.</div>}
              {!inventoryLoading && inventory && searchResults.length === 12 && <small className="label-results-note">Mostrando los primeros 12 resultados; afina la búsqueda para localizar otros productos.</small>}
            </div>}
      </section>

      <section className="label-queue-panel">
        <div className="label-section-heading"><div><h3>Cola de impresión</h3><span>{queuedCount} {queuedCount === 1 ? 'etiqueta' : 'etiquetas'}</span></div></div>
        {queue.length
          ? <div className="label-queue-list">{queue.map(item => <div className="label-queue-item" key={item.key}>
            <button type="button" className={`label-queue-product ${previewItem?.key === item.key ? 'active' : ''}`} onClick={() => setPreviewKey(item.key)}>
              <b>{item.product.description || item.product.code}</b><small>{item.product.code} · {item.location.label}</small>
            </button>
            <label className="label-quantity"><span className="sr-only">Cantidad de copias para {item.product.code}</span><input type="number" min="1" step="1" value={item.quantity} onChange={event => updateQuantity(item.key, event.target.value)}/></label>
            <button type="button" className="label-remove-button" onClick={() => removeProduct(item.key)} aria-label={`Quitar ${item.product.code}`}><Trash2 size={15}/></button>
          </div>)}</div>
          : <div className="label-empty">Agrega productos desde los resultados para preparar tus etiquetas.</div>}
      </section>

      <section className="label-preview-panel">
        <div className="label-section-heading"><div><h3>Vista previa</h3><span>{selectedSize.width} × {selectedSize.height} mm</span></div></div>
        {previewItem
          ? <div className="label-preview-stage">
            <div className="label-preview-canvas" style={{ width: `${previewWidth}mm`, height: `${previewHeight}mm` }}>
              <div
                className="label-preview-scaled"
                style={{
                  width: `${selectedSize.width}mm`,
                  height: `${selectedSize.height}mm`,
                  transform: `scale(${previewScale})`
                }}
              >
                <LabelArtwork
                  product={previewItem.product}
                  location={previewItem.location}
                  size={selectedSize}
                  qrCode={qrCodes[getQrPayload(previewItem.product, previewItem.location)]}
                  onBarcodeError={reportBarcodeError}
                />
              </div>
            </div>
          </div>
          : <div className="label-empty">Selecciona o agrega un producto para ver su etiqueta.</div>}
        {generatorError && <p className="label-error" role="alert">{generatorError}</p>}
        <button type="button" className="primary label-print-button" disabled={!queue.length || !qrPayloads.every(payload => qrCodes[payload]) || Boolean(generatorError)} onClick={printLabelsNow}>
          <Printer size={16}/> Imprimir {queuedCount ? `(${queuedCount})` : ''}
        </button>
      </section>
    </div>

    <div className="label-print-area" aria-hidden="true">
      <style>{`@media print { @page { size: ${selectedSize.width}mm ${selectedSize.height}mm; margin: 0; } }`}</style>
      {printLabels.map(item => <LabelArtwork
        key={item.printKey}
        product={item.product}
        location={item.location}
        size={selectedSize}
        qrCode={qrCodes[getQrPayload(item.product, item.location)]}
        onBarcodeError={reportBarcodeError}
      />)}
    </div>
  </section>;
}
