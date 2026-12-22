// SalahSlot MCP connector: Streamable HTTP at /mcp, OAuth 2.1 (DCR + PKCE) for Claude.
import express from 'express';

// Error monitoring (optional): set SENTRY_DSN in the service to enable
if (process.env.SENTRY_DSN) {
  const Sentry = await import('@sentry/node');
  Sentry.init({ dsn: process.env.SENTRY_DSN, sendDefaultPii: false, tracesSampleRate: 0 });
  process.on('unhandledRejection', (e) => Sentry.captureException(e));
}
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { mcpAuthRouter, getOAuthProtectedResourceMetadataUrl } from '@modelcontextprotocol/sdk/server/auth/router.js';
import { requireBearerAuth } from '@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js';
import { provider, loginRouter, SCOPES } from './oauth.js';
import { registerTools } from './tools.js';

const PORT = Number(process.env.PORT || 8787);
const PUBLIC_URL = (process.env.PUBLIC_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const MCP_URL = new URL(`${PUBLIC_URL}/mcp`);

const app = express();
app.set('trust proxy', 1);           // behind NGINX
app.disable('x-powered-by');

app.use(mcpAuthRouter({
  provider,
  issuerUrl: new URL(PUBLIC_URL),
  resourceServerUrl: MCP_URL,
  scopesSupported: SCOPES,
  resourceName: 'SalahSlot',
  serviceDocumentationUrl: new URL('https://salahslot.avinertech.cloud/about/'),
}));
app.use(loginRouter());

const auth = requireBearerAuth({ verifier: provider, resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(MCP_URL) });

function buildServer() {
  const server = new McpServer(
    { name: 'salahslot', title: 'SalahSlot', version: '1.0.0' },
    { instructions: 'SalahSlot plans meetings for remote teams around everyone\'s working hours and prayer times. Typical flow: list_teams → get_team → find_meeting_times → schedule_meeting. Always confirm with the user before sending invites (send_invites) or cancelling meetings. Times from find_meeting_times include each person\'s local time.' },
  );
  registerTools(server);
  return server;
}

// Stateless Streamable HTTP: a fresh server + transport per request.
app.post('/mcp', auth, express.json({ limit: '1mb' }), async (req, res) => {
  const server = buildServer();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on('close', () => { transport.close(); server.close(); });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (e) {
    console.error('mcp error', e);
    if (!res.headersSent) res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal error' }, id: null });
  }
});
app.all('/mcp', auth, (_req, res) => res.status(405).set('Allow', 'POST').json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed' }, id: null }));

app.get('/', (_req, res) => res.type('text').send(`SalahSlot MCP connector. Add ${MCP_URL.href} as a custom connector in Claude.`));

app.listen(PORT, '127.0.0.1', () => console.log(`SalahSlot MCP on ${PUBLIC_URL} (listening 127.0.0.1:${PORT})`));
