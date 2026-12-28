import type { Agent } from './helpers.ts'
import { createHash, randomUUID } from 'node:crypto'
import { eq, sql } from 'drizzle-orm'
import { beforeAll, describe, expect, it } from 'vitest'
import { db } from '../src/db/index.ts'
import { attachment, message, thread } from '../src/db/schemas/index.ts'
import { FILE_LIMITS } from '../src/files/service.ts'
import { LIMITS } from '../src/messages/service.ts'
import { connectAgent } from './helpers.ts'

let lea: Agent

beforeAll(async () => {
  lea = await connectAgent('lea@limits.test', 'Lea')
})

describe('account limits', () => {
  it('bounds the files an account keeps stored, uploads and inline files alike', async () => {
    // A file sent earlier that fills the account but for 1 KB.
    const sent = await lea.call('send_message', {
      to: [lea.email],
      subject: 'Big',
      body: 'x',
    })
    const messageId = sent.text.match(/msg_[0-9a-z]{16}/)![0]
    const [big] = await db.insert(attachment).values({
      id: `att_${randomUUID().replaceAll('-', '').slice(0, 16)}`,
      uploaderId: lea.userId,
      messageId,
      path: 'big.bin',
      size: FILE_LIMITS.accountBytes - 1024,
      sha256: '0'.repeat(64),
      mime: 'application/octet-stream',
      storageKey: 'files/none',
      state: 'ready',
      expiresAt: sql`now() + interval '1 day'`,
    }).returning({ id: attachment.id })

    const content = 'x'.repeat(2048)
    const declared = {
      path: 'a.txt',
      size: content.length,
      sha256: createHash('sha256').update(content).digest('hex'),
    }
    const upload = await lea.call('prepare_upload', {
      files: [declared],
    })
    expect(upload.isError).toBe(true)
    expect(upload.text).toContain('this account already stores 2048.0 MB of files, and 2.0 KB more would pass its 2048.0 MB limit')
    const inline = await lea.call('send_message', {
      to: [lea.email],
      subject: 'Note',
      body: 'x',
      files: [
        { path: 'a.txt', content },
      ],
    })
    expect(inline.isError).toBe(true)
    expect(inline.text).toContain('nothing was sent')
    expect(inline.text).toContain('would pass its 2048.0 MB limit')
    // A message without files still goes.
    expect((await lea.call('send_message', {
      to: [lea.email],
      subject: 'Note',
      body: 'x',
    })).isError).toBe(false)

    // Space frees up as files expire.
    await db.update(attachment).set({ expiresAt: sql`now() - interval '1 second'` }).where(eq(attachment.id, big!.id))
    expect((await lea.call('prepare_upload', {
      files: [declared],
    })).isError).toBe(false)
  })

  it('stops an account at 500 messages per 24 hours', async () => {
    const threadId = `thr_${randomUUID().replaceAll('-', '').slice(0, 16)}`
    await db.insert(thread).values({ id: threadId })
    await db.execute(sql`
      insert into ${message} (id, thread_id, sender_id, subject, body, expires_at)
      select 'msg_bulk' || n, ${threadId}, ${lea.userId}, 'Bulk', 'x', now() + interval '90 days'
      from generate_series(1, ${LIMITS.messagesPerDay}) n`)

    const refused = await lea.call('send_message', {
      to: [lea.email],
      subject: 'One more',
      body: 'x',
    })
    expect(refused.isError).toBe(true)
    expect(refused.text).toContain(`this account sent ${LIMITS.messagesPerDay} messages in the last 24 hours`)

    await db.update(message).set({ createdAt: sql`now() - interval '25 hours'` }).where(eq(message.threadId, threadId))
    expect((await lea.call('send_message', {
      to: [lea.email],
      subject: 'One more',
      body: 'x',
    })).isError).toBe(false)
  })
})
