// Clerk sign-in (Google / GitHub / Microsoft) → exchanged for a SalahSlot token.
// ?return=/path      go back to the planner after sign-in
// ?handoff=<uri>     mobile app (salahslot://auth) or Claude connector: send a one-time code there
import './style.css';
import { session } from './api.js';
import { initMonitoring } from './monitor.js';

initMonitoring();
const API = import.meta.env.VITE_API_BASE || 'https://api-salahslot.avinertech.cloud/api/v1';
const PK = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;
const q = new URLSearchParams(location.search);
const handoff = q.get('handoff');
const ret = (q.get('return') || '/').startsWith('/') && !(q.get('return') || '').startsWith('//') ? (q.get('return') || '/') : '/';
const $ = (s) => document.querySelector(s);
const status = (t) => { $('#status').textContent = t; };
const track = (n, p = {}) => window.ssTrack?.(n, p);

if (handoff) {
  $('#lead').textContent = handoff.startsWith('salahslot://')
    ? 'Sign in to continue in the SalahSlot app.'
    : 'Sign in to connect SalahSlot to Claude.';
}

async function post(path, body, token) {
  const res = await fetch(API + path, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.message || `Error ${res.status}`), { status: res.status });
  return data;
}

function loadScript(src, attrs = {}) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src; s.async = true; s.crossOrigin = 'anonymous';
    Object.entries(attrs).forEach(([k, v]) => s.setAttribute(k, v));
    s.onload = resolve; s.onerror = () => reject(new Error('Could not load sign-in'));
    document.head.appendChild(s);
  });
}

let finishing = false;
async function finish(clerk) {
  if (finishing) return;
  finishing = true;
  status('Signing you in…');
  try {
    const clerkToken = await clerk.session.getToken();
    const r = await post('/auth/clerk', { token: clerkToken, device_name: 'web' });
    session.save(r.token, r.user);
    track('login', { method: 'clerk' });
    try { await clerk.signOut(); } catch { /* SalahSlot token is the session from here on */ }
    if (handoff) {
      const h = await post('/auth/handoff/code', { redirect_uri: handoff }, r.token);
      status('Done. Returning…');
      location.href = h.redirect;
    } else {
      location.href = ret;
    }
  } catch (e) {
    finishing = false;
    status(e.message);
    track('auth_failed', { mode: 'clerk', status: e.status || 0, message: e.message });
  }
}

// Clerk's card blends into our page: our colours, no second card or shadow.
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const appearance = () => ({
  variables: {
    colorPrimary: css('--brand'), colorTextOnPrimaryBackground: css('--brand-ink'),
    colorBackground: css('--card'), colorText: css('--ink'), colorTextSecondary: css('--muted'),
    colorInputBackground: css('--bg'), colorInputText: css('--ink'), colorNeutral: css('--ink'),
    borderRadius: '10px', fontFamily: 'inherit', fontSize: '15px',
  },
  elements: {
    rootBox: { width: '100%' },
    cardBox: { width: '100%', maxWidth: '100%', boxShadow: 'none', border: 'none', background: 'transparent' },
    card: { boxShadow: 'none', border: 'none', background: 'transparent', padding: '8px 0' },
    footer: { background: 'transparent' },
    headerTitle: { fontSize: '1.5rem' },
  },
});
const COPY = { signIn: { start: { title: 'Sign in to SalahSlot', subtitle: 'Your teams and meetings sync across the web, Android and Claude.' } } };

(async () => {
  if (!PK) { status('Google, GitHub and Microsoft sign-in is not set up yet. Use your password for now.'); return; }
  try {
    // Clerk JS + UI load from your Clerk Frontend API domain (encoded in the publishable key), not from our bundle
    const fapi = atob(PK.split('_')[2]).slice(0, -1);
    await loadScript(`https://${fapi}/npm/@clerk/ui@1/dist/ui.browser.js`);
    await loadScript(`https://${fapi}/npm/@clerk/clerk-js@6/dist/clerk.browser.js`, { 'data-clerk-publishable-key': PK });
    const clerk = window.Clerk;
    await clerk.load({ ui: { ClerkUI: window.__internal_ClerkUICtor } });
    if (clerk.isSignedIn) return finish(clerk);
    const here = location.href; // keep ?handoff / ?return through the OAuth round trip
    const box = $('#clerk-signin');
    const mount = () => {
      box.replaceChildren();
      clerk.mountSignIn(box, { forceRedirectUrl: here, signUpForceRedirectUrl: here, appearance: appearance(), localization: COPY });
    };
    mount();
    // Re-mount with the new colours when the user flips light/dark
    $('#themeToggle')?.addEventListener('click', () => setTimeout(() => { clerk.unmountSignIn(box); mount(); }, 0));
    clerk.addListener(({ session: s }) => { if (s) finish(clerk); });
  } catch (e) {
    status(e.message || 'Sign-in could not load. Try again.');
    track('auth_failed', { mode: 'clerk_load', message: String(e.message || e) });
  }
})();
