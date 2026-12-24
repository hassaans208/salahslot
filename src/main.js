import './style.css';
import { CITIES, METHODS, findCity } from './cities.js';
import { scoreDay, bestSlots, toIcs, PRAYER_LABEL, zoned, prayerTimes } from './engine.js';
import { api, session } from './api.js';
import { initMonitoring } from './monitor.js';

initMonitoring();

const track = (name, params = {}) => window.ssTrack?.(name, params);

const $ = (s) => document.querySelector(s);
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const STORE = 'salahslot:v1';
const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

function defaultMember(name, cityId) {
  const c = findCity(cityId);
  const gulfWeekend = ['Saudi Arabia', 'Qatar', 'Kuwait', 'Bahrain', 'Oman', 'Iraq', 'Jordan', 'Egypt', 'Algeria'].includes(c.country);
  return {
    name, city: c.id, prays: true, method: c.method, madhab: c.madhab,
    start: '09:00', end: '18:00',
    weekend: c.country === 'Iran' ? ['Fri'] : gulfWeekend ? ['Fri', 'Sat'] : ['Sat', 'Sun'],
  };
}

const today = zoned(Date.now(), browserTz).date;
let state = {
  date: today, viewTz: browserTz, length: 30, step: 30,
  opts: { before: 0, after: 20, jumuah: true, ramadan: false, weekendOff: true },
  hideIdle: true,
  members: [defaultMember('You', 'Lahore, Pakistan'), defaultMember('Colleague', 'Riyadh, Saudi Arabia'), { ...defaultMember('Client', 'London, United Kingdom'), prays: false }],
};

// ---- persistence: share link (hash) wins over localStorage ----
const enc = (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const dec = (s) => JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/')))));
function load() {
  try {
    if (location.hash.length > 3) return { ...state, ...dec(location.hash.slice(1)), date: state.date, viewTz: browserTz, currentTeamId: null, editedAt: 0 };
    // Landing pages (e.g. /meeting-planner/lahore-riyadh/) pre-fill their cities
    const preset = document.body.dataset.preset;
    if (preset) {
      return { ...state, currentTeamId: null, editedAt: 0,
        members: preset.split('|').map((id) => defaultMember(findCity(id).name, id)),
        opts: { ...state.opts, ramadan: document.body.dataset.ramadan === '1' } };
    }
    const saved = localStorage.getItem(STORE);
    if (saved) return { ...state, ...JSON.parse(saved), date: state.date };
  } catch { /* ignore broken links/storage */ }
  return state;
}
function save() { try { localStorage.setItem(STORE, JSON.stringify(state)); } catch { /* private mode */ } }
function shareUrl() {
  const { members, length, opts } = state;
  return `${location.origin}${location.pathname}#${enc({ members, length, opts })}`;
}

// ---- helpers ----
const pad = (n) => String(n).padStart(2, '0');
const hm = (z) => `${pad(z.h)}:${pad(z.min)}`;
const cityOptions = (sel) => CITIES.map((c) => `<option value="${c.id}" ${c.id === sel ? 'selected' : ''}>${c.name}, ${c.country}</option>`).join('');
const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
function toast(msg) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
  document.body.append(t); setTimeout(() => t.remove(), 1800);
}

