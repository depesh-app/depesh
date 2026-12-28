import type { SQL } from 'drizzle-orm'
import type { PgInsertValue } from 'drizzle-orm/pg-core'
import type { CreatedRequest, Person } from '../contacts/service.ts'
import type { AttachmentInfo, StagedFile, UploadToAttach } from '../files/service.ts'
import type { Rename } from '../settings/renames.ts'
import { Buffer } from 'node:buffer'
import { and, asc, desc, eq, exists, gt, inArray, isNotNull, isNull, sql } from 'drizzle-orm'
import { requireCovered } from '../billing/service.ts'
import { listGroups } from '../contacts/groups.ts'
import { checkRequestQuota, createEmailRequest, getUser, isEmail, lockRequests, mailRequests, planStranger } from '../contacts/service.ts'
import { db } from '../db/index.ts'
import { attachment, contact, message, messageRecipient, thread, user } from '../db/schemas/index.ts'
import { isSensitive, normalizePath } from '../files/paths.ts'
import { downloadRemoteFile, RemoteFileError } from '../files/remote.ts'
import { attachFiles, discardStaged, FILE_LIMITS, findUploads, formatBytes, listAttachments, stageFile, storageProblem } from '../files/service.ts'
import { UserError } from '../lib/errors.ts'
import { newId } from '../lib/ids.ts'
import { cleanLine, normalizeName, person } from '../lib/text.ts'
import { renamesOf } from '../settings/renames.ts'
import { teamRecipients } from '../teams/service.ts'

// messagesPerDay: a safety valve, far above any person's use; contacts and oneself are otherwise unlimited.
export const LIMITS = {
  subject: 200,
  body: 20_000,
  recipients: 50,
  messagesPerDay: 500,
} as const

const MESSAGE_TTL = sql`now() + interval '90 days'`

export type InboxStatus = 'open' | 'unread' | 'done' | 'all'

export function notFound(id: string): UserError {
  return new UserError(`no message ${id} in this inbox. It may have expired: messages are kept 90 days.`, 'message_not_found')
}

// Postgres text cannot hold NUL.
function cleanBody(value: string): string {
  return value.replaceAll('\0', '')
}

