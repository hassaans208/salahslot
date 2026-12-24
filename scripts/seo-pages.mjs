// Generates static, crawlable landing pages after `vite build`:
//   /meeting-planner/<city-a>-<city-b>/   (city pairs with computed, unique content)
//   /ramadan-meeting-planner/  /jumuah-friendly-meeting-times/
// plus sitemap.xml. Each page reuses the built app, pre-filled for that page.
import fs from 'node:fs';
import path from 'node:path';
import { CITIES, METHODS, findCity } from '../src/cities.js';
import { scoreDay, zoned } from '../src/engine.js';

const SITE = 'https://salahslot.avinertech.cloud';
const CONTACT = 'support@avinertech.com';
const EFFECTIVE = 'December 22, 2026';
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
      <details><summary>How are prayer times calculated?</summary><p>With the open-source Adhan astronomical library, using the method common in each city (Umm al-Qura for Saudi Arabia, Karachi for Pakistan, Egyptian for Egypt, ISNA for North America, and so on). You can change the method and Asr madhab per person. Local mosque timetables can differ by a few minutes, which the prayer buffer covers.</p></details><details><summary>Do I need an account?</summary><p>No. The planner works fully in your browser. Sign in only if you want your teams and meetings synced between the website and the Android app.</p></details><details><summary>Is my team's data stored anywhere?</summary><p>Without an account, only in your own browser and in share links you create. With an account, your teams and meetings are stored on our server so they sync to your phone, and you can delete your account at any time.</p></details><details><summary>What does Ramadan mode do?</summary><p>It blocks 30 minutes before Maghrib to 60 minutes after it, so nobody gets a call at iftar.</p></details><details><summary>How does Jumu'ah work?</summary><p>On Fridays, about 75 minutes around Dhuhr are blocked in each city for people who pray. In most Gulf countries Friday is also the weekend, which the planner respects.</p></details><details><summary>Can I add Google Meet or Teams links?</summary><p>Yes. Paste any Google Meet, Microsoft Teams or Zoom link when you schedule. Invite emails include a join button and a calendar file.</p></details><details><summary>Is it free?</summary><p>The planner, Ramadan mode and blocking your prayer times in Google Calendar are free. SalahSlot Pro ($3/month or $29/year, with a free month and no card needed) adds 50 teams, 50 people per team and 30 AI overviews a day. Built by Aviner Technologies.</p></details><details><summary>Can I use SalahSlot in Claude?</summary><p>Yes. Add the SalahSlot connector in Claude and ask it to find meeting times, add teammates, schedule meetings or block your prayer times. <a href="/claude/">Set it up</a>.</p></details>
    </section>`,
  breadcrumbs: [['SalahSlot', '/'], ['How it works', '/about/']],
  extraLd: [{"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": "How are prayer times calculated?", "acceptedAnswer": {"@type": "Answer", "text": "With the open-source Adhan astronomical library, using the method common in each city (Umm al-Qura for Saudi Arabia, Karachi for Pakistan, Egyptian for Egypt, ISNA for North America, and so on). You can change the method and Asr madhab per person. Local mosque timetables can differ by a few minutes, which the prayer buffer covers."}}, {"@type": "Question", "name": "Do I need an account?", "acceptedAnswer": {"@type": "Answer", "text": "No. The planner works fully in your browser. Sign in only if you want your teams and meetings synced between the website and the Android app."}}, {"@type": "Question", "name": "Is my team's data stored anywhere?", "acceptedAnswer": {"@type": "Answer", "text": "Without an account, only in your own browser and in share links you create. With an account, your teams and meetings are stored on our server so they sync to your phone, and you can delete your account at any time."}}, {"@type": "Question", "name": "What does Ramadan mode do?", "acceptedAnswer": {"@type": "Answer", "text": "It blocks 30 minutes before Maghrib to 60 minutes after it, so nobody gets a call at iftar."}}, {"@type": "Question", "name": "How does Jumu'ah work?", "acceptedAnswer": {"@type": "Answer", "text": "On Fridays, about 75 minutes around Dhuhr are blocked in each city for people who pray. In most Gulf countries Friday is also the weekend, which the planner respects."}}, {"@type": "Question", "name": "Can I add Google Meet or Teams links?", "acceptedAnswer": {"@type": "Answer", "text": "Yes. Paste any Google Meet, Microsoft Teams or Zoom link when you schedule. Invite emails include a join button and a calendar file."}}, {"@type": "Question", "name": "Is it free?", "acceptedAnswer": {"@type": "Answer", "text": "The planner, Ramadan mode and blocking your prayer times in Google Calendar are free. SalahSlot Pro ($3/month or $29/year, with a free month and no card needed) adds 50 teams, 50 people per team and 30 AI overviews a day."}}, {"@type": "Question", "name": "Can I use SalahSlot in Claude?", "acceptedAnswer": {"@type": "Answer", "text": "Yes. Add the SalahSlot connector in Claude and ask it to find meeting times, add teammates, schedule meetings or block your prayer times."}}]}],
}));

urls.push(page({
  urlPath: '/claude/', contentOnly: true, nav: '/claude/',
  title: 'SalahSlot for Claude | Plan Meetings Around Prayer Times in Claude',
  description: 'Add the SalahSlot connector to Claude: find meeting times across time zones that avoid prayer times, manage your team, schedule meetings and block your prayer times in Google Calendar.',
  h1: 'SalahSlot in Claude',
  intro: 'Ask Claude in plain words, like "Find 45 minutes this week for my design team that avoids Asr and Jumu\'ah", and it plans with your real SalahSlot teams, meetings and calendar.',
  body: `
    <section class="content pair">
      <h2>Connect in one minute</h2>
      <ol class="steps">
        <li>In Claude, open <b>Settings → Connectors</b> and choose <b>Add custom connector</b>. Menu names can vary slightly between plans.</li>
        <li>Name it <b>SalahSlot</b> and paste this URL:<br /><input class="copy-url" readonly value="https://mcp-salahslot.avinertech.cloud/mcp" aria-label="SalahSlot connector URL" /></li>
        <li>Click <b>Connect</b> and sign in with Google, GitHub, Microsoft or your SalahSlot password. Your teams and meetings appear in Claude right away.</li>
      </ol>
      <p class="muted small">Claude only gets access to your SalahSlot account, through a token you can revoke by removing the connector. It never sees your password.</p>
    </section>
    <section class="content">
      <h2>What you can ask</h2>
      <ul class="feature-list">
        <li><b>"Find a time for my team next Tuesday"</b>: best slots across everyone's time zone, working hours and prayer times, with each person's local time.</li>
        <li><b>"Add Aisha in Riyadh, 9 to 5"</b>: create teams, add, edit or remove people.</li>
        <li><b>"Schedule it with this Meet link and email everyone"</b>: meetings with Google Meet, Teams or Zoom links and email invites (Claude asks before sending).</li>
        <li><b>"What's my day look like?"</b>: your meetings plus Google Calendar, and an AI overview.</li>
        <li><b>"Block my prayer times in my calendar"</b>: busy events for each prayer, every day, free.</li>
        <li><b>"What plan am I on?"</b>, <b>"Start my free Pro month"</b>, <b>"Upgrade me to Pro"</b>: plan, trial and a secure checkout link.</li>
        <li><b>"Stop SalahSlot offer emails"</b>: turns off offer and trial-reminder emails.</li>
      </ul>
    </section>
    <section class="content">
      <h2>Free and Pro in Claude</h2>
      <table class="plan-table">
        <thead><tr><th></th><th>Free</th><th>Pro</th></tr></thead>
        <tbody>
          <tr><td>Find times, schedule, invites</td><td>✓</td><td>✓</td></tr>
          <tr><td>Block prayer times in Google Calendar</td><td>✓</td><td>✓</td></tr>
          <tr><td>Ramadan mode</td><td>✓</td><td>✓</td></tr>
          <tr><td>Saved teams</td><td>3</td><td>50</td></tr>
          <tr><td>People per team</td><td>8</td><td>50</td></tr>
          <tr><td>AI day overviews</td><td>3 a day</td><td>30 a day</td></tr>
        </tbody>
      </table>
      <p>Pro is $3/month or $29/year, and every account can <a href="/?trial=1">try Pro free for a month without a card</a>.</p>
      <p class="muted small">SalahSlot never adds ads or offers to Claude's answers. You only see plan details when you ask, or when a free-plan limit stops an action.</p>
      <p><a class="btn-app big-cta" href="/">Open SalahSlot</a></p>
    </section>`,
  breadcrumbs: [['SalahSlot', '/'], ['SalahSlot in Claude', '/claude/']],
}));

urls.push(page({
  urlPath: '/android/', contentOnly: true, nav: '/android/',
  title: 'SalahSlot for Android | Prayer Time Meeting Planner App',
  description: 'Download the free SalahSlot Android app: plan meetings across time zones that avoid prayer times, with sync, Meet/Teams links and email invites.',
  h1: 'SalahSlot for Android',
  intro: 'The same planner in your pocket. Sign in with the same account and your teams and meetings sync with the website.',
  body: `
    <section class="content pair">
      <p><a class="btn-app big-cta" href="/download/salahslot.apk" rel="nofollow" data-track="apk_download" data-track-label="android_page">⬇ Download the APK</a></p>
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

