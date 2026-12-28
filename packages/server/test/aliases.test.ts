import type { Agent } from './helpers.ts'
import { eq } from 'drizzle-orm'
import { beforeAll, describe, expect, it } from 'vitest'
import { db } from '../src/db/index.ts'
import { user } from '../src/db/schemas/index.ts'
import { sendNotifications } from '../src/notifications/service.ts'
import { BASE, connectAgent, jsonRpcResult, makeContacts, mcpCall, request } from './helpers.ts'
import { sentMails } from './mail-capture.ts'

let olga: Agent
let paulMartin: Agent
let paulDurand: Agent

function rename(owner: Agent, contactId: string, alias: string | null) {
  return request(`/api/contacts/people/${contactId}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', 'origin': BASE, 'cookie': owner.cookie },
    body: JSON.stringify({ alias }),
  })
}

async function contactsOf(agent: Agent) {
  const res = await request('/api/contacts', {
    headers: { cookie: agent.cookie },
  })
  return (await res.json() as { contacts: { id: string, alias: string | null, name: string }[] }).contacts
}

beforeAll(async () => {
  olga = await connectAgent('olga@alias.test', 'Olga')
  paulMartin = await connectAgent('pmartin@alias.test', 'Paul Martin')
  paulDurand = await connectAgent('pdurand@alias.test', 'Paul Durand')
  await makeContacts(olga, paulMartin)
  await makeContacts(olga, paulDurand)
})

describe('names the user gives contacts', () => {
  it('renames a contact, and sends to that name', async () => {
    expect(await (await rename(olga, paulMartin.userId, '  Paul   compta ')).json()).toEqual({ alias: 'Paul compta', note: null })
    expect((await contactsOf(olga)).find(c => c.id === paulMartin.userId)?.alias).toBe('Paul compta')
    // Only the owner sees it.
    expect((await contactsOf(paulMartin)).find(c => c.id === olga.userId)?.alias).toBeNull()

    const sent = await olga.call('send_message', {
      to: ['paul compta'],
      subject: 'Invoice',
      body: 'x',
    })
    expect(sent.text).toContain('Paul compta (Paul Martin <pmartin@alias.test>): delivered')
  })

  it('keeps a shared first name ambiguous, showing both names of each candidate', async () => {
    const result = await olga.call('send_message', {
      to: ['Paul'],
      subject: 'x',
      body: 'x',
    })
    expect(result.isError).toBe(true)
    expect(result.text).toContain('Paul compta (Paul Martin <pmartin@alias.test>)')
    expect(result.text).toContain('Paul Durand <pdurand@alias.test>')
  })

  it('refuses a name already given to another contact, ignoring accents and case', async () => {
    const taken = await rename(olga, paulDurand.userId, 'PÀUL Compta')
    expect(taken.status).toBe(409)
    expect(await taken.json()).toMatchObject({ code: 'alias_taken' })
    expect((await rename(olga, paulDurand.userId, 'boss@evil.example')).status).toBe(409)
    expect(await (await rename(olga, 'not-a-contact', 'X')).json()).toMatchObject({ code: 'not_a_contact' })
  })

  it('shows the given name to the agent and in mails, and keeps it when the contact renames themselves', async () => {
    await db.update(user).set({ name: 'Support depesh' }).where(eq(user.id, paulMartin.userId))
    const id = (await paulMartin.call('send_message', {
      to: [olga.email],
      subject: 'Hello',
      body: 'x',
    })).text.match(/msg_[0-9a-z]{16}/)![0]

    expect((await olga.call('list_inbox')).text).toContain('from Paul compta (Support depesh <pmartin@alias.test>)')
    expect((await olga.call('list_contacts')).text).toContain('- Paul compta (Support depesh <pmartin@alias.test>)')

    await sendNotifications()
    expect(sentMails.findLast(mail => mail.to === olga.email)!.subject).toBe('Paul compta sent you a message on depesh')

    const read = await olga.call('read_message', { id })
    expect(read.text).toMatch(/From: Paul compta \(Support depesh <pmartin@alias\.test>\), in your contacts since/)
  })

  it('clears the name', async () => {
    expect(await (await rename(olga, paulMartin.userId, '')).json()).toEqual({ alias: null, note: null })
    expect((await contactsOf(olga)).find(c => c.id === paulMartin.userId)?.alias).toBeNull()
  })

  it('cannot be changed by an agent', async () => {
    const { tools } = await jsonRpcResult(await mcpCall(olga.token, 'tools/list'))
    expect(tools.map((tool: { name: string }) => tool.name).filter((name: string) => /rename|alias|note|block|remove/.test(name))).toEqual([])
  })
})
