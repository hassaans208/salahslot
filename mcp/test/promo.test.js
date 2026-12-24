import { test } from 'node:test';
import assert from 'node:assert/strict';
import { promoLinks, promoFooter } from '../promo.js';

const W = 'https://app.test';
const base = { plan: { name: 'free', trial_available: true, trial_days: 30 }, google: null, prayer_block: { enabled: false }, promo_opt_out: false };

test('free user with nothing set up sees trial + connect Google', () => {
  assert.deepEqual(promoLinks(base, W).map((l) => l.url), [`${W}/?trial=1`, `${W}/?connect=google`]);
  assert.match(promoFooter(base, W), /\[Try SalahSlot Pro free for 30 days \(no card\)\]\(https:\/\/app\.test\/\?trial=1\)/);
});

test('trial used: Go Pro instead; Google connected: offer prayer blocking', () => {
  const u = { ...base, plan: { name: 'free', trial_available: false }, google: { email: 'a@b.c' } };
  assert.deepEqual(promoLinks(u, W).map((l) => l.url), [`${W}/?pro=1`, `${W}/?prayerblock=1`]);
});

test('pro users never see upgrade links', () => {
  const u = { ...base, plan: { name: 'pro', trial: false }, google: { email: 'a@b.c' } };
  assert.deepEqual(promoLinks(u, W).map((l) => l.url), [`${W}/?prayerblock=1`]);
  assert.equal(promoFooter({ ...u, prayer_block: { enabled: true } }, W), '');
});

test('pro trial users are not upsold either', () => {
  assert.ok(!promoLinks({ ...base, plan: { name: 'pro', trial: true } }, W).some((l) => /pro=1|trial=1/.test(l.url)));
});

test('opted out: nothing at all', () => {
  assert.deepEqual(promoLinks({ ...base, promo_opt_out: true }, W), []);
  assert.equal(promoFooter({ ...base, promo_opt_out: true }, W), '');
  assert.equal(promoFooter(null, W), '');
});
