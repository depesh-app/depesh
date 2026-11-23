import process from 'node:process'
import { db } from '../src/db/index.ts'
import { logger } from '../src/lib/logger.ts'
import { purgeExpired } from '../src/messages/retention.ts'

// Retention sweep, run by a cron (Dokploy schedule, hourly). A non-zero exit makes a failed run show up there.
purgeExpired()
  .then(async (purged) => {
    logger.info(purged, 'purge complete')
    await db.$client.end()
  })
  .catch(async (err) => {
    logger.error({ err }, 'purge failed')
    await db.$client.end().catch(() => {})
    process.exit(1)
  })
