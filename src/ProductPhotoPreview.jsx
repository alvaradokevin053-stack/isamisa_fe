import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { apiUrl } from './api';
import { useProductPhotos } from './productPhotos';

export default function ProductPhotoPreview({ productId, code, name, children }) {
  const anchor = useRef(null);
  const touch = useRef(null);
  const id = useId();
  const [mode, setMode] = useState(null);
  const [position, setPosition] = useState(null);
  const [failedPhoto, setFailedPhoto] = useState(null);
  const { photos, error } = useProductPhotos(productId, Boolean(mode));
  const photo = photos?.[0];

  function show(next) {
    const rect = anchor.current.getBoundingClientRect();
    const top = rect.bottom + 8;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - 230));
    setPosition(top + 220 > window.innerHeight ? { bottom: window.innerHeight - rect.top + 8, left } : { top, left });
    setFailedPhoto(null);
    setMode(next);
  }

  function cancelHold() {
    if (touch.current) clearTimeout(touch.current.timer);
    touch.current = null;
  }

  useEffect(() => cancelHold, []);

  useEffect(() => {
    if (!mode) return;
    function outside(event) { if (!anchor.current?.contains(event.target)) setMode(null); }
    function keydown(event) { if (event.key === 'Escape') setMode(null); }
    function closeOnScroll() { setMode(null); }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', keydown);
    window.addEventListener('scroll', closeOnScroll, true);
    window.addEventListener('resize', closeOnScroll);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', keydown);
      window.removeEventListener('scroll', closeOnScroll, true);
      window.removeEventListener('resize', closeOnScroll);
    };
  }, [mode]);

  return <>
    <button ref={anchor} type="button" className="product-photo-trigger" aria-label={`Vista previa de foto de ${code}`}
      aria-describedby={mode ? id : undefined} aria-expanded={Boolean(mode)}
      onPointerEnter={event => { if (event.pointerType === 'mouse' && mode !== 'pinned') show('hover'); }}
      onPointerLeave={() => setMode(value => value === 'hover' ? null : value)}
      onFocus={event => { if (event.currentTarget.matches(':focus-visible')) show('focus'); }}
      onBlur={() => setMode(value => value === 'focus' ? null : value)}
      onPointerDown={event => {
        if (event.pointerType !== 'touch' && event.pointerType !== 'pen') return;
        const { clientX, clientY } = event;
        touch.current = { clientX, clientY, timer: setTimeout(() => show('pinned'), 430) };
      }}
      onPointerMove={event => {
        const start = touch.current;
        if (start && Math.hypot(start.clientX - event.clientX, start.clientY - event.clientY) > 10) cancelHold();
      }}
      onPointerUp={cancelHold} onPointerCancel={cancelHold}
      onContextMenu={event => { if (touch.current || event.nativeEvent.pointerType === 'touch') event.preventDefault(); }}
      onClick={() => show('pinned')}>
      <b>{code}</b><small>{name}</small>{children}
    </button>
    {mode && position && createPortal(<div id={id} className="product-photo-preview" role="tooltip" style={position}>
      <strong>{code}</strong>
      {photo && failedPhoto !== photo.id ? <img src={apiUrl(photo.url)} alt={`Foto principal de ${name || code}`}
        onError={() => setFailedPhoto(photo.id)}/>
        : <span role="status">{!photos && !error ? 'Consultando foto…' : 'Foto no disponible'}</span>}
    </div>, document.body)}
  </>;
}
