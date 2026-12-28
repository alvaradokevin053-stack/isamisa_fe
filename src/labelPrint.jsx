import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ClipboardList, MapPin, QrCode } from 'lucide-react';
import QRCode from 'qrcode';
import { getQrPayload } from './inventoryLabels';
import { computeLabelLayout, isValidLabelSize, loadMonochromeLogo, resetTextMeasurements } from './labelLayout';
import './labels.css';

// Diseño, medida e impresión de las etiquetas de inventario, compartidos por el módulo Etiquetas QR y la toma de
// inventario: una etiqueta impresa durante el conteo es igual a la del módulo y se escanea de la misma forma.

export const LABEL_STORAGE = {
  size: 'isamisa:labels:size', saved: 'isamisa:labels:saved-sizes', frame: 'isamisa:labels:frame', calibration: 'isamisa:labels:calibration'
};

export function readStorage(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value ?? fallback;
  } catch {
    return fallback;
  }
}

export function writeStorage(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* almacenamiento no disponible */ }
}

export const mm = value => `${value}mm`;
const place = box => ({ left: mm(box.x), top: mm(box.y), width: mm(box.width), height: mm(box.height) });

// Medida y borde elegidos en el módulo Etiquetas QR (o 100 × 50 mm con borde, si aún no se eligió).
export function readLabelSettings() {
  const saved = readStorage(LABEL_STORAGE.size, null);
  const size = isValidLabelSize(saved?.width, saved?.height) ? { width: Number(saved.width), height: Number(saved.height) } : { width: 100, height: 50 };
  return { ...size, frame: readStorage(LABEL_STORAGE.frame, true) !== false };
}

