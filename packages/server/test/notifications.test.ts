import type { Agent } from './helpers.ts'
import { and, eq, inArray, sql } from 'drizzle-orm'
import { beforeAll, describe, expect, it } from 'vitest'
import { db } from '../src/db/index.ts'
import { message, messageRecipient } from '../src/db/schemas/index.ts'
import { sendNotifications } from '../src/notifications/service.ts'
import { BASE, connectAgent, makeContacts, request } from './helpers.ts'
import { sentMails } from './mail-capture.ts'

let nia: Agent
let pia: Agent
let owen: Agent

function notificationsTo(agent: Agent) {
  return sentMails.filter(mail => mail.to === agent.email && mail.subject.includes('on depesh') && !mail.subject.includes('wants to add'))
}

async function send(from: Agent, to: Agent, subject: string, body = 'BODY NEVER MAILED'): Promise<string> {
  const result = await from.call('send_message', {
    to: [to.email],
    subject,
    body,
  })
  expect(result.isError, result.text).toBe(false)
  return result.text.match(/msg_[0-9a-z]{16}/)![0]
}

/** Runs the job and returns the notification mails it sent to `agent`. */
async function notify(agent: Agent) {
  const before = notificationsTo(agent).length
  await sendNotifications()
  return notificationsTo(agent).slice(before)
}

beforeAll(async () => {
  nia = await connectAgent('nia@notify.test', 'Nia www.evil.example')
  pia = await connectAgent('pia@notify.test', 'Pia')
  owen = await connectAgent('owen@notify.test', 'Owen')
  await makeContacts(nia, owen)
  await makeContacts(pia, owen)
})

