import { requireMcpAuth } from '@better-auth/mcp'
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server'
import { Hono } from 'hono'
import { tryGetContext } from 'hono/context-storage'
import { hasGrant } from '../agents/service.ts'
import { auth, INBOX_SCOPE } from '../auth/index.ts'
import { MCP_RESOURCE } from '../lib/env.ts'
import { registerTools, SERVER_INSTRUCTIONS } from './tools.ts'

// Default `legacy: 'stateless'`, not the `reject` better-auth suggests: Claude, ChatGPT and Cursor still speak 2025 revisions.
const handler = createMcpHandler(({ authInfo }) => {
  const userId = authInfo?.extra?.userId
  if (typeof userId !== 'string')
    throw new TypeError('MCP request reached the server without a verified user')
  const server = new McpServer({ name: 'depesh', version: '0.0.0' }, { instructions: SERVER_INSTRUCTIONS })
  registerTools(server, userId)
  return server
})

const resourceMetadataUrl = `${new URL(MCP_RESOURCE).origin}/.well-known/oauth-protected-resource${new URL(MCP_RESOURCE).pathname}`

/** Same challenge as an invalid token, so the client signs in again instead of failing. */
function disconnected(): Response {
  const description = 'this agent was disconnected from the depesh account'
  return Response.json({
    jsonrpc: '2.0',
    error: { code: -32000, message: description },
    id: null,
  }, {
    status: 401,
    headers: { 'WWW-Authenticate': `Bearer error="invalid_token", error_description="${description}", resource_metadata="${resourceMetadataUrl}", scope="${INBOX_SCOPE}"` },
  })
}

const protectedHandler = requireMcpAuth(auth, async (request, claims) => {
  // Access tokens are JWTs verified without the database: a revoked agent or a deleted account would keep access
  // until the token expires (an hour) without this check.
  if (typeof claims.sub !== 'string' || typeof claims.azp !== 'string' || !await hasGrant(claims.sub, claims.azp))
    return disconnected()
  // Tool logs then carry the user, like web requests do.
  tryGetContext()?.set('userId', claims.sub)
  return handler.fetch(request, {
    authInfo: {
      token: request.headers.get('authorization')?.replace(/^\S+\s+/, '') ?? '',
      clientId: claims.azp,
      scopes: typeof claims.scope === 'string'
        ? claims.scope.split(' ')
        : [],
      expiresAt: claims.exp,
      resource: new URL(MCP_RESOURCE),
      extra: { userId: claims.sub },
    },
  })
}, {
  resource: MCP_RESOURCE,
  requiredScopes: [INBOX_SCOPE],
})

export const mcpRoute = new Hono()
  .post('/', c => protectedHandler(c.req.raw))
  // Stateless: no server-initiated stream to open, no session to end.
  .on(['GET', 'DELETE'], '/', c => c.json({ error: 'This MCP server only takes POST requests.' }, 405, { Allow: 'POST' }))
