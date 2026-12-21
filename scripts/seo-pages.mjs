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

function page({ urlPath, title, description, h1, intro, body, preset = [], ramadan = false, breadcrumbs, contentOnly = false, extraLd = [], nav }) {
  const url = `${SITE}${urlPath}`;
  const ld = [{ '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: breadcrumbs.map(([name, p], i) => ({ '@type': 'ListItem', position: i + 1, name, item: `${SITE}${p}` })) }, ...extraLd];
  let html = template
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`)
    .replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${esc(description)}" />`)
    .replace(/<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${url}" />`)
    .replace(/<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${esc(title)}" />`)
    .replace(/<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${esc(description)}" />`)
    .replace(/<meta property="og:url"[^>]*>/, `<meta property="og:url" content="${url}" />`)
    .replace('<!--seo-head-->', ld.map((x) => `<script type="application/ld+json">${JSON.stringify(x)}</script>`).join('\n  '))
    .replace(/<h1>[\s\S]*?<\/h1>/, `<h1>${esc(h1)}</h1>`)
    .replace(/(<section class="hero">[\s\S]*?<p>)[\s\S]*?(<\/p>)/, `$1${intro}$2`)
    .replace('<!--seo-body-->', body);
  if (nav) html = html.replace(`<a href="${nav}">`, `<a href="${nav}" aria-current="page">`);
  if (contentOnly) {
    // No planner on this page: drop the app, dialogs, app script and the sign-in button
    html = html
      .replace(/<!--app-start-->[\s\S]*?<!--app-end-->/, '')
      .replace(/<!--dlg-start-->[\s\S]*?<!--dlg-end-->/, '')
      .replace(/<p class="cta">[\s\S]*?<\/p>/, '')
      .replace(/<script type="module"[^>]*src="\/assets\/[^"]+"><\/script>/, '')
      .replace(/<link rel="modulepreload"[^>]*>/g, '')
      .replace(/<button id="acct"[^>]*>[\s\S]*?<\/button>/, '<a class="btn-app small-btn" href="/">Open planner</a>');
  } else {
    html = html.replace('<body>', `<body data-preset="${esc(preset.join('|'))}"${ramadan ? ' data-ramadan="1"' : ''}>`);
  }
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
    body, preset: [a.id, b.id], nav: '/meeting-planner/',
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
  body: hubBody, preset: ['Lahore, Pakistan', 'Riyadh, Saudi Arabia', 'London, United Kingdom'], nav: '/meeting-planner/',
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


urls.push(page({
  urlPath: '/about/', contentOnly: true, nav: '/about/',
  title: 'How SalahSlot Works | Prayer-Aware Meeting Planner FAQ',
  description: 'How SalahSlot finds meeting times across time zones that avoid prayer times, plus answers on calculation methods, Ramadan, Jumuah, privacy and invites.',
  h1: 'How SalahSlot works',
  intro: 'Most time zone converters only show working hours. SalahSlot also calculates Fajr, Dhuhr, Asr, Maghrib and Isha for every person\'s city, and only suggests times that are clear of them.',
  body: `
    <section class="content pair">
      <h2>Three steps</h2>
      <ol class="steps">
        <li><b>Add people by city.</b> Each city comes with its time zone, its usual calculation method and Asr madhab. Change them if a colleague follows something else.</li>
        <li><b>Set working hours and weekends.</b> Gulf colleagues default to a Friday–Saturday weekend, others to Saturday–Sunday. Untick "Prays" for anyone who doesn't need prayer windows blocked.</li>
        <li><b>Pick a time.</b> Green times work for everyone. Tap one to add a Meet, Teams or Zoom link and email invites showing each person's local time.</li>
      </ol>
      <p><a class="btn-app big-cta" href="/">Open the planner</a></p>
    </section>
    <section class="content" id="faq">
      <h2>FAQ</h2>
      <details><summary>How are prayer times calculated?</summary><p>With the open-source Adhan astronomical library, using the method common in each city (Umm al-Qura for Saudi Arabia, Karachi for Pakistan, Egyptian for Egypt, ISNA for North America, and so on). You can change the method and Asr madhab per person. Local mosque timetables can differ by a few minutes, which the prayer buffer covers.</p></details><details><summary>Do I need an account?</summary><p>No. The planner works fully in your browser. Sign in only if you want your teams and meetings synced between the website and the Android app.</p></details><details><summary>Is my team's data stored anywhere?</summary><p>Without an account, only in your own browser and in share links you create. With an account, your teams and meetings are stored on our server so they sync to your phone, and you can delete your account at any time.</p></details><details><summary>What does Ramadan mode do?</summary><p>It blocks 30 minutes before Maghrib to 60 minutes after it, so nobody gets a call at iftar.</p></details><details><summary>How does Jumu'ah work?</summary><p>On Fridays, about 75 minutes around Dhuhr are blocked in each city for people who pray. In most Gulf countries Friday is also the weekend, which the planner respects.</p></details><details><summary>Can I add Google Meet or Teams links?</summary><p>Yes. Paste any Google Meet, Microsoft Teams or Zoom link when you schedule. Invite emails include a join button and a calendar file.</p></details><details><summary>Is it free?</summary><p>Yes. SalahSlot is free, built by Aviner Technologies.</p></details>
    </section>`,
  breadcrumbs: [['SalahSlot', '/'], ['How it works', '/about/']],
  extraLd: [{"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": "How are prayer times calculated?", "acceptedAnswer": {"@type": "Answer", "text": "With the open-source Adhan astronomical library, using the method common in each city (Umm al-Qura for Saudi Arabia, Karachi for Pakistan, Egyptian for Egypt, ISNA for North America, and so on). You can change the method and Asr madhab per person. Local mosque timetables can differ by a few minutes, which the prayer buffer covers."}}, {"@type": "Question", "name": "Do I need an account?", "acceptedAnswer": {"@type": "Answer", "text": "No. The planner works fully in your browser. Sign in only if you want your teams and meetings synced between the website and the Android app."}}, {"@type": "Question", "name": "Is my team's data stored anywhere?", "acceptedAnswer": {"@type": "Answer", "text": "Without an account, only in your own browser and in share links you create. With an account, your teams and meetings are stored on our server so they sync to your phone, and you can delete your account at any time."}}, {"@type": "Question", "name": "What does Ramadan mode do?", "acceptedAnswer": {"@type": "Answer", "text": "It blocks 30 minutes before Maghrib to 60 minutes after it, so nobody gets a call at iftar."}}, {"@type": "Question", "name": "How does Jumu'ah work?", "acceptedAnswer": {"@type": "Answer", "text": "On Fridays, about 75 minutes around Dhuhr are blocked in each city for people who pray. In most Gulf countries Friday is also the weekend, which the planner respects."}}, {"@type": "Question", "name": "Can I add Google Meet or Teams links?", "acceptedAnswer": {"@type": "Answer", "text": "Yes. Paste any Google Meet, Microsoft Teams or Zoom link when you schedule. Invite emails include a join button and a calendar file."}}, {"@type": "Question", "name": "Is it free?", "acceptedAnswer": {"@type": "Answer", "text": "Yes. SalahSlot is free, built by Aviner Technologies."}}]}],
}));

urls.push(page({
  urlPath: '/android/', contentOnly: true, nav: '/android/',
  title: 'SalahSlot for Android | Prayer Time Meeting Planner App',
  description: 'Download the free SalahSlot Android app: plan meetings across time zones that avoid prayer times, with sync, Meet/Teams links and email invites.',
  h1: 'SalahSlot for Android',
  intro: 'The same planner in your pocket. Sign in with the same account and your teams and meetings sync with the website.',
  body: `
    <section class="content pair">
      <p><a class="btn-app big-cta" href="/download/salahslot.apk" rel="nofollow">⬇ Download the APK</a></p>
      <h2>Install in three steps</h2>
      <ol class="steps">
        <li>Open this page on your Android phone and tap <b>Download the APK</b>.</li>
        <li>Open <b>salahslot.apk</b>. If Android asks, allow your browser to <b>install unknown apps</b> (Settings → Apps → your browser).</li>
        <li>Tap <b>Install</b>, then open SalahSlot.</li>
      </ol>
      <p class="muted small">Android 6.0 or newer. To check the file, compare its SHA-256 with <a href="/download/salahslot.apk.sha256" rel="nofollow">salahslot.apk.sha256</a>. Coming to Google Play soon.</p>
    </section>`,
  breadcrumbs: [['SalahSlot', '/'], ['Android app', '/android/']],
}));

// Sitemap
fs.writeFileSync(path.join(DIST, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) =>
    `  <url><loc>${SITE}${u}</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>${u === '/' ? '1.0' : u.split('/').length > 3 ? '0.6' : '0.8'}</priority></url>`).join('\n')}\n</urlset>\n`);

console.log(`SEO: ${urls.length} pages in sitemap (${pairs.length} city pairs)`);