// ---- team editor ----
function renderMembers() {
  $('#members').innerHTML = state.members.map((m, i) => `
    <div class="member" data-i="${i}">
      <input class="name" type="text" data-k="name" value="${esc(m.name)}" aria-label="Name" maxlength="40" />
      <select data-k="city" aria-label="City">${cityOptions(m.city)}</select>
      <input type="time" data-k="start" value="${m.start}" aria-label="Work starts" />
      <input type="time" data-k="end" value="${m.end}" aria-label="Work ends" />
      <label class="check"><input type="checkbox" data-k="prays" ${m.prays ? 'checked' : ''} /> Prays</label>
      <button class="cog" data-act="more" aria-label="More settings">⚙</button>
      <button class="x" data-act="del" aria-label="Remove">×</button>
      <div class="more">
        <label>Email (for invites) <input type="email" data-k="email" value="${esc(m.email || '')}" maxlength="190" placeholder="name@company.com" /></label>
        <label>Method <select data-k="method">${Object.entries(METHODS).map(([k, v]) => `<option value="${k}" ${k === m.method ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label>Asr <select data-k="madhab"><option value="Shafi" ${m.madhab === 'Shafi' ? 'selected' : ''}>Standard (Shafi, Maliki, Hanbali)</option><option value="Hanafi" ${m.madhab === 'Hanafi' ? 'selected' : ''}>Hanafi</option></select></label>
        <div><span class="muted">Weekend</span><br/>${DAYS.map((d) => `<label class="check wd"><input type="checkbox" data-wd="${d}" ${m.weekend.includes(d) ? 'checked' : ''}/>${d}</label>`).join('')}</div>
      </div>
    </div>`).join('');
}

$('#members').addEventListener('input', (e) => {
  const row = e.target.closest('.member'); if (!row) return;
  const m = state.members[+row.dataset.i];
  const k = e.target.dataset.k;
  if (e.target.dataset.wd) {
    const d = e.target.dataset.wd;
    m.weekend = e.target.checked ? [...m.weekend, d] : m.weekend.filter((x) => x !== d);
  } else if (k === 'prays') m.prays = e.target.checked;
  else if (k === 'city') {
    const fresh = defaultMember(m.name, e.target.value);
    Object.assign(m, { city: fresh.city, method: fresh.method, madhab: fresh.madhab, weekend: fresh.weekend });
    renderMembers();
  } else if (k) m[k] = e.target.value;
  update();
});
$('#members').addEventListener('click', (e) => {
  const act = e.target.dataset.act; if (!act) return;
  const row = e.target.closest('.member'); const i = +row.dataset.i;
  if (act === 'more') row.classList.toggle('open');
  if (act === 'del' && state.members.length > 1) { state.members.splice(i, 1); renderMembers(); update(); track('remove_person', { team_size: state.members.length }); }
});
$('#add').onclick = () => {
  if (state.members.length >= 20) return toast('Up to 20 people');
  state.members.push(defaultMember(`Person ${state.members.length + 1}`, 'Dubai, UAE'));
  renderMembers(); update();
  track('add_person', { team_size: state.members.length });
};
$('#share').onclick = async () => {
  track('share_link_copy', { team_size: state.members.length });
  try { await navigator.clipboard.writeText(shareUrl()); toast('Share link copied'); }
  catch { prompt('Copy this link', shareUrl()); }
};

// ---- results ----
let slots = [];
function reasonText(s) {
  if (s.ok) return '✓';
  if (s.reason === 'prayer') return PRAYER_LABEL[s.prayer];
  return s.reason === 'weekend' ? 'Weekend' : 'Off hours';
}
function renderResults() {
  slots = scoreDay(state);
  const n = state.members.length;
  const best = bestSlots(slots, 6);
  const allFree = best.filter((s) => s.free === n).length;
  $('#bestNote').textContent = allFree ? `· ${allFree === best.length ? 'everyone' : 'top picks'} free, times in ${state.viewTz}` : '· no slot fits everyone, showing the closest';
  $('#best').innerHTML = best.length ? best.map((s) => `
    <button class="slot ${s.free === n ? '' : 'partial'}" data-t="${s.t}">
      <b>${hm(s.label)}</b><span>${s.free}/${n} free · ${s.statuses.map((st, i) => `${esc(state.members[i].name)} ${hm(st.local)}`).join(', ')}</span>
    </button>`).join('') : '<p class="empty">Nobody is working on this day. Try another date.</p>';

  const rows = slots.filter((s) => !state.hideIdle || s.anyWorking);
  $('#grid').innerHTML = `<div class="table"><table>
    <thead><tr><th>${esc(state.viewTz)}</th><th>Free</th>${state.members.map((m) => `<th>${esc(m.name)}<br/><small>${findCity(m.city).name}</small></th>`).join('')}</tr></thead>
    <tbody>${rows.map((s) => `<tr class="click" data-t="${s.t}"><td>${hm(s.label)}</td><td class="score">${s.free}/${n}</td>${s.statuses.map((st) => `<td class="${st.ok ? 'ok' : st.reason === 'prayer' ? 'prayer' : 'off'}">${hm(st.local)} · ${reasonText(st)}</td>`).join('')}</tr>`).join('')}</tbody>
  </table></div>`;
}

// ---- slot dialog / export ----
let picked = null;
function openSlot(t) {
  picked = slots.find((s) => s.t === +t); if (!picked) return;
  $('#dlgTitle').textContent = `${hm(picked.label)} (${state.viewTz}) · ${state.length} min`;
  $('#dlgList').innerHTML = picked.statuses.map((st, i) => `<li><b>${esc(state.members[i].name)}</b>: ${st.local.wd} ${hm(st.local)} in ${findCity(state.members[i].city).name} ${st.ok ? '✓' : `(${reasonText(st)})`}</li>`).join('');
  $('#dlgNote').textContent = '';
  $('#slotDialog').showModal();
  track('slot_open', { free: picked.free, team_size: state.members.length });
}
const inviteMembers = () => picked.statuses.map((st, i) => ({ name: state.members[i].name, localStr: `${st.local.wd} ${hm(st.local)} (${findCity(state.members[i].city).name})` }));
document.addEventListener('click', (e) => { const el = e.target.closest('[data-t]'); if (el) openSlot(el.dataset.t); });
$('#dlgIcs').onclick = () => {
  const blob = new Blob([toIcs({ t: picked.t, length: state.length, title: $('#dlgName').value || 'Meeting', members: inviteMembers() })], { type: 'text/calendar' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'meeting.ics' });
  a.click(); URL.revokeObjectURL(a.href);
  track('ics_download', { team_size: state.members.length });
};
$('#dlgCopy').onclick = async () => {
  const txt = `${$('#dlgName').value || 'Meeting'} (${state.length} min)\n${inviteMembers().map((m) => `• ${m.name}: ${m.localStr}`).join('\n')}\nPlanned around prayer times with SalahSlot: ${location.origin}`;
  track('invite_copy', { team_size: state.members.length });
  try { await navigator.clipboard.writeText(txt); toast('Invite text copied'); } catch { prompt('Copy', txt); }
};

// ---- global controls ----
function bindControls() {
  const zones = Array.from(new Set([browserTz, ...CITIES.map((c) => c.tz), 'UTC']));
  $('#viewTz').innerHTML = zones.map((z) => `<option ${z === state.viewTz ? 'selected' : ''}>${z}</option>`).join('');
  $('#date').value = state.date;
  $('#length').value = state.length;
  $('#after').value = state.opts.after;
  for (const k of ['jumuah', 'ramadan', 'weekendOff']) $(`#${k}`).checked = state.opts[k];
  $('#hideIdle').checked = state.hideIdle;
  $('#date').oninput = (e) => { state.date = e.target.value || today; update(); renderDayCard(); $('#aiOut').innerHTML = ''; loadDay(); };
  $('#viewTz').oninput = (e) => { state.viewTz = e.target.value; update(); };
  $('#length').oninput = (e) => { state.length = +e.target.value; update(); };
  $('#after').oninput = (e) => { state.opts.after = +e.target.value; update(); };
  for (const k of ['jumuah', 'ramadan', 'weekendOff']) $(`#${k}`).oninput = (e) => { state.opts[k] = e.target.checked; update(); track('setting_change', { setting: k, value: e.target.checked }); };
  $('#hideIdle').oninput = (e) => { state.hideIdle = e.target.checked; update(); };
}

function update() { renderResults(); save(); scheduleSync(); }

// ---- account + auto-sync (API) ----
let teams = [];
let signUp = false;
let syncTimer = null;
let applyingRemote = false;
let syncReady = false; // no pushes until the first pull finished
const teamPayload = () => ({ length: state.length, opts: state.opts, members: state.members });
const note = (t) => { $('#syncNote').textContent = t; };

function loadRemoteTeam(t) {
  applyingRemote = true;
  state = { ...state, currentTeamId: t.id, editedAt: Date.parse(t.updated_at) || Date.now(),
    length: t.data.length, opts: { ...t.data.opts }, members: t.data.members.map((m) => ({ ...m })) };
  bindControls(); renderMembers(); update();
  applyingRemote = false;
}

function renderAccount() {
  const u = session.user;
  $('#acct').textContent = u ? `${u.name} · Sign out` : 'Sign in';
  const pro = u?.plan?.name === 'pro';
  const trial = !!u?.plan?.trial;
  const daysLeft = trial && u.plan.ends_at ? Math.max(0, Math.ceil((Date.parse(u.plan.ends_at) - Date.now()) / 864e5)) : 0;
  $('#proBtn').hidden = !u;
  $('#proBtn').textContent = trial ? `Pro trial · ${daysLeft}d left` : pro ? 'Pro ✓' : (u?.plan?.trial_available ? 'Try Pro free' : 'Go Pro');
  $('#proBtn').classList.toggle('is-pro', pro);
  $('#renameTeam').hidden = $('#delTeam').hidden = !(u && state.currentTeamId);
  $('#newTeam').textContent = u ? 'New team' : 'Sign in to sync';
  $('#myTeams').innerHTML = `<option value="">${u ? 'My teams…' : 'Not synced'}</option>` +
    teams.map((t) => `<option value="${t.id}" ${t.id === state.currentTeamId ? 'selected' : ''}>${esc(t.name)}</option>`).join('');
  $('#myTeams').disabled = !u;
  $('#meetingsWrap').hidden = !u;
  renderDayCard();
  $('#dlgSchedule').textContent = u ? 'Schedule' : 'Sign in to schedule';
}

/** Pull on start/sign-in: newer side wins. */
async function refreshTeams() {
  syncReady = false;
  if (!session.token) { teams = []; renderAccount(); return note(''); }
  try {
    teams = await api.teams();
    const remote = teams.find((t) => t.id === state.currentTeamId);
    if (remote) {
      if ((Date.parse(remote.updated_at) || 0) > (state.editedAt || 0)) loadRemoteTeam(remote);
      else await pushTeam();
    } else if (teams.length) loadRemoteTeam(teams[0]);
    else await pushTeam('My team');
    syncReady = true;
    try { await api.me(); } catch { /* keep cached profile */ }
    renderDayCard(); loadDay();
    note(`Synced ✓ ${hm(zoned(Date.now(), browserTz))}`);
    await refreshMeetings();
  } catch (e) { note(e.status ? e.message : 'Offline, saved on this device'); }
  renderAccount();
}

async function pushTeam(newName) {
  if (!session.token) return;
  note('Saving…');
  const cur = teams.find((t) => t.id === state.currentTeamId);
  const saved = cur && !newName
    ? await api.updateTeam(cur.id, cur.name, teamPayload())
    : await api.createTeam((newName || 'My team').slice(0, 80), teamPayload());
  state.currentTeamId = saved.id;
  state.editedAt = Date.parse(saved.updated_at) || Date.now();
  save();
  teams = [saved, ...teams.filter((t) => t.id !== saved.id)];
  note(`Synced ✓ ${hm(zoned(Date.now(), browserTz))}`);
  renderAccount();
}

/** Called from update(): debounce local edits to the server. */
function scheduleSync() {
  if (applyingRemote || !syncReady || !session.token) return;
  state.editedAt = Date.now();
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => pushTeam().catch((e) => { note(e.status ? e.message : 'Offline, saved on this device'); track('sync_failed', { status: e.status || 0 }); }), 1200);
}

async function refreshMeetings() {
  if (!session.token) return;
  const list = await api.meetings();
  $('#meetings').innerHTML = list.length ? list.map((m) => `
    <div class="mtg">
      <div><b>${esc(m.title)}</b><div class="meta">${hm(zoned(Date.parse(m.starts_at), state.viewTz))} ${zoned(Date.parse(m.starts_at), state.viewTz).wd} ${zoned(Date.parse(m.starts_at), state.viewTz).date} · ${m.length} min · ${m.attendees.length} people${m.invites_sent_at ? ' · invites sent' : ''}</div></div>
      <div class="row-actions" style="margin:0">
        ${m.link ? `<a class="join" href="${esc(m.link)}" target="_blank" rel="noopener">Join ${esc(m.provider || '')}</a>` : ''}
        <button class="ghost" data-del-mtg="${m.id}">Delete</button>
      </div>
    </div>`).join('') : '<p class="empty">No meetings scheduled yet. Pick a time below.</p>';
}
$('#meetings').addEventListener('click', async (e) => {
  const id = e.target.dataset.delMtg; if (!id) return;
  e.stopPropagation();
  if (!confirm('Delete this meeting? Invites already sent are not recalled.')) return;
  try { await api.deleteMeeting(id); await refreshMeetings(); track('meeting_delete'); } catch (err) { toast(err.message); track('meeting_delete_failed', { message: err.message }); }
});

function setAuthMode(up) {
  signUp = up;
  $('#authTitle').textContent = up ? 'Create account' : 'Sign in';
  $('#authSubmit').textContent = up ? 'Create account' : 'Sign in';
  $('#authSwitch').textContent = up ? 'I have an account' : 'Create account';
  $('#nameRow').hidden = !up;
  $('#aName').required = up;
  $('#aPass').autocomplete = up ? 'new-password' : 'current-password';
  $('#authErr').textContent = '';
}
const openPasswordAuth = () => { setAuthMode(false); $('#authDialog').showModal(); };
// Clerk (Google / GitHub / Microsoft / email) is the main sign-in; password dialog stays as a fallback.
const openAuth = () => {
  if (!import.meta.env.VITE_CLERK_PUBLISHABLE_KEY) return openPasswordAuth();
  track('signin_redirect');
  location.href = '/signin/?return=' + encodeURIComponent(location.pathname + location.search + location.hash);
};
if (import.meta.env.VITE_CLERK_PUBLISHABLE_KEY) $('#socialBtn').hidden = false;
if (new URLSearchParams(location.search).get('signin') === 'password') {
  history.replaceState(null, '', location.pathname);
  setTimeout(() => openPasswordAuth(), 50);
}
$('#acct').onclick = async () => {
  if (session.user) {
    await api.logout(); state.currentTeamId = null; save(); await refreshTeams(); track('logout'); return toast('Signed out');
  }
  openAuth();
};
$('#authSwitch').onclick = () => setAuthMode(!signUp);
$('#authClose').onclick = () => $('#authDialog').close();
$('#authForm').onsubmit = async (e) => {
  e.preventDefault();
  $('#authSubmit').disabled = true; $('#authErr').textContent = '';
  try {
    if (signUp) await api.register($('#aName').value.trim(), $('#aEmail').value.trim(), $('#aPass').value);
    else await api.login($('#aEmail').value.trim(), $('#aPass').value);
    track(signUp ? 'sign_up' : 'login', { method: 'email' });
    $('#aPass').value = '';
    $('#authDialog').close();
    await refreshTeams();
    toast(`Welcome, ${session.user.name}. Your team now syncs automatically.`);
  } catch (err) { $('#authErr').textContent = err.message; track('auth_failed', { mode: signUp ? 'sign_up' : 'login', status: err.status || 0, message: err.message }); }
  finally { $('#authSubmit').disabled = false; }
};
$('#myTeams').oninput = (e) => {
  const t = teams.find((x) => String(x.id) === e.target.value);
  if (t) { loadRemoteTeam(t); renderAccount(); note(`Loaded "${t.name}"`); }
};
$('#newTeam').onclick = async () => {
  if (!session.token) return openAuth();
  const name = prompt('Name for a new team (copies the current people)', 'New team');
  if (!name) return;
  try { await pushTeam(name); toast('Team created'); track('team_create'); } catch (e) { toast(e.message); track('team_create_failed', { message: e.message }); }
};
$('#renameTeam').onclick = async () => {
  const cur = teams.find((t) => t.id === state.currentTeamId); if (!cur) return;
  const name = prompt('Team name', cur.name); if (!name) return;
  try {
    const saved = await api.updateTeam(cur.id, name.slice(0, 80), teamPayload());
    teams = teams.map((t) => (t.id === saved.id ? saved : t)); renderAccount(); track('team_rename');
  } catch (e) { toast(e.message); }
};
$('#delTeam').onclick = async () => {
  const cur = teams.find((t) => t.id === state.currentTeamId);
  if (!cur || !confirm(`Delete "${cur.name}" from your account?`)) return;
  try {
    await api.deleteTeam(cur.id); state.currentTeamId = null; teams = teams.filter((t) => t.id !== cur.id);
    save(); renderAccount(); toast('Deleted'); track('team_delete');
  } catch (e) { toast(e.message); }
};

// Schedule a meeting from the slot dialog (saved on the server, optional email invites)
$('#dlgSchedule').onclick = async () => {
  if (!session.token) { $('#slotDialog').close(); return openAuth(); }
  const link = $('#dlgLink').value.trim();
  if (link && !/^https:\/\//i.test(link)) { $('#dlgNote').textContent = 'The link must start with https://'; return; }
  $('#dlgSchedule').disabled = true; $('#dlgNote').textContent = 'Scheduling…';
  try {
    const r = await api.createMeeting({
      title: $('#dlgName').value.trim() || 'Meeting',
      starts_at: new Date(picked.t).toISOString(),
      length: state.length,
      link: link || null,
      team_id: state.currentTeamId || null,
      view_tz: state.viewTz,
      attendees: state.members.map((m) => ({ name: m.name, email: m.email || null, city: findCity(m.city).id, tz: findCity(m.city).tz })),
      send: $('#dlgSend').checked,
    });
    $('#slotDialog').close();
    track('meeting_schedule', { invites: r.emails_sent || 0, has_link: !!link, provider: r.data?.provider || 'none', team_size: state.members.length, google: !!r.data?.in_google_calendar });
    if (r.google_error) track('google_push_failed', { message: r.google_error });
    toast(r.emails_sent ? `Scheduled. ${r.emails_sent} invite${r.emails_sent > 1 ? 's' : ''} sent` : 'Scheduled');
    await refreshMeetings();
  } catch (e) { $('#dlgNote').textContent = e.message; track('meeting_schedule_failed', { status: e.status || 0, message: e.message }); }
  finally { $('#dlgSchedule').disabled = false; }
};

// ---- My day: location, Google Calendar, AI overview ----
function nearestCity(lat, lng) {
  const rad = (d) => (d * Math.PI) / 180;
  let best = CITIES[0], bestD = Infinity;
  for (const c of CITIES) {
    const a = Math.sin(rad(c.lat - lat) / 2) ** 2 + Math.cos(rad(lat)) * Math.cos(rad(c.lat)) * Math.sin(rad(c.lng - lng) / 2) ** 2;
    const d = 2 * 6371 * Math.asin(Math.sqrt(a));
    if (d < bestD) { bestD = d; best = c; }
  }
  return { city: best, km: Math.round(bestD) };
}

/** The user's own prayer times for the planner date: from saved location, else the first person's city. */
function myPrayers() {
  const u = session.user;
  const city = u?.location ? nearestCity(u.location.lat, u.location.lng).city : findCity(state.members[0]?.city);
  const me = state.members.find((m) => m.city === city.id) || { city: city.id, method: city.method, madhab: city.madhab };
  const t = prayerTimes(me, state.date);
  return Object.fromEntries(Object.entries(t).map(([k, v]) => [k, hm(zoned(v, dayTz()))]));
}
const dayTz = () => session.user?.location?.tz || browserTz;

function renderDayCard() {
  const u = session.user;
  $('#dayCard').hidden = !u;
  if (!u) return;
  $('#dayDate').textContent = `· ${state.date}`;
  $('#locBtn').textContent = u.location ? `📍 ${u.location.label || 'Location set'} · clear` : '📍 Use my location';
  $('#gBtn').textContent = u.google ? `Google: ${u.google.email} · disconnect` : 'Connect Google Calendar';
  $('#gSync').hidden = !u.google;
  renderPrayerBlock(u);
  renderPromoPref();
}

// ---- Auto prayer blocker (free) ----
const PB_PRAYERS = [['fajr', 'Fajr'], ['dhuhr', 'Dhuhr'], ['asr', 'Asr'], ['maghrib', 'Maghrib'], ['isha', 'Isha']];
function renderPrayerBlock(u) {
  const pb = u.prayer_block || { enabled: false, minutes: 20, prayers: PB_PRAYERS.map((p) => p[0]) };
  $('#pbOn').checked = !!pb.enabled;
  $('#pbOpts').hidden = !pb.enabled;
  if (pb.method) $('#pbMethod').value = pb.method;
  if (pb.madhab) $('#pbMadhab').value = pb.madhab;
  $('#pbMinutes').value = String(pb.minutes || 20);
  $('#pbPrayers').innerHTML = PB_PRAYERS.map(([k, l]) =>
    `<label class="chip-check"><input type="checkbox" value="${k}" ${pb.prayers?.includes(k) ? 'checked' : ''}/> ${l}</label>`).join('');
  $('#pbInfo').textContent = !pb.enabled
    ? (!u.location || !u.google ? 'Needs your location and Google Calendar connected (buttons above).' : '')
    : pb.error ? `Couldn't update your calendar: ${pb.error}`
    : pb.synced_at ? `On. Next 7 days blocked · updated ${new Date(pb.synced_at).toLocaleString()}` : 'On. Adding the next 7 days to your calendar…';
}
async function savePrayerBlock(enabled) {
  const prayers = [...document.querySelectorAll('#pbPrayers input:checked')].map((i) => i.value);
  if (enabled && !prayers.length) { toast('Pick at least one prayer'); return renderPrayerBlock(session.user); }
  try {
    await api.setPrayerBlock({ enabled, method: $('#pbMethod').value, madhab: $('#pbMadhab').value, minutes: +$('#pbMinutes').value, prayers });
    track(enabled ? 'prayer_block_on' : 'prayer_block_off', { minutes: +$('#pbMinutes').value, prayers: prayers.length });
    if (enabled) toast('Prayer times will appear as busy in your Google Calendar shortly');
  } catch (e) { toast(e.message); track('prayer_block_failed', { status: e.status || 0 }); }
  renderPrayerBlock(session.user);
}
$('#pbOn').onchange = () => savePrayerBlock($('#pbOn').checked);
['#pbMethod', '#pbMadhab', '#pbMinutes'].forEach((s) => { $(s).onchange = () => $('#pbOn').checked && savePrayerBlock(true); });
$('#pbPrayers').onchange = () => $('#pbOn').checked && savePrayerBlock(true);

async function loadDay() {
  if (!session.token) return;
  try {
    const d = await api.day(state.date, dayTz());
    renderDayList(d);
  } catch (e) { $('#dayInfo').textContent = e.message; }
}

function renderDayList(d) {
  const items = [
    ...d.meetings.map((m) => ({ t: m.local_start, title: m.title, tag: 'SalahSlot', g: false, link: m.link })),
    ...d.events.filter((e) => !e.from_salahslot).map((e) => ({ t: e.all_day ? 'all day' : `${e.local_start}–${e.local_end}`, title: e.title, tag: 'Google', g: true })),
  ].sort((a, b) => (a.t === 'all day' ? -1 : b.t === 'all day' ? 1 : a.t.localeCompare(b.t)));
  $('#dayInfo').textContent = d.google?.error ? d.google.error : (items.length ? '' : 'Nothing scheduled for this day.');
  $('#dayList').innerHTML = items.map((i) => `<div class="ev"><time>${esc(i.t)}</time><div>${esc(i.title)}<span class="tag ${i.g ? 'g' : ''}">${i.tag}</span></div></div>`).join('');
}

$('#aiBtn').onclick = async () => {
  $('#aiBtn').disabled = true;
  $('#aiOut').innerHTML = '<div class="skeleton"></div>';
  try {
    const r = await api.overview(state.date, dayTz(), myPrayers());
    const o = r.overview;
    $('#aiOut').innerHTML = `<div class="ai">
      <h3>${esc(o.headline)}</h3><p>${esc(o.summary)}</p>
      ${o.conflicts?.length ? `<p class="warn"><b>Watch out:</b></p><ul>${o.conflicts.map((c) => `<li class="warn">${esc(c)}</li>`).join('')}</ul>` : ''}
      ${o.suggestions?.length ? `<p><b>Suggestions</b></p><ul>${o.suggestions.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}
      ${r.cached ? '<p class="muted tiny">Saved summary. It refreshes when your schedule changes.</p>' : ''}
    </div>`;
    renderDayList(r);
    track('ai_overview', { cached: !!r.cached, meetings: r.meetings.length, events: r.events.length });
  } catch (e) { $('#aiOut').innerHTML = `<p class="err">${esc(e.message)}</p>`; track('ai_overview_failed', { status: e.status || 0, message: e.message }); }
  finally { $('#aiBtn').disabled = false; }
};

$('#locBtn').onclick = async () => {
  if (session.user?.location) { await api.clearLocation(); renderDayCard(); track('location_clear'); return toast('Location removed'); }
  if (!navigator.geolocation) return toast('Location is not available in this browser');
  navigator.geolocation.getCurrentPosition(async (pos) => {
    const { latitude: lat, longitude: lng } = pos.coords;
    const near = nearestCity(lat, lng);
    try {
      await api.setLocation({ lat, lng, tz: browserTz, label: `Near ${near.city.name}` });
      renderDayCard();
      toast(`Location saved: near ${near.city.name}`);
      track('location_set', { city: near.city.name });
      const first = state.members[0];
      if (first && first.city !== near.city.id && confirm(`Set ${first.name}'s city to ${near.city.name}?`)) {
        Object.assign(first, defaultMember(first.name, near.city.id), { name: first.name, email: first.email });
        renderMembers(); update();
      }
      loadDay();
    } catch (e) { toast(e.message); }
  }, (err) => { toast('Location permission was denied'); track('location_failed', { code: err?.code || 0 }); }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 });
};

