# SEO and store search

## What's built in
- **220 static pages**, generated on every `npm run build` (`scripts/seo-pages.mjs`):
  - `/meeting-planner/<city>-<city>/`: 216 city pairs (Pakistan, India, Bangladesh, Egypt, Turkey, Malaysia, Indonesia, Morocco, Jordan → Gulf, UK, Europe, US, Canada, Australia). Each page has its own title, description, time difference, working-hour overlap and prayer-safe meeting times computed at build time, and opens the planner pre-filled for that pair.
  - `/meeting-planner/` hub, `/ramadan-meeting-planner/`, `/jumuah-friendly-meeting-times/`
- `sitemap.xml` (all pages, lastmod = build date), `robots.txt`, canonical URLs, Open Graph, structured data (WebApplication, MobileApplication, FAQPage, BreadcrumbList)
- Crawlable content in plain HTML (no JS needed to read it) and internal links between pages
- About 14 KB of gzipped JS, so pages are fast (Core Web Vitals)

To add city pairs, edit the `FROM` and `TO` lists in `scripts/seo-pages.mjs`.

## Do once after deploying
1. **Google Search Console** → add the domain `avinertech.cloud` (DNS TXT verification) → Sitemaps → submit `https://salahslot.avinertech.cloud/sitemap.xml`.
2. **Bing Webmaster Tools** → import from Search Console (this also covers DuckDuckGo and Yahoo).
3. URL Inspection → "Request indexing" for `/`, `/meeting-planner/`, `/meeting-planner/lahore-riyadh/`.
4. Link to it from avinertech.com, your LinkedIn, GitHub README and Product Hunt. Backlinks are the biggest remaining ranking factor.

## Target keywords
prayer time meeting planner · salah meeting scheduler · Muslim friendly meeting planner · meeting planner avoid prayer times · Lahore Riyadh time difference · Pakistan Saudi meeting time · Karachi Dubai meeting planner · Ramadan meeting planner · Jumuah meeting time · time zone meeting planner with prayer times

## Play Store listing (copy into Play Console)
**App name (30):** SalahSlot: Prayer Meeting Planner

**Short description (80):** Schedule meetings across time zones that never clash with prayer times.

**Full description:**
SalahSlot finds meeting times for remote teams that fall inside everyone's working hours and avoid prayer times, in every city at once.

Add your team by city: Lahore, Karachi, Riyadh, Jeddah, Dubai, Doha, Cairo, Istanbul, London, New York, Toronto, Kuala Lumpur and 40+ more. SalahSlot calculates Fajr, Dhuhr, Asr, Maghrib and Isha for each person with their local calculation method (Umm al-Qura, Karachi, Egyptian, ISNA, Diyanet, Muslim World League and others) and Hanafi or standard Asr.

• Best meeting times across time zones, in one tap
• Jumu'ah protection on Fridays
• Ramadan mode keeps iftar free
• Gulf weekends (Fri–Sat) and Western weekends handled automatically
• Add a Google Meet, Microsoft Teams or Zoom link
• Email invites with each person's local time and a calendar file
• Sync your teams with the SalahSlot website
• Works offline. Free.

Built for Muslim professionals, remote teams working with the Gulf, offshore teams in Pakistan, India, Bangladesh and Egypt, and anyone who wants respectful meeting times.

**Category:** Business · **Tags:** Meeting scheduler, Time zones, Productivity
**Screenshots:** best times screen, full-day grid, scheduling with a Meet link, Ramadan mode on
