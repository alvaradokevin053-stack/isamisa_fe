import React, { useEffect, useRef, useState } from 'react';
import { Camera, Star, Trash2 } from 'lucide-react';
import { api, apiUrl } from './api';
import { notifyProductPhotos, useProductPhotos } from './productPhotos';

export default function ProductPhotoGallery({ product, editable = false, onClose, onTakePhoto }) {
  const dialog = useRef(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { photos, error: loadError } = useProductPhotos(product.id);

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
  }, []);

  async function change(photo, remove) {
    if (remove && !window.confirm(`¿Retirar esta foto del catálogo de ${product.code}?`)) return;
    setError('');
    setBusy(true);
    try {
      await api(`/api/product-photos/${photo.id}${remove ? '' : '/primary'}`, { method: remove ? 'DELETE' : 'POST' });
      notifyProductPhotos(product.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return <dialog ref={dialog} className="audit-camera-modal catalog-gallery" aria-labelledby="catalog-gallery-title" onCancel={event => {
    event.preventDefault(); if (!busy) onClose();
  }}>
    <div className="audit-page-heading"><div><h2 id="catalog-gallery-title">Fotos de catálogo</h2><p>{product.code} · {product.description}</p></div>
      <div className="audit-toolbar-actions">
        {onTakePhoto && <button type="button" className="primary" disabled={busy} onClick={onTakePhoto}><Camera size={16}/> Tomar foto</button>}
        <button type="button" className="secondary" disabled={busy} onClick={onClose}>Cerrar</button>
      </div></div>
    {(error || loadError) && <p className="audit-scan-error" role="alert">{error || loadError}</p>}
    {!photos && !error && !loadError && <p role="status">Consultando fotos…</p>}
    {photos?.length === 0 && <p>Este SKU aún no tiene fotos de catálogo.</p>}
    {photos?.map(photo => <figure className="catalog-gallery-photo" key={photo.id}>
      <a href={apiUrl(photo.url)} target="_blank" rel="noreferrer" aria-label={`Ampliar foto del catálogo de ${product.code}`}>
        <img src={apiUrl(photo.url)} alt={`Foto de catálogo de ${product.code}`} loading="lazy"/>
      </a>
      <figcaption>
        {photo.is_primary && <strong>Foto principal</strong>}
        {photo.note && <p>{photo.note}</p>}
        {editable && <div className="audit-toolbar-actions">
          {!photo.is_primary && <button type="button" className="secondary compact-btn" disabled={busy} onClick={() => change(photo, false)}><Star size={14}/> Usar como principal</button>}
          <button type="button" className="secondary compact-btn" disabled={busy} onClick={() => change(photo, true)}><Trash2 size={14}/> Retirar foto</button>
        </div>}
      </figcaption>
    </figure>)}
  </dialog>;
}
