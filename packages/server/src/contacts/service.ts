import type { SQL } from 'drizzle-orm'
import type { Db } from '../db/index.ts'
import type { Rename } from '../settings/renames.ts'
import type { Group } from './groups.ts'
import { createHash, randomBytes } from 'node:crypto'
import { and, asc, desc, eq, gt, inArray, isNull, lte, ne, notExists, or, sql } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '../db/index.ts'
import { contact, contactBlock, contactRequest, message, messageRecipient, user } from '../db/schemas/index.ts'
import { env } from '../lib/env.ts'
import { UserError } from '../lib/errors.ts'
import { newId } from '../lib/ids.ts'
import { DEFAULT_LOCALE } from '../lib/locale.ts'
import { logger } from '../lib/logger.ts'
import { cleanLine, normalizeName } from '../lib/text.ts'
import { savedLocales } from '../settings/locale.ts'
import { renamesOf } from '../settings/renames.ts'
import { groupNamed, listGroups } from './groups.ts'
import { sendRequestMail } from './mail.ts'

// perDay counts mailed requests nobody accepted: what spam looks like. Links send no mail and have their own cap.
export const REQUEST_RULES = { perDay: 20, pendingLinks: 20, emailTtlDays: 30, linkTtlDays: 7, declineCooldownDays: 30 } as const

export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

const lower = (email: string) => email.toLowerCase()

export interface Person {
  id: string
  /** The name the person chose for themselves. */
  name: string
  email: string
  /** The name the current user gave them, when they are a contact and got one. */
  alias?: string | null
}

export async function getUser(userId: string): Promise<Person> {
  const [account] = await db.select({ id: user.id, name: user.name, email: user.email }).from(user).where(eq(user.id, userId))
  if (!account)
    throw new UserError('this account no longer exists.')
  return account
}

