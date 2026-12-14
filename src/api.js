const BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
export const apiUrl = path => `${BASE}${path}`;

export async function api(path, options = {}) {
  const response = await fetch(apiUrl(path), {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    const error = new Error(detail.detail || `Error ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return response.status === 204 ? null : response.json();
}

export async function apiUpload(path, body) {
  const response = await fetch(apiUrl(path), {
    method: 'POST',
    credentials: 'include',
    body
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    const error = new Error(detail.detail || `Error ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return response.json();
}
