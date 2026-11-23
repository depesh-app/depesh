import { oauthProviderAuthServerMetadata, oauthProviderOpenIdConfigMetadata } from '@better-auth/oauth-provider'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { secureHeaders } from 'hono/secure-headers'
import { filesRoute } from './api/files.ts'
import { invitesRoute } from './api/invites.ts'
import { notificationsRoute, settingsRoute } from './api/settings.ts'
import { auth } from './auth/index.ts'
import { env } from './lib/env.ts'
import { UserError } from './lib/errors.ts'
import { logger } from './lib/logger.ts'
import { mcpRoute } from './mcp/route.ts'

// The issuer is BASE_URL/api/auth, so RFC 8414 clients look for its metadata at the root with the issuer path appended.
const ISSUER_PATH = '/api/auth'
const discoveryHeaders = { 'Access-Control-Allow-Origin': '*' }
const authServerMetadata = oauthProviderAuthServerMetadata(auth, { headers: discoveryHeaders })
const openIdConfigMetadata = oauthProviderOpenIdConfigMetadata(auth, { headers: discoveryHeaders })

export const app = new Hono()
  .use(secureHeaders({
    // The SPA only talks to its own origin; inline styles come from Vue bindings and Reka UI positioning.
    contentSecurityPolicy: {
      defaultSrc: ['\'self\''],
      scriptSrc: ['\'self\''],
      styleSrc: ['\'self\'', '\'unsafe-inline\''],
      imgSrc: ['\'self\'', 'data:'],
      fontSrc: ['\'self\''],
      connectSrc: ['\'self\''],
      frameAncestors: ['\'none\''],
      baseUri: ['\'self\''],
      // The consent form posts, then the browser follows the redirect to the MCP client's callback.
      formAction: ['\'self\'', 'https:', 'http://localhost:*', 'http://127.0.0.1:*'],
    },
  }))
  .get('/health', c => c.json({ status: 'ok' }))
  .get(`/.well-known/oauth-authorization-server${ISSUER_PATH}`, c => authServerMetadata(c.req.raw))
  .get(`/.well-known/openid-configuration${ISSUER_PATH}`, c => openIdConfigMetadata(c.req.raw))
  // RFC 9728 metadata (root and /mcp-suffixed), served by the mcp() plugin through the auth handler.
  .on(['GET', 'HEAD'], ['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/*'], c => auth.handler(c.req.raw))
  .on(['GET', 'POST'], '/api/auth/*', c => auth.handler(c.req.raw))
  .route('/api/invites', invitesRoute)
  .route('/api/settings', settingsRoute)
  .route('/api/notifications', notificationsRoute)
  .route('/files', filesRoute)
  .route('/mcp', mcpRoute)

// A UserError carries a message meant for the person: the web app shows it as is.
app.onError((err, c) => {
  if (err instanceof HTTPException)
    return err.getResponse()
  if (err instanceof UserError)
    return c.json({ error: err.message }, 409)
  logger.error({ err, path: c.req.path }, 'request failed')
  return c.json({ error: 'Something went wrong. Try again.' }, 500)
})

export type AppType = typeof app

// Registered after the API so its routes always win; any other GET falls back to the SPA shell.
if (env.WEB_DIST_DIR) {
  const root = env.WEB_DIST_DIR
  app.use('*', serveStatic({
    root,
    // Built assets have content hashes in their names; everything else must be revalidated so a deploy shows up.
    onFound: (path, c) => {
      c.header('Cache-Control', path.includes('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache')
    },
  }))
  // A missing chunk (an old build's) is a 404, never the SPA shell.
  app.get('/assets/*', c => c.text('Not found', 404, { 'Cache-Control': 'no-store' }))
  app.get('*', async (c, next) => {
    if (c.req.path.startsWith('/api/') || c.req.path.startsWith('/files/') || c.req.path.startsWith('/.well-known/') || c.req.path === '/mcp')
      return next()
    c.header('Cache-Control', 'no-cache')
    return serveStatic({ root, path: 'index.html' })(c, next)
  })
}
