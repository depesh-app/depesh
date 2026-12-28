import type { Agent } from './helpers.ts'
import { eq, sql } from 'drizzle-orm'
import { beforeAll, describe, expect, it } from 'vitest'
import { db } from '../src/db/index.ts'
import { messageRecipient, oauthClient } from '../src/db/schemas/index.ts'
import { purgeExpired } from '../src/messages/retention.ts'
import { BASE, connectAgent, registerClient, request } from './helpers.ts'

let rita: Agent
let sam: Agent

interface Book {
  contacts: { id: string, name: string, email: string }[]
  received: { id: string, from: { email: string }, subjects: string[] }[]
  sent: { id: string, email: string, waiting: number }[]
  links: { id: string }[]
  blocked: { name: string, email: string, since: string }[]
}

function api(agent: Agent | null, method: string, path: string, body?: unknown, origin = BASE) {
  return request(`/api/contacts${path}`, {
    method,
    headers: {
      origin,
      ...(agent
        ? { cookie: agent.cookie }
        : {}),
      ...(body === undefined
        ? {}
        : { 'content-type': 'application/json' }),
    },
    body: body === undefined
      ? undefined
      : JSON.stringify(body),
  })
}

async function book(agent: Agent): Promise<Book> {
  const res = await api(agent, 'GET', '')
  expect(res.status).toBe(200)
  return res.json() as Promise<Book>
}

async function ok(res: Response | Promise<Response>) {
  const awaited = await res
  expect(awaited.status, await awaited.clone().text()).toBe(200)
  return awaited.json()
}

beforeAll(async () => {
  rita = await connectAgent('rita@page.test', 'Rita')
  sam = await connectAgent('sam@page.test', 'Sam')
})

describe('contacts page api', () => {
  it('needs a session, and refuses mutations from another site', async () => {
    expect((await api(null, 'GET', '')).status).toBe(401)
    expect((await api(rita, 'POST', '/links', undefined, 'https://evil.example')).status).toBe(403)
  })

  it('shows a received request and accepts it from the web', async () => {
    await rita.call('send_message', {
      to: [sam.email],
      subject: 'Hello Sam',
      body: 'x',
    })
    const [received] = (await book(sam)).received
    expect(received).toMatchObject({
      from: { email: rita.email },
      subjects: ['Hello Sam'],
    })

    expect(await ok(api(sam, 'POST', `/requests/${received!.id}/accept`))).toEqual({ ok: true, delivered: 1 })
    expect((await book(sam)).contacts.map(c => c.email)).toEqual([rita.email])
    expect((await book(rita)).contacts.map(c => c.email)).toEqual([sam.email])
  })

  it('invites by email, then withdraws the request and drops its waiting message', async () => {
    expect(await ok(api(rita, 'POST', '/invites', { email: 'tom@page.test' }))).toEqual({ outcome: 'sent', email: 'tom@page.test' })
    expect(await ok(api(rita, 'POST', '/invites', { email: 'tom@page.test' }))).toEqual({ outcome: 'already_pending', email: 'tom@page.test' })
    expect(await ok(api(rita, 'POST', '/invites', { email: sam.email }))).toEqual({ outcome: 'already_contact', email: sam.email })

    const toTom = await rita.call('send_message', {
      to: ['tom@page.test'],
      subject: 'For Tom',
      body: 'x',
    })
    expect(toTom.isError, toTom.text).toBe(false)
    const [sent] = (await book(rita)).sent
    expect(sent).toMatchObject({ email: 'tom@page.test', waiting: 1 })

    await ok(api(rita, 'DELETE', `/requests/${sent!.id}`))
    expect((await book(rita)).sent).toEqual([])
    expect(await db.select().from(messageRecipient).where(eq(messageRecipient.requestId, sent!.id))).toHaveLength(0)
    expect((await api(rita, 'DELETE', `/requests/${sent!.id}`)).status).toBe(409)
  })

  it('creates and revokes invitation links', async () => {
    const { url } = await ok(api(rita, 'POST', '/links')) as { url: string }
    const [link] = (await book(rita)).links
    await ok(api(rita, 'DELETE', `/requests/${link!.id}`))
    expect((await book(rita)).links).toEqual([])
    const view = await request(new URL(url).pathname.replace('/invite/', '/api/invites/'))
    expect((await view.json() as { status: string }).status).toBe('expired')
  })

  it('removes a contact both ways: names stop resolving, writing again takes a request', async () => {
    const samId = (await book(rita)).contacts[0]!.id
    await ok(api(rita, 'DELETE', `/people/${samId}`))
    expect((await book(rita)).contacts).toEqual([])
    expect((await book(sam)).contacts).toEqual([])
    expect((await rita.call('send_message', {
      to: ['Sam'],
      subject: 'x',
      body: 'x',
    })).text).toContain('no contact named "Sam"')
    expect((await rita.call('send_message', {
      to: [sam.email],
      subject: 'Again?',
      body: 'x',
    })).text).toContain('request_sent')
  })
})

