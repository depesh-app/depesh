import type { Agent } from './helpers.ts'
import { createHmac, randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { deleteAccount } from '../src/account/service.ts'
import { db } from '../src/db/index.ts'
import { organization, subscription } from '../src/db/schemas/index.ts'
import { BASE, connectAgent, makeContacts, request } from './helpers.ts'
import { sentMails } from './mail-capture.ts'

// Account deletion ends the owner's subscriptions in Polar: record the calls instead of reaching it.
const revoked = vi.hoisted(() => [] as string[])
vi.mock('@polar-sh/sdk/2026-10/services/subscriptions', () => ({
  listSubscriptions: () => async () => ({
    items: [
      { id: 'sub_polar_1' },
    ],
  }),
  revokeSubscriptions: () => async (id: string) => {
    revoked.push(id)
    return { id }
  },
}))

// A seat-based checkout makes a Polar team customer, whose portal needs the member it opens for.
const sessions = vi.hoisted(() => [] as (string | undefined)[])
vi.mock('@polar-sh/sdk/2026-10/services/customer_sessions', () => ({
  createCustomerSessions: () => async (body: { member_id?: string }) => {
    sessions.push(body.member_id)
    if (!body.member_id)
      throw Object.assign(new Error('Polar API returned an error: 422 - member_id is required for team customers.'), { statusCode: 422 })
    return { customer_portal_url: 'https://polar.sh/depesh/portal?customer_session_token=x' }
  },
}))
vi.mock('@polar-sh/sdk/2026-10/services/customers/members', () => ({
  listExternalMembers: () => async () => ({
    items: [
      { id: 'mem_owner' },
    ],
  }),
}))

let owner: Agent
let ben: Agent
let cyd: Agent

function api(agent: Agent, method: string, path: string, body?: unknown) {
  return request(path, {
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

async function ok(res: Response | Promise<Response>): Promise<any> {
  const awaited = await res
  expect(awaited.status, await awaited.clone().text()).toBe(200)
  return awaited.json()
}

async function code(res: Response | Promise<Response>): Promise<string> {
  const awaited = await res
  expect(awaited.status, await awaited.clone().text()).toBe(409)
  return (await awaited.json() as { code: string }).code
}

/** Posts a customer.state_changed webhook signed like Polar does (standard webhooks, HMAC-SHA256). */
async function webhook(customer: Agent, at: Date, subs: { seats: number, status?: string, cancel?: boolean, productId?: string }[], secret = 'polar-test-webhook-secret') {
  const body = JSON.stringify({
    type: 'customer.state_changed',
    timestamp: at.toISOString(),
    data: {
      id: 'cus_polar_1',
      external_id: customer.userId,
      email: customer.email,
      active_subscriptions: subs.map((s, i) => ({
        id: `sub_polar_${i + 1}`,
        product_id: s.productId ?? 'prod_monthly',
        status: s.status ?? 'active',
        seats: s.seats,
        metadata: {},
        current_period_end: new Date(Date.now() + 30 * 86400_000).toISOString(),
        trial_end: null,
        cancel_at_period_end: s.cancel ?? false,
      })),
    },
  })
  const id = `msg_${randomUUID()}`
  const ts = Math.floor(Date.now() / 1000)
  const signature = createHmac('sha256', secret).update(`${id}.${ts}.${body}`).digest('base64')
  return request('/api/auth/polar/webhooks', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'webhook-id': id,
      'webhook-timestamp': String(ts),
      'webhook-signature': `v1,${signature}`,
    },
    body,
  })
}

async function billing(agent: Agent) {
  return ok(request('/api/billing', {
    headers: { cookie: agent.cookie },
  }))
}

beforeAll(async () => {
  owner = await connectAgent('owner@billing.test', 'Olga', { exempt: false })
  ben = await connectAgent('ben@billing.test', 'Ben', { exempt: false })
  cyd = await connectAgent('cyd@billing.test', 'Cyd', { exempt: false })
  await makeContacts(owner, ben)
  await makeContacts(owner, cyd)
})

describe('without a subscription', () => {
  it('reads, replies to the people in a thread and writes to oneself, nothing more', async () => {
    const exempt = await connectAgent('exempt@billing.test', 'Eva')
    await makeContacts(exempt, ben)
    const first = await exempt.call('send_message', {
      to: [ben.email],
      subject: 'Brief',
      body: 'Hi',
    })
    expect(first.isError, first.text).toBe(false)
    const id = first.text.match(/msg_[0-9a-z]{16}/)![0]

    const reply = await ben.call('send_message', { reply_to: id, body: 'Thanks' })
    expect(reply.isError, reply.text).toBe(false)
    expect((await ben.call('send_message', {
      to: [ben.email],
      subject: 'Note to self',
      body: 'x',
    })).isError).toBe(false)

    const fresh = await ben.call('send_message', {
      to: [owner.email],
      subject: 'Hello',
      body: 'x',
    })
    expect(fresh.isError).toBe(true)
    expect(fresh.text).toContain('Starting a new conversation takes a depesh subscription')
    expect(fresh.text).toContain(`${BASE}/settings#subscription`)
    const widened = await ben.call('send_message', {
      reply_to: id,
      to: [exempt.email, owner.email],
      body: 'x',
    })
    expect(widened.text).toContain('Writing to people who are not in this thread takes a depesh subscription')
    expect((await ben.call('send_message', {
      reply_to: id,
      to: ['new@billing.test'],
      body: 'x',
    })).isError).toBe(true)

    expect((await ben.call('invite_contact', { email: 'new@billing.test' })).text).toContain('Adding a contact takes a depesh subscription')
    expect(await code(api(ben, 'POST', '/api/contacts/invites', { email: 'new@billing.test' }))).toBe('subscription_required')
    expect(await code(api(ben, 'POST', '/api/contacts/links'))).toBe('subscription_required')
    expect(await code(api(ben, 'POST', '/api/contacts/groups', { name: 'Friends' }))).toBe('subscription_required')
    expect(await billing(ben)).toMatchObject({
      covered: false,
      exempt: false,
      team: null,
      subscription: null,
    })
  })
})

describe('a team subscription', () => {
  it('only counts signed webhooks, and covers the owner once Polar says it is active', async () => {
    await ok(api(owner, 'POST', '/api/team', { name: 'Acme' }))
    expect(await code(api(owner, 'POST', '/api/team/invitations', { email: ben.email }))).toBe('subscription_required')

    expect((await webhook(owner, new Date(), [
      { seats: 2 },
    ], 'wrong-secret')).status).toBe(403)
    expect((await billing(owner)).covered).toBe(false)

    expect((await webhook(owner, new Date(), [
      { seats: 2 },
    ])).status).toBe(200)
    expect(await billing(owner)).toMatchObject({
      covered: true,
      team: { name: 'Acme', role: 'owner' },
      subscription: {
        status: 'active',
        interval: 'month',
        seats: 2,
        cancelAtPeriodEnd: false,
      },
      members: 1,
    })
    expect((await owner.call('send_message', {
      to: [cyd.email],
      subject: 'Hello',
      body: 'x',
    })).isError).toBe(false)
  })

  it('holds a seat for each member and pending invitation, and covers members by arrival', async () => {
    await ok(api(owner, 'POST', '/api/team/invitations', { email: ben.email }))
    expect(await code(api(owner, 'POST', '/api/team/invitations', { email: cyd.email }))).toBe('team_no_seat')
    const id = sentMails.findLast(m => m.to === ben.email)!.text.match(/\/team\/invite\/(\S+)/)![1]!
    await ok(api(ben, 'POST', `/api/team/invitations/${id}/accept`))
    expect(await billing(ben)).toMatchObject({
      covered: true,
      team: {
        name: 'Acme',
        role: 'member',
        owner: { name: 'Olga' },
      },
      members: 2,
    })
    expect((await ben.call('send_message', {
      to: [cyd.email],
      subject: 'Hello',
      body: 'x',
    })).isError).toBe(false)

    // Down to one seat: the owner keeps it, Ben loses his.
    await webhook(owner, new Date(), [
      { seats: 1 },
    ])
    expect((await billing(owner)).covered).toBe(true)
    expect((await billing(ben)).covered).toBe(false)
  })

  it('ignores a webhook older than the state it already applied', async () => {
    await webhook(owner, new Date(Date.now() - 60_000), [])
    expect((await billing(owner)).subscription).toMatchObject({ status: 'active', seats: 1 })
    await webhook(owner, new Date(), [])
    expect(await billing(owner)).toMatchObject({
      covered: false,
      subscription: { status: null, seats: 0 },
    })
    await webhook(owner, new Date(), [
      { seats: 2, productId: 'prod_yearly' },
    ])
    expect((await billing(owner)).subscription).toMatchObject({ status: 'active', interval: 'year', seats: 2 })
  })

  it('keeps checkout and the portal to the owner, and a paying team from being deleted', async () => {
    expect(await code(api(ben, 'POST', '/api/billing/checkout', { interval: 'month', seats: 2 }))).toBe('team_owner_only')
    expect(await code(api(ben, 'POST', '/api/billing/portal'))).toBe('team_owner_only')
    expect(await code(api(owner, 'POST', '/api/billing/checkout', { interval: 'year', seats: 3 }))).toBe('subscription_exists')
    expect(await code(api(owner, 'DELETE', '/api/team'))).toBe('team_subscription_active')

    // Cancelled at the end of the period: the owner may delete the team, giving up the time left.
    await webhook(owner, new Date(), [
      { seats: 2, cancel: true },
    ])
    expect((await billing(owner)).subscription.cancelAtPeriodEnd).toBe(true)
  })

  it('opens Polar\'s portal for the owner, as the owner member of a team customer', async () => {
    expect(await ok(api(owner, 'POST', '/api/billing/portal'))).toEqual({ url: 'https://polar.sh/depesh/portal?customer_session_token=x' })
    expect(sessions).toEqual([undefined, 'mem_owner'])
  })

  it('ends the owner\'s subscriptions in Polar when their account goes', async () => {
    const [team] = await db.select({ id: subscription.organizationId }).from(subscription)
    await deleteAccount(owner.userId)
    expect(revoked).toEqual(['sub_polar_1'])
    expect(await db.select().from(organization).where(eq(organization.id, team!.id))).toEqual([])
    expect(await billing(ben)).toMatchObject({ covered: false, team: null })
  })
})
