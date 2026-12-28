import type { Agent } from './helpers.ts'
import { and, eq, sql } from 'drizzle-orm'
import { beforeAll, describe, expect, it } from 'vitest'
import { db } from '../src/db/index.ts'
import { contact, messageRecipient } from '../src/db/schemas/index.ts'
import { listInbox } from '../src/messages/service.ts'
import { BASE, connectAgent, makeContacts, request, signIn } from './helpers.ts'

let ann: Agent
let ben: Agent
let cid: Agent

function api(cookie: string | null, method: string, path: string, origin = BASE) {
  return request(`/api/inbox${path}`, {
    method,
    headers: {
      origin,
      ...(cookie
        ? { cookie }
        : {}),
    },
    redirect: 'manual',
  })
}

async function ok(res: Response | Promise<Response>): Promise<any> {
  const awaited = await res
  expect(awaited.status, await awaited.clone().text()).toBe(200)
  return awaited.json()
}

async function send(from: Agent, args: Record<string, unknown>): Promise<string> {
  const result = await from.call('send_message', args)
  expect(result.isError, result.text).toBe(false)
  return result.text.match(/msg_[0-9a-z]{16}/)![0]
}

beforeAll(async () => {
  ann = await connectAgent('ann@inbox.test', 'Ann Lee')
  ben = await connectAgent('ben@inbox.test', 'Ben')
  cid = await connectAgent('cid@inbox.test', 'Cid')
  await makeContacts(ann, ben)
  await makeContacts(ann, cid)
  await db.update(contact).set({ alias: 'Ann from work' }).where(and(eq(contact.ownerId, ben.userId), eq(contact.contactId, ann.userId)))
})

