import { useEffect, useState } from 'react';
import { api } from './api';

const photoEvent = 'isamisa-catalog-photo-change';

export function notifyProductPhotos(productId) {
  window.dispatchEvent(new CustomEvent(photoEvent, { detail: productId }));
  try { localStorage.setItem(photoEvent, JSON.stringify({ productId, timestamp: Date.now() })); } catch {}
}

export function useProductPhotos(productId, enabled = true) {
  const [result, setResult] = useState({});

  useEffect(() => {
    if (!enabled || !productId) return;
    let request;
    function load() {
      request?.abort();
      const controller = new AbortController();
      request = controller;
      setResult({ productId, photos: null, error: '' });
      api(`/api/products/${productId}/photos`, { signal: controller.signal })
        .then(photos => { if (!controller.signal.aborted) setResult({ productId, photos, error: '' }); })
        .catch(error => { if (!controller.signal.aborted) setResult({ productId, photos: null, error: error.message }); });
    }
    function localChange(event) {
      if (String(event.detail) === String(productId)) load();
    }
    function elsewhere(event) {
      if (event.key === photoEvent && event.newValue) localChange({ detail: JSON.parse(event.newValue).productId });
    }
    load();
    window.addEventListener(photoEvent, localChange);
    window.addEventListener('storage', elsewhere);
    return () => {
      request?.abort();
      window.removeEventListener(photoEvent, localChange);
      window.removeEventListener('storage', elsewhere);
    };
  }, [productId, enabled]);

  return enabled && result.productId === productId ? result : { photos: null, error: '' };
}
