import React, { useEffect, useRef, useState } from 'react';
import { Camera, ScanLine } from 'lucide-react';

export default function InventoryScanner({ onScan, onClose, title = 'Escanear producto', subtitle = '',
  inputLabel = 'Código de etiqueta o SKU', submitLabel = 'Buscar producto', placeholder = 'Código o SKU' }) {
  const dialog = useRef(null);
  const video = useRef(null);
  const lastRead = useRef({ value: '', time: 0 });
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState('');
  const [camera, setCamera] = useState('starting');
  const [attempt, setAttempt] = useState(0);
  const [readingPhoto, setReadingPhoto] = useState(false);

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
  }, []);

  useEffect(() => {
    let active = true;
    let stream;
    let controls;
    const preview = video.current;
    const stop = () => {
      if (controls) controls.stop();
      else stream?.getTracks().forEach(track => track.stop());
    };

    async function start() {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setCamera('unavailable');
        setProblem('Cámara en vivo no disponible sin HTTPS. Usa “Tomar foto de etiqueta”.');
        return;
      }
      try {
        const { BrowserMultiFormatReader } = await import('@zxing/browser');
        if (!active) return;
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
        if (!active) { stop(); return; }
        controls = await new BrowserMultiFormatReader().decodeFromStream(stream, preview, result => {
          if (!active || !result) return;
          const value = result.getText();
          const time = Date.now();
          if (value === lastRead.current.value && time - lastRead.current.time < 1400) return;
          lastRead.current = { value, time };
          Promise.resolve(onScan(value)).then(message => { if (active) setProblem(message || ''); });
        });
        if (!active) { stop(); return; }
        setCamera('ready');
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
  }, [attempt, onScan]);

  async function readPhoto(event) {
    const photo = event.target.files?.[0];
    event.target.value = '';
    if (!photo) return;
    setReadingPhoto(true);
    setProblem('');
    const url = URL.createObjectURL(photo);
    try {
      const { BrowserMultiFormatReader } = await import('@zxing/browser');
      const result = await new BrowserMultiFormatReader().decodeFromImageUrl(url);
      const message = await onScan(result.getText());
      if (dialog.current?.open) setProblem(message || '');
    } catch {
      if (dialog.current?.open) setProblem('No se encontró un código legible. Acerca la etiqueta e inténtalo de nuevo.');
    } finally {
      URL.revokeObjectURL(url);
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
      <span className="audit-scanner-frame" aria-hidden="true"/>
    </div>
    {camera === 'starting' && <p role="status" className="muted">Preparando cámara…</p>}
    {problem && <p role="alert" className="audit-scan-error">{problem}</p>}
    <form className="audit-scanner-form" onSubmit={async event => { event.preventDefault(); const message = await onScan(code); if (dialog.current?.open) setProblem(message || ''); }}>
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