urls.push(page({
  urlPath: '/privacy/', contentOnly: true,
  title: 'Privacy Policy | SalahSlot',
  description: 'How SalahSlot collects, uses, stores, shares and deletes your data, including Google user data from Google Calendar.',
  h1: 'Privacy policy',
  intro: `Effective ${EFFECTIVE}. SalahSlot is operated by Aviner Technologies ("we", "us"). This policy explains what data SalahSlot collects, why, and how you control it.`,
  body: `
    <section class="content pair legal">
      <h2>Summary</h2>
      <ul>
        <li>The planner works without an account. Without an account, your team stays in your own browser or phone.</li>
        <li>With an account, we store your teams and meetings so they sync between the website and the Android app.</li>
        <li>If you connect Google Calendar, we only use it to show your schedule in SalahSlot and to add, update and remove the meetings you schedule in SalahSlot. We never sell Google data, use it for advertising, or send it to AI services.</li>
        <li>You can disconnect Google or delete your account at any time, and the data is deleted.</li>
      </ul>

      <h2>1. Data we collect</h2>
      <h3>Without an account</h3>
      <p>Team names, cities, working hours and settings are saved only in your browser or on your phone. Share links contain this data inside the link itself and are not stored by us.</p>
      <h3>With an account</h3>
      <ul>
        <li><b>Account:</b> your name, email address and a hashed password.</li>
        <li><b>Teams:</b> names you enter for people, their cities, working hours, prayer settings and, if you add them, their email addresses (used only to send meeting invites you ask us to send).</li>
        <li><b>Meetings you schedule:</b> title, time, length, meeting link you paste (for example Google Meet, Microsoft Teams or Zoom) and attendees.</li>
        <li><b>Location (optional):</b> if you tap "Use my location", we store your approximate position rounded to about 1 km, your time zone and the nearest city name. You can clear it at any time.</li>
      </ul>
      <h3>Google user data (only if you connect Google Calendar)</h3>
      <p>When you choose "Connect Google Calendar", you sign in with Google and grant these permissions:</p>
      <ul>
        <li><b>Email address</b> (<code>email</code>, <code>openid</code>): to show which Google account is connected.</li>
        <li><b>Google Calendar events</b> (<code>https://www.googleapis.com/auth/calendar.events</code>): to read the events on your primary calendar for the day you are viewing, so SalahSlot can show your schedule next to your SalahSlot meetings; and to create, update and delete calendar events for meetings you schedule in SalahSlot.</li>
      </ul>
      <p>We store your Google account email and an OAuth refresh token (encrypted at rest). We do <b>not</b> store copies of your Google Calendar events: they are fetched when you open "My day", shown to you, and not saved. For events SalahSlot creates, we store only the Google event ID so we can update or remove that event later.</p>

      <h2>2. How we use Google user data</h2>
      <ul>
        <li>To display your Google Calendar events for the selected day inside SalahSlot.</li>
        <li>To add the meetings you schedule in SalahSlot to your Google Calendar, and to update or remove them when you change or delete the meeting. Google sends no emails for these events.</li>
      </ul>
      <p>We do not use Google user data for advertising, we do not sell it, we do not let humans read it (except with your explicit permission, for security reasons, to comply with law, or when it is aggregated and anonymized for internal operations), and we do not use it to develop, improve or train any artificial intelligence or machine learning models. Google Calendar data is <b>never</b> sent to the AI overview feature or any other AI service.</p>
      <p>If you turn on "Block my prayer times", SalahSlot creates busy events for your prayer times in your primary Google Calendar each day (the next 7 days), calculated from your saved location, and only ever updates or deletes the events it created. Turning it off removes the upcoming ones.</p>
      <p><b>SalahSlot's use and transfer of information received from Google APIs to any other app will adhere to the <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>, including the Limited Use requirements.</b></p>

      <h2>Claude connector</h2>
      <p>If you add SalahSlot to Claude, Claude can use your SalahSlot account through a revocable access token (we never see your Claude conversations or password). The connector only reads and changes your SalahSlot teams, meetings, plan and settings when Claude calls one of its tools on your behalf. Remove the connector in Claude to revoke access.</p>

      <h2>3. AI overview (Google Gemini)</h2>
      <p>The optional "AI overview" button sends a summary request to the Google Gemini API. It includes only your SalahSlot meetings for that day (meeting titles, times, length, attendee names and cities) and your prayer times. It never includes email addresses, meeting links, or any Google Calendar data. Gemini's processing is governed by Google's Gemini API terms. Summaries are cached on our server until your schedule changes, for at most 7 days.</p>

      <h2>4. Emails we send</h2>
      <p>When you schedule a meeting and choose "Email invites", we email the attendees you listed with the meeting time in their time zone, the meeting link and a calendar file. We do not use these addresses for anything else.</p>

      <h2>5. Analytics</h2>
      <p>The website uses Google Analytics 4 to count page views and feature usage (for example "meeting scheduled" or "error happened"). Google signals and ad personalization are turned off, and we do not send names or email addresses to analytics. The Android app does not use analytics.</p>

      <h2>6. Sharing</h2>
      <p>We do not sell or rent personal data. We share data only with service providers needed to run SalahSlot: our server host, our email delivery provider, Kelviq (payment processing for SalahSlot Pro; we never see or store card details), Google (Calendar API if you connect it, Gemini API for AI overview, Analytics on the website), or when required by law.</p>

      <h2>7. Storage and security</h2>
      <p>Data is stored on our server and transmitted over HTTPS. Passwords are hashed and Google refresh tokens are encrypted. Access to production systems is limited to the operator.</p>

      <h2>8. Your controls: revoke and delete</h2>
      <ul>
        <li><b>Disconnect Google Calendar:</b> in SalahSlot, open My day and choose "disconnect". We revoke our access with Google and delete the stored token and Google email immediately. You can also remove access at <a href="https://myaccount.google.com/permissions">myaccount.google.com/permissions</a>. Events already added to your calendar stay there unless you delete them.</li>
        <li><b>Delete your account:</b> on the website (My day → Delete account), in the Android app (Account → Delete account), or by emailing us. This permanently deletes your account, teams, meetings, location and Google connection from our database.</li>
        <li><b>Clear location:</b> tap your location in My day and choose clear.</li>
        <li><b>Without an account:</b> clear your browser's site data or uninstall the app.</li>
      </ul>

      <h2>9. Retention</h2>
      <p>We keep account data until you delete it. AI summaries are kept for at most 7 days. Server logs are kept for up to 14 days.</p>

      <h2>10. Children</h2>
      <p>SalahSlot is not directed at children under 13, and we do not knowingly collect their data.</p>

      <h2>11. Changes and contact</h2>
      <p>We will update this page if our practices change and update the effective date above. Questions or deletion requests: <a href="mailto:${CONTACT}">${CONTACT}</a>.</p>
    </section>`,
  breadcrumbs: [['SalahSlot', '/'], ['Privacy policy', '/privacy/']],
}));

