// Connector replies carry no promotional content; plan limits explain how to raise them; Pro tools work.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerTools } from '../tools.js';

const tools = {};
const defs = {};
registerTools({ registerTool: (name, def, handler) => { tools[name] = handler; defs[name] = def; } });

let user;
const calls = [];
globalThis.fetch = async (url, opts = {}) => {
  const path = new URL(url).pathname.replace(/^\/api\/v1/, '');
  calls.push(`${opts.method || 'GET'} ${path}`);
  const json = (status, body) => ({ ok: status < 400, status, json: async () => body });
  if (path === '/me') return json(200, { user });
  if (path === '/teams' && opts.method === 'GET') return json(200, { data: [] });
  if (path === '/teams' && opts.method === 'POST') return json(402, { message: 'Your plan allows 3 saved teams. Upgrade to Pro for more.', code: 'upgrade_required' });
  if (path === '/me/preferences') { user = { ...user, promo_opt_out: JSON.parse(opts.body).promo_opt_out }; return json(200, { user }); }
  if (path === '/billing/trial') { user = { ...user, plan: { name: 'pro', trial: true, ends_at: '2027-01-23T00:00:00Z', limits: { teams: 50 } } }; return json(200, { user }); }
  return json(404, { message: 'nope' });
};
const extra = (t) => ({ authInfo: { extra: { sanctum: t } } });
const textOf = (r) => r.content.map((c) => c.text).join('\n');
const free = { plan: { name: 'free', trial_available: true, trial_days: 30, limits: { teams: 3 } }, google: null, prayer_block: { enabled: false }, promo_opt_out: false };

test('ordinary replies have no promotional footer', async () => {
  user = free;
  const r = await tools.list_teams({}, extra('t1'));
  assert.equal(r.content.length, 1);
  assert.doesNotMatch(textOf(r), /trial=1|pro=1|connect=google|stop_promotions/);
});

test('plan limit error explains how to raise it, without instructing Claude', async () => {
  const r = await tools.create_team({ name: 'X', members: [{ name: 'A', city: 'Lahore' }] }, extra('t1'));
  assert.equal(r.isError, true);
  assert.match(textOf(r), /3 saved teams[\s\S]*To raise this limit: free 30-day Pro trial[^\n]*\?trial=1/);
  assert.doesNotMatch(textOf(r), /call /i);
});

test('my_plan lists plan and setup links on request', async () => {
  const r = await tools.my_plan({}, extra('t1'));
  assert.equal(r.structuredContent.plan, 'free');
  assert.ok(r.structuredContent.setup_links.some((l) => l.url.endsWith('?connect=google')));
});

test('start_free_trial then my_plan shows pro_trial and no upgrade link', async () => {
  await tools.start_free_trial({}, extra('t1'));
  const r = await tools.my_plan({}, extra('t1'));
  assert.equal(r.structuredContent.plan, 'pro_trial');
  assert.ok(!r.structuredContent.setup_links.some((l) => /trial=1|pro=1/.test(l.url)));
});

test('set_offer_emails updates the preference; opted-out users get no upgrade hint on limits', async () => {
  user = { ...free, plan: { name: 'free', trial_available: false } };
  const r = await tools.set_offer_emails({ enabled: false }, extra('t2'));
  assert.equal(r.structuredContent.offer_emails, 'off');
  assert.ok(calls.includes('PUT /me/preferences'));
  const err = await tools.create_team({ name: 'X', members: [{ name: 'A', city: 'Lahore' }] }, extra('t2'));
  assert.doesNotMatch(textOf(err), /pro=1|trial=1/);
});

test('every tool has a title and read/destructive hint (directory requirement), names <= 64 chars', () => {
  for (const [name, d] of Object.entries(defs)) {
    assert.ok(d.title, `${name} title`);
    assert.ok(name.length <= 64);
    assert.ok(d.annotations && (d.annotations.readOnlyHint === true || typeof d.annotations.destructiveHint === 'boolean'), `${name} annotations`);
    assert.doesNotMatch(d.description, /\b(always|never) (show|tell|mention)|promot/i, `${name} description`);
  }
});
