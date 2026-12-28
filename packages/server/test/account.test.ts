import type { Agent } from './helpers.ts'
import { Buffer } from 'node:buffer'
import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { beforeAll, describe, expect, it } from 'vitest'
import { db } from '../src/db/index.ts'
import { attachment, message, oauthClient, oauthConsent, oauthRefreshToken, user } from '../src/db/schemas/index.ts'
import { storage } from '../src/files/storage.ts'
import { signValue } from '../src/lib/signed.ts'
import { BASE, connectAgent, makeContacts, mcpCall, request } from './helpers.ts'
import { sentMails } from './mail-capture.ts'

function post(path: string, body: unknown, cookie?: string, origin = BASE) {
  return request(path, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin,
      ...(cookie
        ? { cookie }
        : {}),
    },
    body: JSON.stringify(body),
  })
}

async function agentsOf(agent: Agent) {
  const res = await request('/api/agents', {
    headers: { cookie: agent.cookie },
  })
  expect(res.status).toBe(200)
  return (await res.json() as { agents: { clientId: string, name: string, domain: string, verified: boolean, connectedAt: string, lastActiveAt: string | null }[] }).agents
}

async function stored(key: string): Promise<boolean> {
  try {
    const stream = await storage.get(key)
    await new Promise((resolve, reject) => stream.on('error', reject).on('end', resolve).resume())
    return true
  }
  catch {
    return false
  }
}

