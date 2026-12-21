import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreDay, bestSlots, zonedToUtc, zoned, memberStatus } from '../src/engine.js';

const mk = (city, prays = true, weekend = ['Sat', 'Sun']) => ({ name: city, city, prays, start: '09:00', end: '18:00', weekend });
const opts = { before: 0, after: 20, jumuah: true, ramadan: false, weekendOff: true };

test('zonedToUtc round-trips across DST', () => {
  const t = zonedToUtc(2026, 3, 29, 10, 0, 'Europe/London'); // day after UK clocks change
  const z = zoned(t, 'Europe/London');
  assert.equal(`${z.h}:${z.min}`, '10:0');
});

test('no slot overlaps a prayer for someone who prays', () => {
  const members = [mk('Lahore, Pakistan'), mk('Riyadh, Saudi Arabia', true, ['Fri', 'Sat'])];
  const slots = scoreDay({ members, date: '2026-12-21', viewTz: 'Asia/Karachi', length: 30, step: 15, opts });
  for (const s of bestSlots(slots, 10)) for (const st of s.statuses) assert.notEqual(st.reason, 'prayer');
});

test('Friday blocks Jumuah in Lahore', () => {
  const m = mk('Lahore, Pakistan');
  const t = zonedToUtc(2026, 12, 25, 12, 30, 'Asia/Karachi'); // Friday
  const s = memberStatus(m, t, 30, opts);
  assert.equal(s.prayer, 'jumuah');
});

test('weekend respected', () => {
  const t = zonedToUtc(2026, 12, 25, 11, 0, 'Asia/Riyadh'); // Friday in Riyadh
  assert.equal(memberStatus(mk('Riyadh, Saudi Arabia', true, ['Fri', 'Sat']), t, 30, opts).reason, 'weekend');
});

test('non-praying member is never blocked by prayer', () => {
  const t = zonedToUtc(2026, 12, 21, 12, 5, 'Europe/London');
  assert.notEqual(memberStatus(mk('London, United Kingdom', false), t, 30, opts).reason, 'prayer');
});
