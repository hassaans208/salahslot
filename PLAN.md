# SalahSlot: Product, Launch and Growth Plan

**One line:** A meeting planner for remote teams that finds times inside everyone's working hours and avoids prayer times, across time zones.

**Subdomain:** salahslot.avinertech.cloud (change it in `index.html`, `public/robots.txt`, `public/sitemap.xml`, `deploy/nginx.conf`)

## 1. Why this, and why now

- Generic time-zone planners (World Time Buddy, Doodle, Calendly, cal.com) show working-hour overlap. None of them know about Dhuhr, Asr, Maghrib or Jumu'ah.
- The pain is real for teams split across Pakistan, the Gulf, Egypt, Turkey, Malaysia and Europe or the US. Someone always gets booked at Asr or during Jumu'ah, and they rarely say so.
- Saudi Vision 2030, the boom in Gulf remote hiring and Pakistani and Egyptian outsourcing all keep growing this audience.
- The first version needs no backend: zero hosting cost, nothing private stored, nothing to break.

## 2. Who it's for

1. Remote engineers and PMs in Pakistan, India and Egypt working for Gulf, UK or US companies
2. Gulf companies with offshore teams (HR and engineering managers)
3. Agencies and freelancers booking client calls
4. Muslim-friendly HR and DEI leads at international companies

## 3. v1 scope (built, in this repo)

- People by city (53 cities), each with its time zone, calculation method and Asr madhab, all editable per person
- Working hours plus per-person weekends (Fri–Sat for most of the Gulf, Sat–Sun elsewhere)
- Prayer buffer (15 to 45 min), a Jumu'ah window, and Ramadan mode (iftar protected)
- A "Prays" toggle so non-Muslim colleagues still count for working hours
- Best-times cards, a full-day colour grid, and a view in any time zone
- A slot dialog with an .ics invite and copyable invite text showing each person's local time
- Share links (team encoded in the URL hash, never sent to a server) and localStorage
- SEO: meta tags, OG image, JSON-LD (WebApplication + FAQPage), sitemap and robots
- Pure engine in `src/engine.js` with unit tests (DST, Jumu'ah, weekends, non-praying members)
- About 15 KB gzipped, no cookies, no third-party scripts, strict CSP

## 4. Deploy (plain NGINX)

See README "Deploy". Summary: DNS A record → nginx server block → certbot → `deploy.sh` (release folders + an atomic symlink, so you can roll back in one command).

## 5. Launch plan (first 30 days)

| Week | Action |
|---|---|
| 1 | Deploy. Submit to Google Search Console and Bing. Add Plausible or Umami (self-hosted, cookieless) and update the CSP `connect-src`/`script-src` for it. |
| 1 | LinkedIn post told as your own story: working from Lahore for a Riyadh company, the Asr call problem, built a fix. Short screen recording. |
| 2 | Post on r/remotework, r/MuslimLounge, r/pakistan, r/saudiarabia, Indie Hackers and Hacker News "Show HN" (lead with the technical angle: astronomical calculation, client-side, DST-safe). |
| 2 | Product Hunt launch on a Tuesday. Prepare 4 screenshots and the OG image. |
| 3 | Write 3 SEO pages: "Meeting time Lahore Riyadh", "Pakistan to UK meeting planner with prayer times", "Jumu'ah-friendly meeting times". Each one is the tool, pre-filled through a share link, plus 300 words. |
| 4 | Reach out to 20 Gulf and Pakistani tech HR leads and 10 Muslim professional communities (MPN UK, Muslim Tech Network, and so on). |

**Metrics:** weekly users, share links created, .ics downloads (the true "aha" moment), and returning users.

## 6. v2 roadmap (once v1 shows traction)

1. **City pages for SEO**: `/lahore-riyadh`, `/karachi-london`… generated at build time (programmatic SEO is the biggest growth lever).
2. **Google and Outlook calendar connect**: busy and free time combined with prayer. This needs a small Laravel API, which plays to your strength.
3. **Slack app**: `/salahslot @ali @emma`, which replies with the best 3 times (reuse `engine.js`; you've already built Smartie).
4. **Team workspaces**: saved teams, recurring-meeting fairness rotation.
5. **Booking page** ("Calendly that respects prayer"): `salahslot.com/hassaan` only exposes slots outside prayer windows.

## 7. Monetisation

- Free forever: the planner (it's your marketing).
- **Pro, $5/user/mo:** calendar sync, Slack app, saved teams, booking page.
- **Gulf B2B:** company-wide plan sold to HR in KSA and UAE, priced in SAR/AED.
- Aviner Technologies credibility: it doubles as a portfolio piece showing product sense plus DST and time-zone correctness.

## 8. Risks

| Risk | Mitigation |
|---|---|
| Prayer times differ from local mosques by a few minutes | Default 20 min buffer, method and madhab per person, said clearly in the FAQ |
| Someone builds the same thing | Speed, SEO city pages and a Slack integration are the moat |
| Religious sensitivity | Neutral language, never prescriptive, the "Prays" toggle is opt-in per person |
