import process from 'node:process'
import { serve } from '@hono/node-server'
import { app } from './app.ts'
import { env, MCP_RESOURCE } from './lib/env.ts'
import { logger } from './lib/logger.ts'
import { startRetentionJob } from './messages/retention.ts'

const server = serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  logger.info(`depesh server running on port ${info.port}, MCP connector URL ${MCP_RESOURCE}`)
})

const stopRetentionJob = startRetentionJob()

function shutdown(signal: string): void {
  logger.info({ signal }, 'shutting down')
  stopRetentionJob()
  server.close(() => process.exit(0))
}
process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))
