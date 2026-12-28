/* eslint-disable perfectionist/sort-imports -- ../src/instrument loads first so Sentry starts before the other modules */
import '../src/instrument.ts'
import process from 'node:process'
import * as Sentry from '@sentry/node'
import { db } from '../src/db/index.ts'
import { logger } from '../src/lib/logger.ts'
import { sanitizeError } from '../src/lib/scrub.ts'
import { sendNotifications } from '../src/notifications/service.ts'

const LOCK = 'depesh:notify'

// Notification mails, run by a cron every minute. A run that outlasts the minute would mail twice what the next
// one sees as unsent: an advisory lock (held on its own connection) makes the next run skip instead.
async function run(): Promise<void> {
  const client = await db.$client.connect()
  try {
    const { rows } = await client.query<{ locked: boolean }>('select pg_try_advisory_lock(hashtext($1)) as locked', [LOCK])
    if (!rows[0]?.locked) {
      logger.info('notify: a previous run is still going, skipping')
      return
    }
    try {
      const sent = await sendNotifications()
      logger.info(sent, 'notify complete')
    }
    finally {
      await client.query('select pg_advisory_unlock(hashtext($1))', [LOCK])
    }
  }
  finally {
    client.release()
  }
}

run()
  .then(() => db.$client.end())
  .catch(async (err) => {
    logger.error({ err }, 'notify failed')
    Sentry.captureException(sanitizeError(err), {
      tags: { job: 'notify' },
    })
    // Sentry sends in the background; exiting right away would drop the report.
    await Sentry.flush(2000)
    await db.$client.end().catch(() => {})
    process.exit(1)
  })
