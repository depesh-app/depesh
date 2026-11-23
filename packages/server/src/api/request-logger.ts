import type { MiddlewareHandler } from 'hono'
import { logger } from '../lib/logger.ts'

// Paths whose segment is a bearer token: a file URL or an invitation alone grants access, so logs never hold one.
const TOKEN_PATHS = [/^(\/files\/[ud]\/)[^/]+/, /^(\/api\/invites\/)[^/]+/, /^(\/invite\/)[^/]+/]

/** The path as it may be logged: tokens replaced by ":token". Query strings are never logged at all. */
export function redactPath(path: string): string {
  return TOKEN_PATHS.reduce((current, pattern) => current.replace(pattern, '$1:token'), path)
}

/** One line per request, after the response is known. The healthcheck is skipped to keep probes out of the logs. */
export const requestLogger: MiddlewareHandler = async (c, next) => {
  const start = performance.now()
  await next()
  if (c.req.path === '/health')
    return
  const status = c.res.status
  const level = status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info'
  const path = redactPath(c.req.path)
  // The message repeats the key fields: log viewers search and display messages, not attributes.
  logger[level]({ method: c.req.method, path, status, durationMs: Math.round(performance.now() - start) }, `${c.req.method} ${path} ${status}`)
}