/** SQL condition: the message has not expired, and the user sent it or received it. */
function visibleTo(userId: string): SQL {
  return and(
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

function failSend(problems: string[]): UserError {
  return new UserError(`nothing was sent.\n${problems.map(p => `- ${p}`).join('\n')}`)
}

/**
 * Resolves each entry to a contact (by name or email), to the members of one of the sender's groups or of their team
 * (its exact name only), or to the sender (their own address); other email addresses are strangers, reached through a
 * contact request. Fails as a whole on any name that is not exactly one contact, one group or the team.
 */
export async function resolveRecipients(sender: Person, entries: string[]): Promise<{ contacts: Person[], strangers: string[], groups: { name: string, members: number, team?: true }[] }> {
  const contacts = await db.select({
    id: user.id,
    name: user.name,
    email: user.email,
    alias: contact.alias,
  })
    .from(contact)
    .innerJoin(user, eq(user.id, contact.contactId))
    .where(eq(contact.ownerId, sender.id))

  const byName = entries.some(entry => !entry.includes('@'))
  const groups = byName
    ? await listGroups(sender.id)
    : []
  const team = byName
    ? await teamRecipients(sender.id)
    : null
  const usedGroups: { name: string, members: number, team?: true }[] = []
  const problems: string[] = []
  const resolved = new Map<string, Person>()
  const strangers = new Set<string>()
  for (const raw of entries) {
    const entry = raw.trim()
    if (entry.includes('@')) {
      const email = entry.toLowerCase()
      const person = email === sender.email.toLowerCase()
        ? sender
        : contacts.find(c => c.email.toLowerCase() === email)
      if (person)
        resolved.set(person.id, person)
      else if (isEmail(email))
        strangers.add(email)
      else
        problems.push(`${entry} is not a valid email address.`)
      continue
    }
    // The name the user gave first, then the contact's own; leading words match either, so "Paul" stays ambiguous
    // between "Paul compta" and another contact called "Paul Martin".
    const query = normalizeName(entry)
    const leading = (name: string | null) => Boolean(name) && normalizeName(name!).startsWith(`${query} `)
    const byAlias = contacts.filter(c => c.alias && normalizeName(c.alias) === query)
    const byFullName = contacts.filter(c => normalizeName(c.name) === query)
    const group = groups.find(g => normalizeName(g.name) === query)
    const isTeam = Boolean(team && normalizeName(team.name) === query)
    if (isTeam) {
      // The owner names the team for everyone, so it may match a member's own group or contact.
      const clash = [
        ...byAlias,
        ...byFullName,
      ]
      if (group) {
        problems.push(`"${entry}" is both your user's team and their group "${group.name}". Ask the user which one they mean.`)
      }
      else if (clash.length) {
        problems.push(`"${entry}" is both your user's team and the contact ${person(clash[0]!)}. Ask the user which one they mean; for the contact, pass their email address.`)
      }
      else if (!team!.members.length) {
        problems.push(`your user's team "${team!.name}" has nobody else in it yet. They invite people on the depesh website.`)
      }
      else {
        team!.members.forEach(m => resolved.set(m.id, m))
        usedGroups.push({ name: team!.name, members: team!.members.length, team: true })
      }
      continue
    }
    if (group) {
      // Group names are refused when they match a contact, but a contact can rename themselves since.
      const clash = [
        ...byAlias,
        ...byFullName,
      ]
      if (clash.length) {
        problems.push(`"${entry}" is both your user's group "${group.name}" and the contact ${person(clash[0]!)}. Ask the user which one they mean; for the contact, pass their email address.`)
      }
      else if (!group.members.length) {
        problems.push(`your user's group "${group.name}" has no members yet. They add members on the depesh website.`)
      }
      else {
        group.members.forEach(member => resolved.set(member.id, member))
        usedGroups.push({ name: group.name, members: group.members.length })
      }
      continue
    }
    const byLeadingWords = contacts.filter(c => leading(c.alias) || leading(c.name))
    const byEmailName = contacts.filter(c => c.email.toLowerCase().split('@')[0] === query)
    const candidates = [
      byAlias,
      byFullName,
      byLeadingWords,
      byEmailName,
    ].find(list => list.length > 0) ?? []
    if (candidates.length === 1)
      resolved.set(candidates[0]!.id, candidates[0]!)
    else if (candidates.length > 1)
      problems.push(`"${entry}" matches several contacts: ${candidates.map(c => person(c)).join(', ')}. Ask the user which one and pass their email address.`)
    else
      problems.push(`no contact named "${entry}". Ask the user for their email address.`)
  }
  if (problems.length)
    throw failSend(problems)
  return {
    contacts: [
      ...resolved.values(),
    ],
    strangers: [...strangers],
    groups: usedGroups,
  }
}

interface VisibleMessage {
  id: string
  threadId: string
  senderId: string
  subject: string
}

async function findVisibleMessage(userId: string, id: string): Promise<VisibleMessage | undefined> {
  const [found] = await db.select({
    id: message.id,
    threadId: message.threadId,
    senderId: message.senderId,
    subject: message.subject,
  })
    .from(message)
    .where(and(eq(message.id, id), visibleTo(userId)))
  return found
}

/** Who wrote a message the user can see, for tools that show its files. Throws when the user cannot see it. */
export async function requireVisible(userId: string, id: string): Promise<{ fromMe: boolean, sender: Person }> {
  const found = await findVisibleMessage(userId, id)
  if (!found)
    throw notFound(id)
  const sender = await getUser(found.senderId)
  const [own] = await db.select({ alias: contact.alias }).from(contact).where(and(eq(contact.ownerId, userId), eq(contact.contactId, found.senderId)))
  return {
    fromMe: found.senderId === userId,
    sender: { ...sender, alias: own?.alias ?? null },
  }
}

/** A file handed over by URL, as ChatGPT's file params do. */
export interface RemoteFileRef {
  downloadUrl: string
  fileName?: string
  mimeType?: string
}

export interface SendInput {
  to?: string[]
  subject?: string
  body: string
  replyTo?: string
  /** Text files given inline. */
  files?: { path: string, content: string }[]
  /** Ids from prepare_upload, uploaded since. */
  uploads?: string[]
  remoteFiles?: RemoteFileRef[]
}

/** Paths from a client's file names: unique, and a readable fallback for names that are not usable paths. */
function remotePaths(refs: RemoteFileRef[], taken: Set<string>): string[] {
  return refs.map((ref, index) => {
    let path: string
    try {
      path = normalizePath(ref.fileName ?? '')
    }
    catch {
      path = `attachment-${index + 1}`
    }
    const dot = path.lastIndexOf('.')
    const [stem, extension] = dot > 0
      ? [
          path.slice(0, dot),
          path.slice(dot),
        ]
      : [path, '']
    for (let n = 2; taken.has(path); n++)
      path = `${stem} (${n})${extension}`
    taken.add(path)
    return path
  })
}

/** Checks, fetches and stores every file the message carries, before its transaction. */
async function prepareFiles(senderId: string, input: SendInput): Promise<{ staged: StagedFile[], uploads: UploadToAttach[], problems: string[] }> {
  const problems: string[] = []
  const inline = input.files ?? []
  const remote = input.remoteFiles ?? []
  const uploads = await findUploads(senderId, input.uploads ?? [], problems)

  const count = inline.length + remote.length + (input.uploads?.length ?? 0)
  if (count > FILE_LIMITS.filesPerMessage)
    problems.push(`${count} files, a message carries ${FILE_LIMITS.filesPerMessage} at most.`)
  const inlineChars = inline.reduce((sum, file) => sum + file.content.length, 0)
  if (inlineChars > FILE_LIMITS.inlineChars)
    problems.push(`the inline files add up to ${inlineChars} characters, the limit is ${FILE_LIMITS.inlineChars}. Send large files with prepare_upload instead.`)

  const taken = new Set<string>()
  const claim = (raw: string): string => {
    try {
      const path = normalizePath(raw)
      if (taken.has(path))
        problems.push(`two files have the path ${path}.`)
      taken.add(path)
      return path
    }
    catch (err) {
      if (!(err instanceof UserError))
        throw err
      problems.push(err.message)
      return raw
    }
  }
  uploads.forEach(upload => claim(upload.path))
  const inlinePaths = inline.map(file => claim(file.path))
  if (problems.length)
    return { staged: [], uploads, problems }

  const staged: StagedFile[] = []
  try {
    for (const [index, file] of inline.entries())
      staged.push(await stageFile(inlinePaths[index]!, Buffer.from(file.content.replaceAll('\0', ''), 'utf8')))
    const paths = remotePaths(remote, taken)
    for (const [index, ref] of remote.entries()) {
      try {
        const { bytes, contentType } = await downloadRemoteFile(ref.downloadUrl, FILE_LIMITS.fileBytes)
        staged.push(await stageFile(paths[index]!, bytes, ref.mimeType ?? contentType))
      }
      catch (err) {
        if (!(err instanceof RemoteFileError))
          throw err
        problems.push(`the attached file ${JSON.stringify(ref.fileName ?? paths[index])} could not be fetched (${err.message}). Ask the user to attach it again; for a text file, you can also pass its content in \`files\`.`)
      }
    }
    const added = staged.reduce((sum, file) => sum + file.size, 0)
    const total = added + uploads.reduce((sum, upload) => sum + upload.size, 0)
    if (total > FILE_LIMITS.messageBytes)
      problems.push(`the files add up to ${formatBytes(total)}, the limit is ${formatBytes(FILE_LIMITS.messageBytes)} per message.`)
    // Uploads already count toward the account's storage since prepare_upload; only staged files are new.
    const full = added
      ? await storageProblem(senderId, added)
      : null
    if (full)
      problems.push(full)
  }
  catch (err) {
    await discardStaged(staged)
    throw err
  }
  if (problems.length)
    await discardStaged(staged)
  return {
    staged: problems.length
      ? []
      : staged,
    uploads,
    problems,
  }
}

export type RecipientState = 'delivered' | 'request_sent'

export interface SentRecipient {
  /** Empty for a non-contact: their name is not the sender's to see. */
  name: string
  email: string
  /** The name the sender gave this contact, if any. */
  alias: string | null
  state: RecipientState
  /** The message joined a request sent earlier, so no new mail went out. */
  existingRequest: boolean
}

export interface SendResult {
  id: string
  threadId: string
  subject: string
  recipients: SentRecipient[]
  /** The sender's groups (or team) the message went to, expanded into `recipients`. */
  groups: { name: string, members: number, team?: true }[]
  files: { path: string, size: number, sensitive: boolean }[]
}

/** The people who wrote or received a message in this thread. */
async function participantsOf(threadId: string): Promise<Set<string>> {
  const rows = await db.select({ senderId: message.senderId, recipientId: messageRecipient.recipientId })
    .from(message)
    .leftJoin(messageRecipient, and(eq(messageRecipient.messageId, message.id), eq(messageRecipient.state, 'delivered')))
    .where(eq(message.threadId, threadId))
  return new Set(rows.flatMap(row => [row.senderId, row.recipientId].filter((id): id is string => Boolean(id))))
}

/**
 * The sender pays: without a subscription, one can still write to oneself and answer the people already in a thread.
 * Anything else (a new conversation, someone new in a thread, a contact request) takes one.
 */
async function requireSendAllowed(senderId: string, contacts: Person[], strangers: string[], threadId: string | undefined): Promise<void> {
  const others = contacts.filter(c => c.id !== senderId)
  if (!others.length && !strangers.length)
    return
  if (threadId && !strangers.length) {
    const participants = await participantsOf(threadId)
    if (others.every(c => participants.has(c.id)))
      return
  }
  await requireCovered(senderId, threadId ? 'Writing to people who are not in this thread' : 'Starting a new conversation')
}

export async function sendMessage(senderId: string, input: SendInput): Promise<SendResult> {
  const sender = await getUser(senderId)
  const [sentToday] = await db.select({
    count: sql<number>`count(*)`.mapWith(Number),
  })
    .from(message)
    .where(and(eq(message.senderId, senderId), gt(message.createdAt, sql`now() - interval '1 day'`)))
  if ((sentToday?.count ?? 0) >= LIMITS.messagesPerDay)
    throw new UserError(`nothing was sent: this account sent ${LIMITS.messagesPerDay} messages in the last 24 hours, the limit. Try again later.`, 'message_quota')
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
    if (!subject) {
      subject = /^re:/i.test(original.subject)
        ? original.subject
        : `Re: ${original.subject}`.slice(0, LIMITS.subject)
    }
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

  const { contacts, strangers, groups } = await resolveRecipients(sender, to)
  await requireSendAllowed(senderId, contacts, strangers, threadId)
  const total = contacts.length + strangers.length
  if (total > LIMITS.recipients) {
    throw failSend([`${groups.length
      ? `with ${groups.map(g => `the ${g.team ? 'team' : 'group'} "${g.name}" (${g.members})`).join(' and ')}, `
      : ''}that makes ${total} recipients, the limit is ${LIMITS.recipients}.`])
  }
  const { staged, uploads, problems: fileProblems } = await prepareFiles(senderId, input)
  if (fileProblems.length)
    throw failSend(fileProblems)
  const id = newId('msg')
  const finalThreadId = threadId ?? newId('thr')
  const created: CreatedRequest[] = []

  const recipients = await db.transaction(async (tx) => {
    const rows: PgInsertValue<typeof messageRecipient>[] = []
    const result: SentRecipient[] = []
    const deliver = (person: Person) => {
      rows.push({
        messageId: id,
        recipientId: person.id,
        recipientEmail: person.email.toLowerCase(),
        state: 'delivered',
        deliveredAt: sql`now()`,
      })
      result.push({
        name: person.name,
        email: person.email,
        alias: person.alias ?? null,
        state: 'delivered',
        existingRequest: false,
      })
    }
    contacts.forEach(deliver)

    if (strangers.length) {
      await lockRequests(tx, sender.id)
      const problems: string[] = []
      const waiting: { email: string, recipientId: string | null, requestId?: string }[] = []
      for (const email of strangers) {
        const plan = await planStranger(tx, sender, email)
        if (plan.kind === 'blocked') {
          problems.push(plan.problem)
        }
        else if (plan.kind === 'connected') {
          deliver(plan.person)
        }
        else {
          waiting.push({
            email,
            recipientId: plan.recipientId,
            requestId: plan.kind === 'existing'
              ? plan.requestId
              : undefined,
          })
        }
      }
      const quota = await checkRequestQuota(tx, sender.id, waiting.filter(w => !w.requestId).length)
      if (quota)
        problems.push(quota)
      // Rolls back any contacts made by planStranger along with everything else.
      if (problems.length)
        throw failSend(problems)

      for (const entry of waiting) {
        let requestId = entry.requestId
        if (!requestId) {
          const request = await createEmailRequest(tx, sender.id, entry.email, entry.recipientId)
          created.push(request)
          requestId = request.id
        }
        rows.push({
          messageId: id,
          recipientId: entry.recipientId,
          recipientEmail: entry.email,
          state: 'pending_contact',
          requestId,
        })
        result.push({
          name: '',
          email: entry.email,
          alias: null,
          state: 'request_sent',
          existingRequest: Boolean(entry.requestId),
        })
      }
    }

    if (!threadId)
      await tx.insert(thread).values({ id: finalThreadId })
    await tx.insert(message).values({
      id,
      threadId: finalThreadId,
      senderId,
      subject,
      body,
      expiresAt: MESSAGE_TTL,
    })
    await tx.insert(messageRecipient).values(rows)
    await attachFiles(tx, senderId, id, staged, uploads)
    return result
  }).catch(async (err) => {
    await discardStaged(staged)
    throw err
  })

  mailRequests(sender, created, subject)
  const files = [
    ...uploads,
    ...staged,
  ]
    .map(file => ({
      path: file.path,
      size: file.size,
      sensitive: isSensitive(file.path),
    }))
    .sort((a, b) => a.path.localeCompare(b.path))
  return {
    id,
    threadId: finalThreadId,
    subject,
    recipients,
    groups,
    files,
  }
}

export interface InboxEntry {
  id: string
  threadId: string
  subject: string
  deliveredAt: Date
  readAt: Date | null
  doneAt: Date | null
  sender: { name: string, email: string, alias: string | null }
  files: number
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

/** SQL condition on message_recipient joined with message: delivered to the user and not expired. */
function receivedBy(userId: string): SQL {
  return and(
    eq(messageRecipient.recipientId, userId),
    eq(messageRecipient.state, 'delivered'),
    gt(message.expiresAt, sql`now()`),
  )!
}

export interface InboxCounts {
  open: number
  unread: number
  /** Every message kept in the inbox, done ones included. */
  total: number
}

export async function inboxCounts(userId: string): Promise<InboxCounts> {
  const [counts] = await db.select({
    open: sql<number>`count(*) filter (where ${messageRecipient.doneAt} is null)`.mapWith(Number),
    unread: sql<number>`count(*) filter (where ${messageRecipient.doneAt} is null and ${messageRecipient.readAt} is null)`.mapWith(Number),
    total: sql<number>`count(*)`.mapWith(Number),
  })
    .from(messageRecipient)
    .innerJoin(message, eq(message.id, messageRecipient.messageId))
    .where(receivedBy(userId))
  return { open: counts?.open ?? 0, unread: counts?.unread ?? 0, total: counts?.total ?? 0 }
}

/** `before` is the id of the last message of the previous page. */
export async function listInbox(userId: string, status: InboxStatus, limit: number, before?: string): Promise<Inbox> {
  // Compared with the cursor's own row, not a timestamp sent back by the client: Postgres keeps microseconds, JS does not.
  const after = before
    ? sql`(${messageRecipient.deliveredAt}, ${messageRecipient.messageId}) < (
        select cursor.delivered_at, cursor.message_id from ${messageRecipient} cursor
        where cursor.message_id = ${before} and cursor.recipient_id = ${userId} and cursor.state = 'delivered')`
    : undefined
  const rows = await db.select({
    id: message.id,
    threadId: message.threadId,
    subject: message.subject,
    deliveredAt: messageRecipient.deliveredAt,
    readAt: messageRecipient.readAt,
    doneAt: messageRecipient.doneAt,
    senderName: user.name,
    senderEmail: user.email,
    senderAlias: contact.alias,
    files: sql<number>`(select count(*) from ${attachment} where ${attachment.messageId} = ${message.id})`.mapWith(Number),
  })
    .from(messageRecipient)
    .innerJoin(message, eq(message.id, messageRecipient.messageId))
    .innerJoin(user, eq(user.id, message.senderId))
    .leftJoin(contact, and(eq(contact.ownerId, userId), eq(contact.contactId, message.senderId)))
    .where(and(receivedBy(userId), STATUS_FILTERS[status], after))
    .orderBy(desc(messageRecipient.deliveredAt), desc(messageRecipient.messageId))
    .limit(limit + 1)

  const counts = await inboxCounts(userId)
  return {
    entries: rows.slice(0, limit).map(row => ({
      id: row.id,
      threadId: row.threadId,
      subject: row.subject,
      deliveredAt: row.deliveredAt!,
      readAt: row.readAt,
      doneAt: row.doneAt,
      sender: { name: row.senderName, email: row.senderEmail, alias: row.senderAlias },
      files: row.files,
    })),
    hasMore: rows.length > limit,
    open: counts.open,
    unread: counts.unread,
  }
}

export interface MessageView {
  id: string
  threadId: string
  subject: string
  body: string
  createdAt: Date
  fromMe: boolean
  /** `alias` and `note` are the user's own, about their contacts. */
  sender: { name: string, email: string, alias: string | null, note: string | null, contactSince: Date | null, renamedFrom: Rename | null }
  recipients: { name: string, email: string, alias: string | null, note: string | null, renamedFrom: Rename | null, isMe: boolean, state: 'pending_contact' | 'delivered' }[]
  /** Set when the user received it. */
  received: { readAt: Date | null, doneAt: Date | null } | null
  files: AttachmentInfo[]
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
    .where(and(includeThread
      ? eq(message.threadId, target.threadId)
      : eq(message.id, id), visibleTo(userId)))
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

  // The user's own contact rows for everyone in these messages: since when, the name the user gave them, their note.
  const people = [
    ...new Set([
      ...rows.map(row => row.senderId),
      ...recipientRows.map(r => r.recipientId),
    ]),
  ]
    .filter((personId): personId is string => Boolean(personId) && personId !== userId)
  const contactRows = people.length
    ? await db.select({
        id: contact.contactId,
        since: contact.createdAt,
        alias: contact.alias,
        note: contact.note,
      }).from(contact).where(and(eq(contact.ownerId, userId), inArray(contact.contactId, people)))
    : []
  const contactOf = new Map(contactRows.map(row => [row.id, row]))
  const renames = await renamesOf(people)
  const files = await listAttachments(ids)

  const [threadCount] = includeThread
    ? [
        { count: rows.length },
      ]
    : await db.select({
        count: sql<number>`count(*)`.mapWith(Number),
      }).from(message).where(and(eq(message.threadId, target.threadId), visibleTo(userId)))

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
      sender: {
        name: row.senderName,
        email: row.senderEmail,
        alias: contactOf.get(row.senderId)?.alias ?? null,
        note: contactOf.get(row.senderId)?.note ?? null,
        contactSince: contactOf.get(row.senderId)?.since ?? null,
        renamedFrom: renames.get(row.senderId) ?? null,
      },
      // A recipient who has not accepted yet is not a contact: their account name stays theirs.
      recipients: own.map(r => ({
        name: r.state === 'delivered'
          ? r.name ?? ''
          : '',
        email: r.email,
        alias: r.recipientId
          ? contactOf.get(r.recipientId)?.alias ?? null
          : null,
        note: r.recipientId
          ? contactOf.get(r.recipientId)?.note ?? null
          : null,
        // A recipient who has not accepted yet shows no name, so no former one either.
        renamedFrom: r.recipientId && r.state === 'delivered'
          ? renames.get(r.recipientId) ?? null
          : null,
        isMe: r.recipientId === userId,
        state: r.state,
      })),
      received: mine
        ? { readAt: mine.readAt, doneAt: mine.doneAt }
        : null,
      files: files.filter(file => file.messageId === row.id),
    }
  })

  return {
    target: messages.find(m => m.id === id)!,
    messages,
    threadSize: threadCount?.count ?? 1,
  }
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
    throw new UserError(`${id} is a message you sent: only received messages can be marked done.`, 'message_sent_by_you')
  if (row.doneAt)
    return { alreadyDone: true }
  await db.update(messageRecipient)
    .set({ doneAt: sql`now()`, readAt: sql`coalesce(${messageRecipient.readAt}, now())` })
    .where(and(eq(messageRecipient.messageId, id), eq(messageRecipient.recipientId, userId)))
  return { alreadyDone: false }
}

