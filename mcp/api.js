// Client for the SalahSlot Laravel API, using the signed-in user's Sanctum token.
const BASE = process.env.API_BASE || 'https://api-salahslot.avinertech.cloud/api/v1';

export class ApiError extends Error {
  constructor(status, body) {
    const first = body?.errors && Object.values(body.errors)[0]?.[0];
    super(first || body?.message || `SalahSlot API error ${status}`);
    this.status = status;
    this.code = body?.code; // "upgrade_required" when a free-plan limit is hit
  }
}

export async function call(token, method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

export const login = (email, password) =>
  call(null, 'POST', '/auth/login', { email, password, device_name: 'Claude connector' });
