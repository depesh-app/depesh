import type {} from 'hono/request-id'
import { tryGetContext } from 'hono/context-storage'
import pino from 'pino'
import { env } from './env.ts'
import { serializeError } from './scrub.ts'

export const logger = pino({
  level: env.LOG_LEVEL,
  // Tags every line logged during a request, Better Auth's included, so the log viewer groups a request by its id.
  mixin: () => {
    const c = tryGetContext()
    return c
      ? {
          requestId: c.get('requestId'),
          userId: c.get('userId'),
        }
      : {}
  },
  serializers: { err: serializeError, error: serializeError, reason: serializeError },
  redact: [
    'req.headers.authorization',
    'req.headers.cookie',
    '*.password',
    '*.token',
  ],
  // JSON on stdout in production so the log collector can parse it; pretty output only for local dev.
  transport: env.NODE_ENV === 'development'
    ? { target: 'pino-pretty' }
    : undefined,
})

declare module 'hono' {
  interface ContextVariableMap {
    /** Set by the web session middleware and the MCP auth, so request logs name the user. */
    userId: string
  }
}
