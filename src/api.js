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

// Un 401 fuera del ingreso significa que la sesión venció (inactividad o cierre desde otro equipo).
export const SESSION_EXPIRED_EVENT = 'isamisa:session-expired';
const AUTH_PATHS = ['/api/auth/login', '/api/auth/logout', '/api/auth/me'];

async function failure(response, path) {
  if (response.status === 401 && !AUTH_PATHS.includes(path) && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
  }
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
  if (!response.ok) throw await failure(response, path);
  return response.status === 204 ? null : response.json();
}

export async function apiUpload(path, body) {
  const response = await fetch(apiUrl(path), {
    method: 'POST',
    credentials: 'include',
    body
  });
  if (!response.ok) throw await failure(response, path);
  return response.json();
}
