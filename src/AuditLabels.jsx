import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeftRight, ChevronLeft, ChevronRight, ListPlus, MapPin, Printer, Ruler, Tag, Trash2, Warehouse, X } from 'lucide-react';
import {
  LABEL_STORAGE, LabelArtwork, LabelPrintSheet, mm, printWhenReady, readCalibration, readLabelSettings, readStorage, useFontsSettled, useLabelArtwork, writeStorage
} from './labelPrint';
import { PrintChecklist, PrinterCalibration } from './LabelPrecision';
import { LABEL_PRESETS, MAX_LABEL_MM, MIN_LABEL_MM, isValidLabelSize, orientationOf } from './labelLayout';
import { isCountedQuantity } from './auditInputs';

// Etiquetado durante la toma: un producto sin etiqueta (o con una dañada o errónea) se etiqueta en el momento,
// con el mismo diseño y QR del módulo Etiquetas QR, y queda registrado en la toma con su motivo.

export const LABEL_REASONS = [
  ['SIN_ETIQUETA', 'Sin etiqueta', 'El producto no tenía etiqueta.'],
  ['DETERIORADA', 'Dañada o ilegible', 'La etiqueta no se puede leer o escanear.'],
  ['DATOS_INCORRECTOS', 'Datos incorrectos', 'La etiqueta muestra otro SKU, U.M. o ubicación.']
];
export const labelReasonText = reason => LABEL_REASONS.find(([key]) => key === reason)?.[1] || '';
const MAX_COPIES = 999;
const PREVIEW_WIDTH = 300;
const MM_TO_PX = 96 / 25.4;

export const labelProduct = line => ({ code: line.snapshot_code, description: line.snapshot_description, unit: line.snapshot_unit });
export const MAX_LOCATION = 80;
export const normalizeLocation = value => String(value ?? '').split(/\s+/).filter(Boolean).join(' ');

// La etiqueta lleva la ubicación escrita para el producto en la toma (lo guardado o lo que se está escribiendo).
// Solo si el producto aún no tiene ubicación se imprime el código del almacén de la toma.
export function labelLocationFor(line, draft, fallback = '') {
  const typed = normalizeLocation(draft?.location_code ?? line.location_code);
  return typed ? { code: typed, fromLine: true } : { code: fallback, fromLine: false };
}
const copiesOf = value => Math.min(MAX_COPIES, Math.max(1, Number.parseInt(value, 10) || 1));
const formatMm = value => Number(value).toLocaleString('es-PE', { maximumFractionDigits: 1 });
const sizeText = settings => `${formatMm(settings.width)} × ${formatMm(settings.height)} mm`;
const sizeKey = (width, height) => `${Number(width)}x${Number(height)}`;
const savedSizes = () => readStorage(LABEL_STORAGE.saved, []).filter(item => isValidLabelSize(Number(item?.width), Number(item?.height)));

