// SalahSlot tools for Claude. Every call runs as the signed-in user against the central SalahSlot API.
import { z } from 'zod';
import { call } from './api.js';
import { CITIES, findCity } from './lib/cities.js';
import { scoreDay, bestSlots, zoned, zonedToUtc, memberStatus, PRAYER_LABEL } from './lib/engine.js';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const pad = (n) => String(n).padStart(2, '0');
const hm = (z) => `${pad(z.h)}:${pad(z.min)}`;

const text = (obj) => ({ content: [{ type: 'text', text: typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2) }], structuredContent: typeof obj === 'string' ? undefined : obj });
const fail = (msg) => ({ content: [{ type: 'text', text: msg }], isError: true });
const tok = (extra) => extra?.authInfo?.extra?.sanctum;

/** Resolve "Lahore", "lahore pakistan" or "Lahore, Pakistan" to a supported city. */
function resolveCity(input) {
  const q = String(input).toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
  return CITIES.find((c) => c.id.toLowerCase() === String(input).toLowerCase())
    || CITIES.find((c) => c.name.toLowerCase() === q)
    || CITIES.find((c) => q.startsWith(c.name.toLowerCase()))
    || CITIES.find((c) => c.name.toLowerCase().includes(q) && q.length >= 3);
}
const cityError = (input) => `Unknown city "${input}". Use list_cities to see supported cities (for example "Lahore", "Riyadh", "London").`;

function memberFor(city, fields = {}) {
  const gulf = ['Saudi Arabia', 'Qatar', 'Kuwait', 'Bahrain', 'Oman', 'Iraq', 'Jordan', 'Egypt', 'Algeria'].includes(city.country);
  return {
    name: fields.name,
    email: fields.email ?? null,
    city: city.id,
    prays: fields.prays ?? true,
    method: city.method,
    madhab: city.madhab,
    start: fields.start ?? '09:00',
    end: fields.end ?? '18:00',
    weekend: fields.weekend ?? (city.country === 'Iran' ? ['Fri'] : gulf ? ['Fri', 'Sat'] : ['Sat', 'Sun']),
  };
}

const describeMember = (m) => ({
  name: m.name, email: m.email || null, city: m.city, timezone: findCity(m.city).tz,
  working_hours: `${m.start}-${m.end}`, weekend: m.weekend, prays: m.prays,
});

async function getTeam(token, id) {
  return (await call(token, 'GET', `/teams/${id}`)).data;
}
async function saveTeam(token, team) {
  return (await call(token, 'PUT', `/teams/${team.id}`, { name: team.name, data: team.data })).data;
}
function findMember(team, name) {
  const n = String(name).toLowerCase().trim();
  const list = team.data.members;
  const i = list.findIndex((m) => m.name.toLowerCase() === n);
  return i >= 0 ? i : list.findIndex((m) => m.name.toLowerCase().includes(n));
}

