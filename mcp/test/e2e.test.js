// End-to-end: OAuth (DCR + PKCE + rotation) and MCP tools against a mock SalahSlot API.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const MCP = process.env.MCP_URL || 'http://localhost:8787';
const API = process.env.API_URL || 'http://127.0.0.1:8000/api/v1';
const CB = 'https://claude.ai/api/mcp/auth_callback';
const b64 = (b) => b.toString('base64url');
let token, refresh, clientId, teamId;

async function rpc(method, params, id = 1) {
  const r = await fetch(`${MCP}/mcp`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id, method, params }) });
  return { status: r.status, body: await r.json() };
}
const tool = async (name, args) => {
  const r = await rpc('tools/call', { name, arguments: args });
  const res = r.body.result;
  return { ...res, data: res.structuredContent ?? res.content[0].text };
};

test('unauthenticated /mcp returns 401 with resource_metadata', async () => {
  const r = await fetch(`${MCP}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(r.status, 401);
  assert.match(r.headers.get('www-authenticate'), /resource_metadata="[^"]+\/\.well-known\/oauth-protected-resource\/mcp"/);
});

test('discovery metadata', async () => {
  const prm = await (await fetch(`${MCP}/.well-known/oauth-protected-resource/mcp`)).json();
  assert.equal(prm.resource, `${MCP}/mcp`);
  const as = await (await fetch(`${MCP}/.well-known/oauth-authorization-server`)).json();
  assert.deepEqual(as.code_challenge_methods_supported, ['S256']);
  assert.ok(as.registration_endpoint && as.token_endpoint && as.authorization_endpoint);
});

test('DCR rejects non-Claude redirect URIs, accepts Claude', async () => {
  const bad = await fetch(`${MCP}/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ redirect_uris: ['https://evil.example/cb'], token_endpoint_auth_method: 'none' }) });
  assert.equal(bad.status, 400);
  const ok = await (await fetch(`${MCP}/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_name: 'Claude', redirect_uris: [CB], token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] }) })).json();
  assert.ok(ok.client_id);
  clientId = ok.client_id;
});

test('sign-in with SalahSlot account, PKCE code exchange, tokens', async () => {
  await fetch(`${API}/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Hassaan', email: 'h@mcp.test', password: 'secret123', device_name: 'web' }) });
  const verifier = b64(crypto.randomBytes(32));
  const challenge = b64(crypto.createHash('sha256').update(verifier).digest());
  const q = new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: CB, code_challenge: challenge, code_challenge_method: 'S256', state: 'xyz', resource: `${MCP}/mcp` });
  const page = await (await fetch(`${MCP}/authorize?${q}`)).text();
  assert.match(page, /Connect SalahSlot/);
  assert.match(page, /claude\.ai/); // redirect host shown on consent screen
  assert.match(page, /Continue with Google, GitHub or Microsoft/);
  assert.match(page, /signin\/\?handoff=https?%3A%2F%2F[^"]*oauth%2Fclerk%3Fpending%3D/);
  const pending = page.match(/name="pending" value="([^"]+)"/)[1];

  const wrong = await fetch(`${MCP}/oauth/login`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ pending, email: 'h@mcp.test', password: 'nope' }) });
  assert.equal(wrong.status, 401);

  const ok = await fetch(`${MCP}/oauth/login`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ pending, email: 'h@mcp.test', password: 'secret123' }) });
  assert.equal(ok.status, 302);
  const back = new URL(ok.headers.get('location'));
  assert.equal(back.origin + back.pathname, CB);
  assert.equal(back.searchParams.get('state'), 'xyz');

  const badPkce = await fetch(`${MCP}/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', code: back.searchParams.get('code'), code_verifier: 'wrong'.repeat(10), client_id: clientId, redirect_uri: CB }) });
  assert.equal(badPkce.status, 400);

  const tok = await (await fetch(`${MCP}/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', code: back.searchParams.get('code'), code_verifier: verifier, client_id: clientId, redirect_uri: CB }) })).json();
  assert.ok(tok.access_token && tok.refresh_token);
  token = tok.access_token; refresh = tok.refresh_token;
});

test('MCP: initialize and list tools', async () => {
  const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  assert.equal(init.status, 200);
  assert.equal(init.body.result.serverInfo.name, 'salahslot');
  const list = await rpc('tools/list', {});
  const names = list.body.result.tools.map((t) => t.name);
  for (const n of ['list_teams', 'get_team', 'create_team', 'add_team_member', 'update_team_member', 'remove_team_member', 'find_meeting_times', 'schedule_meeting', 'list_meetings', 'cancel_meeting', 'my_day', 'list_cities']) assert.ok(names.includes(n), n);
});

test('MCP: create team, manage members, find times, schedule, cancel', async () => {
  const c = await tool('create_team', { name: 'Core', members: [{ name: 'Hassaan', city: 'Lahore' }, { name: 'Faisal', city: 'riyadh', email: 'f@x.test' }] });
  teamId = c.data.team_id;

  const teams = await tool('list_teams', {});
  assert.ok(!teams.isError, 'list_teams must receive the user token');
  assert.equal(teams.data.teams[0].team_id, teamId);
  assert.equal(c.data.members[1].timezone, 'Asia/Riyadh');

  const add = await tool('add_team_member', { team_id: teamId, name: 'Emma', city: 'London', prays: false, email: 'e@x.test' });
  assert.equal(add.data.team_size, 3);
  const bad = await tool('add_team_member', { team_id: teamId, name: 'X', city: 'Atlantis' });
  assert.equal(bad.isError, true);

  const upd = await tool('update_team_member', { team_id: teamId, member: 'emma', start: '10:00' });
  assert.equal(upd.data.updated.working_hours, '10:00-18:00');

  const times = await tool('find_meeting_times', { team_id: teamId, date: '2026-12-22', timezone: 'Asia/Karachi' });
  assert.ok(times.data.options.length > 0);
  assert.equal(times.data.everyone_free, true);
  const pick = times.data.options[0];
  assert.ok(pick.people.every((p) => p.ok));

  const s = await tool('schedule_meeting', { team_id: teamId, title: 'Sprint sync', start_utc: pick.start_utc, link: 'https://meet.google.com/abc-defg-hij', send_invites: true });
  assert.equal(s.data.scheduled, true);
  assert.equal(s.data.invites_sent, 2);
  assert.deepEqual(s.data.warnings, []);

  const warn = await tool('schedule_meeting', { team_id: teamId, title: 'Late call', date: '2026-12-22', time: '22:00', timezone: 'Asia/Karachi' });
  assert.ok(warn.data.warnings.length >= 1); // outside working hours

  const list = await tool('list_meetings', { timezone: 'Asia/Karachi' });
  assert.equal(list.data.meetings.length, 2);
  const cancel = await tool('cancel_meeting', { meeting_id: s.data.meeting_id });
  assert.equal(cancel.data.cancelled, true);

  const rm = await tool('remove_team_member', { team_id: teamId, member: 'Emma' });
  assert.equal(rm.data.team_size, 2);
});

test('refresh token rotation: old refresh token stops working', async () => {
  const body = (rt) => new URLSearchParams({ grant_type: 'refresh_token', refresh_token: rt, client_id: clientId });
  const r1 = await (await fetch(`${MCP}/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body(refresh) })).json();
  assert.ok(r1.access_token && r1.refresh_token && r1.refresh_token !== refresh);
  const r2 = await fetch(`${MCP}/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body(refresh) });
  assert.equal(r2.status, 400);
  assert.equal((await r2.json()).error, 'invalid_grant');
  token = r1.access_token;
  assert.equal((await rpc('tools/list', {})).status, 200);
});