urls.push(page({
  urlPath: '/terms/', contentOnly: true,
  title: 'Terms of Service | SalahSlot',
  description: 'Terms for using the SalahSlot website, Android app and API.',
  h1: 'Terms of service',
  intro: `Effective ${EFFECTIVE}. By using SalahSlot you agree to these terms.`,
  body: `
    <section class="content pair legal">
      <h2>The service</h2>
      <p>SalahSlot helps you find meeting times across time zones that avoid prayer times. It is provided "as is" by Aviner Technologies. The planner, prayer-time blocking and Ramadan mode are free. An optional paid plan, SalahSlot Pro, adds higher limits.</p>
      <h2>SalahSlot Pro, billing and refunds</h2>
      <p>SalahSlot Pro costs US$3 per month or US$29 per year, plus any applicable taxes, and renews automatically until you cancel. It raises your limits to 50 saved teams, 50 people per team and 30 AI overviews per day (free: 3 teams, 8 people per team, 3 AI overviews per day). Payments are processed by Kelviq, which acts as our merchant of record and reseller: Kelviq's checkout terms also apply and it appears on your statement.</p>
      <p>New accounts can try Pro free for 30 days, once per account, without entering a card. When the trial ends your account simply returns to the free plan; nothing is charged unless you choose to subscribe.</p>
      <p>You can cancel anytime from "Pro ✓" (Manage billing). Pro stays active until the end of the period you paid for, and then your account returns to the free plan. Nothing is deleted: teams above the free limit stay saved, but you can't add more until you are within the limit. If you're not happy, email us within 14 days of a payment and we'll refund it in full.</p>
      <h2>Prayer time accuracy</h2>
      <p>Prayer times are calculated astronomically and may differ by a few minutes from your local mosque. Check important times yourself.</p>
      <h2>Your account and content</h2>
      <p>You are responsible for the information you enter, including other people's names and email addresses, and for having permission to send them invites. Don't use SalahSlot to send spam or unlawful content. We may suspend accounts that abuse the service.</p>
      <h2>Third-party services</h2>
      <p>Google Calendar, Google Meet, Microsoft Teams, Zoom, Google Gemini and Kelviq (payments) are third-party services with their own terms. Connecting them is optional.</p>
      <h2>Liability</h2>
      <p>To the extent allowed by law, we are not liable for missed meetings, scheduling errors or indirect losses arising from using SalahSlot.</p>
      <h2>Changes and contact</h2>
      <p>We may update these terms and will change the effective date when we do. Contact: <a href="mailto:${CONTACT}">${CONTACT}</a>. See also our <a href="/privacy/">privacy policy</a>.</p>
    </section>`,
  breadcrumbs: [['SalahSlot', '/'], ['Terms of service', '/terms/']],
}));

