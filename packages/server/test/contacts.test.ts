import type { Agent } from './helpers.ts'
import { and, eq, sql } from 'drizzle-orm'
import { beforeAll, describe, expect, it } from 'vitest'
import { db } from '../src/db/index.ts'
import { contactRequest, message, messageRecipient } from '../src/db/schemas/index.ts'
import { purgeExpired } from '../src/messages/retention.ts'
import { BASE, connectAgent, request, signIn } from './helpers.ts'
import { sentMails } from './mail-capture.ts'

let ana: Agent

function idOf(text: string, prefix: 'msg' | 'req'): string {
  const id = text.match(new RegExp(`${prefix}_[0-9a-z]{16}`))?.[0]
  expect(id, text).toBeDefined()
  return id!
}

function mailsTo(email: string) {
  return sentMails.filter(mail => mail.to === email && !mail.subject.includes('sign-in'))
}

function tokenOf(mail: { text: string }): string {
  const token = mail.text.match(/\/invite\/([\w-]+)/)?.[1]
  expect(token, mail.text).toBeDefined()
  return token!
}

async function messageCount(): Promise<number> {
  const [row] = await db.select({
    count: sql<number>`count(*)`.mapWith(Number),
  }).from(message)
  return row!.count
}

function answerInvite(token: string, action: 'accept' | 'decline', headers: Record<string, string> = {}) {
  return request(`/api/invites/${token}/${action}`, {
    method: 'POST',
    headers: { origin: BASE, ...headers },
  })
}

beforeAll(async () => {
  ana = await connectAgent('ana@contacts.test', 'Ana Silva')
})

