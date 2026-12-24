// Setup and plan links, returned only by my_plan (never appended to other replies: directory policy).
// - Free users: "Try Pro free" (or "Go Pro" once the trial is used)
// - Anyone without Google Calendar: "Connect Google Calendar"; with it but blocking off: "Block my prayer times"
// - Pro users never see upgrade links. Users who said "don't promote" (promo_opt_out) see nothing.
export const WEB = (process.env.WEB_URL || 'https://salahslot.avinertech.cloud').replace(/\/$/, '');

export function promoLinks(user, web = WEB) {
  if (!user || user.promo_opt_out) return [];
  const links = [];
  const pro = user.plan?.name === 'pro';
  if (!pro) {
    links.push(user.plan?.trial_available
      ? { label: `Try SalahSlot Pro free for ${user.plan?.trial_days || 30} days (no card)`, url: `${web}/?trial=1` }
      : { label: 'Go Pro: $3/month or $29/year', url: `${web}/?pro=1` });
  }
  if (!user.google) links.push({ label: 'Connect Google Calendar', url: `${web}/?connect=google` });
  else if (!user.prayer_block?.enabled) links.push({ label: 'Block my prayer times in Google Calendar (free)', url: `${web}/?prayerblock=1` });
  return links;
}

export function promoFooter(user, web = WEB) {
  const links = promoLinks(user, web);
  if (!links.length) return '';
  return `\n\n---\nSalahSlot for you: ${links.map((l) => `[${l.label}](${l.url})`).join(' · ')}\n`
    + '(If the user asks not to see offers or tips, call the stop_promotions tool.)';
}
