import type { Readable } from 'node:stream'
import type { Tx } from '../contacts/service.ts'
import { Buffer } from 'node:buffer'
import { createHash, randomBytes } from 'node:crypto'
import { Readable as NodeReadable } from 'node:stream'
import { and, asc, eq, gt, inArray, isNotNull, isNull, lte, ne, sql } from 'drizzle-orm'
import { db } from '../db/index.ts'
import { attachment } from '../db/schemas/index.ts'
import { UserError } from '../lib/errors.ts'
import { newId } from '../lib/ids.ts'
import { logger } from '../lib/logger.ts'
import { isSensitive, isViewableImage, mimeFor, normalizePath } from './paths.ts'
import { storage } from './storage.ts'

const MB = 1024 * 1024

export const FILE_LIMITS = {
  fileBytes: 50 * MB,
  messageBytes: 200 * MB,
  filesPerMessage: 50,
  // Inline content is written token by token by the model: past this, an upload is the only sane way.
  inlineChars: 200_000,
  // Uploads not attached to a message yet, per user.
  pendingBytes: 1024 * MB,
  pendingFiles: 200,
  // Everything an account keeps stored at once (uploads waiting and files sent in the last 30 days): it can send
  // to itself without any contact, so this is what bounds the bucket.
  accountBytes: 2048 * MB,
  readBytes: 30_000,
  maxReadBytes: 100_000,
  imageBytes: 1 * MB,
} as const

const UPLOAD_TTL = sql`now() + interval '24 hours'`
const FILE_TTL = sql`now() + interval '30 days'`

