import React, { useEffect, useRef, useState } from 'react';
import { Check, Crosshair, Printer, RotateCcw } from 'lucide-react';
import {
  CALIBRATION_LIMITS, CalibrationArtwork, NO_CALIBRATION, PrintPages, calibrationReference, isCalibrated,
  printWhenReady, saveCalibration, useCalibration
} from './labelPrint';

// Precisión de impresión: guía para la ventana de impresión y calibración de la impresora de este equipo.
// El documento siempre sale a la medida exacta; la calibración corrige lo que agrega el driver de la impresora.

const formatMm = value => Number(value).toLocaleString('es-PE', { maximumFractionDigits: 2 });
const percent = factor => `${factor >= 1 ? '+' : '−'}${Math.abs((factor - 1) * 100).toLocaleString('es-PE', { maximumFractionDigits: 2 })} %`;
const toNumber = value => Number(String(value).replace(',', '.'));

export function PrintChecklist({ width, height }) {
  return <div className="label-print-checklist">
    <b>Para que salga a {formatMm(width)} × {formatMm(height)} mm exactos, en la ventana de impresión:</b>
    <ol>
      <li>Elige la impresora de etiquetas, con papel de <strong>{formatMm(width)} × {formatMm(height)} mm</strong> en sus preferencias.</li>
      <li>Márgenes: <strong>Ninguno</strong>.</li>
      <li>Escala: <strong>100 %</strong> (Predeterminada). No uses «Ajustar a la página».</li>
    </ol>
    <small>Recomendado: Chrome o Edge, que respetan la medida de página de la etiqueta.</small>
  </div>;
}

function calibrationSummary(calibration) {
  if (!isCalibrated(calibration)) return 'Sin calibrar: se imprime sin corrección.';
  const parts = [];
  if (calibration.scaleX !== 1) parts.push(`ancho ${percent(calibration.scaleX)}`);
  if (calibration.scaleY !== 1) parts.push(`alto ${percent(calibration.scaleY)}`);
  if (calibration.offsetX) parts.push(`${formatMm(calibration.offsetX)} mm a la ${calibration.offsetX > 0 ? 'derecha' : 'izquierda'}`);
  if (calibration.offsetY) parts.push(`${formatMm(Math.abs(calibration.offsetY))} mm hacia ${calibration.offsetY > 0 ? 'abajo' : 'arriba'}`);
  return `Corrección activa: ${parts.join(' · ')}.`;
}

// Imprime la hoja de prueba con la corrección vigente: lo que se mida después ajusta sobre esa corrección.
function CalibrationPrintJob({ settings, calibration, onDone }) {
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    printWhenReady().finally(onDone);
    // Se imprime una sola vez al montar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <PrintPages settings={settings} calibration={calibration}>
    <CalibrationArtwork width={settings.width} height={settings.height}/>
  </PrintPages>;
}

