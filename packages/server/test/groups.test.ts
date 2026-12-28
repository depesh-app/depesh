import type { Agent } from './helpers.ts'
import { and, eq } from 'drizzle-orm'
import { beforeAll, describe, expect, it } from 'vitest'
import { db } from '../src/db/index.ts'
import { contact, contactGroupMember, user } from '../src/db/schemas/index.ts'
import { BASE, connectAgent, jsonRpcResult, makeContacts, mcpCall, request } from './helpers.ts'

let ada: Agent
let ben: Agent
let cyd: Agent
let dee: Agent

function api(agent: Agent, method: string, path: string, body?: unknown, origin = BASE) {
  return request(`/api/contacts${path}`, {
    method,
    headers: {
      origin,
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

async function groupsOf(agent: Agent): Promise<{ id: string, name: string, members: { email: string, alias: string | null }[] }[]> {
  return (await ok(api(agent, 'GET', ''))).groups
}

async function newGroup(agent: Agent, name: string, members: Agent[]): Promise<string> {
  const { id } = await ok(api(agent, 'POST', '/groups', { name }))
  await ok(api(agent, 'PUT', `/groups/${id}/members`, {
    contactIds: members.map(m => m.userId),
  }))
  return id
}

async function code(res: Response | Promise<Response>): Promise<string> {
  const awaited = await res
  expect(awaited.status).toBe(409)
  return (await awaited.json() as { code: string }).code
}

beforeAll(async () => {
  ada = await connectAgent('ada@groups.test', 'Ada')
  ben = await connectAgent('ben@groups.test', 'Ben Lund')
  cyd = await connectAgent('cyd@groups.test', 'Cyd')
  dee = await connectAgent('dee@groups.test', 'Dee')
  await makeContacts(ada, ben)
  await makeContacts(ada, cyd)
  await db.update(contact).set({ alias: 'Ben compta' }).where(and(eq(contact.ownerId, ada.userId), eq(contact.contactId, ben.userId)))
})

describe('contact groups', () => {
  it('are created, filled, renamed and deleted on the web, and seen by their owner only', async () => {
    const id = await newGroup(ada, '  L\'équipe ', [ben, cyd])
    expect(await groupsOf(ada)).toEqual([
      {
        id,
        name: 'L\'équipe',
        members: [
          {
            id: ben.userId,
            name: 'Ben Lund',
            email: ben.email,
            alias: 'Ben compta',
          },
          {
            id: cyd.userId,
            name: 'Cyd',
            email: cyd.email,
            alias: null,
          },
        ],
      },
    ])
    expect(await groupsOf(ben)).toEqual([])

    expect(await ok(api(ada, 'PATCH', `/groups/${id}`, { name: 'The team' }))).toEqual({ id, name: 'The team' })
    expect((await api(ada, 'POST', '/groups', { name: 'x' }, 'https://evil.example')).status).toBe(403)
    expect(await code(api(ben, 'PATCH', `/groups/${id}`, { name: 'Mine' }))).toBe('group_not_found')
    expect(await code(api(ben, 'DELETE', `/groups/${id}`))).toBe('group_not_found')
    await ok(api(ada, 'DELETE', `/groups/${id}`))
    expect(await groupsOf(ada)).toEqual([])
  })

  it('never share a name with a contact or another group, ignoring accents and case', async () => {
    await newGroup(ada, 'Famille', [])
    expect(await code(api(ada, 'POST', '/groups', { name: 'FAMÍLLE' }))).toBe('group_name_taken')
    expect(await code(api(ada, 'POST', '/groups', { name: 'ben compta' }))).toBe('group_name_taken')
    expect(await code(api(ada, 'POST', '/groups', { name: 'Ben Lund' }))).toBe('group_name_taken')
    expect(await code(api(ada, 'POST', '/groups', { name: '  ' }))).toBe('group_name_empty')
    expect(await code(api(ada, 'POST', '/groups', { name: 'a@b' }))).toBe('group_name_characters')
    // The other way round: a contact cannot be given a group's name.
    const alias = await api(ada, 'PATCH', `/people/${cyd.userId}`, { alias: 'famille' })
    expect(await code(alias)).toBe('alias_is_group')
  })

  it('only hold the owner\'s contacts, 50 at most', async () => {
    const id = await newGroup(ada, 'Strangers', [])
    expect(await code(api(ada, 'PUT', `/groups/${id}/members`, {
      contactIds: [dee.userId],
    }))).toBe('not_a_contact')
    const many = Array.from({ length: 51 }, (_, i) => `x${i}`)
    expect(await code(api(ada, 'PUT', `/groups/${id}/members`, { contactIds: many }))).toBe('group_too_big')
  })

  it('send to every member under the group\'s exact name, which recipients never see', async () => {
    await newGroup(ada, 'Projet Lune', [ben, cyd])
    const sent = await ada.call('send_message', {
      to: ['projet lune', ben.email],
      subject: 'Kickoff',
      body: 'x',
    })
    expect(sent.isError, sent.text).toBe(false)
    expect(sent.text).toContain('Sent to your user\'s group "Projet Lune" (2 members)')
    expect(sent.text.match(/: delivered/g)).toHaveLength(2)

    const id = sent.text.match(/msg_[0-9a-z]{16}/)![0]
    const read = (await cyd.call('read_message', { id })).text
    expect(read).toContain(ben.email)
    expect(read).not.toContain('Projet Lune')

    // Leading words resolve contacts, never groups.
    expect((await ada.call('send_message', {
      to: ['Projet'],
      subject: 'x',
      body: 'x',
    })).text).toContain('no contact named "Projet"')
    expect((await ada.call('list_contacts')).text).toContain('- "Projet Lune": Ben compta (Ben Lund <ben@groups.test>), Cyd <cyd@groups.test>')
  })

  it('refuse an empty group, and a name a contact took since', async () => {
    await newGroup(ada, 'Vide', [])
    expect((await ada.call('send_message', {
      to: ['Vide'],
      subject: 'x',
      body: 'x',
    })).text).toContain('group "Vide" has no members yet')

    await newGroup(ada, 'Cyd team', [cyd])
    await db.update(user).set({ name: 'Cyd Team' }).where(eq(user.id, cyd.userId))
    const clash = await ada.call('send_message', {
      to: ['cyd team'],
      subject: 'x',
      body: 'x',
    })
    expect(clash.isError).toBe(true)
    expect(clash.text).toContain('is both your user\'s group "Cyd team" and the contact')
    await db.update(user).set({ name: 'Cyd' }).where(eq(user.id, cyd.userId))
  })

  it('count members toward the 50 recipients of a message', async () => {
    const extra = Array.from({ length: 50 }, (_, i) => ({
      id: `grp_user_${i}`,
      name: `Member ${i}`,
      email: `m${i}@groups.test`,
      emailVerified: true,
    }))
    await db.insert(user).values(extra)
    await db.insert(contact).values(extra.flatMap(u => [
      { ownerId: ada.userId, contactId: u.id },
      { ownerId: u.id, contactId: ada.userId },
    ]))
    const { id } = await ok(api(ada, 'POST', '/groups', { name: 'Big' }))
    await ok(api(ada, 'PUT', `/groups/${id}/members`, {
      contactIds: extra.map(u => u.id),
    }))

    expect((await ada.call('send_message', {
      to: ['Big'],
      subject: 'x',
      body: 'x',
    })).isError).toBe(false)
    const over = await ada.call('send_message', {
      to: ['Big', ben.email],
      subject: 'x',
      body: 'x',
    })
    expect(over.isError).toBe(true)
    expect(over.text).toContain('with the group "Big" (50), that makes 51 recipients, the limit is 50')
  })

  it('lose a member who stops being a contact, and cannot be changed by an agent', async () => {
    const id = await newGroup(ada, 'Leaving', [ben])
    await ok(api(ada, 'DELETE', `/people/${ben.userId}`))
    expect(await db.select().from(contactGroupMember).where(eq(contactGroupMember.groupId, id))).toEqual([])

    const { tools } = await jsonRpcResult(await mcpCall(ada.token, 'tools/list'))
    expect(tools.map((tool: { name: string }) => tool.name).filter((name: string) => /group|member/.test(name))).toEqual([])
  })
})
