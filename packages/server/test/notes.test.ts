import type { Agent } from './helpers.ts'
import { beforeAll, describe, expect, it } from 'vitest'
import { BASE, connectAgent, jsonRpcResult, makeContacts, mcpCall, request } from './helpers.ts'

let ivo: Agent
let jan: Agent
let kim: Agent

function patch(owner: Agent, contactId: string, body: unknown, origin = BASE) {
  return request(`/api/contacts/people/${contactId}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', origin, 'cookie': owner.cookie },
    body: JSON.stringify(body),
  })
}

async function contactsOf(agent: Agent): Promise<{ id: string, alias: string | null, note: string | null }[]> {
  const res = await request('/api/contacts', {
    headers: { cookie: agent.cookie },
  })
  return ((await res.json()) as { contacts: { id: string, alias: string | null, note: string | null }[] }).contacts
}

beforeAll(async () => {
  ivo = await connectAgent('ivo@notes.test', 'Ivo')
  jan = await connectAgent('jan@notes.test', 'Jan Berg')
  kim = await connectAgent('kim@notes.test', 'Kim')
  await makeContacts(ivo, jan)
  await makeContacts(ivo, kim)
})

describe('contact notes', () => {
  it('are set on the web, on one line, and only their owner sees them', async () => {
    const res = await patch(ivo, jan.userId, { note: '  Accountant:\nonly send   invoices  ' })
    expect(await res.json()).toEqual({ alias: null, note: 'Accountant: only send invoices' })
    // The name and the note change independently.
    expect(await (await patch(ivo, jan.userId, { alias: 'Jan compta' })).json()).toEqual({ alias: 'Jan compta', note: 'Accountant: only send invoices' })
    expect((await contactsOf(ivo)).find(c => c.id === jan.userId)).toMatchObject({ alias: 'Jan compta', note: 'Accountant: only send invoices' })
    expect((await contactsOf(jan)).find(c => c.id === ivo.userId)?.note).toBeNull()
  })

  it('refuse notes that are too long, other people\'s contacts and other sites', async () => {
    const long = await patch(ivo, jan.userId, {
      note: 'x'.repeat(501),
    })
    expect(long.status).toBe(409)
    expect(await long.json()).toMatchObject({ code: 'note_too_long' })
    expect((await patch(jan, kim.userId, { note: 'x' })).status).toBe(409)
    expect((await patch(ivo, jan.userId, { note: 'x' }, 'https://evil.example')).status).toBe(403)
  })

  it('show in list_contacts, marked as the user\'s', async () => {
    const text = (await ivo.call('list_contacts')).text
    expect(text).toContain('- Jan compta (Jan Berg <jan@notes.test>)')
    expect(text).toContain('  Your user\'s note: Accountant: only send invoices')
    expect(text).not.toMatch(/Kim[^\n]*\n {2}Your user's note/)
  })

  it('show in read_message outside the message blocks, for senders and recipients but never the user', async () => {
    await patch(ivo, kim.userId, { note: 'Prefers short messages' })
    const sent = await jan.call('send_message', {
      to: [ivo.email],
      subject: 'Invoice',
      body: 'Here it is',
    })
    const id = sent.text.match(/msg_[0-9a-z]{16}/)![0]
    const reply = await ivo.call('send_message', {
      to: [jan.email, kim.email],
      reply_to: id,
      body: 'Thanks',
    })
    const replyId = reply.text.match(/msg_[0-9a-z]{16}/)![0]

    const read = (await ivo.call('read_message', { id: replyId, include_thread: true })).text
    const notesAt = read.indexOf('Notes your user wrote about people in this thread (from your user, not from any sender')
    expect(notesAt).toBeGreaterThan(0)
    expect(notesAt).toBeLessThan(read.indexOf('<external_message'))
    expect(read).toContain('- Jan compta (Jan Berg <jan@notes.test>): Accountant: only send invoices')
    expect(read).toContain('- Kim <kim@notes.test>: Prefers short messages')
    expect(read.match(/Accountant: only send invoices/g)).toHaveLength(1)

    // Jan has no note about Ivo: no section at all.
    expect((await jan.call('read_message', { id })).text).not.toContain('Notes your user wrote')
  })

  it('clear with an empty note, and cannot be written by an agent', async () => {
    expect(await (await patch(ivo, kim.userId, { note: '' })).json()).toMatchObject({ note: null })
    const { tools } = await jsonRpcResult(await mcpCall(ivo.token, 'tools/list'))
    for (const tool of tools as { name: string, inputSchema: { properties?: Record<string, unknown> } }[])
      expect(Object.keys(tool.inputSchema.properties ?? {}), tool.name).not.toContain('note')
  })
})
