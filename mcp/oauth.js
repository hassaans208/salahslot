// OAuth 2.1 authorization server for the connector (the MCP SDK handles metadata, DCR, PKCE and token parsing).
// Sign-in uses the user's SalahSlot account: we exchange email+password for a Sanctum token from the Laravel API
// and keep it server-side. Claude only ever sees our own short-lived access tokens.
import crypto from 'node:crypto';
import express from 'express';
import { InvalidGrantError, InvalidClientMetadataError } from '@modelcontextprotocol/sdk/server/auth/errors.js';
import { store, randomToken } from './store.js';
import { login, call } from './api.js';

const WEB_URL = (process.env.WEB_URL || 'https://salahslot.avinertech.cloud').replace(/\/$/, '');
const PUBLIC_URL = (process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || 8787}`).replace(/\/$/, '');

const ACCESS_TTL = 60 * 60 * 1000;            // 1 hour
const REFRESH_TTL = 60 * 24 * 60 * 60 * 1000; // 60 days (rotated on every use)
const CODE_TTL = 5 * 60 * 1000;               // 5 minutes
const PENDING_TTL = 10 * 60 * 1000;           // login form valid for 10 minutes

// Only Claude's callbacks may be registered, so nobody can reuse this login page for phishing.
const ALLOWED_REDIRECTS = [
  /^https:\/\/claude\.ai\/api\/mcp\/auth_callback$/,
  /^https:\/\/claude\.com\/api\/mcp\/auth_callback$/,
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/callback$/, // Claude Code loopback (any port)
];
const redirectAllowed = (u) => ALLOWED_REDIRECTS.some((re) => re.test(u));

const pending = new Map(); // id -> { clientId, params, expiresAt }

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function loginPage({ id, clientName, redirectHost, error = '', email = '' }) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Connect SalahSlot to Claude</title><meta name="robots" content="noindex">
<style>
:root{color-scheme:light dark;--bg:#f6f3ec;--card:#fff;--ink:#17201f;--muted:#5d6866;--line:#e4ded1;--brand:#0f3d3e;--btn:#fff;--bad:#9a4a42}
@media (prefers-color-scheme:dark){:root{--bg:#0d1514;--card:#152120;--ink:#e7eeec;--muted:#94a3a0;--line:#24332f;--brand:#3fb6a8;--btn:#062320;--bad:#f09a90}}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:var(--bg);color:var(--ink);font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding:20px}
.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:26px;max-width:400px;width:100%}
h1{font-size:1.25rem;margin:0 0 6px}p{color:var(--muted);margin:0 0 14px;line-height:1.5;font-size:.95rem}
label{display:block;font-size:.85rem;color:var(--muted);margin:12px 0 4px}input{width:100%;padding:10px 12px;border:1px solid var(--line);border-radius:10px;font-size:16px;background:transparent;color:inherit}
button{width:100%;margin-top:18px;padding:11px;border:0;border-radius:10px;background:var(--brand);color:var(--btn);font-weight:600;font-size:16px;cursor:pointer}
.err{color:var(--bad);font-size:.9rem;margin-top:10px}.perm{font-size:.88rem;border:1px solid var(--line);border-radius:10px;padding:10px 12px;margin:12px 0 0}
.perm li{margin:3px 0}.social{display:block;text-align:center;margin-top:16px;padding:11px;border:1px solid var(--line);border-radius:10px;color:inherit;text-decoration:none;font-weight:600}.or{text-align:center;color:var(--muted);font-size:.8rem;margin:14px 0 0}.small{font-size:.8rem;margin-top:14px}a{color:var(--brand)}
</style></head><body><main class="card">
<h1>Connect SalahSlot</h1>
<p><b>${esc(clientName)}</b> wants to access your SalahSlot account. After you sign in, you'll be sent back to <b>${esc(redirectHost)}</b>.</p>
<div class="perm">It will be able to:<ul>
<li>See and edit your teams and team members</li><li>Find meeting times and schedule or cancel meetings</li>
<li>Send meeting invites you ask for, and read your day's schedule</li></ul></div>
<a class="social" href="${esc(`${WEB_URL}/signin/?handoff=${encodeURIComponent(`${PUBLIC_URL}/oauth/clerk?pending=${id}`)}`)}">Continue with Google, GitHub or Microsoft</a>
<div class="or">or use your SalahSlot password</div>
<form method="post" action="/oauth/login" autocomplete="on">
<input type="hidden" name="pending" value="${esc(id)}">
<label for="email">SalahSlot email</label><input id="email" name="email" type="email" required autocomplete="email" value="${esc(email)}">
<label for="password">Password</label><input id="password" name="password" type="password" required autocomplete="current-password">
${error ? `<div class="err">${esc(error)}</div>` : ''}
<button type="submit">Sign in and allow</button></form>
<p class="small">No account yet? <a href="https://salahslot.avinertech.cloud/" target="_blank" rel="noopener">Create one on SalahSlot</a>, then come back. You can disconnect any time in Claude's connector settings. <a href="https://salahslot.avinertech.cloud/privacy/" target="_blank" rel="noopener">Privacy</a></p>
</main></body></html>`;
}

function issueTokens(grant) {
  const access = randomToken();
  const refresh = randomToken();
  const now = Date.now();
  store.putAccess(access, { ...grant, expiresAt: now + ACCESS_TTL });
  store.putRefresh(refresh, { ...grant, expiresAt: now + REFRESH_TTL });
  return { access_token: access, token_type: 'Bearer', expires_in: ACCESS_TTL / 1000, refresh_token: refresh, scope: grant.scopes.join(' ') };
}

export const SCOPES = ['salahslot'];

