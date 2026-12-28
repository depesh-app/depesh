import type { Agent } from './helpers.ts'
import { eq } from 'drizzle-orm'
import { beforeAll, describe, expect, it } from 'vitest'
import { db } from '../src/db/index.ts'
import { user as userTable } from '../src/db/schemas/index.ts'
import { BASE, connectAgent, makeContacts, request } from './helpers.ts'

let admin: Agent
let user: Agent

function get(agent: Agent, path: string) {
  return request(path, {
    headers: { cookie: agent.cookie },
  })
}

beforeAll(async () => {
  admin = await connectAgent('admin@admin.test', 'Ada')
  user = await connectAgent('user@admin.test', 'Ugo', { exempt: false })
  await makeContacts(admin, user)
  const sent = await admin.call('send_message', {
    to: [user.email],
    subject: 'Secret plans',
    body: 'Confidential body',
  })
  expect(sent.isError, sent.text).toBe(false)
})

describe('admin', () => {
  it('needs no subscription to send', async () => {
    const billing = await (await get(admin, '/api/billing')).json() as { covered: boolean, exempt: boolean }
    expect(billing).toMatchObject({ covered: true, exempt: true })
  })

  it('shows counts and accounts to admins only, never what anyone wrote', async () => {
    expect((await get(user, '/api/admin/overview')).status).toBe(404)
    expect((await get(user, '/api/admin/accounts')).status).toBe(404)

    const overview = await get(admin, '/api/admin/overview')
    expect(overview.status).toBe(200)
    const stats = await overview.json() as any
    expect(stats.accounts.total).toBeGreaterThanOrEqual(1)
    expect(stats.agents[0]).toMatchObject({ verified: false })

    const accounts = await get(admin, '/api/admin/accounts')
    const text = await accounts.text()
    const listed = JSON.parse(text).accounts as { email: string, admin: boolean, agents: number, sent30Days: number }[]
    expect(listed.find(a => a.email === admin.email)).toMatchObject({
      admin: true,
      internal: true,
      agents: 1,
      sent30Days: 1,
    })
    expect(listed.find(a => a.email === user.email)).toMatchObject({ admin: false, internal: false })
    expect(text).not.toContain('Secret plans')
    expect(text).not.toContain('Confidential body')
  })

  it('leaves the operator\'s own accounts out of the counts: admins and the "+" variants of their addresses', async () => {
    const overview = async () => (await get(admin, '/api/admin/overview')).json() as Promise<any>
    const before = await overview()

    // A test account of the operator: counted nowhere, whatever it does.
    const alias = await connectAgent('admin+test@admin.test', 'Ada test', { exempt: false })
    await db.update(userTable).set({ role: 'comp' }).where(eq(userTable.id, alias.userId))
    await makeContacts(alias, user)
    expect((await alias.call('send_message', {
      to: [user.email],
      subject: 'x',
      body: 'x',
    })).isError).toBe(false)
    const afterAlias = await overview()
    expect(afterAlias.accounts.total).toBe(before.accounts.total)
    expect(afterAlias.accounts.withAgent).toBe(before.accounts.withAgent)
    expect(afterAlias.messages.last30Days).toBe(before.messages.last30Days)
    expect(afterAlias.contacts).toBe(before.contacts)

    // Someone else, with a similar address on another domain: counted.
    const other = await connectAgent('admin+test@other.test', 'Otto', { exempt: false })
    await db.update(userTable).set({ role: 'comp' }).where(eq(userTable.id, other.userId))
    await makeContacts(other, user)
    expect((await other.call('send_message', {
      to: [user.email],
      subject: 'x',
      body: 'x',
    })).isError).toBe(false)
    const afterOther = await overview()
    expect(afterOther.accounts.total).toBe(before.accounts.total + 1)
    expect(afterOther.messages.last30Days).toBe(before.messages.last30Days + 1)
    expect(afterOther.contacts).toBe(before.contacts + 1)

    const listed = (await (await get(admin, '/api/admin/accounts')).json() as { accounts: { email: string, internal: boolean }[] }).accounts
    expect(listed.find(a => a.email === alias.email)?.internal).toBe(true)
    expect(listed.find(a => a.email === other.email)?.internal).toBe(false)
  })

  it('gives a comp account a subscription for free, without the admin page', async () => {
    const comp = await connectAgent('comp@admin.test', 'Cora', { exempt: false })
    await makeContacts(comp, user)
    expect((await comp.call('send_message', {
      to: [user.email],
      subject: 'Hi',
      body: 'x',
    })).isError).toBe(true)

    await db.update(userTable).set({ role: 'comp' }).where(eq(userTable.id, comp.userId))
    const billing = await (await get(comp, '/api/billing')).json() as { covered: boolean, exempt: boolean }
    expect(billing).toMatchObject({ covered: true, exempt: true })
    const sent = await comp.call('send_message', {
      to: [user.email],
      subject: 'Hi',
      body: 'x',
    })
    expect(sent.isError, sent.text).toBe(false)
    expect((await get(comp, '/api/admin/overview')).status).toBe(404)

    const listed = (await (await get(admin, '/api/admin/accounts')).json() as { accounts: { email: string, admin: boolean, comp: boolean }[] }).accounts
    expect(listed.find(a => a.email === comp.email)).toMatchObject({ admin: false, comp: true })
  })

  it('keeps better-auth\'s own admin routes closed, impersonation first', async () => {
    const impersonate = await request('/api/auth/admin/impersonate-user', {
      method: 'POST',
      headers: { 'origin': BASE, 'cookie': admin.cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ userId: user.userId }),
    })
    expect(impersonate.status).toBe(404)
    expect((await get(admin, '/api/auth/admin/list-users')).status).toBe(404)
  })
})
