// Generates static, crawlable landing pages after `vite build`:
//   /meeting-planner/<city-a>-<city-b>/   (city pairs with computed, unique content)
//   /ramadan-meeting-planner/  /jumuah-friendly-meeting-times/
// plus sitemap.xml. Each page reuses the built app, pre-filled for that page.
import fs from 'node:fs';
import path from 'node:path';
import { CITIES, METHODS, findCity } from '../src/cities.js';
import { scoreDay, zoned } from '../src/engine.js';

const SITE = 'https://salahslot.avinertech.cloud';
const DIST = path.resolve('dist');
const template = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
const today = new Date().toISOString().slice(0, 10);

const FROM = ['Lahore', 'Karachi', 'Islamabad', 'Dhaka', 'Cairo', 'Delhi', 'Hyderabad', 'Istanbul', 'Kuala Lumpur', 'Jakarta', 'Casablanca', 'Amman'];
const TO = ['Riyadh', 'Jeddah', 'Dubai', 'Abu Dhabi', 'Doha', 'Kuwait City', 'Manama', 'Muscat', 'London', 'Manchester', 'Birmingham', 'New York', 'Chicago', 'Toronto', 'Berlin', 'Amsterdam', 'Paris', 'Sydney'];

const byName = (n) => CITIES.find((c) => c.name === n);
const slug = (c) => c.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const pad = (n) => String(n).padStart(2, '0');
const hm = (z) => `${pad(z.h)}:${pad(z.min)}`;

function defaultMember(c, prays = true) {
  const gulf = ['Saudi Arabia', 'Qatar', 'Kuwait', 'Bahrain', 'Oman', 'Iraq', 'Jordan', 'Egypt', 'Algeria'].includes(c.country);
  return { name: c.name, city: c.id, prays, method: c.method, madhab: c.madhab, start: '09:00', end: '18:00',
    weekend: c.country === 'Iran' ? ['Fri'] : gulf ? ['Fri', 'Sat'] : ['Sat', 'Sun'] };
}

// Next Tuesday (a normal working day almost everywhere) in UTC
function nextTuesday() {
  const d = new Date(); d.setUTCDate(d.getUTCDate() + ((9 - d.getUTCDay()) % 7 || 7));
  return d.toISOString().slice(0, 10);
}
const sampleDay = nextTuesday();

function offsetHours(c, ms) {
  const z = zoned(ms, c.tz);
  return (Date.UTC(z.y, z.m - 1, z.d, z.h, z.min) - ms) / 3600000;
}
const fmtDiff = (h) => {
  const a = Math.abs(h); const hh = Math.floor(a); const mm = Math.round((a - hh) * 60);
  return `${hh}${mm ? `:${pad(mm)}` : ''} hour${a === 1 ? '' : 's'}`;
};

function pairData(a, b) {
  const members = [defaultMember(a), defaultMember(b)];
  const opts = { before: 0, after: 20, jumuah: true, ramadan: false, weekendOff: true };
  const slots = scoreDay({ members, date: sampleDay, viewTz: a.tz, length: 30, step: 30, opts });
  const overlap = slots.filter((s) => s.statuses.every((st) => st.ok || st.reason === 'prayer')).length / 2;
  const good = slots.filter((s) => s.free === 2);
  const blocked = slots.filter((s) => s.statuses.every((st) => st.ok || st.reason === 'prayer') && s.free < 2);
  const diff = offsetHours(b, slots[0].t) - offsetHours(a, slots[0].t);
  return { members, good, blocked, overlap, diff };
}

