import type { MiddlewareHandler } from 'hono'
import { logger } from '../lib/logger.ts'

// Paths whose segment is a bearer token: a file URL or an invitation alone grants access, so logs never hold one.
// Team invitation ids also need the invitee's session, but stay out of the logs all the same.
const TOKEN_PATHS = [
  /^(\/files\/[ud]\/)[^/]+/,
  /^(\/api\/invites\/)[^/]+/,
  /^(\/invite\/)[^/]+/,
  /^(\/api\/team\/invitations\/)[^/]+/,
  /^(\/team\/invite\/)[^/]+/,
]

/** The path as it may be logged: tokens replaced by ":token". Query strings are never logged at all. */
export function redactPath(path: string): string {
  return TOKEN_PATHS.reduce((current, pattern) => current.replace(pattern, '$1:token'), path)
}

const BACKEND_PATHS = [
  '/api/',
  '/mcp',
  '/files/',
  '/.well-known/',
]

function isBackend(path: string): boolean {
  return BACKEND_PATHS.some(prefix => path === prefix || path.startsWith(prefix))
}

/**
 * One line per backend request, after the response is known. The web app's pages and assets only show up when they
 * fail (a 404 on /assets is an old build's chunk), and the healthcheck never does: probes and page loads are noise.
 */
export const requestLogger: MiddlewareHandler = async (c, next) => {
  const start = performance.now()
  await next()
  const status = c.res.status
  if (c.req.path === '/health' || (!isBackend(c.req.path) && status < 400))
    return
  const level = status >= 500
    ? 'error'
    : status >= 400
      ? 'warn'
      : 'info'
  const path = redactPath(c.req.path)
  // The message repeats the key fields: log viewers search and display messages, not attributes.
  logger[level]({
    method: c.req.method,
    path,
    status,
    durationMs: Math.round(performance.now() - start),
  }, `${c.req.method} ${path} ${status}`)
}