$('#gBtn').onclick = async () => {
  try {
    if (session.user?.google) {
      if (!confirm('Disconnect Google Calendar? Events already added stay in your calendar.')) return;
      await api.googleDisconnect(); renderDayCard(); loadDay(); track('google_disconnect'); return toast('Google Calendar disconnected');
    }
    track('google_connect_start');
    location.href = await api.googleConnect();
  } catch (e) { toast(e.message); track('google_connect_failed', { stage: 'start', message: e.message }); }
};
$('#gSync').onclick = async () => {
  try { const r = await api.googleSync(); toast(`${r.synced} meeting${r.synced === 1 ? '' : 's'} synced to Google Calendar`); loadDay(); track('google_sync', { synced: r.synced }); }
  catch (e) { toast(e.message); track('google_sync_failed', { message: e.message }); }
};

$('#delAcct').onclick = async (e) => {
  e.preventDefault();
  const pass = prompt('Delete your account, teams, meetings, location and Google connection permanently?\nEnter your password to confirm:');
  if (!pass) return;
  try {
    await api.deleteAccount(pass);
    state.currentTeamId = null; save(); await refreshTeams(); renderAccount();
    track('account_delete'); toast('Your account and data were deleted');
  } catch (err) { toast(err.message); track('account_delete_failed', { status: err.status || 0 }); }
};

