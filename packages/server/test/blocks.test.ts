import type { Agent } from './helpers.ts'
import { eq, sql } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { deleteAccount } from '../src/account/service.ts'
import { db } from '../src/db/index.ts'
import { contactBlock } from '../src/db/schemas/index.ts'
import { purgeExpired } from '../src/messages/retention.ts'
import { BASE, connectAgent, request } from './helpers.ts'
import { sentMails } from './mail-capture.ts'

const UNAVAILABLE = 'cannot be sent right now'

function contactsApi(agent: Agent, method: string, path: string, body?: unknown) {
  return request(`/api/contacts${path}`, {
    method,
    headers: {
      origin: BASE,
      cookie: agent.cookie,
      ...(body === undefined
        ? {}
        : { 'content-type': 'application/json' }),
    },
    body: body === undefined
      ? undefined
      : JSON.stringify(body),
  })
}

async function blockedOf(agent: Agent): Promise<{ name: string, email: string }[]> {
  const res = await contactsApi(agent, 'GET', '')
  return ((await res.json()) as { blocked: { name: string, email: string }[] }).blocked.map(({ name, email }) => ({ name, email }))
}

function inviteToken(email: string): string {
  const mail = sentMails.findLast(m => m.to === email && /\/invite\//.test(m.text))
  expect(mail).toBeDefined()
  return mail!.text.match(/\/invite\/([\w-]+)/)![1]!
}

async function send(from: Agent, to: string) {
  return from.call('send_message', {
    to: [to],
    subject: 'Hello',
    body: 'x',
  })
}

describe('blocks by address', () => {
  it('outlive the blocked person\'s account: recreating it with the same address lifts nothing', async () => {
    const ivy = await connectAgent('ivy@blocks.test', 'Ivy')
    let max = await connectAgent('max@blocks.test', 'Max')
    await send(max, ivy.email)
    const [received] = ((await (await contactsApi(ivy, 'GET', '')).json()) as { received: { id: string }[] }).received
    expect((await contactsApi(ivy, 'POST', `/requests/${received!.id}/block`)).status).toBe(200)

    await deleteAccount(max.userId)
    // Still listed, without a name, and still lifts from there.
    expect(await blockedOf(ivy)).toEqual([
      { name: '', email: max.email },
    ])

    max = await connectAgent('max@blocks.test', 'Max again')
    expect(await blockedOf(ivy)).toEqual([
      { name: 'Max again', email: max.email },
    ])
    const again = await send(max, ivy.email)
    expect(again.isError).toBe(true)
    expect(again.text).toContain(UNAVAILABLE)
    expect((await send(ivy, max.email)).text).toContain(`you blocked ${max.email}`)

    expect((await contactsApi(ivy, 'DELETE', '/blocks', { email: max.email })).status).toBe(200)
    expect((await send(max, ivy.email)).isError).toBe(false)
  })

  it('keep a decline for 30 days, even when the sender recreates their account', async () => {
    const zoe = await connectAgent('zoe@blocks.test', 'Zoe')
    let ned = await connectAgent('ned@blocks.test', 'Ned')
    await send(ned, zoe.email)
    const requestId = (await zoe.call('list_contacts')).text.match(/req_[0-9a-z]{16}/)![0]
    await zoe.call('respond_to_request', { request_id: requestId, accept: false })

    await deleteAccount(ned.userId)
    ned = await connectAgent('ned@blocks.test', 'Ned')
    expect((await send(ned, zoe.email)).text).toContain(UNAVAILABLE)
    // A decline is not a block: it is not listed.
    expect(await blockedOf(zoe)).toEqual([])

    await db.update(contactBlock).set({ expiresAt: sql`now() - interval '1 second'` }).where(eq(contactBlock.blockedEmail, ned.email))
    expect((await purgeExpired()).declines).toBeGreaterThanOrEqual(1)
    expect((await send(ned, zoe.email)).isError).toBe(false)
  })

  it('keep a decline made from the mail by someone without an account', async () => {
    let ora = await connectAgent('ora@blocks.test', 'Ora')
    await send(ora, 'nobody@blocks.test')
    const declined = await request(`/api/invites/${inviteToken('nobody@blocks.test')}/decline`, {
      method: 'POST',
      headers: { origin: BASE },
    })
    expect(declined.status).toBe(200)

    await deleteAccount(ora.userId)
    ora = await connectAgent('ora@blocks.test', 'Ora')
    expect((await send(ora, 'nobody@blocks.test')).text).toContain(UNAVAILABLE)
  })

  it('let the decliner write to the person they declined, and their own invitation override the decline', async () => {
    const pia = await connectAgent('pia@blocks.test', 'Pia')
    const rob = await connectAgent('rob@blocks.test', 'Rob')
    await send(rob, pia.email)
    const requestId = (await pia.call('list_contacts')).text.match(/req_[0-9a-z]{16}/)![0]
    await pia.call('respond_to_request', { request_id: requestId, accept: false })

    // Pia's link: Rob may accept it despite her old decline.
    const link = (await (await contactsApi(pia, 'POST', '/links')).json()) as { url: string }
    const accepted = await request(`/api/invites/${link.url.split('/invite/')[1]}/accept`, {
      method: 'POST',
      headers: { origin: BASE, cookie: rob.cookie },
    })
    expect(accepted.status).toBe(200)
    expect(await db.select().from(contactBlock).where(eq(contactBlock.blockedEmail, rob.email))).toEqual([])

    const sue = await connectAgent('sue@blocks.test', 'Sue')
    await send(sue, pia.email)
    const second = (await pia.call('list_contacts')).text.match(/req_[0-9a-z]{16}/)![0]
    await pia.call('respond_to_request', { request_id: second, accept: false })
    // Pia writing to Sue clears her own decline.
    expect((await send(pia, sue.email)).isError).toBe(false)
    expect(await db.select().from(contactBlock).where(eq(contactBlock.blockedEmail, sue.email))).toEqual([])
  })

  it('go with the blocker\'s account', async () => {
    const tom = await connectAgent('tom@blocks.test', 'Tom')
    const una = await connectAgent('una@blocks.test', 'Una')
    await send(una, tom.email)
    const [received] = ((await (await contactsApi(tom, 'GET', '')).json()) as { received: { id: string }[] }).received
    await contactsApi(tom, 'POST', `/requests/${received!.id}/block`)
    await deleteAccount(tom.userId)
    expect(await db.select().from(contactBlock).where(eq(contactBlock.blockerEmail, tom.email))).toEqual([])
  })
})
