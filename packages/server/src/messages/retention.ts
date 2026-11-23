import { and, eq, lt, lte, ne, notExists, sql } from 'drizzle-orm'
import { db } from '../db/index.ts'
import { contactRequest, message, thread } from '../db/schemas/index.ts'
import { logger } from '../lib/logger.ts'

const HOUR = 60 * 60 * 1000

/**
 * Deletes messages past their 90 days (recipients cascade) and the threads left empty, expires pending contact
 * requests past their date, and forgets answered requests once the 30-day decline cooldown is long over.
 */
export async function purgeExpired(): Promise<{ messages: number, threads: number, requests: number }> {
  const messages = await db.delete(message).where(lte(message.expiresAt, sql`now()`)).returning({ id: message.id })
  const threads = await db.delete(thread)
    .where(and(
      notExists(db.select({ one: sql`1` }).from(message).where(eq(message.threadId, thread.id))),
      // Leaves alone a thread whose first message is being written.
      lt(thread.createdAt, sql`now() - interval '1 hour'`),
    ))
    .returning({ id: thread.id })
  await db.update(contactRequest)
    .set({ status: 'expired' })
    .where(and(eq(contactRequest.status, 'pending'), lte(contactRequest.expiresAt, sql`now()`)))
  const requests = await db.delete(contactRequest)
    .where(and(
      ne(contactRequest.status, 'pending'),
      lt(sql`coalesce(${contactRequest.respondedAt}, ${contactRequest.expiresAt})`, sql`now() - interval '90 days'`),
    ))
    .returning({ id: contactRequest.id })
  return { messages: messages.length, threads: threads.length, requests: requests.length }
}

/** Purges now, then every hour. Returns a function that stops the job. */
export function startRetentionJob(): () => void {
  const run = () => {
    purgeExpired()
      .then((purged) => {
        if (purged.messages || purged.threads || purged.requests)
          logger.info(purged, 'purged expired data')
      })
      .catch(err => logger.error({ err }, 'purge failed'))
  }
  run()
  const timer = setInterval(run, HOUR)
  timer.unref()
  return () => clearInterval(timer)
}