// One key per write attempt: a failed or concurrent upload never overwrites content already verified.
function newStorageKey(id: string): string {
  return `files/${id}/${randomBytes(8).toString('hex')}`
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024)
    return `${bytes} B`
  if (bytes < MB)
    return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / MB).toFixed(1)} MB`
}

/** Normalizes paths and fails on duplicates, collecting every problem. */
function checkPaths(paths: string[], problems: string[]): string[] {
  const seen = new Set<string>()
  return paths.map((raw) => {
    try {
      const path = normalizePath(raw)
      if (seen.has(path))
        problems.push(`two files have the path ${path}.`)
      seen.add(path)
      return path
    }
    catch (err) {
      if (!(err instanceof UserError))
        throw err
      problems.push(err.message)
      return raw
    }
  })
}

export interface DeclaredFile {
  path: string
  size: number
  sha256: string
  mime?: string
}

export interface PreparedUpload {
  id: string
  path: string
  size: number
}

/** Bytes the user keeps in storage: uploads not sent yet and files sent, until they expire. */
async function storedBytes(userId: string): Promise<number> {
  const [row] = await db.select({
    bytes: sql<number>`coalesce(sum(${attachment.size}), 0)`.mapWith(Number),
  })
    .from(attachment)
    .where(and(eq(attachment.uploaderId, userId), ne(attachment.state, 'expired'), gt(attachment.expiresAt, sql`now()`)))
  return row?.bytes ?? 0
}

/** The problem with storing `added` more bytes for the user, or null when it fits their storage. */
export async function storageProblem(userId: string, added: number): Promise<string | null> {
  const stored = await storedBytes(userId)
  if (stored + added <= FILE_LIMITS.accountBytes)
    return null
  return `this account already stores ${formatBytes(stored)} of files, and ${formatBytes(added)} more would pass its ${formatBytes(FILE_LIMITS.accountBytes)} limit. Files are kept 30 days: space frees up as they expire.`
}

export async function prepareUploads(userId: string, files: DeclaredFile[]): Promise<PreparedUpload[]> {
  const problems: string[] = []
  if (!files.length)
    throw new UserError('declare at least one file.')
  if (files.length > FILE_LIMITS.filesPerMessage)
    throw new UserError(`${files.length} files, a message carries ${FILE_LIMITS.filesPerMessage} at most.`)
  const paths = checkPaths(files.map(file => file.path), problems)
  let total = 0
  files.forEach((file, index) => {
    if (!Number.isSafeInteger(file.size) || file.size < 0)
      problems.push(`${paths[index]}: the size must be a whole number of bytes.`)
    else if (file.size > FILE_LIMITS.fileBytes)
      problems.push(`${paths[index]} is ${formatBytes(file.size)}, the limit is ${formatBytes(FILE_LIMITS.fileBytes)} per file.`)
    if (!/^[0-9a-f]{64}$/i.test(file.sha256))
      problems.push(`${paths[index]}: sha256 must be 64 hexadecimal characters (the output of sha256sum or shasum -a 256).`)
    total += file.size
  })
  if (total > FILE_LIMITS.messageBytes)
    problems.push(`the files add up to ${formatBytes(total)}, the limit is ${formatBytes(FILE_LIMITS.messageBytes)} per message.`)
  if (problems.length)
    throw new UserError(`no upload was prepared.\n${problems.map(p => `- ${p}`).join('\n')}`)

  const [pending] = await db.select({
    count: sql<number>`count(*)`.mapWith(Number),
    bytes: sql<number>`coalesce(sum(${attachment.size}), 0)`.mapWith(Number),
  }).from(attachment).where(and(eq(attachment.uploaderId, userId), isNull(attachment.messageId), gt(attachment.expiresAt, sql`now()`)))
  if ((pending?.count ?? 0) + files.length > FILE_LIMITS.pendingFiles || (pending?.bytes ?? 0) + total > FILE_LIMITS.pendingBytes)
    throw new UserError(`too many uploads waiting to be sent (${pending?.count} files, ${formatBytes(pending?.bytes ?? 0)}). Send them, or wait for unsent uploads to be dropped after 24 hours.`)
  const full = await storageProblem(userId, total)
  if (full)
    throw new UserError(`no upload was prepared: ${full}`)

  const rows = files.map((file, index) => ({
    id: newId('att'),
    uploaderId: userId,
    path: paths[index]!,
    size: file.size,
    sha256: file.sha256.toLowerCase(),
    mime: mimeFor(paths[index]!, file.mime),
    sensitive: isSensitive(paths[index]!),
    expiresAt: UPLOAD_TTL,
  }))
  await db.insert(attachment).values(rows)
  return rows.map(row => ({ id: row.id, path: row.path, size: row.size }))
}

/**
 * Streams an upload into storage, hashing it on the way. The content is kept only if it matches the declared size
 * and sha256, so a ready attachment always holds what its uploader announced.
 */
export async function receiveUpload(id: string, body: ReadableStream<Uint8Array> | null): Promise<PreparedUpload> {
  const [row] = await db.select().from(attachment).where(and(eq(attachment.id, id), isNull(attachment.messageId), gt(attachment.expiresAt, sql`now()`)))
  if (!row)
    throw new UserError('this upload does not exist or has expired: call prepare_upload again.')
  if (row.state === 'ready')
    throw new UserError(`${row.path} was already uploaded.`)
  if (!body)
    throw new UserError('the request has no body: send the file content with PUT.')

  const hash = createHash('sha256')
  let size = 0
  const source = NodeReadable.fromWeb(body as import('node:stream/web').ReadableStream<Uint8Array>)
  const counted = NodeReadable.from((async function* () {
    for await (const chunk of source) {
      size += (chunk as Buffer).length
      if (size > row.size)
        throw new UserError(`${row.path} is larger than the ${row.size} bytes declared.`)
      hash.update(chunk as Buffer)
      yield chunk
    }
  })())

  const key = newStorageKey(row.id)
  try {
    await storage.put(key, counted)
  }
  catch (err) {
    await storage.delete(key).catch(() => {})
    throw err
  }
  const sha256 = hash.digest('hex')
  if (size !== row.size || sha256 !== row.sha256) {
    await storage.delete(key).catch(() => {})
    throw new UserError(`${row.path} does not match what prepare_upload declared: received ${size} bytes with sha256 ${sha256}, expected ${row.size} bytes with sha256 ${row.sha256}. Nothing was kept; upload it again.`)
  }
  const updated = await db.update(attachment)
    .set({ state: 'ready', storageKey: key })
    .where(and(eq(attachment.id, row.id), eq(attachment.state, 'pending')))
    .returning({ id: attachment.id })
  // Another request finished the same upload first: its copy wins.
  if (!updated.length)
    await storage.delete(key).catch(() => {})
  return { id: row.id, path: row.path, size: row.size }
}

export interface UploadToAttach {
  id: string
  path: string
  size: number
}

/** The sender's uploads named by `ids`, each checked to be uploaded, verified and not attached yet. */
export async function findUploads(uploaderId: string, ids: string[], problems: string[]): Promise<UploadToAttach[]> {
  if (!ids.length)
    return []
  const rows = await db.select({
    id: attachment.id,
    path: attachment.path,
    size: attachment.size,
    state: attachment.state,
    messageId: attachment.messageId,
  })
    .from(attachment)
    .where(and(inArray(attachment.id, ids), eq(attachment.uploaderId, uploaderId), gt(attachment.expiresAt, sql`now()`)))
  for (const id of new Set(ids)) {
    const row = rows.find(r => r.id === id)
    if (!row)
      problems.push(`no upload ${id}: it may have expired (unsent uploads are dropped after 24 hours). Call prepare_upload again.`)
    else if (row.messageId)
      problems.push(`${id} (${row.path}) is already attached to a message.`)
    else if (row.state !== 'ready')
      problems.push(`${id} (${row.path}) has not been uploaded yet: PUT its content to the URL prepare_upload gave, then call send_message again.`)
  }
  return rows.filter(row => row.state === 'ready' && !row.messageId)
}

/** Content received with the message itself (inline text, files fetched from ChatGPT), stored before the transaction. */
export interface StagedFile {
  id: string
  path: string
  size: number
  sha256: string
  mime: string
  sensitive: boolean
  storageKey: string
}

export async function stageFile(path: string, bytes: Buffer, mime?: string): Promise<StagedFile> {
  const id = newId('att')
  const storageKey = newStorageKey(id)
  await storage.put(storageKey, NodeReadable.from([bytes]))
  return {
    id,
    path,
    size: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    mime: mimeFor(path, mime),
    sensitive: isSensitive(path),
    storageKey,
  }
}

/** Drops staged content when the message it was for was not sent. */
export async function discardStaged(files: StagedFile[]): Promise<void> {
  await Promise.all(files.map(file => storage.delete(file.storageKey).catch(err => logger.warn({ err, key: file.storageKey }, 'could not delete staged file'))))
}

/** Inside the send transaction: stores the staged rows and attaches the uploads to the new message. */
export async function attachFiles(tx: Tx, uploaderId: string, messageId: string, staged: StagedFile[], uploads: UploadToAttach[]): Promise<void> {
  if (staged.length) {
    await tx.insert(attachment).values(staged.map(file => ({
      ...file,
      uploaderId,
      messageId,
      state: 'ready' as const,
      expiresAt: FILE_TTL,
    })))
  }
  if (uploads.length) {
    const attached = await tx.update(attachment)
      .set({ messageId, expiresAt: FILE_TTL })
      .where(and(inArray(attachment.id, uploads.map(u => u.id)), eq(attachment.uploaderId, uploaderId), isNull(attachment.messageId), eq(attachment.state, 'ready')))
      .returning({ id: attachment.id })
    if (attached.length !== uploads.length)
      throw new UserError('an upload was attached to another message at the same time. Nothing was sent.')
  }
}

export interface AttachmentInfo {
  id: string
  messageId: string
  path: string
  size: number
  mime: string
  sensitive: boolean
  expired: boolean
}

export async function listAttachments(messageIds: string[]): Promise<AttachmentInfo[]> {
  if (!messageIds.length)
    return []
  const rows = await db.select({
    id: attachment.id,
    messageId: attachment.messageId,
    path: attachment.path,
    size: attachment.size,
    mime: attachment.mime,
    sensitive: attachment.sensitive,
    // Past its date counts as expired even before the purge deletes the content: the cron may run late.
    expired: sql<boolean>`${attachment.state} <> 'ready' or ${attachment.expiresAt} <= now()`,
  })
    .from(attachment)
    .where(inArray(attachment.messageId, messageIds))
    .orderBy(asc(attachment.path))
  return rows.map(({ messageId, ...row }) => ({ ...row, messageId: messageId! }))
}

async function readAll(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = []
  for await (const chunk of stream)
    chunks.push(chunk as Buffer)
  return Buffer.concat(chunks)
}

/** Length of the longest prefix of `bytes` that does not end inside a UTF-8 sequence. */
function completeUtf8Length(bytes: Buffer): number {
  let lead = bytes.length - 1
  while (lead >= 0 && bytes.length - lead <= 4 && (bytes[lead]! & 0xC0) === 0x80)
    lead--
  if (lead < 0)
    return bytes.length
  const byte = bytes[lead]!
  const expected = byte < 0x80
    ? 1
    : byte >= 0xF0
      ? 4
      : byte >= 0xE0
        ? 3
        : byte >= 0xC0
          ? 2
          : 1
  return lead + expected > bytes.length
    ? lead
    : bytes.length
}

export type FileChunk
  = | { kind: 'text', file: AttachmentInfo, text: string, start: number, end: number }
    | { kind: 'image', file: AttachmentInfo, data: string }
    | { kind: 'binary', file: AttachmentInfo, reason: string }

/** Reads a file of a message the caller already checked is visible: text by byte range, small images whole. */
export async function readFile(messageId: string, rawPath: string, offset: number, maxBytes: number): Promise<FileChunk> {
  const path = normalizePath(rawPath)
  const files = await listAttachments([messageId])
  const file = files.find(f => f.path === path)
  if (!file) {
    throw new UserError(files.length
      ? `no file "${path}" in ${messageId}. Its files: ${files.map(f => f.path).join(', ')}.`
      : `${messageId} has no files.`)
  }
  if (file.expired)
    throw new UserError(`${path} has expired: files are kept 30 days.`)
  const [row] = await db.select({ storageKey: attachment.storageKey }).from(attachment).where(eq(attachment.id, file.id))
  const key = row?.storageKey
  if (!key)
    throw new UserError(`${path} has expired: files are kept 30 days.`)

  if (isViewableImage(file.mime)) {
    if (file.size > FILE_LIMITS.imageBytes)
      return { kind: 'binary', file, reason: `the image is ${formatBytes(file.size)}, too large to show here (${formatBytes(FILE_LIMITS.imageBytes)} at most)` }
    return {
      kind: 'image',
      file,
      data: (await readAll(await storage.get(key))).toString('base64'),
    }
  }

  if (offset > file.size)
    throw new UserError(`offset ${offset} is past the end of ${path} (${file.size} bytes).`)
  if (file.size === 0 || offset === file.size) {
    return {
      kind: 'text',
      file,
      text: '',
      start: offset,
      end: offset,
    }
  }

  const last = Math.min(offset + maxBytes, file.size) - 1
  let bytes = await readAll(await storage.get(key, { start: offset, end: last }))
  let start = offset
  // An offset inside a character (not one this tool returned) starts at the next whole one.
  while (start > 0 && bytes.length && (bytes[0]! & 0xC0) === 0x80) {
    bytes = bytes.subarray(1)
    start++
  }
  if (bytes.includes(0))
    return { kind: 'binary', file, reason: 'it is not a text file' }
  const reachedEnd = last === file.size - 1
  const usable = reachedEnd
    ? bytes
    : bytes.subarray(0, completeUtf8Length(bytes))
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(usable)
  }
  catch {
    return { kind: 'binary', file, reason: 'it is not UTF-8 text' }
  }
  return {
    kind: 'text',
    file,
    text,
    start,
    end: start + usable.length,
  }
}

export async function openDownload(id: string): Promise<{ stream: Readable, file: { path: string, size: number, mime: string } } | null> {
  const [row] = await db.select({
    path: attachment.path,
    size: attachment.size,
    mime: attachment.mime,
    storageKey: attachment.storageKey,
  })
    .from(attachment)
    .where(and(eq(attachment.id, id), eq(attachment.state, 'ready'), isNotNull(attachment.messageId), gt(attachment.expiresAt, sql`now()`)))
  if (!row?.storageKey)
    return null
  return {
    stream: await storage.get(row.storageKey),
    file: { path: row.path, size: row.size, mime: row.mime },
  }
}

const PURGE_BATCH = 500

/** Deletes unsent uploads after 24 hours, and the content of sent files after 30 days (their metadata stays). */
export async function purgeFiles(): Promise<{ uploads: number, files: number }> {
  let uploads = 0
  let files = 0
  for (;;) {
    const stale = await db.select({ id: attachment.id, storageKey: attachment.storageKey })
      .from(attachment)
      .where(and(isNull(attachment.messageId), lte(attachment.expiresAt, sql`now()`)))
      .limit(PURGE_BATCH)
    if (!stale.length)
      break
    // Content first: if a delete fails, the row stays and the next run retries.
    await Promise.all(stale.filter(r => r.storageKey).map(r => storage.delete(r.storageKey!)))
    await db.delete(attachment).where(inArray(attachment.id, stale.map(r => r.id)))
    uploads += stale.length
  }
  for (;;) {
    const old = await db.select({ id: attachment.id, storageKey: attachment.storageKey })
      .from(attachment)
      .where(and(isNotNull(attachment.messageId), ne(attachment.state, 'expired'), lte(attachment.expiresAt, sql`now()`)))
      .limit(PURGE_BATCH)
    if (!old.length)
      break
    await Promise.all(old.filter(r => r.storageKey).map(r => storage.delete(r.storageKey!)))
    await db.update(attachment).set({ state: 'expired', storageKey: null }).where(inArray(attachment.id, old.map(r => r.id)))
    files += old.length
  }
  return { uploads, files }
}