export function registerTools(server) {
  server.registerTool('list_teams', {
    title: 'List teams',
    description: 'List the signed-in user\'s SalahSlot teams with their member counts. Call this first to get a team_id.',
    // An (empty) inputSchema is required: without one the SDK calls the handler as (extra) instead of (args, extra).
    inputSchema: {},
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async (_a, extra) => {
    const teams = (await call(tok(extra), 'GET', '/teams')).data;
    return text({ teams: teams.map((t) => ({ team_id: t.id, name: t.name, members: t.data.members.length, people: t.data.members.map((m) => m.name), updated_at: t.updated_at })) });
  });

  server.registerTool('get_team', {
    title: 'Get team members',
    description: 'Show every member of a team: city, time zone, working hours, weekend, email and whether prayer times are protected for them.',
    inputSchema: { team_id: z.number().int().describe('Team id from list_teams') },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async ({ team_id }, extra) => {
    const t = await getTeam(tok(extra), team_id);
    return text({ team_id: t.id, name: t.name, meeting_length_minutes: t.data.length, settings: t.data.opts, members: t.data.members.map(describeMember) });
  });

  server.registerTool('create_team', {
    title: 'Create team',
    description: 'Create a new team. Each member needs a name and a city; email (for invites) and working hours are optional.',
    inputSchema: {
      name: z.string().min(1).max(80),
      members: z.array(z.object({
        name: z.string().min(1).max(40),
        city: z.string().describe('City name, e.g. "Lahore" or "London"'),
        email: z.string().email().optional(),
        start: z.string().regex(HHMM).optional().describe('Work start, local HH:MM (default 09:00)'),
        end: z.string().regex(HHMM).optional().describe('Work end, local HH:MM (default 18:00)'),
        prays: z.boolean().optional().describe('Protect prayer times for this person (default true)'),
      })).min(1).max(20),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  }, async ({ name, members }, extra) => {
    const built = [];
    for (const m of members) {
      const c = resolveCity(m.city);
      if (!c) return fail(cityError(m.city));
      built.push(memberFor(c, m));
    }
    const data = { length: 30, opts: { before: 0, after: 20, jumuah: true, ramadan: false, weekendOff: true }, members: built };
    const t = (await call(tok(extra), 'POST', '/teams', { name, data })).data;
    return text({ created: true, team_id: t.id, name: t.name, members: t.data.members.map(describeMember) });
  });

  server.registerTool('add_team_member', {
    title: 'Add team member',
    description: 'Add a person to a team. Their city sets their time zone, prayer calculation method and default weekend.',
    inputSchema: {
      team_id: z.number().int(),
      name: z.string().min(1).max(40),
      city: z.string(),
      email: z.string().email().optional().describe('Used only to email meeting invites'),
      start: z.string().regex(HHMM).optional(),
      end: z.string().regex(HHMM).optional(),
      prays: z.boolean().optional(),
      weekend: z.array(z.enum(DAYS)).optional(),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  }, async (a, extra) => {
    const c = resolveCity(a.city);
    if (!c) return fail(cityError(a.city));
    const t = await getTeam(tok(extra), a.team_id);
    if (t.data.members.length >= 20) return fail('A team can have at most 20 people.');
    if (findMember(t, a.name) >= 0 && t.data.members[findMember(t, a.name)].name.toLowerCase() === a.name.toLowerCase()) {
      return fail(`${a.name} is already in this team. Use update_team_member to change them.`);
    }
    t.data.members.push(memberFor(c, a));
    const saved = await saveTeam(tok(extra), t);
    return text({ added: describeMember(saved.data.members.at(-1)), team: saved.name, team_size: saved.data.members.length });
  });

  server.registerTool('update_team_member', {
    title: 'Update team member',
    description: 'Change a team member\'s city, email, working hours, weekend, prayer setting or name. Only the fields you pass are changed.',
    inputSchema: {
      team_id: z.number().int(),
      member: z.string().describe('Current name of the member'),
      new_name: z.string().min(1).max(40).optional(),
      city: z.string().optional(),
      email: z.string().email().nullable().optional(),
      start: z.string().regex(HHMM).optional(),
      end: z.string().regex(HHMM).optional(),
      prays: z.boolean().optional(),
      weekend: z.array(z.enum(DAYS)).optional(),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (a, extra) => {
    const t = await getTeam(tok(extra), a.team_id);
    const i = findMember(t, a.member);
    if (i < 0) return fail(`No member named "${a.member}" in ${t.name}. Members: ${t.data.members.map((m) => m.name).join(', ')}`);
    let m = t.data.members[i];
    if (a.city) {
      const c = resolveCity(a.city);
      if (!c) return fail(cityError(a.city));
      m = { ...memberFor(c, { ...m }), name: m.name, email: m.email, start: m.start, end: m.end, prays: m.prays };
    }
    for (const k of ['email', 'start', 'end', 'prays', 'weekend']) if (a[k] !== undefined) m[k] = a[k];
    if (a.new_name) m.name = a.new_name;
    t.data.members[i] = m;
    const saved = await saveTeam(tok(extra), t);
    return text({ updated: describeMember(saved.data.members[i]), team: saved.name });
  });

  server.registerTool('remove_team_member', {
    title: 'Remove team member',
    description: 'Remove a person from a team.',
    inputSchema: { team_id: z.number().int(), member: z.string() },
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
  }, async ({ team_id, member }, extra) => {
    const t = await getTeam(tok(extra), team_id);
    const i = findMember(t, member);
    if (i < 0) return fail(`No member named "${member}" in ${t.name}.`);
    if (t.data.members.length <= 1) return fail('A team needs at least one person.');
    const [gone] = t.data.members.splice(i, 1);
    const saved = await saveTeam(tok(extra), t);
    return text({ removed: gone.name, team: saved.name, team_size: saved.data.members.length });
  });

  server.registerTool('find_meeting_times', {
    title: 'Find meeting times',
    description: 'Find the best meeting times on a date for a team: inside everyone\'s working hours and clear of prayer times (Fajr, Dhuhr, Asr, Maghrib, Isha, Jumu\'ah). Returns each person\'s local time.',
    inputSchema: {
      team_id: z.number().int(),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('YYYY-MM-DD'),
      timezone: z.string().optional().describe('IANA zone to show times in, e.g. "Asia/Karachi". Default: first member\'s zone'),
      length_minutes: z.union([z.literal(15), z.literal(30), z.literal(45), z.literal(60), z.literal(90)]).optional(),
      ramadan: z.boolean().optional().describe('Protect iftar (30 min before to 60 min after Maghrib)'),
      limit: z.number().int().min(1).max(10).optional(),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async (a, extra) => {
    const t = await getTeam(tok(extra), a.team_id);
    const viewTz = a.timezone || findCity(t.data.members[0].city).tz;
    try { new Intl.DateTimeFormat('en', { timeZone: viewTz }); } catch { return fail(`Unknown time zone "${viewTz}".`); }
    const length = a.length_minutes || t.data.length || 30;
    const opts = { ...t.data.opts, ...(a.ramadan !== undefined ? { ramadan: a.ramadan } : {}) };
    const slots = scoreDay({ members: t.data.members, date: a.date, viewTz, length, step: 15, opts });
    const best = bestSlots(slots, a.limit || 5);
    const n = t.data.members.length;
    return text({
      team: t.name, date: a.date, timezone: viewTz, length_minutes: length,
      everyone_free: best.filter((s) => s.free === n).length > 0,
      options: best.map((s) => ({
        start: hm(s.label), start_utc: new Date(s.t).toISOString(), free: `${s.free}/${n}`,
        people: s.statuses.map((st, i) => ({
          name: t.data.members[i].name, local: `${st.local.wd} ${hm(st.local)}`,
          ok: st.ok, reason: st.ok ? null : st.reason === 'prayer' ? PRAYER_LABEL[st.prayer] : st.reason,
        })),
      })),
      hint: 'Pass an option\'s start_utc to schedule_meeting.',
    });
  });

  server.registerTool('schedule_meeting', {
    title: 'Schedule meeting',
    description: 'Schedule a meeting for a team at a given time. Saves it in SalahSlot (and the organizer\'s Google Calendar if connected). Optionally emails invites to members who have an email. Warns if the time hits someone\'s prayer time or is outside their hours.',
    inputSchema: {
      team_id: z.number().int(),
      title: z.string().min(1).max(120),
      start_utc: z.string().optional().describe('ISO 8601 UTC start, e.g. from find_meeting_times'),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe('Use with time + timezone instead of start_utc'),
      time: z.string().regex(HHMM).optional(),
      timezone: z.string().optional(),
      length_minutes: z.union([z.literal(15), z.literal(30), z.literal(45), z.literal(60), z.literal(90)]).optional(),
      link: z.string().url().startsWith('https://').optional().describe('Google Meet, Microsoft Teams or Zoom link'),
      send_invites: z.boolean().optional().describe('Email invites to members with an email (default false). Ask the user before sending.'),
      only_members: z.array(z.string()).optional().describe('Invite only these member names (default: whole team)'),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  }, async (a, extra) => {
    const token = tok(extra);
    const t = await getTeam(token, a.team_id);
    let startMs;
    if (a.start_utc) startMs = Date.parse(a.start_utc);
    else if (a.date && a.time) {
      const tz = a.timezone || findCity(t.data.members[0].city).tz;
      const [y, m, d] = a.date.split('-').map(Number); const [h, mi] = a.time.split(':').map(Number);
      try { startMs = zonedToUtc(y, m, d, h, mi, tz); } catch { return fail(`Unknown time zone "${tz}".`); }
    }
    if (!Number.isFinite(startMs)) return fail('Give start_utc, or date + time (+ timezone).');
    const length = a.length_minutes || t.data.length || 30;
    let members = t.data.members;
    if (a.only_members?.length) {
      const wanted = a.only_members.map((n) => n.toLowerCase());
      members = members.filter((m) => wanted.some((w) => m.name.toLowerCase().includes(w)));
      if (!members.length) return fail('None of only_members matched the team.');
    }
    const warnings = members.map((m) => ({ m, s: memberStatus(m, startMs, length, t.data.opts) }))
      .filter(({ s }) => !s.ok)
      .map(({ m, s }) => `${m.name} (${s.local.wd} ${hm(s.local)}): ${s.reason === 'prayer' ? PRAYER_LABEL[s.prayer] + ' time' : s.reason}`);

    const r = await call(token, 'POST', '/meetings', {
      title: a.title, starts_at: new Date(startMs).toISOString(), length, link: a.link || null, team_id: t.id,
      view_tz: a.timezone || findCity(t.data.members[0].city).tz,
      attendees: members.map((m) => ({ name: m.name, email: m.email || null, city: m.city, tz: findCity(m.city).tz })),
      send: !!a.send_invites,
    });
    return text({
      scheduled: true, meeting_id: r.data.id, title: r.data.title, start_utc: r.data.starts_at, length_minutes: r.data.length,
      local_times: members.map((m) => `${m.name}: ${(() => { const z = zoned(startMs, findCity(m.city).tz); return `${z.wd} ${hm(z)}`; })()} (${findCity(m.city).name})`),
      link: r.data.link, provider: r.data.provider, invites_sent: r.emails_sent || 0,
      added_to_google_calendar: !!r.data.in_google_calendar, google_error: r.google_error || null,
      warnings,
    });
  });

  server.registerTool('list_meetings', {
    title: 'List upcoming meetings',
    description: 'List the user\'s upcoming SalahSlot meetings (from yesterday onward).',
    inputSchema: { timezone: z.string().optional().describe('IANA zone for display, default UTC') },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async ({ timezone }, extra) => {
    const tz = timezone || 'UTC';
    const list = (await call(tok(extra), 'GET', '/meetings')).data;
    return text({ timezone: tz, meetings: list.map((m) => { const z = zoned(Date.parse(m.starts_at), tz); return {
      meeting_id: m.id, title: m.title, when: `${z.wd} ${z.date} ${hm(z)}`, length_minutes: m.length, link: m.link, provider: m.provider,
      attendees: m.attendees.map((x) => x.name), invites_sent: !!m.invites_sent_at, in_google_calendar: !!m.in_google_calendar,
    }; }) });
  });

  server.registerTool('cancel_meeting', {
    title: 'Cancel meeting',
    description: 'Delete a SalahSlot meeting (and its Google Calendar event if one was created). Invites already emailed are not recalled.',
    inputSchema: { meeting_id: z.number().int() },
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
  }, async ({ meeting_id }, extra) => {
    await call(tok(extra), 'DELETE', `/meetings/${meeting_id}`);
    return text({ cancelled: true, meeting_id });
  });

  server.registerTool('my_day', {
    title: 'My day',
    description: 'The user\'s schedule for a date: SalahSlot meetings plus Google Calendar events if they connected Google Calendar in SalahSlot.',
    inputSchema: {
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      timezone: z.string().describe('IANA zone, e.g. "Asia/Karachi"'),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async ({ date, timezone }, extra) => {
    const d = await call(tok(extra), 'GET', `/day?date=${encodeURIComponent(date)}&tz=${encodeURIComponent(timezone)}`);
    return text({
      date: d.date, timezone: d.tz,
      meetings: d.meetings.map((m) => ({ meeting_id: m.id, title: m.title, start: m.local_start, length_minutes: m.length, link: m.link, attendees: m.attendees.map((x) => `${x.name} (${x.city}, ${x.local})`) })),
      google_calendar: d.google ? { connected_as: d.google.email, error: d.google.error, events: d.events.filter((e) => !e.from_salahslot).map((e) => ({ title: e.title, start: e.local_start, end: e.local_end, all_day: e.all_day })) } : 'not connected',
    });
  });

  server.registerTool('list_cities', {
    title: 'List supported cities',
    description: 'Cities SalahSlot supports, with time zone and default prayer calculation method.',
    inputSchema: { query: z.string().optional().describe('Filter by city or country name') },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async ({ query }) => {
    const q = (query || '').toLowerCase();
    return text({ cities: CITIES.filter((c) => !q || c.id.toLowerCase().includes(q)).map((c) => ({ city: c.id, timezone: c.tz, method: c.method, asr: c.madhab })) });
  });
}
