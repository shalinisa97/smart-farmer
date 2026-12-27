// Thin fetch wrapper around the Smart Farmer FastAPI backend.
// The JWT is kept in localStorage; a 401 on a stored-token request clears it and notifies AuthContext.

const TOKEN_KEY = 'smart_farmer_token';

// Optional absolute backend origin for decoupled hosting (e.g. GitHub Pages frontend + API server).
// When empty (the default) requests go to the same origin that served the app.
export const API_ORIGIN = String(import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

/** Turn a server-relative path (e.g. /uploads/photo.jpg) into a URL the browser can load. */
export function assetUrl(path) {
  if (!path || /^https?:\/\//i.test(path) || path.startsWith('data:') || path.startsWith('blob:')) return path;
  return `${API_ORIGIN}${path.startsWith('/') ? path : `/${path}`}`;
}

export class ApiError extends Error {
  constructor(message, status = 0, detail = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }
}

export function getToken() {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token) {
  try {
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* private mode — session still works in memory via AuthContext */
  }
}

export function clearToken() {
  try {
    window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignore */
  }
}

/** Build a query string, skipping empty values. */
export function qs(params = {}) {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v === undefined || v === null || v === '') return;
    sp.set(k, String(v));
  });
  const s = sp.toString();
  return s ? `?${s}` : '';
}

/** Human-friendly message from FastAPI's `detail` (string or validation array). */
export function formatApiError(detail, fallback = 'Something went wrong. Please try again.') {
  if (!detail) return fallback;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    const parts = detail.map((d) => {
      if (typeof d === 'string') return d;
      const loc = Array.isArray(d.loc) ? d.loc.filter((x) => x !== 'body' && x !== 'query' && x !== 'path').join('.') : '';
      const msg = (d.msg || '').replace(/^Value error,\s*/i, '');
      return loc ? `${loc}: ${msg}` : msg;
    });
    const text = parts.filter(Boolean).join(' • ');
    return text || fallback;
  }
  if (typeof detail === 'object' && detail.message) return String(detail.message);
  return fallback;
}

/**
 * Core request helper.
 * @param {string} path  e.g. '/market/current' or '/api/market/current'
 * @param {{method?: string, body?: any, headers?: object, token?: string|null, signal?: AbortSignal}} opts
 */
export async function api(path, { method = 'GET', body, headers = {}, token, signal } = {}) {
  const apiPath = path.startsWith('/api') || path.startsWith('http') ? path : `/api${path}`;
  const url = path.startsWith('http') ? path : `${API_ORIGIN}${apiPath}`;
  const h = { Accept: 'application/json', ...headers };
  const usingStoredToken = token === undefined;
  const authToken = usingStoredToken ? getToken() : token;
  if (authToken) h.Authorization = `Bearer ${authToken}`;

  let payload;
  if (body instanceof FormData) {
    payload = body;
  } else if (body !== undefined && body !== null) {
    h['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch(url, { method, headers: h, body: payload, signal });
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    throw new ApiError('Could not reach the Smart Farmer server. Check your connection and try again.', 0, null);
  }

  if (res.status === 401 && usingStoredToken && authToken) {
    clearToken();
    window.dispatchEvent(new CustomEvent('sf:unauthorized'));
  }

  const contentType = res.headers.get('content-type') || '';
  let data = null;
  if (res.status !== 204) {
    if (contentType.includes('application/json')) {
      data = await res.json().catch(() => null);
    } else {
      data = await res.text().catch(() => '');
    }
  }

  if (!res.ok) {
    const detail = data && typeof data === 'object' ? data.detail ?? data.message ?? null : typeof data === 'string' && data.length < 240 ? data : null;
    const message = formatApiError(detail, `Request failed (HTTP ${res.status}).`);
    throw new ApiError(message, res.status, data);
  }
  return data;
}

export const apiGet = (path, opts = {}) => api(path, { ...opts, method: 'GET' });
export const apiPost = (path, body, opts = {}) => api(path, { ...opts, method: 'POST', body });
export const apiPut = (path, body, opts = {}) => api(path, { ...opts, method: 'PUT', body });
export const apiPatch = (path, body, opts = {}) => api(path, { ...opts, method: 'PATCH', body });
export const apiDelete = (path, opts = {}) => api(path, { ...opts, method: 'DELETE' });