// llms.txt: plain-text summary + key links for AI assistants (harmless if unused)
fs.writeFileSync(path.join(DIST, 'llms.txt'), `# SalahSlot

> SalahSlot is a free meeting planner for remote teams that finds meeting times across time zones that avoid prayer times (Fajr, Dhuhr, Asr, Maghrib, Isha and Friday Jumu'ah). It works in the browser, on Android, and inside Claude through an MCP connector.

Key facts:
- Prayer times are calculated per city (53 cities) with the local method (Umm al-Qura, Karachi, Egyptian, ISNA, Diyanet, Muslim World League and others) and Hanafi or standard Asr.
- Handles working hours, Gulf (Fri–Sat) and Western (Sat–Sun) weekends, daylight saving, Jumu'ah and a Ramadan mode that protects iftar.
- Schedules meetings with Google Meet, Microsoft Teams or Zoom links, emails invites with each person's local time, and syncs with Google Calendar.
- Free; no account needed to plan. Made by Aviner Technologies.

## Main pages
- [Planner](${SITE}/): find prayer-safe meeting times for a team
- [How it works and FAQ](${SITE}/about/)
- [Meeting planners by city pair](${SITE}/meeting-planner/)
- [Ramadan meeting planner](${SITE}/ramadan-meeting-planner/)
- [Jumu'ah-friendly meeting times](${SITE}/jumuah-friendly-meeting-times/)
- [Android app](${SITE}/android/)
- [Privacy policy](${SITE}/privacy/)

## Popular city pairs
${pairs.slice(0, 40).map(([a, b]) => `- [${a.name} to ${b.name}](${SITE}/meeting-planner/${slug(a)}-${slug(b)}/)`).join('\n')}
`);

// Sitemap
fs.writeFileSync(path.join(DIST, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) =>
    `  <url><loc>${SITE}${u}</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>${u === '/' ? '1.0' : u.split('/').length > 3 ? '0.6' : '0.8'}</priority></url>`).join('\n')}\n</urlset>\n`);

console.log(`SEO: ${urls.length} pages in sitemap (${pairs.length} city pairs)`);
