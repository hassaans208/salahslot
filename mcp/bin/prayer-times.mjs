#!/usr/bin/env node
// Prayer times for the API's auto prayer blocker, from the same adhan engine as the web and app.
// Usage: node prayer-times.mjs '{"lat":31.52,"lng":74.36,"method":"Karachi","madhab":"Hanafi","from":"2026-12-23","days":7}'
// Prints: [{"date":"2026-12-23","prayer":"dhuhr","at":1798012345000}, ...]  (at = epoch ms)
import { Coordinates, CalculationMethod, PrayerTimes, Madhab } from 'adhan';

const PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

try {
  const q = JSON.parse(process.argv[2] || '{}');
  const lat = Number(q.lat), lng = Number(q.lng), days = Math.min(Math.max(Number(q.days) || 7, 1), 31);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new Error('bad coordinates');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(q.from || '')) throw new Error('bad from date');
  const make = CalculationMethod[q.method] || CalculationMethod.MuslimWorldLeague;
  const params = make();
  params.madhab = q.madhab === 'Hanafi' ? Madhab.Hanafi : Madhab.Shafi;
  const [y, m, d] = q.from.split('-').map(Number);
  const out = [];
  for (let i = 0; i < days; i++) {
    const day = new Date(Date.UTC(y, m - 1, d + i));
    // adhan reads the calendar day from local date parts, so build a local Date for that day
    const local = new Date(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate());
    const date = day.toISOString().slice(0, 10);
    const pt = new PrayerTimes(new Coordinates(lat, lng), local, params);
    for (const p of PRAYERS) out.push({ date, prayer: p, at: pt[p].getTime() });
  }
  process.stdout.write(JSON.stringify(out));
} catch (e) {
  process.stderr.write(String(e.message || e));
  process.exit(1);
}
