import { drizzle } from 'drizzle-orm/node-postgres'
import { env } from '../lib/env.ts'
import { logger } from '../lib/logger.ts'
import * as schema from './schemas/index.ts'

export const db = drizzle({
  schema,
  connection: {
    user: env.POSTGRES_USER,
    host: env.POSTGRES_HOST,
    database: env.POSTGRES_DB,
    password: env.POSTGRES_PASSWORD,
    port: env.POSTGRES_PORT,
    max: 10,
    connectionTimeoutMillis: 10_000,
    statement_timeout: 30_000,
  },
})

export type Db = typeof db

// Without a listener, a dropped idle connection (Postgres restart) is an uncaught exception that kills the process.
db.$client.on('error', (err: Error & { code?: string }) => {
  logger.warn({ code: err.code, error: err.message }, 'idle database connection lost')
})
