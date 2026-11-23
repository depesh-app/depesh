import type { SQL } from 'drizzle-orm'
import { and, asc, desc, eq, exists, gt, inArray, isNotNull, isNull, sql } from 'drizzle-orm'
import { db } from '../db/index.ts'
import { contact, message, messageRecipient, thread, user } from '../db/schemas/index.ts'
import { newId } from '../lib/ids.ts'

/** A failure the agent can act on: its message is shown to the model as is. */
export class UserError extends Error {}

export const LIMITS = { subject: 200, body: 20_000, recipients: 20 } as const

const MESSAGE_TTL = sql`now() + interval '90 days'`

export interface Person {
  id: string
  name: string
  email: string
}

export type InboxStatus = 'open' | 'unread' | 'done' | 'all'

export function notFound(id: string): UserError {
  return new UserError(`no message ${id} in this inbox. It may have expired: messages are kept 90 days.`)
}

/** Lowercase, without accents or extra spaces: "  Bób  Léger" and "bob leger" compare equal. */
export function normalizeName(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

// Postgres text cannot hold NUL; control and bidi characters in a one-line field only serve to mislead.
function cleanLine(value: string): string {
  return value.replace(/[\p{Cc}\p{Cf}]+/gu, ' ').replace(/\s+/g, ' ').trim()
}

function cleanBody(value: string): string {
  return value.replaceAll('\0', '')
}

/** SQL condition: the message is sent, not expired, and the user sent it or received it. */
function visibleTo(userId: string): SQL {
  return and(
    eq(message.status, 'sent'),
    gt(message.expiresAt, sql`now()`),
    sql`(${message.senderId} = ${userId} or ${exists(
      db.select({ one: sql`1` }).from(messageRecipient).where(and(
        eq(messageRecipient.messageId, message.id),
        eq(messageRecipient.recipientId, userId),
        eq(messageRecipient.state, 'delivered'),
      )),
    )})`,
  )!
}

async function getUser(userId: string): Promise<Person> {
  const [account] = await db.select({ id: user.id, name: user.name, email: user.email }).from(user).where(eq(user.id, userId))
  if (!account)
    throw new UserError('this account no longer exists.')
  return account
}

function label(person: { name: string, email: string }): string {
  return person.name ? `${person.name} <${person.email}>` : person.email
}

/**
 * Resolves each entry (email address or contact name) to a contact, or to the sender for their own address.
 * Fails as a whole, listing every entry that did not resolve to exactly one person.
 */
export async function resolveRecipients(sender: Person, entries: string[]): Promise<Person[]> {
  const contacts = await db.select({ id: user.id, name: user.name, email: user.email })
    .from(contact)
    .innerJoin(user, eq(user.id, contact.contactId))
    .where(eq(contact.ownerId, sender.id))

  const problems: string[] = []
  const resolved = new Map<string, Person>()
  for (const raw of entries) {
    const entry = raw.trim()
    if (entry.includes('@')) {
      const email = entry.toLowerCase()
      const person = email === sender.email.toLowerCase() ? sender : contacts.find(c => c.email.toLowerCase() === email)
      if (person)
        resolved.set(person.id, person)
      // Same answer whether or not the address has an account: no way to probe who uses depesh.
      else problems.push(`${entry} is not one of your contacts. Only contacts can receive messages.`)
      continue
    }
    const query = normalizeName(entry)
    const byFullName = contacts.filter(c => normalizeName(c.name) === query)
    const byLeadingWords = contacts.filter(c => normalizeName(c.name).startsWith(`${query} `))
    const byEmailName = contacts.filter(c => c.email.toLowerCase().split('@')[0] === query)
    const candidates = [byFullName, byLeadingWords, byEmailName].find(list => list.length > 0) ?? []
    if (candidates.length === 1)
      resolved.set(candidates[0]!.id, candidates[0]!)
    else if (candidates.length > 1)
      problems.push(`"${entry}" matches several contacts: ${candidates.map(label).join(', ')}. Ask the user which one and pass their email address.`)
    else
      problems.push(`no contact named "${entry}". Ask the user for their email address.`)
  }
  if (problems.length)
    throw new UserError(`nothing was sent.\n${problems.map(p => `- ${p}`).join('\n')}`)
  return [...resolved.values()]
}

interface VisibleMessage {
  id: string
  threadId: string
  senderId: string
  subject: string
}

async function findVisibleMessage(userId: string, id: string): Promise<VisibleMessage | undefined> {
  const [found] = await db.select({ id: message.id, threadId: message.threadId, senderId: message.senderId, subject: message.subject })
    .from(message)
    .where(and(eq(message.id, id), visibleTo(userId)))
  return found
}

export interface SendInput {
  to?: string[]
  subject?: string
  body: string
  replyTo?: string
}

export interface SendResult {
  id: string
  threadId: string
  subject: string
  recipients: (Person & { state: 'delivered' })[]
}

export async function sendMessage(senderId: string, input: SendInput): Promise<SendResult> {
  const sender = await getUser(senderId)
  const body = cleanBody(input.body)
  if (!body.trim())
    throw new UserError('the body is empty.')
  if (body.length > LIMITS.body)
    throw new UserError(`the body is ${body.length} characters long, the limit is ${LIMITS.body}.`)

  let subject = cleanLine(input.subject ?? '')
  let to = input.to?.filter(entry => entry.trim()) ?? []
  let threadId: string | undefined

  if (input.replyTo) {
    const original = await findVisibleMessage(senderId, input.replyTo)
    if (!original)
      throw notFound(input.replyTo)
    threadId = original.threadId
    if (!subject)
      subject = /^re:/i.test(original.subject) ? original.subject : `Re: ${original.subject}`.slice(0, LIMITS.subject)
    if (!to.length) {
      // Replying to my own message goes back to its recipients; otherwise to its sender.
      const defaults = original.senderId === senderId
        ? await db.select({ email: messageRecipient.recipientEmail }).from(messageRecipient).where(eq(messageRecipient.messageId, original.id))
        : await db.select({ email: user.email }).from(user).where(eq(user.id, original.senderId))
      to = defaults.map(row => row.email)
    }
  }

  if (!to.length)
    throw new UserError('give at least one recipient in `to`.')
  if (to.length > LIMITS.recipients)
    throw new UserError(`${to.length} recipients, the limit is ${LIMITS.recipients}.`)
  if (!subject)
    throw new UserError('give a subject.')
  if (subject.length > LIMITS.subject)
    throw new UserError(`the subject is ${subject.length} characters long, the limit is ${LIMITS.subject}.`)

  const recipients = await resolveRecipients(sender, to)
  const id = newId('msg')
  const finalThreadId = threadId ?? newId('thr')

  await db.transaction(async (tx) => {
    if (!threadId)
      await tx.insert(thread).values({ id: finalThreadId })
    await tx.insert(message).values({ id, threadId: finalThreadId, senderId, subject, body, expiresAt: MESSAGE_TTL })
    await tx.insert(messageRecipient).values(recipients.map(recipient => ({
      messageId: id,
      recipientId: recipient.id,
      recipientEmail: recipient.email.toLowerCase(),
      state: 'delivered' as const,
      deliveredAt: sql`now()`,
    })))
  })

  return { id, threadId: finalThreadId, subject, recipients: recipients.map(r => ({ ...r, state: 'delivered' as const })) }
}

export interface InboxEntry {
  id: string
  threadId: string
  subject: string
  deliveredAt: Date
  readAt: Date | null
  doneAt: Date | null
  sender: { name: string, email: string }
}

export interface Inbox {
  entries: InboxEntry[]
  hasMore: boolean
  open: number
  unread: number
}

const STATUS_FILTERS: Record<InboxStatus, SQL | undefined> = {
  open: isNull(messageRecipient.doneAt),
  unread: isNull(messageRecipient.readAt),
  done: isNotNull(messageRecipient.doneAt),
  all: undefined,
}

export async function listInbox(userId: string, status: InboxStatus, limit: number): Promise<Inbox> {
  const received = and(
    eq(messageRecipient.recipientId, userId),
    eq(messageRecipient.state, 'delivered'),
    eq(message.status, 'sent'),
    gt(message.expiresAt, sql`now()`),
  )
  const rows = await db.select({
    id: message.id,
    threadId: message.threadId,
    subject: message.subject,
    deliveredAt: messageRecipient.deliveredAt,
    readAt: messageRecipient.readAt,
    doneAt: messageRecipient.doneAt,
    senderName: user.name,
    senderEmail: user.email,
  })
    .from(messageRecipient)
    .innerJoin(message, eq(message.id, messageRecipient.messageId))
    .innerJoin(user, eq(user.id, message.senderId))
    .where(and(received, STATUS_FILTERS[status]))
    .orderBy(desc(messageRecipient.deliveredAt), desc(message.id))
    .limit(limit + 1)

  const [counts] = await db.select({
    open: sql<number>`count(*) filter (where ${messageRecipient.doneAt} is null)`.mapWith(Number),
    unread: sql<number>`count(*) filter (where ${messageRecipient.doneAt} is null and ${messageRecipient.readAt} is null)`.mapWith(Number),
  })
    .from(messageRecipient)
    .innerJoin(message, eq(message.id, messageRecipient.messageId))
    .where(received)

  return {
    entries: rows.slice(0, limit).map(row => ({
      id: row.id,
      threadId: row.threadId,
      subject: row.subject,
      deliveredAt: row.deliveredAt!,
      readAt: row.readAt,
      doneAt: row.doneAt,
      sender: { name: row.senderName, email: row.senderEmail },
    })),
    hasMore: rows.length > limit,
    open: counts?.open ?? 0,
    unread: counts?.unread ?? 0,
  }
}

export interface MessageView {
  id: string
  threadId: string
  subject: string
  body: string
  createdAt: Date
  fromMe: boolean
  sender: { name: string, email: string, contactSince: Date | null }
  recipients: { name: string, email: string, isMe: boolean, state: 'pending_contact' | 'delivered' }[]
  /** Set when the user received it. */
  received: { readAt: Date | null, doneAt: Date | null } | null
}

export interface ThreadView {
  target: MessageView
  /** Chronological; only messages the user sent or received. Holds just the target unless the thread was asked for. */
  messages: MessageView[]
  /** Messages of the thread visible to the user, the target included. */
  threadSize: number
}

export async function getMessage(userId: string, id: string, includeThread: boolean): Promise<ThreadView> {
  const target = await findVisibleMessage(userId, id)
  if (!target)
    throw notFound(id)

  const rows = await db.select({
    id: message.id,
    threadId: message.threadId,
    subject: message.subject,
    body: message.body,
    createdAt: message.createdAt,
    senderId: message.senderId,
    senderName: user.name,
    senderEmail: user.email,
  })
    .from(message)
    .innerJoin(user, eq(user.id, message.senderId))
    .where(and(includeThread ? eq(message.threadId, target.threadId) : eq(message.id, id), visibleTo(userId)))
    .orderBy(asc(message.createdAt), asc(message.id))

  const ids = rows.map(row => row.id)
  const recipientRows = await db.select({
    messageId: messageRecipient.messageId,
    recipientId: messageRecipient.recipientId,
    email: messageRecipient.recipientEmail,
    state: messageRecipient.state,
    readAt: messageRecipient.readAt,
    doneAt: messageRecipient.doneAt,
    name: user.name,
  })
    .from(messageRecipient)
    .leftJoin(user, eq(user.id, messageRecipient.recipientId))
    .where(inArray(messageRecipient.messageId, ids))

  const senderIds = [...new Set(rows.map(row => row.senderId).filter(senderId => senderId !== userId))]
  const contactRows = senderIds.length
    ? await db.select({ id: contact.contactId, since: contact.createdAt }).from(contact).where(and(eq(contact.ownerId, userId), inArray(contact.contactId, senderIds)))
    : []
  const contactSince = new Map(contactRows.map(row => [row.id, row.since]))

  const [threadCount] = includeThread
    ? [{ count: rows.length }]
    : await db.select({ count: sql<number>`count(*)`.mapWith(Number) }).from(message).where(and(eq(message.threadId, target.threadId), visibleTo(userId)))

  const messages = rows.map((row): MessageView => {
    const own = recipientRows.filter(r => r.messageId === row.id)
    const mine = own.find(r => r.recipientId === userId && r.state === 'delivered')
    return {
      id: row.id,
      threadId: row.threadId,
      subject: row.subject,
      body: row.body,
      createdAt: row.createdAt,
      fromMe: row.senderId === userId,
      sender: { name: row.senderName, email: row.senderEmail, contactSince: contactSince.get(row.senderId) ?? null },
      recipients: own.map(r => ({ name: r.name ?? '', email: r.email, isMe: r.recipientId === userId, state: r.state })),
      received: mine ? { readAt: mine.readAt, doneAt: mine.doneAt } : null,
    }
  })

  return { target: messages.find(m => m.id === id)!, messages, threadSize: threadCount?.count ?? 1 }
}

export async function markRead(userId: string, ids: string[]): Promise<void> {
  if (!ids.length)
    return
  await db.update(messageRecipient)
    .set({ readAt: sql`now()` })
    .where(and(
      inArray(messageRecipient.messageId, ids),
      eq(messageRecipient.recipientId, userId),
      eq(messageRecipient.state, 'delivered'),
      isNull(messageRecipient.readAt),
    ))
}

export async function markDone(userId: string, id: string): Promise<{ alreadyDone: boolean }> {
  const found = await findVisibleMessage(userId, id)
  if (!found)
    throw notFound(id)
  const [row] = await db.select({ doneAt: messageRecipient.doneAt })
    .from(messageRecipient)
    .where(and(eq(messageRecipient.messageId, id), eq(messageRecipient.recipientId, userId), eq(messageRecipient.state, 'delivered')))
  if (!row)
    throw new UserError(`${id} is a message you sent: only received messages can be marked done.`)
  if (row.doneAt)
    return { alreadyDone: true }
  await db.update(messageRecipient)
    .set({ doneAt: sql`now()`, readAt: sql`coalesce(${messageRecipient.readAt}, now())` })
    .where(and(eq(messageRecipient.messageId, id), eq(messageRecipient.recipientId, userId)))
  return { alreadyDone: false }
}