// Las medidas de texto dependen de la fuente: se recalculan cuando Montserrat termina de cargar.
export function useLabelFonts() {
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

// `locationKind` 'rq': el recuadro de ubicación muestra el N° de RQ (mismo recuadro y medidas, otro ícono).
// Los despachos usan la misma etiqueta con otros títulos: `skuLabel` (BULTO), `unitLabel` (ORIGEN) y, sobre la
// descripción, `heading` (DESTINO) con `headingNote` a la derecha, y `qrNote` (fecha de emisión) debajo del QR.
export function LabelArtwork({ layout, code, unit, location, locationKind, qrCode, logo, skuLabel = 'SKU', unitLabel = 'U.M.',
  heading = '', headingNote = '', qrNote = '', locationLabel = '', qrAlt = '' }) {
  const border = mm(layout.stroke);
  const radius = mm(layout.radius);
  const { description, sku } = layout;
  const LocationIcon = locationKind === 'rq' ? ClipboardList : MapPin;
  return <article className="label-sheet" data-orientation={layout.orientation}
    style={{ width: mm(layout.width), height: mm(layout.height) }}>
    {layout.frame && <div className="label-frame" style={{ ...place(layout.frame), borderWidth: mm(layout.stroke * 1.3), borderRadius: mm(layout.frame.radius) }}/>}
    <div className="label-logo" style={place(layout.logo)}>{logo && <img src={logo} alt="Grupo Isamisa"/>}</div>
    <div className="label-box label-sku" style={{ ...place(sku.box), borderWidth: border, borderRadius: radius }}>
      <small style={{ fontSize: mm(sku.caption) }}>{skuLabel}</small>
      <b style={{ fontSize: mm(sku.value) }}>{code}</b>
    </div>
    <div className="label-rule" style={place(layout.rule)}/>
    {layout.heading && heading && <div className="label-heading"
      style={{ left: mm(layout.heading.x), top: mm(layout.heading.y), width: mm(layout.heading.width), fontSize: mm(layout.heading.size) }}>
      <span>{heading}</span>{headingNote && <span>{headingNote}</span>}
    </div>}
    <div className="label-accent" style={place(description.accent)}/>
    <strong className="label-description" style={{ left: mm(description.x), top: mm(description.y), fontSize: mm(description.size), lineHeight: description.lineHeight }}>
      {description.lines.map((line, index) => <span key={index}>{line}</span>)}
    </strong>
    <div className="label-box label-unit" style={{ ...place(layout.unit.box), borderWidth: border, borderRadius: radius, padding: mm(layout.unit.padding) }}>
      <small style={{ fontSize: mm(layout.unit.caption) }}>{unitLabel}</small>
      <b style={{ fontSize: mm(layout.unit.value) }}>{unit || '—'}</b>
    </div>
    {locationLabel && layout.location.caption
      ? <div className="label-box label-location label-location-titled" style={{ ...place(layout.location.box), borderWidth: border, borderRadius: radius, padding: mm(layout.location.padding) }}>
        <small style={{ fontSize: mm(layout.location.caption) }}>{locationLabel}</small>
        <b style={{ fontSize: mm(layout.location.value) }}>{location || '—'}</b>
      </div>
      : <div className="label-box label-location" style={{ ...place(layout.location.box), borderWidth: border, borderRadius: radius, padding: mm(layout.location.padding) }}>
        <LocationIcon style={{ width: mm(layout.location.pin), height: mm(layout.location.pin) }} strokeWidth={2.4} aria-hidden="true"/>
        <b style={{ fontSize: mm(layout.location.value) }}>{location || '—'}</b>
      </div>}
    {qrCode
      ? <img className="label-qr" src={qrCode} alt={qrAlt || `QR del producto ${code}`} style={place(layout.qr)}/>
      : <div className="label-qr label-qr-pending" style={place(layout.qr)}><QrCode/></div>}
    {layout.qrNote && qrNote && <div className="label-qr-note"
      style={{ left: mm(layout.qrNote.x), top: mm(layout.qrNote.y), width: mm(layout.qrNote.width), fontSize: mm(layout.qrNote.size) }}>{qrNote}</div>}
  </article>;
}

export function useLabelLogo() {
  const [logo, setLogo] = useState('');
  useEffect(() => { let active = true; loadMonochromeLogo().then(src => { if (active) setLogo(src); }); return () => { active = false; }; }, []);
  return logo;
}

// QR de la etiqueta: corrección alta (Q, recupera hasta 25 % dañado: rayones, arrugas, tinta térmica gastada) cuando
// no agranda el código; si lo agranda, M. Margen blanco de 2 módulos: la etiqueta ya deja espacio libre alrededor.
const QR_MARGIN = 2;
export function qrLevel(payload) {
  try {
    const medium = QRCode.create(payload, { errorCorrectionLevel: 'M' }).version;
    return QRCode.create(payload, { errorCorrectionLevel: 'Q' }).version <= Math.max(2, medium) ? 'Q' : 'M';
  } catch {
    return 'M';
  }
}

export async function qrImage(payload) {
  const svg = await QRCode.toString(payload, {
    type: 'svg', errorCorrectionLevel: qrLevel(payload), margin: QR_MARGIN, color: { dark: '#000000', light: '#ffffff' }
  });
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// Etiquetas listas para imprimir: diseño de cada producto y su QR, para la medida y el borde elegidos.
// `items` son { key, product: { code, description, unit }, location: { code }, quantity }.
export function useLabelArtwork(items, settings) {
  const fontVersion = useLabelFonts();
  const logo = useLabelLogo();
  const [codes, setCodes] = useState({});
  const [error, setError] = useState('');
  const payloads = [...new Set(items.map(item => getQrPayload(item.product, item.location)))];
  const payloadKey = payloads.join('\n');
  useEffect(() => {
    let active = true;
    setError('');
    Promise.all(payloads.map(async payload => [payload, codes[payload] || await qrImage(payload)]))
      .then(entries => { if (active) setCodes(Object.fromEntries(entries)); })
      .catch(failure => { if (active) setError(`No se pudo generar el QR: ${failure.message}`); });
    return () => { active = false; };
    // Los QR ya generados se reutilizan; solo se recalcula cuando cambian los contenidos.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payloadKey]);
  const labels = items.map(item => ({
    ...item,
    qr: codes[getQrPayload(item.product, item.location)],
    layout: computeLabelLayout({ width: settings.width, height: settings.height, frame: settings.frame, code: item.product.code,
      description: item.product.description, unit: item.product.unit, location: item.location.code, locationKind: item.location.kind })
  }));
  return { labels, logo, error, ready: labels.every(label => label.qr), fontVersion };
}

// ---------- Impresión exacta ----------
// La hoja se imprime en milímetros: cada etiqueta es una página de @page con la medida elegida y márgenes cero.
// Para que el resultado físico sea esa medida:
// - nada puede ser más ancho que la página (el navegador encogería toda la impresión para que quepa);
// - cada página se recorta a su medida, así un desplazamiento de calibración no agranda la hoja;
// - la caja de cada página mide 0,02 mm menos que la hoja: absorbe el redondeo de mm a píxeles que, si no,
//   empuja una hoja en blanco entre etiquetas. Es menos que un punto de la impresora (0,085 mm a 300 ppp)
//   y el diseño de la etiqueta conserva su medida completa.
const PAGE_ROUNDING_MM = 0.02;

export const NO_CALIBRATION = { scaleX: 1, scaleY: 1, offsetX: 0, offsetY: 0 };
export const CALIBRATION_LIMITS = { scale: [0.9, 1.1], offset: [-5, 5] };
const within = (value, [min, max], fallback) => Number.isFinite(value) && value >= min && value <= max ? value : fallback;

// Corrección propia de la impresora de este equipo (cada driver estira o corre la imagen un poco distinto).
export function readCalibration() {
  const saved = readStorage(LABEL_STORAGE.calibration, null) || {};
  return {
    scaleX: within(Number(saved.scaleX), CALIBRATION_LIMITS.scale, 1),
    scaleY: within(Number(saved.scaleY), CALIBRATION_LIMITS.scale, 1),
    offsetX: within(Number(saved.offsetX), CALIBRATION_LIMITS.offset, 0),
    offsetY: within(Number(saved.offsetY), CALIBRATION_LIMITS.offset, 0)
  };
}

export const isCalibrated = calibration => calibration.scaleX !== 1 || calibration.scaleY !== 1 || calibration.offsetX !== 0 || calibration.offsetY !== 0;

const CALIBRATION_EVENT = 'isamisa:labels:calibration';
export function saveCalibration(calibration) {
  writeStorage(LABEL_STORAGE.calibration, calibration);
  window.dispatchEvent(new Event(CALIBRATION_EVENT));
}

export function useCalibration() {
  const [calibration, setCalibration] = useState(readCalibration);
  useEffect(() => {
    const update = () => setCalibration(readCalibration());
    window.addEventListener(CALIBRATION_EVENT, update);
    window.addEventListener('storage', update);
    return () => { window.removeEventListener(CALIBRATION_EVENT, update); window.removeEventListener('storage', update); };
  }, []);
  return calibration;
}

// Se imprime con la fuente de la etiqueta ya medida; si no carga en 1,5 s, con la de respaldo.
export function useFontsSettled() {
  const fontVersion = useLabelFonts();
  const [waiting, setWaiting] = useState(Boolean(document.fonts?.load));
  useEffect(() => { const timer = setTimeout(() => setWaiting(false), 1500); return () => clearTimeout(timer); }, []);
  return fontVersion > 0 || !waiting;
}

// Abre la impresión cuando la hoja está completa: fuentes cargadas e imágenes (QR y logo) decodificadas;
// si no, el navegador puede capturar la hoja con un QR en blanco.
export async function printWhenReady() {
  const frame = () => new Promise(resolve => requestAnimationFrame(() => resolve()));
  await frame();
  const images = [...document.querySelectorAll('.label-print-root img')];
  const decoded = Promise.all(images.map(image => image.decode ? image.decode().catch(() => {}) : Promise.resolve()));
  const fonts = document.fonts?.ready ?? Promise.resolve();
  await Promise.race([Promise.all([decoded, fonts]), new Promise(resolve => setTimeout(resolve, 3000))]);
  await frame();
  await frame();
  window.print();
}

const calibrationTransform = calibration => isCalibrated(calibration)
  ? `translate(${calibration.offsetX}mm, ${calibration.offsetY}mm) scale(${calibration.scaleX}, ${calibration.scaleY})` : undefined;

// Páginas de impresión: una por etiqueta, con la medida exacta. Cuelga de <body> (ver @media print en styles.css).
export function PrintPages({ settings, calibration = NO_CALIBRATION, children }) {
  const width = Number(settings.width);
  const height = Number(settings.height);
  const transform = calibrationTransform(calibration);
  return createPortal(<div className="label-print-area label-print-root" aria-hidden="true">
    <style>{`@media print {
  @page { size: ${width}mm ${height}mm; margin: 0; }
  html, body { width: ${width}mm !important; min-width: 0 !important; max-width: none !important; height: auto !important; min-height: 0 !important; margin: 0 !important; padding: 0 !important; transform: none !important; zoom: 1 !important; }
  .label-print-root .label-page { width: ${width}mm; height: ${height - PAGE_ROUNDING_MM}mm; }
}`}</style>
    {React.Children.map(children, child => <div className="label-page">
      <div className="label-page-content" style={{ width: mm(width), height: mm(height), transform }}>{child}</div>
    </div>)}
  </div>, document.body);
}

// Hoja de etiquetas: cada etiqueta se repite según sus copias. Un despacho trae `pages`: una etiqueta distinta por
// bulto (1/N, 2/N…), cada una con su diseño, su QR y sus textos (`art`).
export function LabelPrintSheet({ labels, logo, settings, calibration }) {
  return <PrintPages settings={settings} calibration={calibration}>
    {labels.flatMap(label => label.pages
      ? label.pages.map((page, index) => <LabelArtwork key={`${label.key}-${index}`} {...page.art} layout={page.layout} qrCode={page.qr} logo={logo}/>)
      : Array.from({ length: label.quantity }, (_, index) =>
      <LabelArtwork key={`${label.key}-${index}`} layout={label.layout} code={label.product.code} unit={label.product.unit}
        location={label.location.code} locationKind={label.location.kind} qrCode={label.qr} logo={logo}/>))}
  </PrintPages>;
}

// ---------- Prueba de calibración ----------
// Medidas de referencia de la hoja de prueba: una regla horizontal y una vertical de largo conocido y
// un recuadro a 2 mm de los bordes. Se miden con una regla sobre la etiqueta impresa.
export const CALIBRATION_MARGIN = 2;
export function calibrationReference(width, height) {
  const ruler = space => Math.max(10, Math.floor((space - 2 * (CALIBRATION_MARGIN + 3)) / 10) * 10);
  return { horizontal: ruler(width), vertical: ruler(height), margin: CALIBRATION_MARGIN };
}

export function CalibrationArtwork({ width, height }) {
  const { horizontal, vertical, margin } = calibrationReference(width, height);
  const x0 = margin + 3;
  const y0 = margin + 3;
  const ticks = (length, draw) => Array.from({ length: length + 1 }, (_, mmIndex) => draw(mmIndex, mmIndex % 10 === 0 ? 3 : mmIndex % 5 === 0 ? 2 : 1));
  const text = Math.max(1.6, Math.min(3, height / 18));
  return <svg className="label-calibration" width={mm(width)} height={mm(height)} viewBox={`0 0 ${width} ${height}`} xmlns="http://www.w3.org/2000/svg">
    <rect x="0" y="0" width={width} height={height} fill="#fff"/>
    <rect x={margin} y={margin} width={width - 2 * margin} height={height - 2 * margin} fill="none" stroke="#000" strokeWidth="0.2"/>
    <g stroke="#000" strokeWidth="0.15">
      <line x1={x0} y1={y0} x2={x0 + horizontal} y2={y0} strokeWidth="0.3"/>
      {ticks(horizontal, (index, size) => <line key={`h${index}`} x1={x0 + index} y1={y0} x2={x0 + index} y2={y0 + size}/>)}
      <line x1={x0} y1={y0} x2={x0} y2={y0 + vertical} strokeWidth="0.3"/>
      {ticks(vertical, (index, size) => <line key={`v${index}`} x1={x0} y1={y0 + index} x2={x0 + size} y2={y0 + index}/>)}
      <line x1={width / 2 - 3} y1={height / 2} x2={width / 2 + 3} y2={height / 2}/>
      <line x1={width / 2} y1={height / 2 - 3} x2={width / 2} y2={height / 2 + 3}/>
    </g>
    <g fontFamily="Arial, sans-serif" fontWeight="700" fill="#000">
      <text x={x0 + horizontal} y={y0 + 3 + text} fontSize={text} textAnchor="end">{horizontal} mm</text>
      <text x={x0 + 4} y={y0 + vertical} fontSize={text}>{vertical} mm</text>
      <text x={width - margin - 1.5} y={height - margin - 1.5 - text * 1.2} fontSize={text} textAnchor="end">Prueba de calibración</text>
      <text x={width - margin - 1.5} y={height - margin - 1.5} fontSize={text * 0.85} fontWeight="400" textAnchor="end">{width} × {height} mm · recuadro a {margin} mm del borde</text>
    </g>
  </svg>;
}