export function PrinterCalibration({ width, height, disabled = false }) {
  const calibration = useCalibration();
  const reference = calibrationReference(width, height);
  const [printing, setPrinting] = useState(false);
  const [printed, setPrinted] = useState(false);
  const [measured, setMeasured] = useState({ horizontal: '', vertical: '', left: '', top: '' });
  const [message, setMessage] = useState(null);

  useEffect(() => { setMeasured({ horizontal: '', vertical: '', left: '', top: '' }); setMessage(null); }, [width, height]);

  function apply(event) {
    event.preventDefault();
    const values = Object.fromEntries(Object.entries(measured).map(([key, value]) => [key, value === '' ? null : toNumber(value)]));
    if (Object.values(values).some(value => value !== null && !(Number.isFinite(value) && value >= 0))) {
      setMessage({ tone: 'error', text: 'Revisa las medidas: usa números en milímetros, por ejemplo 59,5.' });
      return;
    }
    if (Object.values(values).every(value => value === null)) {
      setMessage({ tone: 'error', text: 'Escribe al menos una medida de la hoja de prueba.' });
      return;
    }
    const next = {
      scaleX: values.horizontal ? calibration.scaleX * reference.horizontal / values.horizontal : calibration.scaleX,
      scaleY: values.vertical ? calibration.scaleY * reference.vertical / values.vertical : calibration.scaleY,
      offsetX: values.left !== null ? calibration.offsetX + reference.margin - values.left : calibration.offsetX,
      offsetY: values.top !== null ? calibration.offsetY + reference.margin - values.top : calibration.offsetY
    };
    const [minScale, maxScale] = CALIBRATION_LIMITS.scale;
    const [minOffset, maxOffset] = CALIBRATION_LIMITS.offset;
    if ([next.scaleX, next.scaleY].some(value => value < minScale || value > maxScale)) {
      setMessage({ tone: 'error', text: `La diferencia supera el 10 %: no es un desvío de la impresora sino de configuración. Revisa que el papel sea de ${formatMm(width)} × ${formatMm(height)} mm y la escala 100 %, y vuelve a imprimir la prueba.` });
      return;
    }
    if ([next.offsetX, next.offsetY].some(value => value < minOffset || value > maxOffset)) {
      setMessage({ tone: 'error', text: 'El corrimiento supera 5 mm: revisa cómo está cargado el rollo y los márgenes (Ninguno) antes de calibrar.' });
      return;
    }
    const rounded = {
      scaleX: Math.round(next.scaleX * 10000) / 10000, scaleY: Math.round(next.scaleY * 10000) / 10000,
      offsetX: Math.round(next.offsetX * 100) / 100, offsetY: Math.round(next.offsetY * 100) / 100
    };
    saveCalibration(rounded);
    setMeasured({ horizontal: '', vertical: '', left: '', top: '' });
    setPrinted(false);
    setMessage({ tone: 'ok', text: 'Corrección guardada para este equipo. Imprime otra prueba para confirmar que ya mide exacto.' });
  }

  function reset() {
    saveCalibration(NO_CALIBRATION);
    setMessage({ tone: 'ok', text: 'Se quitó la corrección: se imprime sin ajuste.' });
  }

  const field = (key, label, expected) => <label className="label-calibration-field" key={key}>
    <span>{label}</span>
    <span className="label-calibration-input">
      <input type="text" inputMode="decimal" value={measured[key]} placeholder={formatMm(expected)} disabled={disabled}
        onChange={event => setMeasured(current => ({ ...current, [key]: event.target.value }))}/><em>mm</em>
    </span>
    <small>debe medir {formatMm(expected)}</small>
  </label>;

  return <details className="label-calibration-panel">
    <summary>
      <Crosshair size={15}/><span><b>Calibración de la impresora</b><small>{calibrationSummary(calibration)}</small></span>
      {isCalibrated(calibration) && <em className="label-calibration-state"><Check size={12}/> Calibrada</em>}
    </summary>
    <div className="label-calibration-body">
      <p>Imprime la hoja de prueba, mide con una regla las líneas y los márgenes del recuadro, y escribe lo que mide en papel.
        La corrección se guarda en este equipo y se aplica a todas las etiquetas de inventario.</p>
      <div className="label-calibration-actions">
        <button type="button" className="secondary compact-btn" disabled={disabled || printing}
          onClick={() => setPrinting(true)}><Printer size={14}/> Imprimir hoja de prueba</button>
        {isCalibrated(calibration) && <button type="button" className="secondary compact-btn" disabled={disabled} onClick={reset}><RotateCcw size={14}/> Quitar corrección</button>}
      </div>
      <form className="label-calibration-form" onSubmit={apply}>
        <div className="label-calibration-grid">
          {field('horizontal', 'Regla horizontal', reference.horizontal)}
          {field('vertical', 'Regla vertical', reference.vertical)}
          {field('left', 'Margen izquierdo', reference.margin)}
          {field('top', 'Margen superior', reference.margin)}
        </div>
        <button type="submit" className="primary compact-btn" disabled={disabled}>{printed ? 'Aplicar medidas' : 'Aplicar corrección'}</button>
      </form>
      {message && <p className={`label-calibration-message ${message.tone}`} role={message.tone === 'error' ? 'alert' : 'status'}>{message.text}</p>}
    </div>
    {printing && <CalibrationPrintJob settings={{ width, height }} calibration={calibration}
      onDone={() => { setPrinting(false); setPrinted(true); }}/>}
  </details>;
}
