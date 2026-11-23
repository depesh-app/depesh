import type { Locale } from '../lib/locale.ts'
import { and, asc, eq, gt, inArray, isNull, ne, or, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { db } from '../db/index.ts'
import { contact, message, messageRecipient, user, userSettings } from '../db/schemas/index.ts'
import { env } from '../lib/env.ts'
import { DEFAULT_LOCALE } from '../lib/locale.ts'
import { notificationMail } from '../lib/mail-texts.ts'
import { deliverMail } from '../lib/mailer.ts'
import { cleanLine, cleanName, defang } from '../lib/text.ts'
import { oneClickUnsubscribeUrl, unsubscribePageUrl } from '../settings/service.ts'

const BATCH = 1000
const LISTED_SUBJECTS = 10

const recipientUser = alias(user, 'recipient_user')
const senderUser = alias(user, 'sender_user')

interface Pending {
  messageId: string
  recipientId: string
  recipientEmail: string
  senderId: string
  senderName: string
  /** The name the recipient gave the sender, if any. */
  senderAlias: string | null
  senderEmail: string
  subject: string
  /** The recipient's language, null until they saved one. */
  locale: Locale | null
}

/**
 * Mails recipients about delivered messages: the first message from a sender right away, the next ones from the
 * same sender grouped into one mail once 10 minutes have passed since the last. Subjects and a link, never bodies.
 * Skips messages sent to oneself, already read by an agent, older than a day (a late first run must not mail a
 * backlog), and recipients who turned notifications off.
 */
export async function sendNotifications(): Promise<{ mails: number, messages: number }> {
  const pending: Pending[] = await db.select({
    messageId: messageRecipient.messageId,
    recipientId: sql<string>`${messageRecipient.recipientId}`,
    recipientEmail: recipientUser.email,
    senderId: message.senderId,
    senderName: senderUser.name,
    senderEmail: senderUser.email,
    senderAlias: contact.alias,
    subject: message.subject,
    locale: userSettings.locale,
  })
    .from(messageRecipient)
    .innerJoin(message, eq(message.id, messageRecipient.messageId))
    .innerJoin(recipientUser, eq(recipientUser.id, messageRecipient.recipientId))
    .innerJoin(senderUser, eq(senderUser.id, message.senderId))
    .leftJoin(userSettings, eq(userSettings.userId, messageRecipient.recipientId))
    .leftJoin(contact, and(eq(contact.ownerId, messageRecipient.recipientId), eq(contact.contactId, message.senderId)))
    .where(and(
      eq(messageRecipient.state, 'delivered'),
      isNull(messageRecipient.notifiedAt),
      isNull(messageRecipient.readAt),
      gt(messageRecipient.deliveredAt, sql`now() - interval '1 day'`),
      gt(message.expiresAt, sql`now()`),
      ne(message.senderId, messageRecipient.recipientId),
      or(isNull(userSettings.userId), eq(userSettings.emailNotifications, true)),
    ))
    .orderBy(asc(messageRecipient.deliveredAt))
    .limit(BATCH)
  if (!pending.length)
    return { mails: 0, messages: 0 }

  // Pairs mailed less than 10 minutes ago wait: their next mail groups everything that arrived meanwhile.
  const recent = await db.selectDistinct({ recipientId: messageRecipient.recipientId, senderId: message.senderId })
    .from(messageRecipient)
    .innerJoin(message, eq(message.id, messageRecipient.messageId))
    .where(and(
      inArray(messageRecipient.recipientId, [...new Set(pending.map(p => p.recipientId))]),
      gt(messageRecipient.notifiedAt, sql`now() - interval '10 minutes'`),
    ))
  const waiting = new Set(recent.map(r => `${r.recipientId}:${r.senderId}`))

  const groups = new Map<string, Pending[]>()
  for (const item of pending) {
    const key = `${item.recipientId}:${item.senderId}`
    if (!waiting.has(key))
      groups.set(key, [...(groups.get(key) ?? []), item])
  }

  let mails = 0
  let messages = 0
  for (const items of groups.values()) {
    const delivered = await deliverMail(buildMail(items))
    if (!delivered)
      continue
    await db.update(messageRecipient)
      .set({ notifiedAt: sql`now()` })
      .where(and(
        eq(messageRecipient.recipientId, items[0]!.recipientId),
        inArray(messageRecipient.messageId, items.map(i => i.messageId)),
      ))
    mails++
    messages += items.length
  }
  return { mails, messages }
}

function buildMail(items: Pending[]) {
  const first = items[0]!
  // The recipient's own name for the sender first; otherwise the sender's, chosen by them and defanged like the
  // subjects, since the mail goes out from depesh's domain.
  const name = first.senderAlias ? cleanName(first.senderAlias) : defang(cleanName(first.senderName))
  return {
    kind: 'notification' as const,
    to: first.recipientEmail,
    ...notificationMail(first.locale ?? DEFAULT_LOCALE, {
      who: name ? `${name} (${first.senderEmail})` : first.senderEmail,
      shortName: name || first.senderEmail,
      subjects: items.slice(0, LISTED_SUBJECTS).map(item => `"${defang(cleanLine(item.subject))}"`),
      count: items.length,
      readUrl: items.length === 1 ? `${env.BASE_URL}/inbox/${first.messageId}` : `${env.BASE_URL}/inbox`,
      connectUrl: `${env.BASE_URL}/connect`,
      unsubscribeUrl: unsubscribePageUrl(first.recipientId),
    }),
    headers: {
      'List-Unsubscribe': `<${oneClickUnsubscribeUrl(first.recipientId)}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  }
}