describe('sending to a non-contact', () => {
  it('sends a contact request by mail, holds the message, and delivers it on acceptance', async () => {
    const ben = await connectAgent('ben@contacts.test', 'Ben Hale')
    const sent = await ana.call('send_message', {
      to: ['ben@contacts.test'],
      subject: 'Quote for the roof',
      body: 'BODY ONLY FOR CONTACTS',
    })
    expect(sent.isError, sent.text).toBe(false)
    expect(sent.text).toContain('ben@contacts.test: request_sent')
    // The sender does not learn the name of someone who is not a contact.
    expect(sent.text).not.toContain('Ben Hale')
    const first = idOf(sent.text, 'msg')

    const [mail] = mailsTo('ben@contacts.test')
    expect(mail!.subject).toBe('Ana Silva sent you a message on depesh')
    expect(mail!.text).toContain('Ana Silva (ana@contacts.test)')
    expect(mail!.text).toContain('"Quote for the roof"')
    expect(mail!.text).not.toContain('BODY ONLY FOR CONTACTS')

    expect((await ben.call('read_message', { id: first })).isError).toBe(true)
    const inbox = await ben.call('list_inbox')
    expect(inbox.text).not.toContain(first)
    expect(inbox.text).toContain('Contact requests waiting for your user\'s answer: 1')
    expect(inbox.text).toContain('from Ana Silva <ana@contacts.test>')
    expect(inbox.text).toContain('1 message waiting: "Quote for the roof"')
    const requestId = idOf(inbox.text, 'req')

    expect((await ana.call('read_message', { id: first })).text).toContain('To: ben@contacts.test (waiting for a contact request)')

    // A second message joins the pending request: no new mail.
    const second = await ana.call('send_message', {
      to: ['ben@contacts.test'],
      subject: 'Photos',
      body: 'x',
    })
    expect(second.text).toContain('already pending')
    expect(mailsTo('ben@contacts.test')).toHaveLength(1)
    expect((await ana.call('list_contacts')).text).toMatch(/- ben@contacts\.test · sent .* · 2 messages waiting/)

    const accepted = await ben.call('respond_to_request', { request_id: requestId, accept: true })
    expect(accepted.text).toBe('Ana Silva <ana@contacts.test> is now a contact. 2 waiting messages landed in the inbox: list_inbox shows them.')

    const after = await ben.call('list_inbox')
    expect(after.text).toContain(first)
    expect(after.text).toContain(idOf(second.text, 'msg'))
    expect(after.text).not.toContain('Contact requests waiting')
    expect((await ben.call('read_message', { id: first })).text).toContain('BODY ONLY FOR CONTACTS')
    expect((await ana.call('list_contacts')).text).toContain('- Ben Hale <ben@contacts.test> · contact since')
    expect((await ben.call('list_contacts')).text).toContain('- Ana Silva <ana@contacts.test> · contact since')

    // Contacts now: by name, delivered at once.
    expect((await ana.call('send_message', {
      to: ['Ben'],
      subject: 'Thanks',
      body: 'x',
    })).text).toContain('Ben Hale <ben@contacts.test>: delivered')
  })

  it('discards the waiting messages on decline and blocks new requests for 30 days', async () => {
    const cleo = await connectAgent('cleo@contacts.test', 'Cleo')
    const sent = await ana.call('send_message', {
      to: ['cleo@contacts.test'],
      subject: 'Hi Cleo',
      body: 'x',
    })
    const messageId = idOf(sent.text, 'msg')
    const requestId = idOf((await cleo.call('list_contacts')).text, 'req')

    const declined = await cleo.call('respond_to_request', { request_id: requestId, accept: false })
    expect(declined.text).toContain('Declined the request from Ana Silva')
    expect(await db.select().from(messageRecipient).where(eq(messageRecipient.messageId, messageId))).toHaveLength(0)
    expect((await cleo.call('respond_to_request', { request_id: requestId, accept: true })).isError).toBe(true)

    const before = await messageCount()
    const again = await ana.call('send_message', {
      to: ['cleo@contacts.test'],
      subject: 'Again',
      body: 'x',
    })
    expect(again.isError).toBe(true)
    expect(again.text).toContain('a contact request to cleo@contacts.test cannot be sent right now')
    expect(await messageCount()).toBe(before)
    expect((await ana.call('invite_contact', { email: 'cleo@contacts.test' })).isError).toBe(true)
    expect(mailsTo('cleo@contacts.test')).toHaveLength(1)
  })

  it('invites someone without an account, who joins and accepts on the web', async () => {
    const sent = await ana.call('send_message', {
      to: ['dan@contacts.test'],
      subject: 'Welcome',
      body: 'Hello Dan',
    })
    // Same answer as for an address with an account.
    expect(sent.text).toContain('dan@contacts.test: request_sent (not a contact yet: a contact request was mailed to them')
    const token = tokenOf(mailsTo('dan@contacts.test')[0]!)

    const view = await request(`/api/invites/${token}`)
    expect(await view.json()).toMatchObject({
      kind: 'email',
      status: 'pending',
      from: { name: 'Ana Silva', email: 'ana@contacts.test' },
      toEmail: 'dan@contacts.test',
      subjects: ['Welcome'],
    })

    expect((await answerInvite(token, 'accept')).status).toBe(401)

    const dan = await connectAgent('dan@contacts.test', 'Dan')
    // Once Dan has an account, his agent sees the request too.
    expect((await dan.call('list_inbox')).text).toContain('from Ana Silva <ana@contacts.test>')

    expect((await answerInvite(token, 'accept', { cookie: dan.cookie, origin: 'https://evil.example' })).status).toBe(403)
    const accepted = await answerInvite(token, 'accept', { cookie: dan.cookie })
    expect(await accepted.json()).toEqual({ ok: true, delivered: 1, hasAgent: true })
    expect((await dan.call('read_message', {
      id: idOf(sent.text, 'msg'),
    })).text).toContain('Hello Dan')

    const answered = await answerInvite(token, 'accept', { cookie: dan.cookie })
    expect(answered.status).toBe(409)
    expect((await request(`/api/invites/${token}`).then(res => res.json()) as { status: string }).status).toBe('accepted')
  })

  it('only lets the addressed mailbox accept a request by email, and anyone with the link decline it', async () => {
    const eli = await connectAgent('eli@contacts.test', 'Eli')
    await ana.call('send_message', {
      to: ['fred@contacts.test'],
      subject: 'For Fred',
      body: 'x',
    })
    const token = tokenOf(mailsTo('fred@contacts.test')[0]!)

    const wrong = await answerInvite(token, 'accept', { cookie: eli.cookie })
    expect(wrong.status).toBe(409)
    expect((await wrong.json() as { error: string }).error).toContain('sent to fred@contacts.test')

    expect((await answerInvite(token, 'decline')).status).toBe(200)
    expect((await request(`/api/invites/${token}`).then(res => res.json()) as { status: string }).status).toBe('declined')
  })

  it('defangs links in the sender\'s name and subject before mailing them', async () => {
    const lou = await connectAgent('lou@contacts.test', 'PayPal Security www.evil.example')
    await lou.call('send_message', {
      to: ['mia@contacts.test'],
      subject: 'Account locked, go to https://evil.example/login (see package.json)',
      body: 'x',
    })
    const [mail] = mailsTo('mia@contacts.test')
    expect(mail!.subject).toBe('PayPal Security www[.]evil[.]example sent you a message on depesh')
    expect(mail!.text).toContain('PayPal Security www[.]evil[.]example (lou@contacts.test)')
    // File names stay readable: only what could pass for a domain is broken.
    expect(mail!.text).toContain('"Account locked, go to https[:]//evil[.]example/login (see package.json)"')
    expect(mail!.text).not.toMatch(/evil\.example/)
  })

  it('connects at once when the other person already asked', async () => {
    const gil = await connectAgent('gil@contacts.test', 'Gil')
    expect((await gil.call('invite_contact', { email: 'ana@contacts.test' })).text).toContain('A contact request was mailed to ana@contacts.test')
    expect((await gil.call('invite_contact', { email: 'ana@contacts.test' })).text).toContain('already pending')

    const sent = await ana.call('send_message', {
      to: ['gil@contacts.test'],
      subject: 'Both ways',
      body: 'x',
    })
    expect(sent.text).toContain('Gil <gil@contacts.test>: delivered')
    const [gilRequest] = await db.select({ status: contactRequest.status }).from(contactRequest).where(and(eq(contactRequest.fromId, gil.userId), eq(contactRequest.toEmail, 'ana@contacts.test')))
    expect(gilRequest!.status).toBe('accepted')
    expect((await gil.call('invite_contact', { email: 'ana@contacts.test' })).text).toBe('ana@contacts.test is already a contact.')
  })
})

