import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { createAdminClient } from '@/lib/db/admin';
import { userForToken } from '@/lib/mcp/auth';
import { buildMcpServer } from '@/lib/mcp/server';

/**
 * Remote MCP server (Streamable HTTP, stateless). Add in Claude as a custom connector:
 *   https://<app>/api/mcp/<your token>      (token in the path, for connectors without custom headers)
 * or send `Authorization: Bearer <token>` to https://<app>/api/mcp. Tokens are created in Admin › Integrations.
 */
export const maxDuration = 60;

async function handle(req: Request, ctx: { params: Promise<{ token?: string[] }> }) {
  const { token: parts } = await ctx.params;
  const bearer = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null;
  const token = parts?.[0] ?? bearer;
  const db = createAdminClient();
  const user = await userForToken(db, token);
  if (!user) return Response.json({ jsonrpc: '2.0', error: { code: -32001, message: 'Unauthorized: missing or revoked GTM Engine token' }, id: null }, { status: 401 });
  const server = buildMcpServer(db, user);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  try {
    return await transport.handleRequest(req);
  } finally {
    // Stateless: one server per request.
    void server.close();
  }
}

export const GET = handle;
export const POST = handle;
export const DELETE = handle;