describe('connected agents', () => {
  let tia: Agent

  beforeAll(async () => {
    tia = await connectAgent('tia@agents.test', 'Tia')
  })

  it('lists the agents the user allowed, with an unverified domain for DCR clients', async () => {
    const [agent] = await agentsOf(tia)
    expect(agent).toEqual({
      clientId: expect.any(String),
      name: 'Test agent',
      domain: '127.0.0.1',
      verified: false,
      connectedAt: expect.any(String),
      lastActiveAt: expect.any(String),
    })
  })

  it('shows the host of a CIMD client id as verified', async () => {
    const clientId = 'https://agent.example/oauth/client.json'
    await db.insert(oauthClient).values({
      id: randomUUID(),
      clientId,
      clientDiscoveryId: 'cimd',
      name: 'Claude <script>',
      redirectUris: ['https://elsewhere.example/cb'],
      createdAt: new Date(),
    })
    await db.insert(oauthConsent).values({
      id: randomUUID(),
      clientId,
      userId: tia.userId,
      scopes: ['inbox'],
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    const agent = (await agentsOf(tia)).find(a => a.clientId === clientId)
    expect(agent).toMatchObject({
      name: 'Claude script',
      domain: 'agent.example',
      verified: true,
      lastActiveAt: null,
    })
  })

  it('revokes an agent at once: its access token stops working and its tokens are gone', async () => {
    const other = await connectAgent('tia@agents.test', 'Tia')
    const clientIdOf = (token: string) => JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString()).azp as string
    const first = (await agentsOf(tia)).find(a => a.clientId === clientIdOf(tia.token))
    expect((await mcpCall(tia.token, 'tools/list')).status).toBe(200)

    expect((await post('/api/agents/revoke', { clientId: first!.clientId }, tia.cookie, 'https://evil.example')).status).toBe(403)
    expect((await post('/api/agents/revoke', { clientId: first!.clientId }, other.cookie)).status).toBe(200)

    const refused = await mcpCall(tia.token, 'tools/list')
    expect(refused.status).toBe(401)
    expect(refused.headers.get('www-authenticate')).toContain(`resource_metadata="${BASE}/.well-known/oauth-protected-resource/mcp"`)
    expect(await db.select().from(oauthRefreshToken).where(eq(oauthRefreshToken.clientId, first!.clientId))).toEqual([])
    expect(await db.select().from(oauthConsent).where(eq(oauthConsent.clientId, first!.clientId))).toEqual([])
    // Another agent of the same account keeps working.
    expect((await mcpCall(other.token, 'tools/list')).status).toBe(200)

    const again = await post('/api/agents/revoke', { clientId: first!.clientId }, tia.cookie)
    expect(again.status).toBe(409)
    expect(await again.json()).toMatchObject({ code: 'agent_not_found' })
  })

  it('never revokes someone else\'s agent', async () => {
    const uma = await connectAgent('uma@agents.test', 'Uma')
    const [umaAgent] = await agentsOf(uma)
    expect((await post('/api/agents/revoke', { clientId: umaAgent!.clientId }, tia.cookie)).status).toBe(409)
    expect((await mcpCall(uma.token, 'tools/list')).status).toBe(200)
    expect((await request('/api/agents')).status).toBe(401)
  })
})

describe('account deletion', () => {
  let vic: Agent
  let wes: Agent

  beforeAll(async () => {
    vic = await connectAgent('vic@delete.test', 'Vic')
    wes = await connectAgent('wes@delete.test', 'Wes')
    await makeContacts(vic, wes)
  })

  function linkFor(email: string): string {
    const mail = sentMails.findLast(m => m.to === email && /deletion/.test(m.subject))
    expect(mail).toBeDefined()
    return mail!.text.match(/https?:\/\/\S+/)![0]
  }

  it('mails a confirmation link that names the account', async () => {
    expect((await post('/api/account/delete-request', {}, vic.cookie, 'https://evil.example')).status).toBe(403)
    expect((await post('/api/account/delete-request', {})).status).toBe(401)
    const res = await post('/api/account/delete-request', {}, vic.cookie)
    expect(await res.json()).toEqual({ ok: true, email: vic.email })
    const link = new URL(linkFor(vic.email))
    expect(link.pathname).toBe('/account/delete')
    expect(sentMails.findLast(m => m.to === vic.email)!.subject).toBe('Confirm the deletion of your depesh account')

    const check = await request(`/api/account/delete?token=${link.searchParams.get('token')}`)
    expect(await check.json()).toEqual({ email: vic.email })
  })

  it('refuses forged, expired and other-purpose tokens', async () => {
    const expired = signValue('delete-account', `${vic.userId}:${Math.floor(Date.now() / 1000) - 1}`)
    const otherPurpose = signValue('unsubscribe', `${vic.userId}:${Math.floor(Date.now() / 1000) + 600}`)
    for (const token of ['forged.token', expired, otherPurpose]) {
      const res = await post('/api/account/delete', { token })
      expect(res.status).toBe(409)
      expect(await res.json()).toMatchObject({ code: 'deletion_link_invalid' })
    }
    const token = new URL(linkFor(vic.email)).searchParams.get('token')
    expect((await post('/api/account/delete', { token }, undefined, 'https://evil.example')).status).toBe(403)
    expect(await db.select({ id: user.id }).from(user).where(eq(user.id, vic.userId))).toHaveLength(1)
  })

  it('deletes files from storage, then the account and everything it sent', async () => {
    const sent = await vic.call('send_message', {
      to: [wes.email],
      subject: 'Before leaving',
      body: 'x',
      files: [
        { path: 'a.txt', content: 'bye' },
      ],
    })
    expect(sent.isError, sent.text).toBe(false)
    const messageId = sent.text.match(/msg_[0-9a-z]{16}/)![0]
    const [file] = await db.select({ key: attachment.storageKey }).from(attachment).where(eq(attachment.messageId, messageId))
    expect(await stored(file!.key!)).toBe(true)
    const received = await wes.call('send_message', {
      to: [vic.email],
      subject: 'For Vic',
      body: 'x',
    })
    expect(received.isError).toBe(false)

    const token = new URL(linkFor(vic.email)).searchParams.get('token')
    // No session needed: the link may be opened in another browser.
    expect((await post('/api/account/delete', { token })).status).toBe(200)

    expect(await stored(file!.key!)).toBe(false)
    expect(await db.select().from(user).where(eq(user.id, vic.userId))).toEqual([])
    expect(await db.select().from(message).where(eq(message.id, messageId))).toEqual([])
    expect((await wes.call('list_inbox', { status: 'all' })).text).not.toContain('Before leaving')
    expect((await wes.call('list_contacts')).text).not.toContain(vic.email)
    expect((await mcpCall(vic.token, 'tools/list')).status).toBe(401)
    expect((await request('/api/settings', {
      headers: { cookie: vic.cookie },
    })).status).toBe(401)
    expect(sentMails.findLast(m => m.to === vic.email)!.subject).toBe('Your depesh account is deleted')

    expect((await post('/api/account/delete', { token })).status).toBe(409)
  })
})