export const provider = {
  clientsStore: {
    getClient: (id) => store.getClient(id),
    registerClient: (client) => {
      const uris = client.redirect_uris || [];
      if (!uris.length || !uris.every((u) => redirectAllowed(String(u)))) {
        throw new InvalidClientMetadataError('Only Claude redirect URIs can be registered with this server.');
      }
      return store.putClient({ ...client, client_name: client.client_name || 'Claude' });
    },
  },

  async authorize(client, params, res) {
    const id = randomToken(18);
    pending.set(id, { clientId: client.client_id, params, expiresAt: Date.now() + PENDING_TTL });
    res.set('Cache-Control', 'no-store').type('html').send(loginPage({
      id, clientName: client.client_name || 'Claude', redirectHost: new URL(params.redirectUri).host,
    }));
  },

  async challengeForAuthorizationCode(client, code) {
    const v = store.peekCode(code);
    if (!v || v.clientId !== client.client_id) throw new InvalidGrantError('Invalid authorization code');
    return v.codeChallenge;
  },

  async exchangeAuthorizationCode(client, code, _verifier, redirectUri) {
    const v = store.takeCode(code); // single use
    if (!v || v.clientId !== client.client_id || v.expiresAt < Date.now()) throw new InvalidGrantError('Invalid or expired authorization code');
    if (redirectUri && redirectUri !== v.redirectUri) throw new InvalidGrantError('redirect_uri mismatch');
    return issueTokens({ grantId: v.grantId, clientId: v.clientId, userId: v.userId, sanctum: v.sanctum, scopes: v.scopes });
  },

  async exchangeRefreshToken(client, refreshToken) {
    const v = store.takeRefresh(refreshToken); // rotation: old refresh token is now invalid
    if (!v || v.clientId !== client.client_id || v.expiresAt < Date.now()) throw new InvalidGrantError('Invalid or expired refresh token');
    return issueTokens(v);
  },

  async verifyAccessToken(token) {
    const v = store.getAccess(token);
    if (!v || v.expiresAt < Date.now()) {
      const { InvalidTokenError } = await import('@modelcontextprotocol/sdk/server/auth/errors.js');
      throw new InvalidTokenError('Invalid or expired token');
    }
    return { token, clientId: v.clientId, scopes: v.scopes, expiresAt: Math.floor(v.expiresAt / 1000), extra: { sanctum: v.sanctum, userId: v.userId } };
  },

  async revokeToken(_client, { token }) {
    const v = store.getAccess(token) || store.takeRefresh(token);
    if (v) store.deleteGrant(v.grantId);
  },
};

/** Turns a successful SalahSlot sign-in into an OAuth code and sends the browser back to Claude. */
function complete(res, pendingId, p, apiLogin) {
  pending.delete(pendingId);
  const code = randomToken();
  store.putCode(code, {
    grantId: crypto.randomUUID(), clientId: p.clientId, userId: apiLogin.user.id, sanctum: apiLogin.token,
    scopes: p.params.scopes?.length ? p.params.scopes : SCOPES,
    codeChallenge: p.params.codeChallenge, redirectUri: p.params.redirectUri, expiresAt: Date.now() + CODE_TTL,
  });
  const back = new URL(p.params.redirectUri);
  back.searchParams.set('code', code);
  if (p.params.state) back.searchParams.set('state', p.params.state);
  return res.redirect(302, back.href);
}

const expired = (res) => res.status(400).type('html').send('<p style="font-family:system-ui;padding:30px">This sign-in link expired. Go back to Claude and click Connect again.</p>');

/** POST /oauth/login: checks the SalahSlot password, then redirects back to Claude with a code.
 *  GET /oauth/clerk: return from the website's Google/GitHub/Microsoft sign-in with a one-time code. */
export function loginRouter() {
  const r = express.Router();
  const attempts = new Map();
  r.post('/oauth/login', express.urlencoded({ extended: false, limit: '10kb' }), async (req, res) => {
    const p = pending.get(req.body.pending);
    if (!p || p.expiresAt < Date.now()) return expired(res);
    const client = store.getClient(p.clientId);
    const ip = req.ip;
    const n = (attempts.get(ip) || 0) + 1;
    attempts.set(ip, n);
    setTimeout(() => attempts.set(ip, Math.max(0, (attempts.get(ip) || 1) - 1)), 15 * 60 * 1000).unref();
    const render = (error) => res.status(401).type('html').send(loginPage({
      id: req.body.pending, clientName: client?.client_name || 'Claude', redirectHost: new URL(p.params.redirectUri).host, error, email: req.body.email,
    }));
    if (n > 10) return render('Too many attempts. Try again in 15 minutes.');

    try {
      const r2 = await login(String(req.body.email || ''), String(req.body.password || ''));
      return complete(res, req.body.pending, p, r2);
    } catch (e) {
      return render(e.status === 422 || e.status === 401 ? 'Wrong email or password.' : 'SalahSlot is not reachable right now. Try again.');
    }
  });
  r.get('/oauth/clerk', async (req, res) => {
    const id = String(req.query.pending || '');
    const p = pending.get(id);
    if (!p || p.expiresAt < Date.now()) return expired(res);
    try {
      const r2 = await call(null, 'POST', '/auth/handoff/exchange', { code: String(req.query.code || ''), device_name: 'Claude connector' });
      return complete(res, id, p, r2);
    } catch {
      const client = store.getClient(p.clientId);
      return res.status(401).type('html').send(loginPage({
        id, clientName: client?.client_name || 'Claude', redirectHost: new URL(p.params.redirectUri).host,
        error: 'That sign-in expired. Please try again.',
      }));
    }
  });
  return r;
}

export { call };