// Back from Google's consent screen
(function googleReturn() {
  const q = new URLSearchParams(location.search);
  const g = q.get('google'); if (!g) return;
  history.replaceState(null, '', location.pathname);
  if (g === 'connected') { setTimeout(() => toast('Google Calendar connected. Your meetings will appear there.'), 300); track('google_connected'); }
  else if (g === 'denied') { setTimeout(() => toast('Google Calendar was not connected'), 300); track('google_connect_failed', { stage: 'denied' }); }
  else { setTimeout(() => toast(q.get('message') || 'Google Calendar could not be connected'), 300); track('google_connect_failed', { stage: 'callback', message: q.get('message') || '' }); }
})();

state = load();
if (location.hash) history.replaceState(null, '', location.pathname); // keep URL clean after import
$('#yr').textContent = new Date().getFullYear();
bindControls();
renderMembers();
update();
refreshTeams();

// ---- SalahSlot Pro (Kelviq checkout) ----
const openPro = (reason) => {
  if (!session.token) return openAuth();
  $('#proReason').textContent = reason || 'More room for bigger teams and busier days.';
  $('#proNote').textContent = '';
  const canTrial = !!session.user?.plan?.trial_available;
  $('#proTrial').hidden = $('#proOr').hidden = !canTrial;
  $('#proDialog').showModal();
  track('pro_dialog_open', { reason: reason ? 'limit' : 'button' });
};
window.addEventListener('ss:upgrade', (e) => openPro(e.detail));
$('#proBtn').onclick = async () => {
  const p = session.user?.plan;
  if (p?.name !== 'pro' || p?.trial) return openPro(p?.trial ? 'You are on the free Pro trial. Subscribe anytime to keep Pro when it ends.' : undefined);
  try { track('billing_portal_open'); location.href = await api.billingPortal(); } catch (e) { toast(e.message); }
};
$('#proClose').onclick = () => $('#proDialog').close();
$('#proTrial').onclick = async () => {
  $('#proTrial').disabled = true;
  try {
    const u = await api.startTrial();
    renderAccount();
    $('#proDialog').close();
    toast(`Pro is on, free for ${u.plan.trial_days} days. No card needed.`);
    track('pro_trial_start');
  } catch (e) { $('#proNote').textContent = e.message; track('pro_trial_failed', { status: e.status || 0 }); }
  finally { $('#proTrial').disabled = false; }
};
document.querySelectorAll('.pro-plan').forEach((b) => {
  b.onclick = async () => {
    const period = b.dataset.period;
    $('#proNote').textContent = '';
    document.querySelectorAll('.pro-plan').forEach((x) => { x.disabled = true; });
    track('pro_checkout_start', { period });
    try { location.href = await api.checkout(period); }
    catch (e) {
      $('#proNote').textContent = e.message;
      track('pro_checkout_failed', { period, status: e.status || 0, message: e.message });
      document.querySelectorAll('.pro-plan').forEach((x) => { x.disabled = false; });
    }
  };
});
// Back from checkout: the webhook may land a few seconds later, so check a few times.
if (new URLSearchParams(location.search).get('upgraded') === '1') {
  history.replaceState(null, '', location.pathname + location.hash);
  track('pro_checkout_success');
  toast('Thanks! Activating Pro…');
  let tries = 0;
  const check = async () => {
    try { const u = await api.me(); renderAccount(); if (u?.plan?.name === 'pro') return toast('Pro is active. Thank you!'); } catch { /* retry */ }
    if (++tries < 6) setTimeout(check, 3000); else toast('Payment received. Pro will appear within a minute.');
  };
  if (session.token) setTimeout(check, 1500);
}