describe('web inbox api', () => {
  it('needs a session, and refuses mutations from another site', async () => {
    expect((await api(null, 'GET', '')).status).toBe(401)
    expect((await api(null, 'GET', '/overview')).status).toBe(401)
    const id = await send(ann, {
      to: [ben.email],
      subject: 'Cross-site',
      body: 'x',
    })
    expect((await api(ben.cookie, 'POST', `/messages/${id}/done`, 'https://evil.example')).status).toBe(403)
    expect((await api(ben.cookie, 'POST', `/messages/${id}/read`, 'https://evil.example')).status).toBe(403)
    await ok(api(ben.cookie, 'POST', `/messages/${id}/done`))
  })

  it('tells the home page whether an agent is connected and messages arrived', async () => {
    const cookie = await signIn('newcomer@inbox.test')
    expect(await ok(api(cookie, 'GET', '/overview'))).toEqual({
      open: 0,
      unread: 0,
      total: 0,
      hasAgent: false,
      requests: 0,
    })
    await send(ann, {
      to: ['newcomer@inbox.test'],
      subject: 'Waiting',
      body: 'x',
    })
    expect(await ok(api(cookie, 'GET', '/overview'))).toMatchObject({ total: 0, hasAgent: false, requests: 1 })
    expect(await ok(api(cid.cookie, 'GET', '/overview'))).toMatchObject({ hasAgent: true })
  })

  it('lists received messages newest first, with the name the user gave the sender', async () => {
    const first = await send(ann, {
      to: [ben.email],
      subject: 'First',
      body: 'x',
      files: [
        { path: 'a.txt', content: 'a' },
      ],
    })
    const second = await send(ann, {
      to: [ben.email],
      subject: 'Second',
      body: 'x',
    })
    const list = await ok(api(ben.cookie, 'GET', ''))
    expect(list.entries.slice(0, 2)).toEqual([
      {
        id: second,
        subject: 'Second',
        deliveredAt: expect.any(String),
        read: false,
        done: false,
        sender: { name: 'Ann Lee', email: ann.email, alias: 'Ann from work' },
        files: 0,
      },
      {
        id: first,
        subject: 'First',
        deliveredAt: expect.any(String),
        read: false,
        done: false,
        sender: { name: 'Ann Lee', email: ann.email, alias: 'Ann from work' },
        files: 1,
      },
    ])
    expect(list).toMatchObject({ hasMore: false, open: 2, unread: 2 })
    expect((await ok(api(ben.cookie, 'GET', '?status=done'))).entries.map((e: { subject: string }) => e.subject)).toEqual(['Cross-site'])
    expect((await api(ben.cookie, 'GET', '?status=all')).status).toBe(400)
    // Ann sent them: they are not in her inbox.
    expect((await ok(api(ann.cookie, 'GET', ''))).entries).toEqual([])
  })

  it('pages with the last id as cursor, even when delivery times are equal', async () => {
    const ids = []
    for (const subject of ['P1', 'P2', 'P3', 'P4', 'P5']) {
      ids.push(await send(ann, {
        to: [cid.email],
        subject,
        body: 'x',
      }))
    }
    await db.update(messageRecipient).set({ deliveredAt: sql`'2026-11-23 10:00:00.123456+00'` }).where(eq(messageRecipient.recipientId, cid.userId))

    const seen: string[] = []
    let before: string | undefined
    for (let page = 0; page < 5; page++) {
      const inbox = await listInbox(cid.userId, 'open', 2, before)
      seen.push(...inbox.entries.map(entry => entry.id))
      if (!inbox.hasMore)
        break
      before = inbox.entries.at(-1)!.id
    }
    expect(seen).toEqual([...ids].sort().reverse())
    expect((await listInbox(cid.userId, 'open', 2, 'msg_unknown')).entries).toEqual([])
  })

  it('shows the thread without marking it read, then marks the whole thread read on request', async () => {
    const question = await send(ann, {
      to: [ben.email],
      subject: 'Question',
      body: '**Hi** Ben',
    })
    const reply = await send(ben, { reply_to: question, body: 'Answer' })
    const followUp = await send(ann, {
      reply_to: reply,
      body: 'Thanks',
      files: [
        { path: 'AGENTS.md', content: 'x' },
      ],
    })

    const view = await ok(api(ben.cookie, 'GET', `/messages/${followUp}`))
    expect(view.id).toBe(followUp)
    expect(view.messages.map((m: { id: string, fromMe: boolean }) => [m.id, m.fromMe])).toEqual([
      [question, false],
      [reply, true],
      [followUp, false],
    ])
    expect(view.messages[0]).toMatchObject({
      subject: 'Question',
      body: '**Hi** Ben',
      sender: { name: 'Ann Lee', email: ann.email, alias: 'Ann from work' },
      received: { readAt: null, doneAt: null },
    })
    expect(view.messages[1].received).toBeNull()
    expect(view.messages[2].files).toEqual([
      {
        id: expect.stringMatching(/^att_/),
        path: 'AGENTS.md',
        size: 1,
        sensitive: true,
        expired: false,
        viewable: false,
      },
    ])
    expect((await ok(api(ben.cookie, 'GET', '?status=unread'))).entries.map((e: { id: string }) => e.id)).toContain(question)

    await ok(api(ben.cookie, 'POST', `/messages/${followUp}/read`))
    const unread = (await ok(api(ben.cookie, 'GET', '?status=unread'))).entries.map((e: { id: string }) => e.id)
    expect(unread).not.toContain(question)
    expect(unread).not.toContain(followUp)
    expect((await ben.call('list_inbox', { status: 'unread' })).text).not.toContain('Question')
  })

  it('marks done and reopens, only for received messages', async () => {
    const id = await send(ann, {
      to: [ben.email],
      subject: 'To handle',
      body: 'x',
    })
    await ok(api(ben.cookie, 'POST', `/messages/${id}/done`))
    expect((await ok(api(ben.cookie, 'GET', '?status=done'))).entries.map((e: { id: string }) => e.id)).toContain(id)
    await ok(api(ben.cookie, 'POST', `/messages/${id}/reopen`))
    const open = (await ok(api(ben.cookie, 'GET', ''))).entries.find((e: { id: string }) => e.id === id)
    expect(open).toMatchObject({ done: false, read: true })

    const sent = await api(ann.cookie, 'POST', `/messages/${id}/reopen`)
    expect(sent.status).toBe(409)
    expect(await sent.json()).toMatchObject({ code: 'message_sent_by_you' })
  })

  it('hides messages from anyone who did not send or receive them', async () => {
    const id = await send(ann, {
      to: [ben.email],
      subject: 'Private',
      body: 'x',
    })
    for (const path of [`/messages/${id}`, `/messages/${id}/read`, `/messages/${id}/done`]) {
      const res = await api(cid.cookie, path === `/messages/${id}`
        ? 'GET'
        : 'POST', path)
      expect(res.status).toBe(409)
      expect(await res.json()).toMatchObject({ code: 'message_not_found' })
    }
  })

  it('redirects a file to a fresh download URL, for participants only', async () => {
    const id = await send(ann, {
      to: [ben.email],
      subject: 'With a file',
      body: 'x',
      files: [
        { path: 'notes.txt', content: 'hello' },
      ],
    })
    const [file] = (await ok(api(ben.cookie, 'GET', `/messages/${id}`))).messages[0].files

    const redirect = await api(ben.cookie, 'GET', `/files/${file.id}`)
    expect(redirect.status).toBe(302)
    const location = redirect.headers.get('location')!
    expect(location).toMatch(new RegExp(`^${BASE}/files/d/`))
    const download = await request(location)
    expect(await download.text()).toBe('hello')
    expect(download.headers.get('content-disposition')).toContain('attachment')

    expect((await api(ann.cookie, 'GET', `/files/${file.id}`)).status).toBe(302)
    expect((await api(cid.cookie, 'GET', `/files/${file.id}`)).status).toBe(404)
    expect((await api(null, 'GET', `/files/${file.id}`)).status).toBe(401)
  })
})