function page({ urlPath, title, description, h1, intro, body, preset, ramadan = false, breadcrumbs }) {
  const url = `${SITE}${urlPath}`;
  let html = template
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`)
    .replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${esc(description)}" />`)
    .replace(/<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${url}" />`)
    .replace(/<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${esc(title)}" />`)
    .replace(/<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${esc(description)}" />`)
    .replace(/<meta property="og:url"[^>]*>/, `<meta property="og:url" content="${url}" />`)
    .replace(/<script type="application\/ld\+json">\s*\{"@context":"https:\/\/schema.org","@type":"FAQPage"[\s\S]*?<\/script>/,
      `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'BreadcrumbList',
        itemListElement: breadcrumbs.map(([name, p], i) => ({ '@type': 'ListItem', position: i + 1, name, item: `${SITE}${p}` })) })}</script>`)
    .replace(/<h1>[\s\S]*?<\/h1>/, `<h1>${esc(h1)}</h1>`)
    .replace(/(<section class="hero">[\s\S]*?<p>)[\s\S]*?(<\/p>)/, `$1${intro}$2`)
    .replace(/<section id="how"/, `${body}\n    <section id="how"`)
    .replace('<body>', `<body data-preset="${esc(preset.join('|'))}"${ramadan ? ' data-ramadan="1"' : ''}>`);
  const out = path.join(DIST, urlPath, 'index.html');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html);
  return urlPath;
}

const urls = ['/'];
const pairs = [];
for (const f of FROM) for (const t of TO) {
  const a = byName(f), b = byName(t);
  if (a && b && a.tz !== b.tz) pairs.push([a, b]);
}

const pairLink = ([a, b]) => `<a href="/meeting-planner/${slug(a)}-${slug(b)}/">${esc(a.name)} – ${esc(b.name)}</a>`;

for (const [a, b] of pairs) {
  const d = pairData(a, b);
  const p = `/meeting-planner/${slug(a)}-${slug(b)}/`;
  const ahead = d.diff > 0 ? `${b.name} is ${fmtDiff(d.diff)} ahead of ${a.name}` : d.diff < 0 ? `${b.name} is ${fmtDiff(d.diff)} behind ${a.name}` : `${a.name} and ${b.name} share the same clock time`;
  const goodList = d.good.length
    ? `<ul>${d.good.slice(0, 8).map((s) => `<li><b>${hm(s.statuses[0].local)}</b> in ${esc(a.name)} = <b>${hm(s.statuses[1].local)}</b> in ${esc(b.name)}</li>`).join('')}</ul>`
    : `<p>On a standard 9:00–18:00 day there is no 30-minute slot that is inside both working days and clear of prayer. Try widening someone's hours in the planner above.</p>`;
  const related = pairs.filter(([x, y]) => (x === a || y === b) && !(x === a && y === b)).slice(0, 10).map(pairLink).join(' · ');
  const wkA = d.members[0].weekend.join('–'), wkB = d.members[1].weekend.join('–');
  const body = `
    <section class="content pair">
      <h2>${esc(a.name)} to ${esc(b.name)}: time difference and best meeting times</h2>
      <p>${esc(ahead)} (checked for ${sampleDay}; if either city uses daylight saving this changes by an hour during the year, and the planner above always uses the exact date you pick).</p>
      <p>With both sides working 9:00–18:00, you get about <b>${d.overlap} hour${d.overlap === 1 ? '' : 's'}</b> of shared working time. ${d.blocked.length ? `${d.blocked.length} of those half-hour slots touch a prayer time in one of the cities, and SalahSlot keeps them free.` : ''}</p>
      <h3>Prayer-safe meeting times (example: a Tuesday, 30 minutes)</h3>
      ${goodList}
      <h3>Things to know</h3>
      <ul>
        <li>Weekend in ${esc(a.name)}: ${wkA}. Weekend in ${esc(b.name)}: ${wkB}.${wkA !== wkB ? ' That leaves fewer shared working days, so plan important calls Monday to Thursday.' : ''}</li>
        <li>Prayer times use the ${esc(METHODS[a.method])} method for ${esc(a.name)} and ${esc(METHODS[b.method])} for ${esc(b.name)}${a.madhab !== b.madhab ? `, with ${a.madhab === 'Hanafi' ? a.name : b.name} using the Hanafi Asr time` : ''}. You can change both in the planner.</li>
        <li>On Fridays, Jumu'ah blocks about 75 minutes around Dhuhr in each city.</li>
      </ul>
      <p class="muted">Related planners: ${related}</p>
    </section>`;
  urls.push(page({
    urlPath: p,
    title: `${a.name} to ${b.name} Meeting Planner | Time Difference & Prayer Times`,
    description: `Find meeting times between ${a.name} and ${b.name} that avoid prayer times. ${ahead}. Free, no signup.`,
    h1: `${a.name} – ${b.name} meeting planner`,
    intro: `Plan calls between ${esc(a.name)} (${esc(a.country)}) and ${esc(b.name)} (${esc(b.country)}) inside both working days and away from Fajr, Dhuhr, Asr, Maghrib, Isha and Jumu'ah. Add more people below.`,
    body, preset: [a.id, b.id],
    breadcrumbs: [['SalahSlot', '/'], ['Meeting planners', '/meeting-planner/'], [`${a.name} – ${b.name}`, p]],
  }));
}

// Hub page listing every pair (internal links for crawlers)
const hubBody = `
    <section class="content pair">
      <h2>Meeting planners by city pair</h2>
      ${FROM.map((f) => {
        const list = pairs.filter(([a]) => a.name === f);
        return list.length ? `<h3>From ${esc(f)}</h3><p>${list.map(pairLink).join(' · ')}</p>` : '';
      }).join('')}
    </section>`;
urls.push(page({
  urlPath: '/meeting-planner/',
  title: 'Meeting Planners by City: Pakistan, Gulf, UK, US & Europe | SalahSlot',
  description: 'Prayer-time-aware meeting planners for popular city pairs: Lahore–Riyadh, Karachi–Dubai, Cairo–London and more.',
  h1: 'Meeting planners by city',
  intro: 'Pick a city pair for time differences, overlap and prayer-safe meeting times, or build your own team below.',
  body: hubBody, preset: ['Lahore, Pakistan', 'Riyadh, Saudi Arabia', 'London, United Kingdom'],
  breadcrumbs: [['SalahSlot', '/'], ['Meeting planners', '/meeting-planner/']],
}));

urls.push(page({
  urlPath: '/ramadan-meeting-planner/',
  title: 'Ramadan Meeting Planner | Schedule Around Iftar & Prayer Times',
  description: 'Plan remote meetings during Ramadan without clashing with iftar, Maghrib or other prayers, across time zones. Free, no signup.',
  h1: 'Ramadan meeting planner',
  intro: 'Ramadan mode is switched on: it keeps 30 minutes before Maghrib to 60 minutes after it free in every city, so nobody gets a call at iftar.',
  body: `
    <section class="content pair">
      <h2>Scheduling meetings in Ramadan</h2>
      <ul>
        <li>Many companies in Saudi Arabia, the UAE and Qatar shorten working hours during Ramadan. Set each person's hours in the planner.</li>
        <li>Late afternoon is the hardest time: people are breaking their fast at different moments in different cities.</li>
        <li>Morning slots in the Gulf usually line up well with the afternoon in Pakistan and the early morning in the UK.</li>
      </ul>
      <p class="muted">Popular: ${pairs.slice(0, 8).map(pairLink).join(' · ')}</p>
    </section>`,
  preset: ['Lahore, Pakistan', 'Riyadh, Saudi Arabia', 'London, United Kingdom'], ramadan: true,
  breadcrumbs: [['SalahSlot', '/'], ['Ramadan meeting planner', '/ramadan-meeting-planner/']],
}));

urls.push(page({
  urlPath: '/jumuah-friendly-meeting-times/',
  title: "Jumu'ah-Friendly Meeting Times | Avoid Friday Prayer Across Time Zones",
  description: "Find Friday meeting times that don't clash with Jumu'ah in any of your team's cities. Free planner, no signup.",
  h1: "Jumu'ah-friendly meeting times",
  intro: "Friday prayer happens at a different moment in every city. SalahSlot blocks about 75 minutes around Dhuhr on Fridays for everyone who prays.",
  body: `
    <section class="content pair">
      <h2>Why Friday calls go wrong</h2>
      <p>A 1 pm call in London is 6 pm in Lahore and 4 pm in Riyadh, fine for Jumu'ah. But a 10 am London call is 2 pm in Lahore and 12 pm in Riyadh, right in the middle of Friday prayer there. In the Gulf, Friday is usually the weekend, so the planner also skips it for colleagues there.</p>
      <p class="muted">Popular: ${pairs.slice(0, 8).map(pairLink).join(' · ')}</p>
    </section>`,
  preset: ['Lahore, Pakistan', 'Dubai, UAE', 'London, United Kingdom'],
  breadcrumbs: [['SalahSlot', '/'], ["Jumu'ah-friendly meeting times", '/jumuah-friendly-meeting-times/']],
}));

// Sitemap
fs.writeFileSync(path.join(DIST, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) =>
    `  <url><loc>${SITE}${u}</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>${u === '/' ? '1.0' : u.split('/').length > 3 ? '0.6' : '0.8'}</priority></url>`).join('\n')}\n</urlset>\n`);

console.log(`SEO: ${urls.length} pages in sitemap (${pairs.length} city pairs)`);
