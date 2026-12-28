/* eslint-disable perfectionist/sort-imports -- ../src/instrument loads first so Sentry starts before the other modules */
import '../src/instrument.ts'
import process from 'node:process'
import * as Sentry from '@sentry/node'
import { db } from '../src/db/index.ts'
import { logger } from '../src/lib/logger.ts'
import { sanitizeError } from '../src/lib/scrub.ts'
import { purgeExpired } from '../src/messages/retention.ts'

// Retention sweep, run by a cron (Dokploy schedule, hourly). A non-zero exit makes a failed run show up there.
purgeExpired()
  .then(async (purged) => {
    logger.info(purged, 'purge complete')
    await db.$client.end()
  })
  .catch(async (err) => {
    logger.error({ err }, 'purge failed')
    Sentry.captureException(sanitizeError(err), {
      tags: { job: 'purge' },
    })
    // Sentry sends in the background; exiting right away would drop the report.
    await Sentry.flush(2000)
    await db.$client.end().catch(() => {})
    process.exit(1)
  })
