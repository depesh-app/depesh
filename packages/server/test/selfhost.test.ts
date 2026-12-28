import type { Agent } from './helpers.ts'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { BASE, connectAgent, jsonRpcResult, makeContacts, mcpCall, request } from './helpers.ts'

// A self-hosted instance: set before any import reads the env.
vi.hoisted(() => {
  process.env.DEPESH_CLOUD = 'false'
})

let ada: Agent
let ben: Agent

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

beforeAll(async () => {
  ada = await connectAgent('ada@selfhost.test', 'Ada', { exempt: false })
  ben = await connectAgent('ben@selfhost.test', 'Ben', { exempt: false })
  await makeContacts(ada, ben)
})

describe('a self-hosted instance', () => {
  it('sells nothing: everyone is covered', async () => {
    const billing = await (await api(ada, 'GET', '/api/billing')).json()
    expect(billing).toMatchObject({
      enabled: false,
      covered: true,
      exempt: false,
      subscription: null,
    })
  })

  it('lets anyone start conversations, write to strangers, make groups and invite a team', async () => {
    expect((await ada.call('send_message', {
      to: [ben.email],
      subject: 'Brief',
      body: 'Hi',
    })).isError).toBe(false)
    expect((await ada.call('send_message', {
      to: ['new@selfhost.test'],
      subject: 'Hello',
      body: 'x',
    })).isError).toBe(false)
    expect((await api(ada, 'POST', '/api/contacts/groups', { name: 'Friends' })).status).toBe(200)
    expect((await api(ada, 'POST', '/api/team', { name: 'Acme' })).status).toBe(200)
    expect((await api(ada, 'POST', '/api/team/invitations', { email: ben.email })).status).toBe(200)
  })

  it('does not tell agents about subscriptions', async () => {
    const { tools } = await jsonRpcResult(await mcpCall(ada.token, 'tools/list'))
    const send = tools.find((tool: { name: string }) => tool.name === 'send_message')
    expect(send.description).not.toMatch(/subscription/i)
  })

  it('loads nothing from depesh\'s own services and takes no Polar webhooks', async () => {
    const csp = (await request('/health')).headers.get('content-security-policy')!
    expect(csp).not.toContain('sonar.jorisgallot.dev')
    expect((await request('/api/auth/polar/webhooks', { method: 'POST', body: '{}' })).status).toBe(404)
  })
})
