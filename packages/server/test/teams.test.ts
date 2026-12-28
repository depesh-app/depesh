import type { Agent } from './helpers.ts'
import { and, eq } from 'drizzle-orm'
import { beforeAll, describe, expect, it } from 'vitest'
import { deleteAccount } from '../src/account/service.ts'
import { db } from '../src/db/index.ts'
import { contact, contactBlock, member, organization } from '../src/db/schemas/index.ts'
import { BASE, connectAgent, makeContacts, request } from './helpers.ts'
import { sentMails } from './mail-capture.ts'

let owner: Agent
let ben: Agent
let cyd: Agent
let dee: Agent
let eve: Agent

function api(agent: Agent, method: string, path: string, body?: unknown, origin = BASE) {
  return request(`/api/team${path}`, {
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

async function code(res: Response | Promise<Response>): Promise<string> {
  const awaited = await res
  expect(awaited.status, await awaited.clone().text()).toBe(409)
  return (await awaited.json() as { code: string }).code
}

/** Invites the agent's address and returns the invitation id from the mail it got. */
async function invite(from: Agent, to: Agent): Promise<string> {
  await ok(api(from, 'POST', '/invitations', {
    email: to.email.toUpperCase(),
  }))
  const link = sentMails.findLast(mail => mail.to === to.email)?.text.match(/\/team\/invite\/(\S+)/)
  expect(link).toBeTruthy()
  return link![1]!
}

async function contactRows(agent: Agent) {
  return db.select({ contactId: contact.contactId, organizationId: contact.organizationId }).from(contact).where(eq(contact.ownerId, agent.userId))
}

beforeAll(async () => {
  owner = await connectAgent('owner@teams.test', 'Olga')
  ben = await connectAgent('ben@teams.test', 'Ben')
  cyd = await connectAgent('cyd@teams.test', 'Cyd')
  dee = await connectAgent('dee@teams.test', 'Dee')
  eve = await connectAgent('eve@teams.test', 'Eve')
  // Olga and Cyd were contacts before the team: that pair must outlive it.
  await makeContacts(owner, cyd)
})

describe('teams', () => {
  it('are created once per person, on the web only', async () => {
    expect(await ok(api(owner, 'GET', ''))).toEqual({ team: null })
    expect(await code(api(owner, 'POST', '', { name: '  ' }))).toBe('team_name_empty')
    expect((await api(owner, 'POST', '', { name: 'Acme' }, 'https://evil.example')).status).toBe(403)
    const team = await ok(api(owner, 'POST', '', { name: ' Acme ' }))
    expect(team).toMatchObject({ name: 'Acme', role: 'owner' })
    expect(await code(api(owner, 'POST', '', { name: 'Other' }))).toBe('team_already_in_one')
    expect(await ok(api(owner, 'PATCH', '', { name: 'Acme studio' }))).toMatchObject({ name: 'Acme studio' })

    // The plugin's own routes are closed: they would skip team contacts.
    const direct = await request('/api/auth/organization/create', {
      method: 'POST',
      headers: { 'origin': BASE, 'cookie': ben.cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Side door', slug: 'side-door' }),
    })
    expect(direct.status).toBe(404)
  })

  it('mails invitations, and only the invited account can answer', async () => {
    const id = await invite(owner, ben)
    const mail = sentMails.findLast(m => m.to === ben.email)!
    expect(mail.kind).toBe('team-invitation')
    expect(mail.subject).toBe('Olga invited you to the "Acme studio" team on depesh')
    expect(await code(api(owner, 'POST', '/invitations', { email: ben.email }))).toBe('team_already_invited')
    expect(await code(api(owner, 'POST', '/invitations', { email: 'nope' }))).toBe('not_an_email')

    const view = await ok(api(owner, 'GET', ''))
    expect(view.team.invitations).toEqual([
      expect.objectContaining({ id, email: ben.email }),
    ])
    expect(await code(api(cyd, 'GET', `/invitations/${id}`))).toBe('team_invitation_other_address')
    expect(await code(api(cyd, 'POST', `/invitations/${id}/accept`))).toBe('team_invitation_other_address')
    expect(await ok(api(ben, 'GET', `/invitations/${id}`))).toMatchObject({
      team: 'Acme studio',
      inviter: { name: 'Olga', email: owner.email },
      currentTeam: null,
    })

    const joined = await ok(api(ben, 'POST', `/invitations/${id}/accept`))
    expect(joined).toMatchObject({ name: 'Acme studio', role: 'member' })
    expect(await code(api(ben, 'GET', `/invitations/${id}`))).toBe('team_invitation_invalid')
    // Members cannot invite, rename or delete.
    expect(await code(api(ben, 'POST', '/invitations', { email: dee.email }))).toBe('team_owner_only')
    expect(await code(api(ben, 'DELETE', ''))).toBe('team_owner_only')
  })

  it('makes every member a contact of the others, tagged with the team, unless a block stands between them', async () => {
    // Dee blocked Ben: they stay apart inside the team.
    await db.insert(contactBlock).values({ blockerEmail: dee.email, blockedEmail: ben.email })
    await ok(api(cyd, 'POST', `/invitations/${await invite(owner, cyd)}/accept`))
    await ok(api(dee, 'POST', `/invitations/${await invite(owner, dee)}/accept`))

    const team = await ok(api(owner, 'GET', ''))
    expect(team.team.members.map((m: { email: string, role: string }) => [m.email, m.role])).toEqual([
      [owner.email, 'owner'],
      [ben.email, 'member'],
      [cyd.email, 'member'],
      [dee.email, 'member'],
    ])
    const ownerContacts = await contactRows(owner)
    expect(ownerContacts.find(c => c.contactId === cyd.userId)?.organizationId).toBeNull()
    expect(ownerContacts.find(c => c.contactId === ben.userId)?.organizationId).toBe(team.team.id)
    expect((await contactRows(ben)).map(c => c.contactId).sort()).toEqual([owner.userId, cyd.userId].sort())
    expect((await contactRows(dee)).map(c => c.contactId).sort()).toEqual([owner.userId, cyd.userId].sort())

    const listed = await request('/api/contacts', {
      headers: { cookie: owner.cookie },
    }).then(r => r.json()) as { contacts: { email: string, fromTeam: boolean }[] }
    expect(listed.contacts.map(c => [c.email, c.fromTeam])).toEqual([
      [ben.email, true],
      [cyd.email, false],
      [dee.email, true],
    ])
  })

  it('lets agents write to the team by its exact name', async () => {
    const contacts = await ben.call('list_contacts')
    expect(contacts.text).toContain('Your user\'s team: "Acme studio"')
    const sent = await ben.call('send_message', {
      to: ['acme STUDIO'],
      subject: 'Hello team',
      body: 'Hi all',
    })
    expect(sent.isError, sent.text).toBe(false)
    expect(sent.text).toContain('Sent to your user\'s team "Acme studio" (2 members)')
    expect(sent.text).toContain(owner.email)
    expect(sent.text).toContain(cyd.email)
    expect(sent.text).not.toContain(dee.email)
    // Leading words never match a team.
    expect((await ben.call('send_message', {
      to: ['Acme'],
      subject: 'x',
      body: 'x',
    })).isError).toBe(true)
  })

  it('refuses a group named like the team, and reports a clash with a contact\'s name', async () => {
    const group = await request('/api/contacts/groups', {
      method: 'POST',
      headers: { 'origin': BASE, 'cookie': cyd.cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'ACME studio' }),
    })
    expect(await code(group)).toBe('group_name_taken')
    await db.update(contact).set({ alias: 'Acme studio' }).where(and(eq(contact.ownerId, cyd.userId), eq(contact.contactId, dee.userId)))
    const sent = await cyd.call('send_message', {
      to: ['Acme studio'],
      subject: 'x',
      body: 'x',
    })
    expect(sent.isError).toBe(true)
    expect(sent.text).toContain('is both your user\'s team and the contact')
    await db.update(contact).set({ alias: null }).where(and(eq(contact.ownerId, cyd.userId), eq(contact.contactId, dee.userId)))
  })

  it('ends the team\'s contacts when someone leaves or is removed, and keeps the ones made before', async () => {
    expect(await code(api(owner, 'POST', '/leave'))).toBe('team_owner_leave')
    await ok(api(dee, 'POST', '/leave'))
    expect(await contactRows(dee)).toEqual([])
    expect((await contactRows(owner)).map(c => c.contactId)).not.toContain(dee.userId)

    expect(await code(api(ben, 'DELETE', `/members/${cyd.userId}`))).toBe('team_owner_only')
    await ok(api(owner, 'DELETE', `/members/${cyd.userId}`))
    expect(await code(api(owner, 'DELETE', `/members/${cyd.userId}`))).toBe('team_not_member')
    // Olga and Cyd were contacts before: still are. Ben and Cyd only through the team: no longer.
    expect((await contactRows(cyd)).map(c => c.contactId)).toEqual([owner.userId])
    expect((await contactRows(ben)).map(c => c.contactId)).toEqual([owner.userId])
  })

  it('cannot join a second team, and never mails someone who blocked the inviter', async () => {
    const other = await connectAgent('other-owner@teams.test', 'Otto')
    await ok(api(other, 'POST', '', { name: 'Beta' }))
    await ok(api(other, 'POST', '/invitations', { email: ben.email }))
    const id = sentMails.findLast(m => m.to === ben.email)!.text.match(/\/team\/invite\/(\S+)/)![1]!
    expect(await ok(api(ben, 'GET', `/invitations/${id}`))).toMatchObject({ currentTeam: 'Acme studio' })
    expect(await code(api(ben, 'POST', `/invitations/${id}/accept`))).toBe('team_already_in_one')
    await ok(api(ben, 'POST', `/invitations/${id}/decline`))

    await db.insert(contactBlock).values({ blockerEmail: eve.email, blockedEmail: other.email })
    const before = sentMails.length
    expect(await ok(api(other, 'POST', '/invitations', { email: eve.email }))).toMatchObject({ email: eve.email })
    expect(sentMails.slice(before).filter(m => m.to === eve.email)).toEqual([])
  })

  it('goes with its owner\'s account, and its contacts with it', async () => {
    const [team] = await db.select({ id: member.organizationId }).from(member).where(eq(member.userId, owner.userId))
    await deleteAccount(owner.userId)
    expect(await db.select().from(organization).where(eq(organization.id, team!.id))).toEqual([])
    expect(await ok(api(ben, 'GET', ''))).toEqual({ team: null })
    expect(await contactRows(ben)).toEqual([])
  })
})
