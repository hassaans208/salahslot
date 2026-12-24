# SalahSlot: Claude Connectors Directory submission

Portal: https://claude.ai/directory/manage → **Submit new** → **MCP connector**.
Needs a paid Claude plan. You (Hassaan) submit and accept the policy acknowledgments yourself.

## Before you open the portal
1. Deploy the latest build (connector has no promotional footer; every tool has a title + read/destructive hint).
2. Create the reviewer account (pick a strong password, keep it out of git):
   ```bash
   ./deploy/make-reviewer-account.sh reviewer@avinertech.com 'STRONG-PASSWORD'
   ```
3. In Claude, add `https://mcp-salahslot.avinertech.cloud/mcp` as a custom connector, sign in as the
   reviewer, and call every tool once (list below). The portal asks you to confirm this.

## 1. Connection
- URL: `https://mcp-salahslot.avinertech.cloud/mcp`
- Users connect to: **one URL** (same for everyone)

## 2. Tools (sync automatically, 19)
Read: list_teams, get_team, find_meeting_times, list_meetings, my_day, my_plan, list_cities
Write: create_team, add_team_member, update_team_member, remove_team_member (destructive), schedule_meeting,
cancel_meeting (destructive), start_free_trial, upgrade_to_pro, manage_billing, set_prayer_block,
ai_day_overview, set_offer_emails

## 3. Listing
- **Name:** SalahSlot
- **One-liner (≤200):** Plan meetings across time zones that avoid everyone's prayer times, and block your own prayer times in Google Calendar.
- **Description (≤2000):**
  SalahSlot is a meeting planner for remote teams with Muslim colleagues. It calculates Fajr, Dhuhr, Asr, Maghrib and Isha for each person's city with the local calculation method and Asr madhab, protects Friday Jumu'ah and, in Ramadan mode, iftar, and only suggests times that fit everyone's working hours and weekend.

  With the connector, ask Claude to find a time for your team, add or update teammates by city, schedule a meeting with a Google Meet, Teams or Zoom link and email invites (Claude asks before sending), review your day across SalahSlot and Google Calendar, or turn on automatic prayer-time blocking in your Google Calendar. Every suggested time includes each person's local time.

  The planner, prayer-time blocking and Ramadan mode are free. SalahSlot Pro ($3/month or $29/year, with a free month and no card needed) raises limits to 50 teams, 50 people per team and 30 AI day overviews a day. Sign in with Google, GitHub, Microsoft or a SalahSlot password.
- **Categories:** Productivity; Calendar & Scheduling (pick the closest the portal offers)
- **Documentation URL:** https://salahslot.avinertech.cloud/claude/
- **Privacy policy URL:** https://salahslot.avinertech.cloud/privacy/
- **Support contact:** support@avinertech.com
- **Icon:** `salahslot-icon-512.png`
- **Slug (permanent):** `salahslot`

## 4. Use cases
- Primary use cases:
  1. Find meeting times across time zones that avoid prayer times and fit working hours.
  2. Manage teams: add, edit and remove people by city, working hours and weekend.
  3. Schedule meetings with Meet/Teams/Zoom links and email invites.
  4. See the day's meetings and Google Calendar events; AI day overview.
  5. Block prayer times as busy events in Google Calendar.
- What users need: a free SalahSlot account (created on first sign-in with Google, GitHub, Microsoft or email). Google Calendar features need Google Calendar connected on the SalahSlot website.
- Reads and writes data: **both**.

## 5. Company
- Company: Aviner Technologies · Website: https://avinertech.com
- Primary contact: Hassaan, support@avinertech.com

## 6. Authentication
- Requirement: **Required** (all tools act on the user's SalahSlot account).
- Method: **OAuth 2.0**. The server implements Dynamic Client Registration and PKCE (S256), with
  discovery at `/.well-known/oauth-authorization-server` and `/.well-known/oauth-protected-resource/mcp`.
  No client ID/secret needs to be held by Anthropic. Allowed redirect URIs: `https://claude.ai/api/mcp/auth_callback`, `https://claude.com/api/mcp/auth_callback`.

## 7. Data handling
- API ownership: **our own API** (api-salahslot.avinertech.cloud).
- Third parties used by our API (not by the connector directly): Google Calendar (only when the user connects it), Google Gemini (AI overview: meeting titles, names, cities and times only), Kelviq (payments, merchant of record).
- Personal health data: **No**. Sponsored content: **No**.

## 8. Test & launch (paste for reviewers)
```
1. Add the connector: https://mcp-salahslot.avinertech.cloud/mcp
2. On the sign-in page choose "Use your SalahSlot password" and sign in:
   Email: reviewer@avinertech.com   Password: (entered in the portal's credential field)
3. The account has Pro, 2 teams ("Product team" with Lahore/Riyadh/London/Toronto, "Support rota"),
   2 upcoming meetings and a saved location (Lahore).
4. Try: "List my SalahSlot teams", "Find 45 minutes next Tuesday for Product team",
   "Add Zain in Istanbul to Support rota", "Schedule the first option as 'Review' without sending invites",
   "What's my day on <date> in Asia/Karachi?", "What plan am I on?", "Cancel the 'Review' meeting".
5. Google Calendar tools (my_day events, set_prayer_block) need Google Calendar connected in the web app;
   without it they return a clear message and a setup link.
6. Billing tools return links only (Kelviq checkout/portal); no payment is taken by the connector.
```
Confirm you ran every tool (custom connector in Claude).

## 9. Compliance (7 acknowledgments)
Read and accept each yourself. Notes for the relevant ones:
- Financial transactions: the connector never moves money; `upgrade_to_pro` / `manage_billing` only return links the user opens.
- Prompt injection: tool descriptions only describe each tool; no instructions to Claude, no hidden text.
- Conversation data: the connector receives only tool arguments; it does not read chat history or memory.
- Public documentation: https://salahslot.avinertech.cloud/claude/

## After submitting
Status and reviewer feedback appear at claude.ai/directory/manage. Escalations: mcp-review@anthropic.com.
