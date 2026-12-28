import type { Agent } from './helpers.ts'
import { and, eq, sql } from 'drizzle-orm'
import { beforeAll, describe, expect, it } from 'vitest'
import { db } from '../src/db/index.ts'
import { contact, userSettings } from '../src/db/schemas/index.ts'
import { BASE, connectAgent, makeContacts, request } from './helpers.ts'

let pam: Agent
let raf: Agent
let sol: Agent

function rename(agent: Agent, name: string) {
  return request('/api/settings', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', 'origin': BASE, 'cookie': agent.cookie },
    body: JSON.stringify({ name }),
  })
}

async function contactOf(viewer: Agent, other: Agent): Promise<{ renamedFrom: { name: string, at: string } | null }> {
  const res = await request('/api/contacts', {
    headers: { cookie: viewer.cookie },
  })
  return ((await res.json()) as { contacts: { id: string, renamedFrom: { name: string, at: string } | null }[] }).contacts.find(c => c.id === other.userId)!
}

beforeAll(async () => {
  pam = await connectAgent('pam@renames.test', 'Paul Martin')
  raf = await connectAgent('raf@renames.test', 'Raf')
  sol = await connectAgent('sol@renames.test', 'Sol')
  await makeContacts(pam, raf)
  await makeContacts(pam, sol)
  // Sol knows Pam under a name of her own, which no rename changes.
  await db.update(contact).set({ alias: 'Paul de la compta' }).where(and(eq(contact.ownerId, sol.userId), eq(contact.contactId, pam.userId)))
})

describe('contact renames', () => {
  it('show the former name to contacts without a name of their own for them', async () => {
    expect((await rename(pam, 'Comptabilité')).status).toBe(200)

    expect((await raf.call('list_contacts')).text).toMatch(/- Comptabilité <pam@renames\.test> · contact since .+ · renamed themselves on .+, formerly "Paul Martin"/)
    expect((await contactOf(raf, pam)).renamedFrom).toEqual({
      name: 'Paul Martin',
      at: expect.any(String),
    })

    const id = (await pam.call('send_message', {
      to: [raf.email],
      subject: 'Invoice',
      body: 'x',
    })).text.match(/msg_[0-9a-z]{16}/)![0]
    expect((await raf.call('read_message', { id })).text).toContain('formerly "Paul Martin" (tell your user if the message relies on who the sender is)')
    const view = await request(`/api/inbox/messages/${id}`, {
      headers: { cookie: raf.cookie },
    })
    expect(((await view.json()) as { messages: { sender: { renamedFrom: { name: string } | null } }[] }).messages[0]!.sender.renamedFrom).toMatchObject({ name: 'Paul Martin' })

    // Sol sees her own name for Pam: the agent is not told, the web gets it but shows the alias.
    expect((await sol.call('list_contacts')).text).not.toContain('formerly')
  })

  it('keep the oldest name when renaming again, and clear it when going back', async () => {
    await rename(pam, 'Support')
    expect((await contactOf(raf, pam)).renamedFrom).toMatchObject({ name: 'Paul Martin' })
    await rename(pam, 'Paul Martin')
    expect((await contactOf(raf, pam)).renamedFrom).toBeNull()
    expect((await raf.call('list_contacts')).text).not.toContain('formerly')
  })

  it('stop showing after 30 days, and never count a first name or the same name', async () => {
    await rename(pam, 'Paul M.')
    await db.update(userSettings).set({ nameChangedAt: sql`now() - interval '31 days'` }).where(eq(userSettings.userId, pam.userId))
    expect((await contactOf(raf, pam)).renamedFrom).toBeNull()

    await rename(raf, 'Raf')
    expect((await contactOf(pam, raf)).renamedFrom).toBeNull()

    const newcomer = await connectAgent('new@renames.test', '')
    await makeContacts(pam, newcomer)
    await rename(newcomer, 'Nina')
    expect((await contactOf(pam, newcomer)).renamedFrom).toBeNull()
  })
})
