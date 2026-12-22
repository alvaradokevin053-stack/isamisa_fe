import React, { useEffect, useRef, useState } from 'react';
import { Camera, Flashlight, FlashlightOff, ScanLine } from 'lucide-react';
import { createFrameReader, readImageFile } from './scanEngine';

// Cámara en alta resolución: un QR pequeño necesita al menos 3 píxeles por módulo para leerse.
const CAMERA = { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } };
const SCAN_INTERVAL = 90;
const REPEAT_WINDOW = 1400;
const TIP_AFTER = 7000;

function zoomSteps(capabilities) {
  const zoom = capabilities?.zoom;
  if (!zoom || !(zoom.max > zoom.min)) return [];
  return [1, 1.5, 2, 3].filter(value => value >= zoom.min && value <= zoom.max);
}

export default function InventoryScanner({ onScan, onClose, title = 'Escanear producto', subtitle = '',
  inputLabel = 'Código de etiqueta o SKU', submitLabel = 'Buscar producto', placeholder = 'Código o SKU' }) {
  const dialog = useRef(null);
  const video = useRef(null);
  const track = useRef(null);
  const lastRead = useRef({ value: '', time: 0 });
  const onScanRef = useRef(onScan);
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState('');
  const [camera, setCamera] = useState('starting');
  const [attempt, setAttempt] = useState(0);
  const [readingPhoto, setReadingPhoto] = useState(false);
  const [zooms, setZooms] = useState([]);
  const [zoom, setZoom] = useState(1);
  const [torch, setTorch] = useState(null);
  const [found, setFound] = useState(false);
  const [tip, setTip] = useState(false);

  useEffect(() => { onScanRef.current = onScan; }, [onScan]);
  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
  }, []);

  useEffect(() => {
    let active = true;
    let stream;
    let timer = 0;
    let tipTimer = 0;
    const preview = video.current;
    const stop = () => {
      clearTimeout(timer);
      clearTimeout(tipTimer);
      stream?.getTracks().forEach(item => item.stop());
      track.current = null;
    };

    async function handle(value) {
      const time = Date.now();
      if (value === lastRead.current.value && time - lastRead.current.time < REPEAT_WINDOW) return;
      lastRead.current = { value, time };
      setFound(true);
      setTip(false);
      setTimeout(() => { if (active) setFound(false); }, 700);
      navigator.vibrate?.(60);
      const message = await onScanRef.current(value);
      if (active) setProblem(message || '');
    }

    async function start() {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setCamera('unavailable');
        setProblem('Cámara en vivo no disponible sin HTTPS. Usa “Tomar foto de etiqueta”.');
        return;
      }
      try {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: CAMERA, audio: false });
        } catch (error) {
          if (error?.name === 'NotAllowedError') throw error;
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
        }
        if (!active) { stop(); return; }
        const [videoTrack] = stream.getVideoTracks();
        track.current = videoTrack;
        const capabilities = videoTrack.getCapabilities?.() || {};
        // Enfoque continuo: sin él, muchas cámaras quedan enfocadas al fondo y la etiqueta cercana sale borrosa.
        if (capabilities.focusMode?.includes('continuous')) {
          await videoTrack.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
        }
        setZooms(zoomSteps(capabilities));
        setZoom(videoTrack.getSettings?.().zoom || 1);
        setTorch(capabilities.torch ? false : null);
        preview.srcObject = stream;
        await preview.play().catch(() => {});
        if (!active) { stop(); return; }
        setCamera('ready');
        tipTimer = setTimeout(() => { if (active) setTip(true); }, TIP_AFTER);

        const readFrame = createFrameReader();
        const loop = async () => {
          if (!active) return;
          const started = performance.now();
          if (preview.readyState >= 2) {
            const value = await readFrame(preview).catch(() => null);
            if (!active) return;
            if (value) await handle(value);
          }
          timer = setTimeout(loop, Math.max(30, SCAN_INTERVAL - (performance.now() - started)));
        };
        loop();
      } catch {
        stop();
        if (active) {
          setCamera('unavailable');
          setProblem('No se pudo acceder a la cámara. Revisa el permiso.');
        }
      }
    }

    void start();
    return () => { active = false; stop(); };
  }, [attempt]);

  async function changeZoom(value) {
    setZoom(value);
    await track.current?.applyConstraints({ advanced: [{ zoom: value }] }).catch(() => {});
  }

  async function toggleTorch() {
    const next = !torch;
    try {
      await track.current?.applyConstraints({ advanced: [{ torch: next }] });
      setTorch(next);
    } catch {
      setTorch(null);
    }
  }

  async function readPhoto(event) {
    const photo = event.target.files?.[0];
    event.target.value = '';
    if (!photo) return;
    setReadingPhoto(true);
    setProblem('');
    try {
      const value = await readImageFile(photo);
      if (!value) throw new Error('sin código');
      const message = await onScanRef.current(value);
      if (dialog.current?.open) setProblem(message || '');
    } catch {
      if (dialog.current?.open) setProblem('No se encontró un código legible en la foto. Toma la foto de cerca, con el código enfocado y sin reflejos.');
    } finally {
      if (dialog.current?.open) setReadingPhoto(false);
    }
  }

  return <dialog ref={dialog} className="audit-camera-modal" aria-labelledby="audit-scanner-title"
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <div className="audit-page-heading">
      <div><h2 id="audit-scanner-title">{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
      <button type="button" className="secondary" onClick={onClose}>Cerrar</button>
    </div>
    <div className="audit-scanner-viewport" hidden={camera === 'unavailable'}>
      <video ref={video} hidden={camera === 'unavailable'} playsInline muted aria-label="Vista de la cámara"/>
      <span className={`audit-scanner-frame${found ? ' found' : ''}`} aria-hidden="true"/>
      {camera === 'ready' && (zooms.length > 0 || torch !== null) && <div className="audit-scanner-controls">
        {zooms.length > 0 && <div className="audit-scanner-zoom" role="radiogroup" aria-label="Zoom de la cámara">
          {zooms.map(value => <button type="button" key={value} role="radio" aria-checked={zoom === value}
            className={zoom === value ? 'selected' : ''} onClick={() => changeZoom(value)}>{value}×</button>)}
        </div>}
        {torch !== null && <button type="button" className={`audit-scanner-torch${torch ? ' on' : ''}`} onClick={toggleTorch}
          aria-pressed={torch} aria-label={torch ? 'Apagar linterna' : 'Encender linterna'}>
          {torch ? <FlashlightOff size={17}/> : <Flashlight size={17}/>}</button>}
      </div>}
    </div>
    {camera === 'starting' && <p role="status" className="muted">Preparando cámara…</p>}
    {camera === 'ready' && tip && !problem && <p role="status" className="audit-scanner-tip">
      ¿No lee? Acerca la etiqueta a 10–15 cm{zooms.length ? ', usa el zoom' : ''}{torch !== null ? ' o enciende la linterna' : ''}, y evita los reflejos.</p>}
    {problem && <p role="alert" className="audit-scan-error">{problem}</p>}
    <form className="audit-scanner-form" onSubmit={async event => { event.preventDefault(); const message = await onScanRef.current(code); if (dialog.current?.open) setProblem(message || ''); }}>
      <label className="field"><span>{inputLabel}</span><input autoFocus value={code}
        autoComplete="off" autoCapitalize="off" onChange={event => setCode(event.target.value)} placeholder={placeholder}/></label>
      <button type="submit" className="primary" disabled={!code.trim()}><ScanLine size={16}/> {submitLabel}</button>
    </form>
    <div className="audit-toolbar-actions">
      {/* capture abre directamente la cámara trasera del teléfono; en computadora abre el selector de archivos. */}
      <label className={`${camera === 'unavailable' ? 'primary' : 'secondary'} audit-scanner-photo`}><Camera size={16}/>{readingPhoto ? 'Leyendo foto…' : 'Tomar foto de etiqueta'}
        <input type="file" accept="image/*" capture="environment" aria-label="Tomar foto de etiqueta" disabled={readingPhoto} onChange={readPhoto}/>
      </label>
      {camera === 'unavailable' && window.isSecureContext && <button type="button" className="secondary" onClick={() => {
        setProblem(''); setCamera('starting'); setAttempt(value => value + 1);
      }}>Reintentar cámara</button>}
    </div>
  </dialog>;
}