describe('invitation links', () => {
  it('makes a single-use link that the first reader accepts', async () => {
    const result = await ana.call('invite_contact', {})
    const url = result.text.match(/https?:\/\/\S+\/invite\/[\w-]+/)?.[0]
    expect(url, result.text).toBeDefined()
    const token = url!.split('/invite/')[1]!

    expect((await answerInvite(token, 'accept', { cookie: ana.cookie })).status).toBe(409)
    expect((await ana.call('list_contacts')).text).toContain('1 invitation link not used yet')

    const hal = await connectAgent('hal@contacts.test', 'Hal')
    expect(await (await answerInvite(token, 'accept', { cookie: hal.cookie })).json()).toEqual({ ok: true, delivered: 0, hasAgent: true })
    expect((await hal.call('list_contacts')).text).toContain('Ana Silva <ana@contacts.test>')

    const ivy = await connectAgent('ivy@contacts.test', 'Ivy')
    expect((await answerInvite(token, 'accept', { cookie: ivy.cookie })).status).toBe(409)
  })

  it('tells a person without a connected agent to connect one', async () => {
    const result = await ana.call('invite_contact', {})
    const token = result.text.match(/\/invite\/([\w-]+)/)![1]!
    const cookie = await signIn('webonly@contacts.test')
    expect(await (await answerInvite(token, 'accept', { cookie })).json()).toEqual({ ok: true, delivered: 0, hasAgent: false })
  })

  it('returns 404 for an unknown token', async () => {
    expect((await request('/api/invites/nope')).status).toBe(404)
  })
})

