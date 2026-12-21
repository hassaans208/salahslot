// Pure scheduling logic: no DOM. Easy to unit test and reuse (e.g. a future API or Slack bot).
import { Coordinates, CalculationMethod, PrayerTimes, Madhab } from 'adhan';
import { findCity } from './cities.js';

const MIN = 60_000;
const PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
export const PRAYER_LABEL = { fajr: 'Fajr', dhuhr: 'Dhuhr', asr: 'Asr', maghrib: 'Maghrib', isha: 'Isha', jumuah: "Jumu'ah" };

const fmtCache = new Map();
function partsFmt(tz) {
  if (!fmtCache.has(tz)) {
    fmtCache.set(tz, new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', weekday: 'short',
    }));
  }
  return fmtCache.get(tz);
}

/** Wall-clock parts of an instant in a timezone. */
export function zoned(ms, tz) {
  const p = Object.fromEntries(partsFmt(tz).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, min: +p.minute, wd: p.weekday, date: `${p.year}-${p.month}-${p.day}` };
}

/** Instant for a wall-clock time in a timezone (handles DST by iterating on the offset). */
export function zonedToUtc(y, m, d, h, min, tz) {
  const target = Date.UTC(y, m - 1, d, h, min);
  let guess = target;
  for (let i = 0; i < 3; i++) {
    const z = zoned(guess, tz);
    const asUtc = Date.UTC(z.y, z.m - 1, z.d, z.h, z.min);
    guess += target - asUtc;
  }
  return guess;
}

const prayerCache = new Map();
/** Prayer instants for a member on their local calendar date. */
export function prayerTimes(member, dateStr) {
  const key = `${member.city}|${member.method}|${member.madhab}|${dateStr}`;
  if (prayerCache.has(key)) return prayerCache.get(key);
  const c = findCity(member.city);
  const [y, m, d] = dateStr.split('-').map(Number);
  const params = CalculationMethod[member.method || c.method]();
  params.madhab = (member.madhab || c.madhab) === 'Hanafi' ? Madhab.Hanafi : Madhab.Shafi;
  const pt = new PrayerTimes(new Coordinates(c.lat, c.lng), new Date(y, m - 1, d), params);
  const out = Object.fromEntries(PRAYERS.map((p) => [p, pt[p].getTime()]));
  prayerCache.set(key, out);
  return out;
}

/** Blocked windows [start, end, label] for a member on a local date. */
export function blockedWindows(member, dateStr, opts) {
  if (!member.prays) return [];
  const t = prayerTimes(member, dateStr);
  const c = findCity(member.city);
  const isFriday = zoned(t.dhuhr, c.tz).wd === 'Fri';
  const out = [];
  for (const p of PRAYERS) {
    let before = opts.before, after = opts.after, label = p;
    if (p === 'dhuhr' && isFriday && opts.jumuah) { before = 15; after = 60; label = 'jumuah'; }
    if (p === 'maghrib' && opts.ramadan) { before = 30; after = 60; }
    out.push([t[p] - before * MIN, t[p] + after * MIN, label]);
  }
  return out;
}

function workWindow(member, z) {
  const c = findCity(member.city);
  const [sh, sm] = member.start.split(':').map(Number);
  const [eh, em] = member.end.split(':').map(Number);
  return [zonedToUtc(z.y, z.m, z.d, sh, sm, c.tz), zonedToUtc(z.y, z.m, z.d, eh, em, c.tz)];
}

/** Status of one member for a meeting [t, t+len). */
export function memberStatus(member, t, lenMin, opts) {
  const c = findCity(member.city);
  const z = zoned(t, c.tz);
  const end = t + lenMin * MIN;
  const offDay = opts.weekendOff && member.weekend.includes(z.wd);
  const [ws, we] = workWindow(member, z);
  if (offDay || t < ws || end > we) return { ok: false, reason: offDay ? 'weekend' : 'off-hours', local: z };
  // Windows from local date and neighbours (prayer windows can cross midnight in edge cases)
  for (const w of blockedWindows(member, z.date, opts)) {
    if (t < w[1] && end > w[0]) return { ok: false, reason: 'prayer', prayer: w[2], local: z };
  }
  return { ok: true, local: z };
}

/** Score every slot of a day (in the viewer's timezone). */
export function scoreDay(state) {
  const { members, date, viewTz, length, step } = state;
  const [y, m, d] = date.split('-').map(Number);
  const opts = state.opts;
  const slots = [];
  for (let mins = 0; mins < 24 * 60; mins += step) {
    const t = zonedToUtc(y, m, d, Math.floor(mins / 60), mins % 60, viewTz);
    const statuses = members.map((mb) => memberStatus(mb, t, length, opts));
    const free = statuses.filter((s) => s.ok).length;
    const anyWorking = statuses.some((s) => s.ok || s.reason === 'prayer');
    slots.push({ t, label: zoned(t, viewTz), statuses, free, anyWorking });
  }
  return slots;
}

/** Top slots: everyone free first, then most people free, earliest wins ties. */
export function bestSlots(slots, n = 5) {
  return slots.filter((s) => s.free > 0).sort((a, b) => b.free - a.free || a.t - b.t).slice(0, n);
}

export function toIcs({ t, length, title, members }) {
  const stamp = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const desc = members.map((m) => `${m.name}: ${m.localStr}`).join('\\n');
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SalahSlot//EN', 'BEGIN:VEVENT',
    `UID:${t}-${Math.random().toString(36).slice(2)}@salahslot`,
    `DTSTAMP:${stamp(Date.now())}`, `DTSTART:${stamp(t)}`, `DTEND:${stamp(t + length * MIN)}`,
    `SUMMARY:${title.replace(/[,;]/g, ' ')}`,
    `DESCRIPTION:Planned around prayer times with SalahSlot\\n${desc}`,
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');
}
