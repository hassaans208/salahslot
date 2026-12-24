// Tiny client for the SalahSlot API (same origin: /api/v1). Bearer token in localStorage.
const BASE = import.meta.env.VITE_API_BASE || 'https://api-salahslot.avinertech.cloud/api/v1';
const TOKEN_KEY = 'salahslot:token';
const USER_KEY = 'salahslot:user';

const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* ignore */ } };

export const session = {
  get token() { return get(TOKEN_KEY); },
  get user() { try { return JSON.parse(get(USER_KEY)); } catch { return null; } },
  save(token, user) { set(TOKEN_KEY, token); set(USER_KEY, JSON.stringify(user)); },
  clear() { set(TOKEN_KEY, null); set(USER_KEY, null); },
};

export class ApiError extends Error {
  constructor(status, body) {
    const first = body?.errors && Object.values(body.errors)[0]?.[0];
    super(first || body?.message || `Request failed (${status})`);
    this.status = status;
    this.code = body?.code;
  }
}

const track = (n, p) => window.ssTrack?.(n, p);
const endpointOf = (path) => path.split('?')[0].replace(/\/\d+/g, '/:id');

async function request(method, path, body) {
  const headers = { Accept: 'application/json' };
  if (body) headers['Content-Type'] = 'application/json';
  if (session.token) headers.Authorization = `Bearer ${session.token}`;
  let res;
  try {
    res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch (e) {
    track('api_error', { endpoint: endpointOf(path), method, status: 0, message: 'network' });
    throw new ApiError(0, { message: 'No connection. Your changes are saved on this device.' });
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) session.clear();
  if (!res.ok) {
    track('api_error', { endpoint: endpointOf(path), method, status: res.status, message: data?.message || '' });
    // Plan limit hit: the page shows the "Upgrade to Pro" dialog
    if (data?.code === 'upgrade_required') window.dispatchEvent(new CustomEvent('ss:upgrade', { detail: data.message }));
    throw new ApiError(res.status, data);
  }
  return data;
}

export const api = {
  async register(name, email, password) {
    const r = await request('POST', '/auth/register', { name, email, password, device_name: 'web' });
    session.save(r.token, r.user); return r.user;
  },
  async login(email, password) {
    const r = await request('POST', '/auth/login', { email, password, device_name: 'web' });
    session.save(r.token, r.user); return r.user;
  },
  async me() { const r = await request('GET', '/me'); session.save(session.token, r.user); return r.user; },
  setLocation: (loc) => request('PUT', '/me/location', loc).then((r) => { session.save(session.token, r.user); return r.user; }),
  clearLocation: () => request('DELETE', '/me/location').then((r) => { session.save(session.token, r.user); return r.user; }),
  checkout: (period) => request('POST', '/billing/checkout', { period, return: location.pathname }).then((r) => r.url),
  startTrial: () => request('POST', '/billing/trial').then((r) => { session.save(session.token, r.user); return r.user; }),
  billingPortal: () => request('POST', '/billing/portal').then((r) => r.url),
  setPreferences: (body) => request('PUT', '/me/preferences', body).then((r) => { session.save(session.token, r.user); return r.user; }),
  setPrayerBlock: (body) => request('PUT', '/me/prayer-block', body).then((r) => { session.save(session.token, r.user); return r.user; }),
  googleConnect: () => request('POST', '/google/connect').then((r) => r.url),
  googleDisconnect: () => request('DELETE', '/google').then((r) => { session.save(session.token, r.user); return r.user; }),
  googleSync: () => request('POST', '/google/sync'),
  day: (date, tz) => request('GET', `/day?date=${encodeURIComponent(date)}&tz=${encodeURIComponent(tz)}`),
  overview: (date, tz, prayers) => request('POST', '/ai/overview', { date, tz, prayers }),
  async deleteAccount(password) { await request('DELETE', '/me', { password }); session.clear(); },
  async logout() { try { await request('POST', '/auth/logout'); } finally { session.clear(); } },
  teams: () => request('GET', '/teams').then((r) => r.data),
  createTeam: (name, data) => request('POST', '/teams', { name, data }).then((r) => r.data),
  updateTeam: (id, name, data) => request('PUT', `/teams/${id}`, { name, data }).then((r) => r.data),
  deleteTeam: (id) => request('DELETE', `/teams/${id}`),
  meetings: () => request('GET', '/meetings').then((r) => r.data),
  createMeeting: (m) => request('POST', '/meetings', m),
  deleteMeeting: (id) => request('DELETE', `/meetings/${id}`),
};