// ---- Links from Claude, emails and the Claude page: ?trial=1 ?pro=1 ?connect=google ?prayerblock=1 ?prefs=1 ----
(() => {
  const q = new URLSearchParams(location.search);
  const action = ['trial', 'pro', 'connect', 'prayerblock', 'prefs'].find((k) => q.has(k));
  if (!action) return;
  if (!session.token) return openAuth(); // returns here with the same link after sign-in
  ['trial', 'pro', 'connect', 'prayerblock', 'prefs'].forEach((k) => q.delete(k));
  history.replaceState(null, '', location.pathname + (q.toString() ? `?${q}` : '') + location.hash);
  track('deep_link', { action });
  const focus = (sel) => setTimeout(() => {
    const el = $(sel); if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 2200);
  }, 400);
  const p = session.user?.plan;
  if (action === 'trial' || action === 'pro') {
    if (p?.name === 'pro' && !p?.trial) return toast('You already have Pro. Thank you!');
    return openPro();
  }
  if (action === 'connect') {
    if (session.user?.google) { toast('Google Calendar is already connected'); return focus('.pblock'); }
    return $('#gBtn').click();
  }
  if (action === 'prayerblock') return focus('.pblock');
  if (action === 'prefs') return focus('#promoPref');
})();

// ---- "Don't promote" preference (hides offers in Claude and stops trial emails) ----
function renderPromoPref() {
  const box = $('#promoOptOut'); if (!box) return;
  box.checked = !!session.user?.promo_opt_out;
}
$('#promoOptOut').onchange = async () => {
  try { await api.setPreferences({ promo_opt_out: $('#promoOptOut').checked }); toast($('#promoOptOut').checked ? 'No more offers or tips. You can turn this back on anytime.' : 'Tips are back on'); track('promo_opt_out', { on: $('#promoOptOut').checked }); }
  catch (e) { toast(e.message); renderPromoPref(); }
};
