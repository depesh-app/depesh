import * as Sentry from '@sentry/node'
import { env } from './lib/env.ts'
import { isDatabaseError, sanitizeError } from './lib/scrub.ts'

// Errors go to Sonar (Sentry-compatible, self-hosted). Requests carry message bodies, files, tokens and sessions:
// no body, cookie, header or query string ever leaves the server. Callers report sanitizeError(err); the check in
// beforeSend covers what Sentry captures by itself (uncaught exceptions, unhandled rejections).
if (env.NODE_ENV === 'production' && env.SENTRY_DSN) {
  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: 'production',
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      genAI: { inputs: false, outputs: false },
      databaseQueryData: false,
      queues: false,
      stackFrameVariables: false,
    },
    beforeSend(event, hint) {
      if (event.request) {
        delete event.request.data
        delete event.request.cookies
        delete event.request.headers
        delete event.request.query_string
      }
      if (isDatabaseError(hint.originalException)) {
        const message = (sanitizeError(hint.originalException) as Error).message
        for (const exception of event.exception?.values ?? [])
          exception.value = message
      }
      return event
    },
  })
}
