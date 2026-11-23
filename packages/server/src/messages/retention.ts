import { and, eq, lt, lte, notExists, sql } from 'drizzle-orm'
import { db } from '../db/index.ts'
import { message, thread } from '../db/schemas/index.ts'
import { logger } from '../lib/logger.ts'

const HOUR = 60 * 60 * 1000

/** Deletes messages past their 90 days (recipients cascade), then threads left without messages. */
export async function purgeExpiredMessages(): Promise<{ messages: number, threads: number }> {
  const messages = await db.delete(message).where(lte(message.expiresAt, sql`now()`)).returning({ id: message.id })
  const threads = await db.delete(thread)
    .where(and(
      notExists(db.select({ one: sql`1` }).from(message).where(eq(message.threadId, thread.id))),
      // Leaves alone a thread whose first message is being written.
      lt(thread.createdAt, sql`now() - interval '1 hour'`),
    ))
    .returning({ id: thread.id })
  return { messages: messages.length, threads: threads.length }
}

/** Purges now, then every hour. Returns a function that stops the job. */
export function startRetentionJob(): () => void {
  const run = () => {
    purgeExpiredMessages()
      .then((purged) => {
        if (purged.messages || purged.threads)
          logger.info(purged, 'purged expired messages')
      })
      .catch(err => logger.error({ err }, 'message purge failed'))
  }
  run()
  const timer = setInterval(run, HOUR)
  timer.unref()
  return () => clearInterval(timer)
}