export function isEmail(value: string): boolean {
  return z.email().safeParse(value).success
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export function inviteUrl(token: string): string {
  return `${env.BASE_URL}/invite/${token}`
}

function newToken(): { token: string, tokenHash: string } {
  const token = randomBytes(24).toString('base64url')
  return { token, tokenHash: hashToken(token) }
}

/** Requests addressed to this person: by account once known, by email before. */
function addressedTo(to: Person): SQL {
  return or(eq(contactRequest.toUserId, to.id), eq(contactRequest.toEmail, to.email.toLowerCase()))!
}

const live = and(eq(contactRequest.status, 'pending'), gt(contactRequest.expiresAt, sql`now()`))!

// The outer column is spelled out: in a single-table query Drizzle drops the table name, and a bare "id" would
// resolve to message.id inside this subquery.
const waitingMessages = sql<number>`(
  select count(*) from ${messageRecipient}
  join ${message} on ${message.id} = ${messageRecipient.messageId}
  where ${messageRecipient.requestId} = ${sql.identifier('contact_request')}.${sql.identifier('id')}
    and ${messageRecipient.state} = 'pending_contact'
    and ${message.expiresAt} > now()
)`.mapWith(Number)

/** Serializes one sender's request creations, so the daily limit and the one-pending-per-pair rule hold under concurrency. */
export async function lockRequests(tx: Tx, senderId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`contact_request:${senderId}`}))`)
}

/** Requests mailed in the last 24 hours that were not accepted: pending, declined, withdrawn or expired alike. */
async function unansweredRequestsToday(tx: Tx, senderId: string): Promise<number> {
  const [row] = await tx.select({ count: sql<number>`count(*)`.mapWith(Number) })
    .from(contactRequest)
    .where(and(
      eq(contactRequest.fromId, senderId),
      eq(contactRequest.kind, 'email'),
      ne(contactRequest.status, 'accepted'),
      gt(contactRequest.createdAt, sql`now() - interval '1 day'`),
    ))
  return row?.count ?? 0
}

async function pendingLinks(tx: Tx, senderId: string): Promise<number> {
  const [row] = await tx.select({ count: sql<number>`count(*)`.mapWith(Number) })
    .from(contactRequest)
    .where(and(
      eq(contactRequest.fromId, senderId),
      eq(contactRequest.kind, 'link'),
      eq(contactRequest.status, 'pending'),
      gt(contactRequest.expiresAt, sql`now()`),
    ))
  return row?.count ?? 0
}

export async function checkRequestQuota(tx: Tx, senderId: string, wanted: number): Promise<string | null> {
  if (!wanted)
    return null
  const sent = await unansweredRequestsToday(tx, senderId)
  if (sent + wanted <= REQUEST_RULES.perDay)
    return null
  return `this needs ${wanted} new contact request${wanted === 1 ? '' : 's'}, and ${sent} of the ${REQUEST_RULES.perDay} requests allowed without an answer per 24 hours are used. Each accepted request frees its spot; otherwise try again later.`
}

/**
 * Makes a and b contacts, accepts every pending request between them and delivers the messages waiting on those.
 * `organizationId`: the team that connects them, so leaving it ends the pair; rows that already exist keep theirs.
 */
export async function connect(tx: Tx, a: Person, b: Person, organizationId?: string): Promise<number> {
  await tx.insert(contact).values([{ ownerId: a.id, contactId: b.id, organizationId }, { ownerId: b.id, contactId: a.id, organizationId }]).onConflictDoNothing()
  // Both sides consented: an old decline, or a block the reader lifts by accepting, no longer stands between them.
  await tx.delete(contactBlock).where(or(
    and(eq(contactBlock.blockerEmail, lower(a.email)), eq(contactBlock.blockedEmail, lower(b.email))),
    and(eq(contactBlock.blockerEmail, lower(b.email)), eq(contactBlock.blockedEmail, lower(a.email))),
  ))
  const accepted = await tx.update(contactRequest)
    .set({ status: 'accepted', respondedAt: sql`now()`, toUserId: sql`case when ${contactRequest.fromId} = ${a.id} then ${b.id} else ${a.id} end` })
    .where(and(
      eq(contactRequest.status, 'pending'),
      or(and(eq(contactRequest.fromId, a.id), addressedTo(b)), and(eq(contactRequest.fromId, b.id), addressedTo(a))),
    ))
    .returning({ id: contactRequest.id, toUserId: contactRequest.toUserId })

  let delivered = 0
  for (const request of accepted) {
    // Waiting messages land with the person who just accepted (or just wrote back): no mail needed to tell them.
    const rows = await tx.update(messageRecipient)
      .set({ state: 'delivered', recipientId: request.toUserId, deliveredAt: sql`now()`, notifiedAt: sql`now()` })
      .where(and(eq(messageRecipient.requestId, request.id), eq(messageRecipient.state, 'pending_contact')))
      .returning({ messageId: messageRecipient.messageId })
    delivered += rows.length
  }
  return delivered
}

async function decline(tx: Tx, requestId: string): Promise<void> {
  const [request] = await tx.update(contactRequest)
    .set({ status: 'declined', respondedAt: sql`now()` })
    .where(eq(contactRequest.id, requestId))
    .returning({ kind: contactRequest.kind, toEmail: contactRequest.toEmail, fromId: contactRequest.fromId })
  // By address, so it outlives the sender's account; a declined link has no known reader to protect.
  if (request?.kind === 'email' && request.toEmail) {
    const [sender] = await tx.select({ email: user.email }).from(user).where(eq(user.id, request.fromId))
    await tx.insert(contactBlock)
      .values({ blockerEmail: lower(request.toEmail), blockedEmail: lower(sender!.email), expiresAt: sql`now() + make_interval(days => ${REQUEST_RULES.declineCooldownDays})` })
      .onConflictDoUpdate({
        target: [contactBlock.blockerEmail, contactBlock.blockedEmail],
        // A permanent block stays permanent.
        set: { expiresAt: sql`case when ${contactBlock.expiresAt} is null then null else excluded.expires_at end` },
      })
  }
  // The waiting messages were never delivered: the recipient said no, so they never will be.
  await tx.delete(messageRecipient).where(and(eq(messageRecipient.requestId, requestId), eq(messageRecipient.state, 'pending_contact')))
}

/** SQL condition: the block is permanent, or a decline still in its 30 days. */
const activeBlock = or(isNull(contactBlock.expiresAt), gt(contactBlock.expiresAt, sql`now()`))!

/**
 * Whether one of the two addresses blocked the other, seen from `meEmail`. `by_me` is a permanent block only: having
 * declined someone does not stop writing to them. `by_them` counts the other side's recent declines too, unless
 * `withDeclines` is false (an invitation they sent overrides their old decline).
 */
async function blockBetween(tx: Tx | Db, meEmail: string, otherEmail: string, withDeclines: boolean): Promise<'by_me' | 'by_them' | null> {
  const me = lower(meEmail)
  const other = lower(otherEmail)
  const rows = await tx.select({ blockerEmail: contactBlock.blockerEmail })
    .from(contactBlock)
    .where(or(
      and(eq(contactBlock.blockerEmail, me), eq(contactBlock.blockedEmail, other), isNull(contactBlock.expiresAt)),
      and(eq(contactBlock.blockerEmail, other), eq(contactBlock.blockedEmail, me), withDeclines ? activeBlock : isNull(contactBlock.expiresAt)),
    ))
  if (rows.some(row => row.blockerEmail === me))
    return 'by_me'
  return rows.length ? 'by_them' : null
}

/** Whether either address blocked the other, or declined them in the last 30 days. */
export async function blockedEitherWay(tx: Tx | Db, emailA: string, emailB: string): Promise<boolean> {
  const a = lower(emailA)
  const b = lower(emailB)
  const [row] = await tx.select({ one: sql`1` })
    .from(contactBlock)
    .where(and(
      or(and(eq(contactBlock.blockerEmail, a), eq(contactBlock.blockedEmail, b)), and(eq(contactBlock.blockerEmail, b), eq(contactBlock.blockedEmail, a))),
      activeBlock,
    ))
    .limit(1)
  return Boolean(row)
}

export type StrangerPlan
  = | { kind: 'connected', person: Person, delivered: number }
    | { kind: 'existing', requestId: string, recipientId: string | null }
    | { kind: 'new', email: string, recipientId: string | null }
    | { kind: 'blocked', problem: string, code: 'you_blocked' | 'request_unavailable' }

/**
 * What reaching a non-contact by email takes: nothing if they already asked (both sides consent, so they become
 * contacts), the pending request if there is one, a new request otherwise, unless they declined recently.
 * The outcome never tells the sender whether the address has a depesh account.
 */
export async function planStranger(tx: Tx, sender: Person, rawEmail: string): Promise<StrangerPlan> {
  const email = rawEmail.toLowerCase()
  // By address, with or without an account behind it: a block outlives the blocked person's account, and a decline
  // may come from someone who never signed up.
  const block = await blockBetween(tx, sender.email, email, true)
  if (block === 'by_me')
    return { kind: 'blocked', problem: `you blocked ${email}. Unblock them on the contacts page first.`, code: 'you_blocked' }
  // Worded like any refusal, and no reason given: being blocked or declined is not the sender's to learn.
  if (block === 'by_them')
    return { kind: 'blocked', problem: `a contact request to ${email} cannot be sent right now.`, code: 'request_unavailable' }
  // Writing to someone the sender once declined: their decline no longer applies.
  await tx.delete(contactBlock).where(and(eq(contactBlock.blockerEmail, lower(sender.email)), eq(contactBlock.blockedEmail, email), sql`${contactBlock.expiresAt} is not null`))

  const [target] = await tx.select({ id: user.id, name: user.name, email: user.email }).from(user).where(eq(user.email, email))
  if (target) {
    const [reverse] = await tx.select({ id: contactRequest.id }).from(contactRequest).where(and(eq(contactRequest.fromId, target.id), addressedTo(sender), live))
    if (reverse)
      return { kind: 'connected', person: target, delivered: await connect(tx, sender, target) }
  }

  await tx.update(contactRequest).set({ status: 'expired' }).where(and(
    eq(contactRequest.fromId, sender.id),
    eq(contactRequest.toEmail, email),
    eq(contactRequest.status, 'pending'),
    lte(contactRequest.expiresAt, sql`now()`),
  ))
  const [existing] = await tx.select({ id: contactRequest.id }).from(contactRequest).where(and(
    eq(contactRequest.fromId, sender.id),
    eq(contactRequest.toEmail, email),
    eq(contactRequest.kind, 'email'),
    eq(contactRequest.status, 'pending'),
  ))
  if (existing)
    return { kind: 'existing', requestId: existing.id, recipientId: target?.id ?? null }
  return { kind: 'new', email, recipientId: target?.id ?? null }
}

export interface CreatedRequest {
  id: string
  token: string
  toEmail: string
  /** The account behind the address, when there is one. */
  toUserId: string | null
  expiresAt: Date
}

export async function createEmailRequest(tx: Tx, senderId: string, toEmail: string, toUserId: string | null): Promise<CreatedRequest> {
  const { token, tokenHash } = newToken()
  const id = newId('req')
  const [row] = await tx.insert(contactRequest).values({
    id,
    fromId: senderId,
    toUserId,
    toEmail,
    tokenHash,
    kind: 'email',
    expiresAt: sql`now() + make_interval(days => ${REQUEST_RULES.emailTtlDays})`,
  }).returning({ expiresAt: contactRequest.expiresAt })
  return { id, token, toEmail, toUserId, expiresAt: row!.expiresAt }
}

/**
 * Mails each new request once the transaction that created it has committed, in the recipient's language when they
 * have an account that saved one, else in the sender's: they know each other, so it is the likeliest guess.
 */
export async function mailRequests(sender: Person, requests: CreatedRequest[], subject?: string): Promise<void> {
  if (!requests.length)
    return
  try {
    const recipients = requests.map(r => r.toUserId).filter((id): id is string => Boolean(id))
    const locales = await savedLocales([sender.id, ...recipients])
    for (const request of requests) {
      const locale = (request.toUserId && locales.get(request.toUserId)) || locales.get(sender.id) || DEFAULT_LOCALE
      sendRequestMail(locale, { sender, to: request.toEmail, url: inviteUrl(request.token), expiresAt: request.expiresAt, subject })
    }
  }
  catch (err) {
    // The requests are committed: a failed lookup must not turn a successful send into an error.
    logger.error({ err }, 'could not mail contact requests')
  }
}

export type InviteResult
  = | { kind: 'link', url: string, expiresAt: Date }
    | { kind: 'already_contact', email: string }
    | { kind: 'connected', person: Person, delivered: number }
    | { kind: 'request', email: string, existing: boolean }

export async function invite(userId: string, rawEmail?: string): Promise<InviteResult> {
  const sender = await getUser(userId)

  if (!rawEmail) {
    const { token, tokenHash } = newToken()
    const expiresAt = await db.transaction(async (tx) => {
      await lockRequests(tx, sender.id)
      if (await pendingLinks(tx, sender.id) >= REQUEST_RULES.pendingLinks)
        throw new UserError(`${REQUEST_RULES.pendingLinks} invitation links are waiting to be used, the limit. Revoke one on the contacts page or wait for them to expire.`, 'link_quota', { limit: REQUEST_RULES.pendingLinks })
      const [row] = await tx.insert(contactRequest).values({
        id: newId('req'),
        fromId: sender.id,
        tokenHash,
        kind: 'link',
        expiresAt: sql`now() + make_interval(days => ${REQUEST_RULES.linkTtlDays})`,
      }).returning({ expiresAt: contactRequest.expiresAt })
      return row!.expiresAt
    })
    return { kind: 'link', url: inviteUrl(token), expiresAt }
  }

  const email = rawEmail.trim().toLowerCase()
  if (!isEmail(email))
    throw new UserError(`${rawEmail} is not an email address.`, 'not_an_email', { email: rawEmail })
  if (email === sender.email.toLowerCase())
    throw new UserError('that is your own address.', 'own_address')

  let created: CreatedRequest | undefined
  const result = await db.transaction(async (tx): Promise<InviteResult> => {
    const [existingContact] = await tx.select({ id: user.id }).from(contact).innerJoin(user, eq(user.id, contact.contactId)).where(and(eq(contact.ownerId, sender.id), eq(user.email, email)))
    if (existingContact)
      return { kind: 'already_contact', email }
    await lockRequests(tx, sender.id)
    const plan = await planStranger(tx, sender, email)
    switch (plan.kind) {
      case 'blocked':
        throw new UserError(plan.problem, plan.code, { email })
      case 'connected':
        return plan
      case 'existing':
        return { kind: 'request', email, existing: true }
      case 'new': {
        const problem = await checkRequestQuota(tx, sender.id, 1)
        if (problem)
          throw new UserError(problem, 'request_quota', { limit: REQUEST_RULES.perDay })
        created = await createEmailRequest(tx, sender.id, email, plan.recipientId)
        return { kind: 'request', email, existing: false }
      }
    }
  })
  if (created)
    await mailRequests(sender, [created])
  return result
}

export interface ReceivedRequest {
  id: string
  from: { name: string, email: string }
  createdAt: Date
  waiting: number
  subjects: string[]
}

/** Pending requests by email addressed to the user, with the subjects of the messages waiting on them. */
export async function receivedRequests(me: Person): Promise<ReceivedRequest[]> {
  const rows = await db.select({
    id: contactRequest.id,
    name: user.name,
    email: user.email,
    createdAt: contactRequest.createdAt,
    waiting: waitingMessages,
  })
    .from(contactRequest)
    .innerJoin(user, eq(user.id, contactRequest.fromId))
    .where(and(
      eq(contactRequest.kind, 'email'),
      addressedTo(me),
      live,
      notExists(db.select({ one: sql`1` }).from(contactBlock).where(and(eq(contactBlock.blockerEmail, lower(me.email)), eq(contactBlock.blockedEmail, sql`lower(${user.email})`), activeBlock))),
    ))
    .orderBy(desc(contactRequest.createdAt))
  const subjects = rows.length
    ? await db.select({ requestId: messageRecipient.requestId, subject: message.subject })
        .from(messageRecipient)
        .innerJoin(message, eq(message.id, messageRecipient.messageId))
        .where(and(inArray(messageRecipient.requestId, rows.map(r => r.id)), eq(messageRecipient.state, 'pending_contact'), gt(message.expiresAt, sql`now()`)))
        .orderBy(asc(message.createdAt))
    : []
  return rows.map(row => ({
    id: row.id,
    from: { name: row.name, email: row.email },
    createdAt: row.createdAt,
    waiting: row.waiting,
    subjects: subjects.filter(s => s.requestId === row.id).map(s => s.subject),
  }))
}

export interface ContactBook {
  /** `renamedFrom`: the name they had before renaming themselves in the last 30 days. */
  /** `fromTeam`: made contacts by their shared team, so leaving it ends them. */
  contacts: { id: string, name: string, email: string, alias: string | null, note: string | null, since: Date, fromTeam: boolean, renamedFrom: Rename | null }[]
  received: ReceivedRequest[]
  sent: { id: string, email: string, createdAt: Date, expiresAt: Date, waiting: number }[]
  /** Invitation links not used yet. Their URL was shown once, at creation: only a hash is stored. */
  links: { id: string, createdAt: Date, expiresAt: Date }[]
  /** By address; `name` is empty once the account behind it is gone. */
  blocked: { name: string, email: string, since: Date }[]
  /** Private to the user: recipients never see a group's name. */
  groups: Group[]
}

export async function listContacts(userId: string): Promise<ContactBook> {
  const me = await getUser(userId)
  const rows = await db.select({ id: user.id, name: user.name, email: user.email, alias: contact.alias, note: contact.note, since: contact.createdAt, fromTeam: sql<boolean>`${contact.organizationId} is not null` })
    .from(contact)
    .innerJoin(user, eq(user.id, contact.contactId))
    .where(eq(contact.ownerId, me.id))
    .orderBy(asc(sql`lower(coalesce(${contact.alias}, ${user.name}))`), asc(user.email))
  const renames = await renamesOf(rows.map(row => row.id))
  const contacts = rows.map(row => ({ ...row, renamedFrom: renames.get(row.id) ?? null }))
  const sent = await db.select({ id: contactRequest.id, email: contactRequest.toEmail, createdAt: contactRequest.createdAt, expiresAt: contactRequest.expiresAt, waiting: waitingMessages })
    .from(contactRequest)
    .where(and(eq(contactRequest.fromId, me.id), eq(contactRequest.kind, 'email'), live))
    .orderBy(desc(contactRequest.createdAt))
  const links = await db.select({ id: contactRequest.id, createdAt: contactRequest.createdAt, expiresAt: contactRequest.expiresAt })
    .from(contactRequest)
    .where(and(eq(contactRequest.fromId, me.id), eq(contactRequest.kind, 'link'), live))
    .orderBy(desc(contactRequest.createdAt))
  // The address stays listed after its account is gone: the block still holds, and can still be lifted.
  const blocked = await db.select({ email: contactBlock.blockedEmail, name: user.name, since: contactBlock.createdAt })
    .from(contactBlock)
    .leftJoin(user, eq(sql`lower(${user.email})`, contactBlock.blockedEmail))
    .where(and(eq(contactBlock.blockerEmail, lower(me.email)), isNull(contactBlock.expiresAt)))
    .orderBy(desc(contactBlock.createdAt))
  return {
    contacts,
    received: await receivedRequests(me),
    sent: sent.map(row => ({ ...row, email: row.email! })),
    links,
    blocked: blocked.map(row => ({ ...row, name: row.name ?? '' })),
    groups: await listGroups(me.id),
  }
}

/**
 * Withdraws a request or an invitation link the user sent. It is expired rather than deleted, so it still counts
 * toward the daily limit; messages waiting on it are dropped, never delivered.
 */
export async function withdrawRequest(userId: string, requestId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [withdrawn] = await tx.update(contactRequest)
      .set({ status: 'expired', expiresAt: sql`now()` })
      .where(and(eq(contactRequest.id, requestId), eq(contactRequest.fromId, userId), eq(contactRequest.status, 'pending')))
      .returning({ id: contactRequest.id })
    if (!withdrawn)
      throw new UserError('This request is no longer pending.', 'request_not_pending')
    await tx.delete(messageRecipient).where(and(eq(messageRecipient.requestId, requestId), eq(messageRecipient.state, 'pending_contact')))
  })
}

export const ALIAS_MAX = 80

export const NOTE_MAX = 500

export interface ContactChanges {
  /** Null or empty clears it. */
  alias?: string | null
  /** Null or empty clears it. */
  note?: string | null
}

/**
 * Changes what only the user sees about a contact. The name they give must not pass for an address, and must differ
 * from their other names for contacts once accents and case are ignored, so that it always resolves. The note is
 * context for their agent; set on the web only, so a message can never get an agent to write one.
 */
export async function updateContact(userId: string, contactId: string, changes: ContactChanges): Promise<{ alias: string | null, note: string | null }> {
  const others = await db.select({ id: contact.contactId, alias: contact.alias, note: contact.note })
    .from(contact)
    .where(eq(contact.ownerId, userId))
  const current = others.find(other => other.id === contactId)
  if (!current)
    throw new UserError('This person is not one of your contacts.', 'not_a_contact')

  let alias = current.alias
  if (changes.alias !== undefined) {
    alias = cleanLine(changes.alias ?? '') || null
    if (alias && alias.length > ALIAS_MAX)
      throw new UserError(`Keep the name under ${ALIAS_MAX} characters.`, 'alias_too_long', { max: ALIAS_MAX })
    if (alias && /[@<>]/.test(alias))
      throw new UserError('The name cannot contain "@", "<" or ">".', 'alias_characters')
    const taken = alias && others.find(other => other.id !== contactId && other.alias && normalizeName(other.alias) === normalizeName(alias!))
    if (taken)
      throw new UserError(`You already call another contact "${taken.alias}".`, 'alias_taken', { name: taken.alias! })
    const group = alias && await groupNamed(userId, alias)
    if (group)
      throw new UserError(`You already have a group called "${group}".`, 'alias_is_group', { name: group })
  }

  let note = current.note
  if (changes.note !== undefined) {
    // One paragraph: it shows on one line on the web and in what the agent reads.
    note = cleanLine(changes.note ?? '') || null
    if (note && note.length > NOTE_MAX)
      throw new UserError(`Keep the note under ${NOTE_MAX} characters.`, 'note_too_long', { max: NOTE_MAX })
  }

  await db.update(contact).set({ alias, note }).where(and(eq(contact.ownerId, userId), eq(contact.contactId, contactId)))
  return { alias, note }
}

/** Ends a contact both ways. Messages already exchanged stay; writing again takes a new request. */
export async function removeContact(userId: string, contactId: string): Promise<void> {
  const removed = await db.delete(contact)
    .where(or(
      and(eq(contact.ownerId, userId), eq(contact.contactId, contactId)),
      and(eq(contact.ownerId, contactId), eq(contact.contactId, userId)),
    ))
    .returning({ ownerId: contact.ownerId })
  if (!removed.length)
    throw new UserError('This person is not one of your contacts.', 'not_a_contact')
}

/**
 * Blocks someone: no more contact, their pending requests to the user are declined (waiting messages dropped), the
 * user's own to them are withdrawn, and new ones fail as if declined. Delivered messages stay in the inbox.
 */
export async function blockUser(userId: string, otherId: string): Promise<void> {
  if (userId === otherId)
    throw new UserError('You cannot block yourself.', 'block_self')
  const me = await getUser(userId)
  const [other] = await db.select({ id: user.id, email: user.email }).from(user).where(eq(user.id, otherId))
  if (!other)
    throw new UserError('This account no longer exists.')
  await db.transaction(async (tx) => {
    await tx.insert(contactBlock)
      .values({ blockerEmail: lower(me.email), blockedEmail: lower(other.email) })
      .onConflictDoUpdate({ target: [contactBlock.blockerEmail, contactBlock.blockedEmail], set: { expiresAt: null } })
    await tx.delete(contact).where(or(
      and(eq(contact.ownerId, me.id), eq(contact.contactId, other.id)),
      and(eq(contact.ownerId, other.id), eq(contact.contactId, me.id)),
    ))
    const pending = await tx.select({ id: contactRequest.id, fromId: contactRequest.fromId })
      .from(contactRequest)
      .where(and(eq(contactRequest.status, 'pending'), or(
        and(eq(contactRequest.fromId, other.id), addressedTo(me)),
        and(eq(contactRequest.fromId, me.id), addressedTo({ id: other.id, name: '', email: other.email })),
      )))
    for (const request of pending) {
      if (request.fromId === other.id)
        await decline(tx, request.id)
      else
        await tx.update(contactRequest).set({ status: 'expired', expiresAt: sql`now()` }).where(eq(contactRequest.id, request.id))
      await tx.delete(messageRecipient).where(and(eq(messageRecipient.requestId, request.id), eq(messageRecipient.state, 'pending_contact')))
    }
  })
}

/** Blocks the sender of a request the user received, which declines it. */
export async function blockRequester(userId: string, requestId: string): Promise<void> {
  const me = await getUser(userId)
  const [request] = await db.select({ fromId: contactRequest.fromId })
    .from(contactRequest)
    .where(and(eq(contactRequest.id, requestId), eq(contactRequest.kind, 'email'), addressedTo(me), eq(contactRequest.status, 'pending')))
  if (!request)
    throw new UserError('This request is no longer pending.', 'request_not_pending')
  await blockUser(userId, request.fromId)
}

export async function unblockUser(userId: string, email: string): Promise<void> {
  const me = await getUser(userId)
  const removed = await db.delete(contactBlock)
    .where(and(eq(contactBlock.blockerEmail, lower(me.email)), eq(contactBlock.blockedEmail, lower(email)), isNull(contactBlock.expiresAt)))
    .returning({ email: contactBlock.blockedEmail })
  if (!removed.length)
    throw new UserError('This person is not blocked.', 'not_blocked')
}

export async function respondToRequest(userId: string, requestId: string, accept: boolean): Promise<{ from: Person, delivered: number }> {
  const me = await getUser(userId)
  const [request] = await db.select({ id: contactRequest.id, fromId: user.id, name: user.name, email: user.email })
    .from(contactRequest)
    .innerJoin(user, eq(user.id, contactRequest.fromId))
    .where(and(eq(contactRequest.id, requestId), eq(contactRequest.kind, 'email'), addressedTo(me), live))
  if (!request)
    throw new UserError(`no pending contact request ${requestId}: it may have been answered, withdrawn or expired.`, 'request_not_pending')
  const from: Person = { id: request.fromId, name: request.name, email: request.email }
  const delivered = await db.transaction(async (tx) => {
    if (!accept) {
      await decline(tx, request.id)
      return 0
    }
    await tx.update(contactRequest).set({ toUserId: me.id }).where(eq(contactRequest.id, request.id))
    return connect(tx, me, from)
  })
  return { from, delivered }
}

export interface InviteView {
  kind: 'link' | 'email'
  status: 'pending' | 'accepted' | 'declined' | 'expired'
  from: { name: string, email: string }
  toEmail: string | null
  expiresAt: Date
  subjects: string[]
}

async function findByToken(token: string) {
  const [row] = await db.select({
    id: contactRequest.id,
    kind: contactRequest.kind,
    status: contactRequest.status,
    expired: sql<boolean>`${contactRequest.expiresAt} <= now()`,
    expiresAt: contactRequest.expiresAt,
    toEmail: contactRequest.toEmail,
    fromId: user.id,
    name: user.name,
    email: user.email,
  })
    .from(contactRequest)
    .innerJoin(user, eq(user.id, contactRequest.fromId))
    .where(eq(contactRequest.tokenHash, hashToken(token)))
  if (!row)
    return undefined
  return { ...row, status: row.status === 'pending' && row.expired ? 'expired' as const : row.status }
}

/** What the invitation page shows. Holding the token is enough to see it: it was mailed or handed to the reader. */
export async function getInvite(token: string): Promise<InviteView | null> {
  const row = await findByToken(token)
  if (!row)
    return null
  const subjects = row.kind === 'email' && row.status === 'pending'
    ? await db.select({ subject: message.subject })
        .from(messageRecipient)
        .innerJoin(message, eq(message.id, messageRecipient.messageId))
        .where(and(eq(messageRecipient.requestId, row.id), eq(messageRecipient.state, 'pending_contact'), gt(message.expiresAt, sql`now()`)))
        .orderBy(asc(message.createdAt))
        .limit(5)
    : []
  return {
    kind: row.kind,
    status: row.status,
    from: { name: row.name, email: row.email },
    toEmail: row.toEmail,
    expiresAt: row.expiresAt,
    subjects: subjects.map(s => s.subject),
  }
}

async function pendingByToken(token: string) {
  const row = await findByToken(token)
  if (!row)
    throw new UserError('This invitation does not exist.', 'invite_not_found')
  if (row.status !== 'pending')
    throw new UserError(row.status === 'expired' ? 'This invitation has expired.' : 'This invitation was already answered.', row.status === 'expired' ? 'invite_expired' : 'invite_answered')
  return row
}

export async function acceptInvite(token: string, userId: string): Promise<{ from: Person, delivered: number }> {
  const me = await getUser(userId)
  const request = await pendingByToken(token)
  if (request.fromId === me.id)
    throw new UserError('This is your own invitation: send the link to the person you want to add.', 'invite_own')
  // A request by email holds messages addressed to that mailbox: only its owner may take them.
  if (request.kind === 'email' && request.toEmail !== me.email.toLowerCase())
    throw new UserError(`This request was sent to ${request.toEmail}. Sign in with that address to accept it.`, 'invite_wrong_mailbox', { email: request.toEmail! })
  if (await blockBetween(db, me.email, request.email, false) === 'by_them')
    throw new UserError('This invitation is no longer valid.', 'invite_invalid')
  const from: Person = { id: request.fromId, name: request.name, email: request.email }
  // Accepting someone's invitation is an explicit choice: connect() lifts a block the reader had set on them.
  const delivered = await db.transaction(async (tx) => {
    // Addressing a link invitation to its reader puts it between the two of them, so connect() closes it.
    await tx.update(contactRequest).set({ toUserId: me.id }).where(eq(contactRequest.id, request.id))
    return connect(tx, me, from)
  })
  return { from, delivered }
}

export async function declineInvite(token: string): Promise<void> {
  const request = await pendingByToken(token)
  await db.transaction(tx => decline(tx, request.id))
}
