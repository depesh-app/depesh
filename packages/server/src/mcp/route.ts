import { requireMcpAuth } from '@better-auth/mcp'
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server'
import { Hono } from 'hono'
import { tryGetContext } from 'hono/context-storage'
import { auth, INBOX_SCOPE } from '../auth/index.ts'
import { MCP_RESOURCE } from '../lib/env.ts'
import { registerTools, SERVER_INSTRUCTIONS } from './tools.ts'

// Default `legacy: 'stateless'`, not the `reject` better-auth suggests: Claude, ChatGPT and Cursor still speak 2025 revisions.
const handler = createMcpHandler(({ authInfo }) => {
  const userId = authInfo?.extra?.userId
  if (typeof userId !== 'string')
    throw new Error('MCP request reached the server without a verified user')
  const server = new McpServer({ name: 'depesh', version: '0.0.0' }, { instructions: SERVER_INSTRUCTIONS })
  registerTools(server, userId)
  return server
})

const protectedHandler = requireMcpAuth(auth, async (request, claims) => {
  // Tool logs then carry the user, like web requests do.
  if (typeof claims.sub === 'string')
    tryGetContext()?.set('userId', claims.sub)
  return handler.fetch(request, {
    authInfo: {
      token: request.headers.get('authorization')?.replace(/^\S+\s+/, '') ?? '',
      clientId: String(claims.azp ?? ''),
      scopes: typeof claims.scope === 'string' ? claims.scope.split(' ') : [],
      expiresAt: claims.exp,
      resource: new URL(MCP_RESOURCE),
      extra: { userId: claims.sub },
    },
  })
}, { resource: MCP_RESOURCE, requiredScopes: [INBOX_SCOPE] })

export const mcpRoute = new Hono()
  .post('/', c => protectedHandler(c.req.raw))
  // Stateless: no server-initiated stream to open, no session to end.
  .on(['GET', 'DELETE'], '/', c => c.json({ error: 'This MCP server only takes POST requests.' }, 405, { Allow: 'POST' }))