// Vista previa a escala de una etiqueta: cabe en el espacio dado y, en pantallas angostas, en el ancho disponible.
function LabelPreview({ label, logo, settings, maxWidth = PREVIEW_WIDTH, maxHeight = 190 }) {
  const box = useRef(null);
  const [room, setRoom] = useState(maxWidth);
  useLayoutEffect(() => {
    const element = box.current;
    if (!element || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => { if (entry.contentRect.width) setRoom(entry.contentRect.width); });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const width = Math.min(maxWidth, room);
  const scale = Math.min(1.6, width / (settings.width * MM_TO_PX), maxHeight / (settings.height * MM_TO_PX));
  return <div ref={box} className="audit-label-fit">
    <div className="audit-label-sheet" style={{ width: `${settings.width * scale}mm`, height: `${settings.height * scale}mm` }}>
      <div style={{ width: mm(settings.width), height: mm(settings.height), transform: `scale(${scale})`, transformOrigin: 'top left' }}>
        <LabelArtwork layout={label.layout} code={label.product.code} unit={label.product.unit} location={label.location.code} qrCode={label.qr} logo={logo}/>
      </div>
    </div>
  </div>;
}

// Copias por unidad contada: solo con un conteo entero y razonable (no para kilos o metros).
function unitCopies(line, draft) {
  const quantity = Number(draft?.physical_qty ?? line.physical_qty);
  return isCountedQuantity(draft?.physical_qty ?? line.physical_qty) && Number.isInteger(quantity) && quantity > 1 && quantity <= MAX_COPIES
    ? quantity : null;
}

export function AuditLabelDialog({ line, draft, fallbackLocation, queued, onClose, onQueue, onPrint, onLocationChange, isNew = false }) {
  const dialog = useRef(null);
  const settings = useRef(readLabelSettings()).current;
  const [copies, setCopies] = useState(String(queued?.quantity || 1));
  const [reason, setReason] = useState(queued?.reason || 'SIN_ETIQUETA');
  const perUnit = unitCopies(line, draft);
  // El campo es el mismo Ubicación del producto: escribir aquí cambia la fila y la vista previa a la vez.
  const typedLocation = draft?.location_code ?? line.location_code ?? '';
  const location = labelLocationFor(line, draft, fallbackLocation);
  const item = { key: line.id, line, product: labelProduct(line), location, quantity: copiesOf(copies), reason };
  const { labels, logo, error } = useLabelArtwork([item], settings);
  const preview = labels[0];

  useEffect(() => { dialog.current?.showModal(); }, []);

  return <dialog ref={dialog} className="audit-label-dialog" aria-labelledby="audit-label-title"
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header>
      <span className="audit-heading-icon"><Tag size={18}/></span>
      <div><h3 id="audit-label-title">{isNew ? 'Etiqueta del producto nuevo' : 'Etiquetar producto'}</h3>
        <p>{line.snapshot_code} · {line.snapshot_description}</p></div>
      <button type="button" className="audit-label-close" onClick={onClose} aria-label="Cerrar"><X size={18}/></button>
    </header>

    <div className="audit-label-body">
      <div className="audit-label-preview" aria-label="Vista previa de la etiqueta">
        {preview && <LabelPreview label={preview} logo={logo} settings={settings}/>}
        <small>{sizeText(settings)} · podrás cambiar la medida al imprimir</small>
        {error && <p className="label-error" role="alert">{error}</p>}
      </div>

      <div className="audit-label-options">
        <fieldset className="audit-label-reasons">
          <legend>Motivo</legend>
          {LABEL_REASONS.map(([key, label, hint]) => <label key={key} className={reason === key ? 'selected' : ''}>
            <input type="radio" name="audit-label-reason" value={key} checked={reason === key} onChange={() => setReason(key)}/>
            <span><b>{label}</b><small>{hint}</small></span>
          </label>)}
        </fieldset>
        <label className="field"><span>Copias</span>
          <input type="number" min="1" max={MAX_COPIES} inputMode="numeric" value={copies} onChange={event => setCopies(event.target.value)}
            onBlur={() => setCopies(String(copiesOf(copies)))}/></label>
        {perUnit && <button type="button" className="secondary compact-btn audit-label-per-unit" onClick={() => setCopies(String(perUnit))}>
          Una por unidad contada ({perUnit})</button>}
        <label className="field audit-label-location"><span><MapPin size={13}/> Ubicación en la etiqueta</span>
          <input value={typedLocation} maxLength={MAX_LOCATION} placeholder={fallbackLocation ? `Sin ubicación: ${fallbackLocation}` : 'Ej. A-01-N2'}
            autoFocus={!location.fromLine} onChange={event => onLocationChange?.(event.target.value)}/>
          <small className={location.fromLine ? 'from-line' : ''}>{location.fromLine
            ? <><MapPin size={12}/> Ubicación del producto en esta toma. Se guarda en el conteo al imprimir.</>
            : <><Warehouse size={12}/> Sin ubicación registrada: se imprime el código del almacén{fallbackLocation ? ` (${fallbackLocation})` : ''}.</>}</small>
        </label>
      </div>
    </div>

    <footer>
      <button type="button" className="secondary" onClick={onClose}>Cancelar</button>
      <button type="button" className="secondary" onClick={() => onQueue(item)}><ListPlus size={16}/> {queued ? 'Actualizar en la cola' : 'Agregar a la cola'}</button>
      <button type="button" className="primary" disabled={Boolean(error)} onClick={() => onPrint([item])}><Printer size={16}/> Imprimir…</button>
    </footer>
  </dialog>;
}

// Cola de etiquetas de la toma: se juntan mientras se cuenta y se imprimen de una vez.
export function AuditLabelTray({ items, busy, onChange, onRemove, onClear, onPrint }) {
  const [open, setOpen] = useState(false);
  if (!items.length) return null;
  const total = items.reduce((sum, item) => sum + item.quantity, 0);
  return <section className={`audit-label-tray${open ? ' open' : ''}`} aria-label="Cola de etiquetas">
    {open && <ul>
      {items.map(item => <li key={item.key}>
        <div><b>{item.product.code}</b><small>{item.location.code ? `${item.location.code} · ` : ''}{item.product.description} · {labelReasonText(item.reason)}</small></div>
        <input type="number" min="1" max={MAX_COPIES} value={item.quantity} aria-label={`Copias de ${item.product.code}`}
          onChange={event => onChange(item.key, copiesOf(event.target.value))}/>
        <button type="button" className="audit-label-remove" onClick={() => onRemove(item.key)} aria-label={`Quitar ${item.product.code}`}><Trash2 size={15}/></button>
      </li>)}
    </ul>}
    <div className="audit-label-tray-bar">
      <button type="button" className="audit-label-tray-toggle" aria-expanded={open} onClick={() => setOpen(value => !value)}>
        <Tag size={16}/><b>{total} {total === 1 ? 'etiqueta' : 'etiquetas'} en cola</b><small>{items.length} {items.length === 1 ? 'producto' : 'productos'} · {open ? 'Ocultar' : 'Ver detalle'}</small>
      </button>
      <button type="button" className="secondary compact-btn" disabled={busy} onClick={onClear}>Vaciar</button>
      <button type="button" className="primary" disabled={busy} onClick={() => onPrint(items)}><Printer size={16}/> {busy ? 'Imprimiendo…' : 'Imprimir…'}</button>
    </div>
  </section>;
}

// Formulario de impresión: medida de la etiqueta (la del rollo cargado en la impresora), borde y vista previa
// de lo que se enviará. La medida elegida queda como predeterminada, también para Etiquetas QR.
export function AuditLabelPrintDialog({ items, onClose, onPrint }) {
  const dialog = useRef(null);
  const initial = useRef(readLabelSettings()).current;
  const [draft, setDraft] = useState({ width: String(initial.width), height: String(initial.height) });
  const [frame, setFrame] = useState(initial.frame);
  const [index, setIndex] = useState(0);
  const saved = useRef(savedSizes()).current;
  const width = Number(draft.width);
  const height = Number(draft.height);
  const valid = draft.width !== '' && draft.height !== '' && isValidLabelSize(width, height);
  const lastValid = useRef(initial);
  if (valid) lastValid.current = { width, height };
  const settings = { ...lastValid.current, frame };
  // Solo se arma la etiqueta que se ve: con muchas en la cola, cambiar la medida sigue siendo inmediato.
  const position = Math.min(index, items.length - 1);
  const { labels: [current], logo, error } = useLabelArtwork([items[position]], settings);
  const copies = items.reduce((total, item) => total + item.quantity, 0);
  const currentKey = valid ? sizeKey(width, height) : '';
  const presetKeys = new Set(LABEL_PRESETS.flatMap(group => group.sizes).map(item => sizeKey(item.width, item.height)));
  const savedOnly = saved.filter(item => !presetKeys.has(sizeKey(item.width, item.height)));
  const choose = item => setDraft({ width: String(item.width), height: String(item.height) });

  useEffect(() => { dialog.current?.showModal(); }, []);

  function submit(event) {
    event.preventDefault();
    if (!valid || error) return;
    const chosen = { width, height, frame };
    writeStorage(LABEL_STORAGE.size, { width, height });
    writeStorage(LABEL_STORAGE.frame, frame);
    onPrint(chosen);
  }

  const sizeOption = item => {
    const key = sizeKey(item.width, item.height);
    return <button type="button" key={key} aria-pressed={currentKey === key} className={currentKey === key ? 'active' : ''} onClick={() => choose(item)}>
      <span className="label-size-thumb" aria-hidden="true"><i style={{ width: item.width * 22 / Math.max(item.width, item.height), height: item.height * 22 / Math.max(item.width, item.height) }}/></span>
      <span><b>{formatMm(item.width)} × {formatMm(item.height)}</b><small>{item.name || 'Guardada'}</small></span>
    </button>;
  };

  return <dialog ref={dialog} className="audit-label-dialog audit-label-print-dialog" aria-labelledby="audit-label-print-title"
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <form onSubmit={submit}>
      <header>
        <span className="audit-heading-icon"><Printer size={18}/></span>
        <div><h3 id="audit-label-print-title">Enviar a imprimir</h3>
          <p>{copies} {copies === 1 ? 'etiqueta' : 'etiquetas'} · {items.length} {items.length === 1 ? 'producto' : 'productos'}</p></div>
        <button type="button" className="audit-label-close" onClick={onClose} aria-label="Cerrar"><X size={18}/></button>
      </header>

      <div className="audit-label-body">
        <div className="audit-label-options">
          <div className="label-size-group">
            <span className="label-size-group-title"><Ruler size={14}/> Dimensiones de la etiqueta</span>
            <div className="audit-label-dimensions">
              <label className="label-dimension"><span>Ancho</span>
                <input type="number" inputMode="decimal" min={MIN_LABEL_MM} max={MAX_LABEL_MM} step="0.5" required value={draft.width} autoFocus
                  aria-invalid={!valid && draft.width !== '' ? 'true' : undefined} onChange={event => setDraft(value => ({ ...value, width: event.target.value }))}/>
                <em>mm</em></label>
              <button type="button" className="label-rotate" onClick={() => setDraft(value => ({ width: value.height, height: value.width }))}
                aria-label="Intercambiar ancho y alto" title="Intercambiar ancho y alto"><ArrowLeftRight size={16}/></button>
              <label className="label-dimension"><span>Alto</span>
                <input type="number" inputMode="decimal" min={MIN_LABEL_MM} max={MAX_LABEL_MM} step="0.5" required value={draft.height}
                  aria-invalid={!valid && draft.height !== '' ? 'true' : undefined} onChange={event => setDraft(value => ({ ...value, height: event.target.value }))}/>
                <em>mm</em></label>
            </div>
            {valid
              ? <p className="label-size-summary">{sizeText({ width, height })} · {orientationOf(width, height)}</p>
              : <p className="label-size-error" role="alert">Ingresa un ancho y un alto entre {MIN_LABEL_MM} y {MAX_LABEL_MM} mm.</p>}
          </div>
          {LABEL_PRESETS.map(group => <div className="label-size-group" key={group.group}>
            <span className="label-size-group-title">{group.group}</span>
            <div className="label-size-options">{group.sizes.map(sizeOption)}</div>
          </div>)}
          {savedOnly.length > 0 && <div className="label-size-group">
            <span className="label-size-group-title">Medidas guardadas</span>
            <div className="label-size-options">{savedOnly.map(sizeOption)}</div>
          </div>}
          <label className="label-frame-toggle"><input type="checkbox" checked={frame} onChange={event => setFrame(event.target.checked)}/> Borde exterior redondeado</label>
          <PrinterCalibration width={settings.width} height={settings.height} disabled={!valid}/>
        </div>

        <div className="audit-label-preview" aria-label="Vista previa de impresión">
          {current && <LabelPreview label={current} logo={logo} settings={settings} maxHeight={240}/>}
          {items.length > 1 && <div className="audit-label-pager">
            <button type="button" className="audit-label-close" disabled={index === 0} onClick={() => setIndex(value => value - 1)} aria-label="Etiqueta anterior"><ChevronLeft size={16}/></button>
            <span>{items[position].product.code} · {position + 1} de {items.length}</span>
            <button type="button" className="audit-label-close" disabled={position >= items.length - 1} onClick={() => setIndex(value => value + 1)} aria-label="Etiqueta siguiente"><ChevronRight size={16}/></button>
          </div>}
          <PrintChecklist width={settings.width} height={settings.height}/>
          {error && <p className="label-error" role="alert">{error}</p>}
        </div>
      </div>

      <footer>
        <button type="button" className="secondary" onClick={onClose}>Cancelar</button>
        <button type="submit" className="primary" disabled={!valid || Boolean(error)}><Printer size={16}/> Enviar a imprimir</button>
      </footer>
    </form>
  </dialog>;
}

// Trabajo de impresión: arma las etiquetas, espera la fuente y los QR, abre la impresión y avisa al terminar.
export function AuditLabelPrintJob({ items, settings, onPrinted, onFailed }) {
  const { labels, logo, error, ready } = useLabelArtwork(items, settings);
  const calibration = useRef(readCalibration()).current;
  const started = useRef(false);
  const fontsReady = useFontsSettled();

  useEffect(() => {
    if (error) { onFailed(error); return; }
    if (!ready || !fontsReady || started.current) return;
    started.current = true;
    printWhenReady().then(() => onPrinted(items), failure => onFailed(failure.message));
  }, [ready, error, fontsReady]); // eslint-disable-line react-hooks/exhaustive-deps

  return <LabelPrintSheet labels={labels} logo={logo} settings={settings} calibration={calibration}/>;
}
