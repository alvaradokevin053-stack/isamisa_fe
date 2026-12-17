const BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
export const apiUrl = path => `${BASE}${path}`;

// FastAPI reports validation errors (422) as a list of fields rather than a message.
function errorMessage(detail, status) {
  if (typeof detail === 'string' && detail) return detail;
  if (Array.isArray(detail)) {
    const fields = [...new Set(detail.map(item => item?.loc?.at(-1)).filter(field => typeof field === 'string'))];
    return `Revisa los datos ingresados${fields.length ? `: ${fields.join(', ')}` : ''}.`;
  }
  return `Error ${status}`;
}

async function failure(response) {
  const body = await response.json().catch(() => null);
  const error = new Error(errorMessage(body?.detail, response.status));
  error.status = response.status;
  return error;
}

export async function api(path, options = {}) {
  const response = await fetch(apiUrl(path), {
    credentials: 'include',
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) }
  });
  if (!response.ok) throw await failure(response);
  return response.status === 204 ? null : response.json();
}

export async function apiUpload(path, body) {
  const response = await fetch(apiUrl(path), {
    method: 'POST',
    credentials: 'include',
    body
  });
  if (!response.ok) throw await failure(response);
  return response.json();
}
