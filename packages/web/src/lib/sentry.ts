import type { App } from 'vue'
import * as Sentry from '@sentry/vue'

/** DSN of the "depesh-web" project in Sonar, baked in at build; empty sends no errors. */
const dsn = import.meta.env.VITE_SENTRY_DSN as string | undefined
/** The commit deployed, matching the source maps uploaded for it. */
const release = import.meta.env.VITE_SENTRY_RELEASE as string | undefined

/** Sonar's envelope endpoint for a DSN, posted to directly as Sentry's tunnel. */
function envelopeUrl(value: string): string {
  const { origin, pathname } = new URL(value)
  return `${origin}/api/${pathname.slice(1)}/envelope/`
}

/** Error reports to Sonar, in production builds that have a DSN. Never cookies, headers or query strings. */
export function initSentry(app: App): void {
  if (!import.meta.env.PROD || !dsn)
    return
  Sentry.init({
    app,
    dsn,
    tunnel: envelopeUrl(dsn),
    environment: 'production',
    release,
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      // Invitation, unsubscribe and OAuth URLs carry tokens in their query string.
      urlQueryParams: false,
      genAI: { inputs: false, outputs: false },
      databaseQueryData: false,
      queues: false,
      stackFrameVariables: false,
    },
  })
}
