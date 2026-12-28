import { oauthProviderAuthServerMetadata, oauthProviderOpenIdConfigMetadata } from '@better-auth/oauth-provider'
import { serveStatic } from '@hono/node-server/serve-static'
import * as Sentry from '@sentry/node'
import { sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { contextStorage } from 'hono/context-storage'
import { HTTPException } from 'hono/http-exception'
import { requestId } from 'hono/request-id'
import { secureHeaders } from 'hono/secure-headers'
import { accountRoute, agentsRoute } from './api/account.ts'
import { adminRoute } from './api/admin.ts'
import { billingRoute } from './api/billing.ts'
import { contactsRoute } from './api/contacts.ts'
import { filesRoute } from './api/files.ts'
import { inboxRoute } from './api/inbox.ts'
import { invitesRoute } from './api/invites.ts'
import { redactPath, requestLogger } from './api/request-logger.ts'
import { notificationsRoute, settingsRoute } from './api/settings.ts'
import { teamRoute } from './api/team.ts'
import { auth } from './auth/index.ts'
import { db } from './db/index.ts'
import { env } from './lib/env.ts'
import { UserError } from './lib/errors.ts'
import { logger } from './lib/logger.ts'
import { sanitizeError } from './lib/scrub.ts'
import { mcpRoute } from './mcp/route.ts'

// The issuer is BASE_URL/api/auth, so RFC 8414 clients look for its metadata at the root with the issuer path appended.
const ISSUER_PATH = '/api/auth'
const discoveryHeaders = { 'Access-Control-Allow-Origin': '*' }
const authServerMetadata = oauthProviderAuthServerMetadata(auth, { headers: discoveryHeaders })
const openIdConfigMetadata = oauthProviderOpenIdConfigMetadata(auth, { headers: discoveryHeaders })

// The web app reports its errors to Sonar, the same instance as the server's DSN.
const sonarOrigin = env.SENTRY_DSN
  ? [new URL(env.SENTRY_DSN).origin]
  : []
// Audience measurement on depesh's own service (packages/web/src/lib/analytics.ts): Sonar serves the tracker and
// takes its events. A self-hosted instance loads nothing from it.
const analyticsOrigin = env.DEPESH_CLOUD
  ? ['https://sonar.jorisgallot.dev']
  : []

export const app = new Hono()
  .use(contextStorage())
  .use(requestId())
  // Each request's errors carry the id its logs have; a scope of its own so concurrent requests never share it.
  .use((c, next) => Sentry.withIsolationScope((scope) => {
    scope.setTag('requestId', c.get('requestId'))
    return next()
  }))
  .use(requestLogger)
  .use(secureHeaders({
    // A route's own headers win: file downloads set a stricter, sandboxed CSP of their own.
    overwrite: false,
    // The SPA only talks to its own origin; inline styles come from Vue bindings and Reka UI positioning.
    contentSecurityPolicy: {
      defaultSrc: ['\'self\''],
      scriptSrc: ['\'self\'', ...analyticsOrigin],
      styleSrc: ['\'self\'', '\'unsafe-inline\''],
      imgSrc: ['\'self\'', 'data:'],
      fontSrc: ['\'self\''],
      connectSrc: [
        ...new Set([
          '\'self\'',
          ...sonarOrigin,
          ...analyticsOrigin,
        ]),
      ],
      frameAncestors: ['\'none\''],
      baseUri: ['\'self\''],
      // The consent form posts, then the browser follows the redirect to the MCP client's callback.
      formAction: [
        '\'self\'',
        'https:',
        'http://localhost:*',
        'http://127.0.0.1:*',
      ],
    },
  }))
  // Public: only statuses go out, the error stays in the logs. Same shape as the other apps, which Sonar shows per service.
  .get('/health', async (c) => {
    let dbOk = true
    try {
      await db.execute(sql`select 1`)
    }
    catch (err) {
      logger.error({ err }, 'health: database unreachable')
      dbOk = false
    }
    return c.json({
      status: dbOk ? 'ok' : 'degraded',
      services: {
        db: {
          status: dbOk ? 'ok' : 'down',
        },
      },
    }, dbOk ? 200 : 503)
  })
  .get(`/.well-known/oauth-authorization-server${ISSUER_PATH}`, c => authServerMetadata(c.req.raw))
  .get(`/.well-known/openid-configuration${ISSUER_PATH}`, c => openIdConfigMetadata(c.req.raw))
  // RFC 9728 metadata (root and /mcp-suffixed), served by the mcp() plugin through the auth handler.
  .on(['GET', 'HEAD'], ['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/*'], c => auth.handler(c.req.raw))
  // Teams change through /api/team only, which keeps team contacts in step: the plugin's own routes stay closed.
  .all('/api/auth/organization/*', c => c.json({ error: 'Not found.' }, 404))
  // The admin plugin only gives user.role: its routes (impersonation above all) would let an admin into someone's inbox.
  .all('/api/auth/admin/*', c => c.json({ error: 'Not found.' }, 404))
  .on(['GET', 'POST'], '/api/auth/*', c => auth.handler(c.req.raw))
  .route('/api/invites', invitesRoute)
  .route('/api/contacts', contactsRoute)
  .route('/api/inbox', inboxRoute)
  .route('/api/settings', settingsRoute)
  .route('/api/agents', agentsRoute)
  .route('/api/account', accountRoute)
  .route('/api/team', teamRoute)
  .route('/api/billing', billingRoute)
  .route('/api/admin', adminRoute)
  .route('/api/notifications', notificationsRoute)
  .route('/files', filesRoute)
  .route('/mcp', mcpRoute)

// A UserError carries a message meant for the person: the web app shows it as is.
app.onError((err, c) => {
  if (err instanceof HTTPException)
    return err.getResponse()
  if (err instanceof UserError) {
    return c.json({
      error: err.message,
      ...(err.code && { code: err.code }),
    }, 409)
  }
  logger.error({
    err,
    method: c.req.method,
    path: redactPath(c.req.path),
  }, 'request failed')
  Sentry.captureException(sanitizeError(err))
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
      c.header('Cache-Control', path.includes('/assets/')
        ? 'public, max-age=31536000, immutable'
        : 'no-cache')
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
