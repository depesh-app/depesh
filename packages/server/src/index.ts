/* eslint-disable perfectionist/sort-imports -- ./instrument loads first so Sentry starts before the other modules */
import './instrument.ts'
import process from 'node:process'
import { serve } from '@hono/node-server'
import * as Sentry from '@sentry/node'
import { app } from './app.ts'
import { db } from './db/index.ts'
import { env, MCP_RESOURCE } from './lib/env.ts'
import { logger } from './lib/logger.ts'
import { sanitizeError } from './lib/scrub.ts'

process.on('unhandledRejection', (reason) => {
  logger.error({ reason }, 'unhandled promise rejection')
  Sentry.captureException(sanitizeError(reason))
})
process.on('uncaughtException', (err) => {
  logger.error({ err }, 'uncaught exception')
  Sentry.captureException(sanitizeError(err))
  // Lets the report leave before exiting.
  void Sentry.flush(2000).finally(() => process.exit(1))
})

const server = serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  logger.info(`depesh server running on port ${info.port}, MCP connector URL ${MCP_RESOURCE}`)
})

let shuttingDown = false
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown)
    return
  shuttingDown = true
  logger.info({ signal }, 'shutting down')
  setTimeout(() => process.exit(1), 10_000).unref()
  await new Promise<void>(resolve => server.close(() => resolve()))
  await db.$client.end().catch(err => logger.error({ err }, 'pool close failed'))
  process.exit(0)
}
process.on('SIGINT', () => void shutdown('SIGINT'))
process.on('SIGTERM', () => void shutdown('SIGTERM'))