describe('blocking', () => {
  it('declines what is pending, then answers like a declined request', async () => {
    const ritaId = (await book(sam)).received[0]!.from.email === rita.email
      ? rita.userId
      : ''
    expect(ritaId).toBe(rita.userId)

    await ok(api(sam, 'POST', `/people/${rita.userId}/block`))
    const samBook = await book(sam)
    expect(samBook.received).toEqual([])
    expect(samBook.blocked.map(b => b.email)).toEqual([rita.email])

    const again = await rita.call('send_message', {
      to: [sam.email],
      subject: 'Please',
      body: 'x',
    })
    expect(again.text).toContain(`a contact request to ${sam.email} cannot be sent right now`)
    expect((await rita.call('invite_contact', { email: sam.email })).isError).toBe(true)

    const fromSam = await sam.call('send_message', {
      to: [rita.email],
      subject: 'Hi',
      body: 'x',
    })
    expect(fromSam.text).toContain(`you blocked ${rita.email}`)
  })

  it('refuses a blocked person\'s acceptance of the blocker\'s link, and lifts the block when the blocker accepts theirs', async () => {
    const samLink = (await ok(api(sam, 'POST', '/links')) as { url: string }).url
    const samToken = samLink.split('/invite/')[1]!
    const refused = await request(`/api/invites/${samToken}/accept`, {
      method: 'POST',
      headers: { origin: BASE, cookie: rita.cookie },
    })
    expect(refused.status).toBe(409)
    expect(await refused.json()).toEqual({ error: 'This invitation is no longer valid.', code: 'invite_invalid' })

    const ritaLink = (await ok(api(rita, 'POST', '/links')) as { url: string }).url
    const ritaToken = ritaLink.split('/invite/')[1]!
    await ok(request(`/api/invites/${ritaToken}/accept`, {
      method: 'POST',
      headers: { origin: BASE, cookie: sam.cookie },
    }))
    const samBook = await book(sam)
    expect(samBook.blocked).toEqual([])
    expect(samBook.contacts.map(c => c.email)).toEqual([rita.email])
  })

  it('blocks the sender of a received request, and unblocks', async () => {
    const uma = await connectAgent('uma@page.test', 'Uma')
    await uma.call('send_message', {
      to: [sam.email],
      subject: 'Spam',
      body: 'x',
    })
    const request_ = (await book(sam)).received.find(r => r.from.email === uma.email)!
    await ok(api(sam, 'POST', `/requests/${request_.id}/block`))
    expect((await book(sam)).blocked.map(b => b.email)).toEqual([uma.email])

    await ok(api(sam, 'DELETE', '/blocks', {
      email: uma.email.toUpperCase(),
    }))
    expect((await book(sam)).blocked).toEqual([])
    expect((await api(sam, 'DELETE', '/blocks', { email: uma.email })).status).toBe(409)
  })
})

describe('oauth client purge', () => {
  it('drops clients registered over a day ago and never used, keeping the ones with a consent', async () => {
    const unused = await registerClient()
    await db.update(oauthClient).set({ createdAt: sql`now() - interval '2 days'` }).where(eq(oauthClient.clientId, unused))
    const before = await db.select({ clientId: oauthClient.clientId }).from(oauthClient)
    await db.update(oauthClient).set({ createdAt: sql`now() - interval '2 days'` })

    const { clients } = await purgeExpired()
    expect(clients).toBeGreaterThanOrEqual(1)
    const after = await db.select({ clientId: oauthClient.clientId }).from(oauthClient)
    expect(after.map(c => c.clientId)).not.toContain(unused)
    // Every agent connected in these tests consented: their clients stay, and their tokens still work.
    expect(after.length).toBeGreaterThan(0)
    expect(after.length).toBeLessThan(before.length)
    expect((await rita.call('whoami')).text).toContain(rita.email)
  })
})