/** Marks read every message of the thread the user received: the web shows the whole thread at once. */
export async function markThreadRead(userId: string, id: string): Promise<void> {
  const target = await findVisibleMessage(userId, id)
  if (!target)
    throw notFound(id)
  const thread = db.select({ id: message.id }).from(message).where(and(eq(message.threadId, target.threadId), gt(message.expiresAt, sql`now()`)))
  await db.update(messageRecipient)
    .set({ readAt: sql`now()` })
    .where(and(
      inArray(messageRecipient.messageId, thread),
      eq(messageRecipient.recipientId, userId),
      eq(messageRecipient.state, 'delivered'),
      isNull(messageRecipient.readAt),
    ))
}

/** Puts a message marked done back in the open inbox. Web only: a misclick on "done" must be recoverable. */
export async function reopen(userId: string, id: string): Promise<void> {
  const found = await findVisibleMessage(userId, id)
  if (!found)
    throw notFound(id)
  const reopened = await db.update(messageRecipient)
    .set({ doneAt: null })
    .where(and(eq(messageRecipient.messageId, id), eq(messageRecipient.recipientId, userId), eq(messageRecipient.state, 'delivered')))
    .returning({ id: messageRecipient.messageId })
  if (!reopened.length)
    throw new UserError(`${id} is a message you sent: only received messages can be reopened.`, 'message_sent_by_you')
}

/** Whether the user can see the message carrying this file. */
export async function canSeeAttachment(userId: string, attachmentId: string): Promise<boolean> {
  const [row] = await db.select({ id: attachment.id })
    .from(attachment)
    .innerJoin(message, eq(message.id, attachment.messageId))
    .where(and(eq(attachment.id, attachmentId), visibleTo(userId)))
  return Boolean(row)
}
