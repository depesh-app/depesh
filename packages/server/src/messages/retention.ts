import { and, eq, lt, lte, ne, notExists, sql } from 'drizzle-orm'
import { db } from '../db/index.ts'
import { contactBlock, contactRequest, message, oauthAccessToken, oauthClient, oauthConsent, oauthRefreshToken, thread } from '../db/schemas/index.ts'
import { purgeFiles } from '../files/service.ts'

/**
 * Deletes file content past its 30 days, unsent uploads past 24 hours, messages past their 90 days (recipients and
 * attachment rows cascade) and the threads left empty. Expires pending contact requests past their date and forgets
 * answered ones after 90 days, and declines past their 30 days (permanent blocks never expire). Drops OAuth clients registered over a day ago and never
 * used (Cursor registers a new one on every connection attempt).
 *
 * Run by scripts/purge.ts from a cron, hourly in production. Reads never depend on it: every query checks
 * expires_at itself, so a late or missed run only delays freeing space.
 */
export async function purgeExpired(): Promise<{ files: number, uploads: number, messages: number, threads: number, requests: number, declines: number, clients: number }> {
  const { files, uploads } = await purgeFiles()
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
  const declines = await db.delete(contactBlock).where(lte(contactBlock.expiresAt, sql`now()`)).returning({ email: contactBlock.blockedEmail })
  const used = (table: typeof oauthConsent | typeof oauthAccessToken | typeof oauthRefreshToken) =>
    notExists(db.select({ one: sql`1` }).from(table).where(eq(table.clientId, oauthClient.clientId)))
  const clients = await db.delete(oauthClient)
    .where(and(
      lt(oauthClient.createdAt, sql`now() - interval '1 day'`),
      used(oauthConsent),
      used(oauthAccessToken),
      used(oauthRefreshToken),
    ))
    .returning({ id: oauthClient.id })
  return {
    files,
    uploads,
    messages: messages.length,
    threads: threads.length,
    requests: requests.length,
    declines: declines.length,
    clients: clients.length,
  }
}