describe('limits and expiry', () => {
  it('caps mailed requests nobody accepted at 20 per 24 hours, all or nothing', async () => {
    const jay = await connectAgent('jay@contacts.test', 'Jay')
    const batch = Array.from({ length: 19 }, (_, i) => `stranger${i}@contacts.test`)
    expect((await jay.call('send_message', { to: batch, subject: 'Batch', body: 'x' })).isError).toBe(false)

    const before = await messageCount()
    const over = await jay.call('send_message', {
      to: ['extra1@contacts.test', 'extra2@contacts.test'],
      subject: 'Over',
      body: 'x',
    })
    expect(over.isError).toBe(true)
    expect(over.text).toContain('19 of the 20 requests allowed without an answer per 24 hours are used')
    expect(await messageCount()).toBe(before)
    expect(mailsTo('extra1@contacts.test')).toHaveLength(0)

    // Joining a pending request costs nothing, nor do invitation links, which send no mail.
    expect((await jay.call('send_message', {
      to: ['stranger0@contacts.test'],
      subject: 'Again',
      body: 'x',
    })).isError).toBe(false)
    expect((await jay.call('invite_contact', {})).isError).toBe(false)

    // At 20 nothing more goes out; an accepted request frees its spot.
    expect((await jay.call('send_message', {
      to: ['extra1@contacts.test'],
      subject: 'Last',
      body: 'x',
    })).isError).toBe(false)
    expect((await jay.call('send_message', {
      to: ['extra2@contacts.test'],
      subject: 'Over',
      body: 'x',
    })).isError).toBe(true)
    await db.update(contactRequest).set({ status: 'accepted' }).where(eq(contactRequest.toEmail, 'stranger1@contacts.test'))
    expect((await jay.call('send_message', {
      to: ['extra2@contacts.test'],
      subject: 'Freed',
      body: 'x',
    })).isError).toBe(false)
  })

  it('caps invitation links waiting to be used at 20', async () => {
    const kay = await connectAgent('kay@contacts.test', 'Kay')
    for (let i = 0; i < 20; i++)
      expect((await kay.call('invite_contact', {})).isError).toBe(false)
    const over = await kay.call('invite_contact', {})
    expect(over.isError).toBe(true)
    expect(over.text).toContain('20 invitation links are waiting to be used')
    await db.update(contactRequest).set({ expiresAt: sql`now() - interval '1 second'` }).where(and(eq(contactRequest.fromId, kay.userId), eq(contactRequest.kind, 'link')))
    expect((await kay.call('invite_contact', {})).isError).toBe(false)
  })

  it('expires pending requests and lets the sender ask again', async () => {
    await ana.call('send_message', {
      to: ['kim@contacts.test'],
      subject: 'First try',
      body: 'x',
    })
    await db.update(contactRequest).set({ expiresAt: sql`now() - interval '1 second'` }).where(eq(contactRequest.toEmail, 'kim@contacts.test'))
    const token = tokenOf(mailsTo('kim@contacts.test')[0]!)
    expect((await request(`/api/invites/${token}`).then(res => res.json()) as { status: string }).status).toBe('expired')

    await purgeExpired()
    const [expired] = await db.select({ status: contactRequest.status }).from(contactRequest).where(eq(contactRequest.toEmail, 'kim@contacts.test'))
    expect(expired!.status).toBe('expired')

    const again = await ana.call('send_message', {
      to: ['kim@contacts.test'],
      subject: 'Second try',
      body: 'x',
    })
    expect(again.text).toContain('kim@contacts.test: request_sent')
    expect(mailsTo('kim@contacts.test')).toHaveLength(2)
  })
})
