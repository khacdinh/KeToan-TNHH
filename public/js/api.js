export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

let onUnauthorized = () => {};
export const setUnauthorizedHandler = fn => { onUnauthorized = fn; };

// Feedback for every write: the button that was pressed is disabled (no double posting) and marked busy, and a thin bar + a
// screen-reader status appear when a request takes longer than ~0.4 s (a 500-invoice import, month-end run).
let pending = 0; let busyTimer = 0;
function busyOn() {
  if (++pending !== 1) return;
  busyTimer = setTimeout(() => {
    let bar = document.getElementById('busybar');
    if (!bar) { bar = document.createElement('div'); bar.id = 'busybar'; bar.setAttribute('role', 'status'); bar.innerHTML = '<span class="sr">Đang xử lý, vui lòng đợi…</span>'; document.body.append(bar); }
    bar.hidden = false;
  }, 400);
}
function busyOff() {
  if (--pending > 0) return;
  clearTimeout(busyTimer);
  const bar = document.getElementById('busybar'); if (bar) bar.hidden = true;
}

export async function api(method, url, body) {
  const btn = method !== 'GET' && document.activeElement?.tagName === 'BUTTON' && !document.activeElement.disabled ? document.activeElement : null;
  if (btn) { btn.disabled = true; btn.setAttribute('aria-busy', 'true'); }
  busyOn();
  try { return await apiCall(method, url, body); } finally {
    busyOff();
    if (btn) { btn.disabled = false; btn.removeAttribute('aria-busy'); if (btn.isConnected && document.activeElement === document.body) btn.focus(); }
  }
}
async function apiCall(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  const isJson = (res.headers.get('content-type') || '').includes('json');
  const data = isJson ? await res.json() : await res.text();
  if (!res.ok) {
    if (res.status === 401 && url !== '/api/login') onUnauthorized();
    throw new ApiError(res.status, (data && data.error) || `Lỗi ${res.status}`);
  }
  return data;
}
export const get = url => api('GET', url);
export const post = (url, b) => api('POST', url, b || {});
export const put = (url, b) => api('PUT', url, b || {});
export const del = url => api('DELETE', url);
export const qs = obj => new URLSearchParams(Object.entries(obj).filter(([, v]) => v != null && v !== '')).toString();

// Small cache for lookup lists used by pickers; entries expire quickly so data changed elsewhere (another tab, an import) shows up.
const cache = new Map();
const TTL_MS = 15_000;
export async function lookup(name) {
  const hit = cache.get(name);
  if (!hit || Date.now() - hit.at > TTL_MS) cache.set(name, { at: Date.now(), p: get(`/api/cat/${name}?limit=5000`).then(r => r.rows) });
  return cache.get(name).p;
}
export const invalidate = name => (name ? cache.delete(name) : cache.clear());