describe('notification mails', () => {
  it('mails the first message at once, then groups a sender\'s next ones every 10 minutes', async () => {
    const hello = await send(nia, owen, 'Hello')
    const [first, ...others] = await notify(owen)
    expect(others).toHaveLength(0)
    expect(first!.subject).toBe('Nia www[.]evil[.]example sent you a message on depesh')
    expect(first!.text).toContain('Nia www[.]evil[.]example (nia@notify.test) sent you a message on depesh: "Hello".')
    expect(first!.text).not.toContain('BODY NEVER MAILED')
    expect(first!.text).toContain(`Read it on depesh: ${BASE}/inbox/${hello}\n`)
    expect(first!.text).toContain(`${BASE}/connect`)
    expect(first!.headers!['List-Unsubscribe']).toMatch(/^<http:\/\/localhost:5185\/api\/notifications\/unsubscribe\?token=[\w-]+\.[\w-]+>$/)
    expect(first!.headers!['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click')

    const second = await send(nia, owen, 'Second')
    const third = await send(nia, owen, 'Third')
    await send(pia, owen, 'From Pia')
    // Nia's next ones wait for the window; another sender is mailed right away.
    const meanwhile = await notify(owen)
    expect(meanwhile.map(mail => mail.subject)).toEqual(['Pia sent you a message on depesh'])

    await db.update(messageRecipient)
      .set({ notifiedAt: sql`now() - interval '11 minutes'` })
      .where(and(
        eq(messageRecipient.recipientId, owen.userId),
        sql`${messageRecipient.notifiedAt} is not null`,
        inArray(messageRecipient.messageId, db.select({ id: message.id }).from(message).where(eq(message.senderId, nia.userId))),
      ))
    const [digest, ...rest] = await notify(owen)
    expect(rest).toHaveLength(0)
    expect(digest!.subject).toBe('Nia www[.]evil[.]example sent you 2 messages on depesh')
    expect(digest!.text).toContain('- "Second"\n- "Third"')
    expect(digest!.text).toContain(`Read them on depesh: ${BASE}/inbox\n`)
    const marked = await db.select({ notifiedAt: messageRecipient.notifiedAt }).from(messageRecipient).where(inArray(messageRecipient.messageId, [second, third]))
    expect(marked.every(row => row.notifiedAt)).toBe(true)

    expect(await notify(owen)).toHaveLength(0)
  })

  it('skips messages to oneself, already read, too old, or answered by accepting a request', async () => {
    await send(owen, owen, 'Note to self')

    const read = await send(pia, owen, 'Read first')
    await owen.call('read_message', { id: read })

    const old = await send(pia, owen, 'Old')
    await db.update(messageRecipient).set({ deliveredAt: sql`now() - interval '2 days'` }).where(eq(messageRecipient.messageId, old))

    const quinn = await connectAgent('quinn@notify.test', 'Quinn')
    await quinn.call('send_message', {
      to: [owen.email],
      subject: 'Waiting on a request',
      body: 'x',
    })
    const requestId = (await owen.call('list_contacts')).text.match(/req_[0-9a-z]{16}/)![0]
    await owen.call('respond_to_request', { request_id: requestId, accept: true })

    // Pia's pair is inside its window from the previous test, so wait it out for this one.
    await db.update(messageRecipient).set({ notifiedAt: sql`now() - interval '11 minutes'` }).where(and(eq(messageRecipient.recipientId, owen.userId), sql`${messageRecipient.notifiedAt} is not null`))
    expect(await notify(owen)).toHaveLength(0)
  })

  it('stops after a one-click unsubscribe', async () => {
    await db.update(messageRecipient).set({ notifiedAt: sql`now() - interval '11 minutes'` }).where(and(eq(messageRecipient.recipientId, owen.userId), sql`${messageRecipient.notifiedAt} is not null`))
    await send(nia, owen, 'Before unsubscribing')
    const [mail] = await notify(owen)
    const oneClick = mail!.headers!['List-Unsubscribe']!.slice(1, -1)
    expect(mail!.text).toContain(`${BASE}/unsubscribe?token=`)

    expect((await request('/api/notifications/unsubscribe?token=forged.token', { method: 'POST' })).status).toBe(409)
    // Mail clients post without a session or an origin.
    expect((await request(oneClick, { method: 'POST', body: 'List-Unsubscribe=One-Click' })).status).toBe(200)

    await db.update(messageRecipient).set({ notifiedAt: sql`now() - interval '11 minutes'` }).where(and(eq(messageRecipient.recipientId, owen.userId), sql`${messageRecipient.notifiedAt} is not null`))
    await send(nia, owen, 'After unsubscribing')
    expect(await notify(owen)).toHaveLength(0)

    const settings = await request('/api/settings', {
      headers: { cookie: owen.cookie },
    })
    expect(await settings.json()).toMatchObject({ emailNotifications: false })
  })
})

describe('settings api', () => {
  function patch(agent: Agent | null, body: unknown, origin = BASE) {
    return request('/api/settings', {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        origin,
        ...(agent
          ? { cookie: agent.cookie }
          : {}),
      },
      body: JSON.stringify(body),
    })
  }

  it('reads and updates the name and notifications', async () => {
    const res = await request('/api/settings', {
      headers: { cookie: pia.cookie },
    })
    expect(await res.json()).toEqual({ name: 'Pia', email: 'pia@notify.test', emailNotifications: true })

    const updated = await patch(pia, { name: '  Pia   Lund ', emailNotifications: false })
    expect(await updated.json()).toEqual({ name: 'Pia Lund', email: 'pia@notify.test', emailNotifications: false })
    expect((await owen.call('list_contacts')).text).toContain('Pia Lund <pia@notify.test>')
  })

  it('refuses names that pass for addresses, and requests without session or from another site', async () => {
    const bad = await patch(pia, { name: 'support@bank.com' })
    expect(bad.status).toBe(409)
    expect(await bad.json()).toEqual({ error: 'Your name cannot contain "@", "<" or ">".', code: 'name_characters' })
    expect((await patch(pia, { name: '   ' })).status).toBe(409)
    expect((await patch(null, { name: 'x' })).status).toBe(401)
    expect((await patch(pia, { name: 'x' }, 'https://evil.example')).status).toBe(403)
    expect((await request('/api/settings')).status).toBe(401)
  })
})
