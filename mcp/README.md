# SalahSlot connector for Claude (MCP)

A remote MCP server at `https://mcp-salahslot.avinertech.cloud/mcp`. Users add it as a custom connector in Claude and sign in with their **SalahSlot account**. All data goes through the central SalahSlot API, so the website, the Android app and Claude see the same teams and meetings.

**Tools:** `list_teams`, `get_team`, `create_team`, `add_team_member`, `update_team_member`, `remove_team_member`, `find_meeting_times`, `schedule_meeting` (optional email invites + Google Calendar), `list_meetings`, `cancel_meeting`, `my_day`, `list_cities`.

**Auth:** OAuth 2.1 with Dynamic Client Registration and PKCE (S256), as Claude requires. Only Claude's callback URLs can register. Access tokens last 1 hour, refresh tokens rotate (60 days), and all tokens are stored hashed. The user's SalahSlot API token stays on the server.

## Local
```bash
cd /var/www/html/salahslot/mcp
npm install
API_BASE=http://127.0.0.1:8000/api/v1 npm start          # needs `php artisan serve` running
npm test                                                  # needs mock or real API on :8000 and the server on :8787
```

## Server: one-time setup
```bash
# Node 22 (skip if `node -v` already shows v20+)
curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt -y install nodejs

useradd --system --no-create-home --shell /usr/sbin/nologin salahslot-mcp
mkdir -p /var/lib/salahslot-mcp && chown salahslot-mcp:salahslot-mcp /var/lib/salahslot-mcp && chmod 700 /var/lib/salahslot-mcp

cd /var/www/html/salahslot/mcp && npm ci --omit=dev
cp /var/www/html/salahslot/deploy/salahslot-mcp.service /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now salahslot-mcp
systemctl status salahslot-mcp --no-pager

cp /var/www/html/salahslot/deploy/nginx/mcp-salahslot.avinertech.cloud.conf /etc/nginx/sites-available/mcp-salahslot.avinertech.cloud
ln -sf /etc/nginx/sites-available/mcp-salahslot.avinertech.cloud /etc/nginx/sites-enabled/
nginx -t && systemctl reload nginx
certbot --nginx -d mcp-salahslot.avinertech.cloud --redirect
```

## Add it to Claude
Settings → Connectors → **Add custom connector** → URL `https://mcp-salahslot.avinertech.cloud/mcp` → sign-in method OAuth, **Automatic registration (DCR)** → Connect → sign in with your SalahSlot email and password.

Try: *"List my SalahSlot teams"*, *"Add Ali from Dubai to my Core team"*, *"Find a 30 minute slot tomorrow for the Core team and schedule 'Sprint sync' with a Meet link"*.
