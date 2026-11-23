import { createHash, randomBytes } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { app } from '../src/app.ts'
import { MCP_RESOURCE } from '../src/lib/env.ts'

const sentMails = vi.hoisted(() => [] as { to: string, text: string }[])
vi.mock('../src/lib/mailer.ts', () => ({
  sendMail: (mail: { to: string, text: string }) => sentMails.push(mail),
  deliverMail: async () => true,
}))

const BASE = 'http://localhost:5185'
const REDIRECT_URI = 'http://127.0.0.1:33418/callback'

function request(path: string, init: RequestInit = {}) {
  return app.fetch(new Request(new URL(path, BASE), init))
}

function cookiesOf(res: Response): string {
  return res.headers.getSetCookie().map(cookie => cookie.split(';')[0]).join('; ')
}

async function signIn(email: string): Promise<string> {
  const res = await request('/api/auth/sign-in/magic-link', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'origin': BASE },
    body: JSON.stringify({ email, callbackURL: '/' }),
  })
  expect(res.status).toBe(200)
  const link = sentMails.findLast(mail => mail.to === email)?.text.match(/https?:\/\/\S+/)?.[0]
  expect(link).toBeDefined()
  const verified = await request(link!, { redirect: 'manual' })
  return cookiesOf(verified)
}

async function mcpCall(token: string, method: string, params: Record<string, unknown> = {}) {
  return request('/mcp', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'accept': 'application/json, text/event-stream',
      'authorization': `Bearer ${token}`,
      'mcp-protocol-version': '2025-06-18',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
}

async function jsonRpcResult(res: Response): Promise<any> {
  const body = await res.text()
  // Streamable HTTP may answer as SSE: take the data line.
  const json = body.startsWith('{') ? body : body.split('\n').find(line => line.startsWith('data:'))!.slice(5)
  return JSON.parse(json).result
}

describe('oauth discovery', () => {
  it('serves protected resource metadata pointing at the issuer', async () => {
    const res = await request('/.well-known/oauth-protected-resource/mcp')
    expect(await res.json()).toMatchObject({
      resource: MCP_RESOURCE,
      authorization_servers: [`${BASE}/api/auth`],
      scopes_supported: ['inbox'],
    })
  })

  it('advertises what Claude and ChatGPT need from the authorization server', async () => {
    const res = await request('/.well-known/oauth-authorization-server/api/auth')
    const metadata = await res.json() as { token_endpoint_auth_methods_supported: string[], registration_endpoint: string }
    expect(metadata).toMatchObject({
      issuer: `${BASE}/api/auth`,
      client_id_metadata_document_supported: true,
      code_challenge_methods_supported: ['S256'],
      authorization_response_iss_parameter_supported: true,
    })
    expect(metadata.token_endpoint_auth_methods_supported).toContain('none')
    expect(metadata.registration_endpoint).toBe(`${BASE}/api/auth/oauth2/register`)
  })

  it('challenges unauthenticated MCP requests with a 401', async () => {
    const res = await request('/mcp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
    expect(res.status).toBe(401)
    expect(res.headers.get('www-authenticate')).toContain(`resource_metadata="${BASE}/.well-known/oauth-protected-resource/mcp"`)
  })
})

describe('mcp authorization flow', () => {
  it('registers a client, signs in by magic link, consents and calls a tool', async () => {
    const registered = await request('/api/auth/oauth2/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        client_name: 'Test agent',
        redirect_uris: [REDIRECT_URI],
        token_endpoint_auth_method: 'none',
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
      }),
    })
    expect(registered.status).toBe(201)
    const { client_id: clientId } = await registered.json() as { client_id: string }

    const cookie = await signIn('paul@example.com')
    expect(cookie).toContain('session_token')

    const verifier = randomBytes(32).toString('base64url')
    const challenge = createHash('sha256').update(verifier).digest('base64url')
    const authorize = new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: REDIRECT_URI,
      scope: 'openid inbox offline_access',
      state: 'xyz',
      code_challenge: challenge,
      code_challenge_method: 'S256',
      resource: MCP_RESOURCE,
    })
    const toConsent = await request(`/api/auth/oauth2/authorize?${authorize}`, { headers: { cookie, accept: 'text/html' }, redirect: 'manual' })
    const consentUrl = new URL(toConsent.headers.get('location')!, BASE)
    expect(consentUrl.pathname).toBe('/consent')

    const consent = await request('/api/auth/oauth2/consent', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'origin': BASE, cookie },
      body: JSON.stringify({ accept: true, oauth_query: consentUrl.search.slice(1) }),
    })
    const { url } = await consent.json() as { url: string }
    const callback = new URL(url)
    expect(callback.origin + callback.pathname).toBe(REDIRECT_URI)
    expect(callback.searchParams.get('state')).toBe('xyz')

    const token = await request('/api/auth/oauth2/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: callback.searchParams.get('code')!,
        redirect_uri: REDIRECT_URI,
        client_id: clientId,
        code_verifier: verifier,
        resource: MCP_RESOURCE,
      }),
    })
    expect(token.status).toBe(200)
    const { access_token: accessToken, refresh_token: refreshToken } = await token.json() as { access_token: string, refresh_token: string }
    expect(refreshToken).toBeTruthy()

    const tools = await jsonRpcResult(await mcpCall(accessToken, 'tools/list'))
    expect(tools.tools.map((tool: { name: string }) => tool.name)).toContain('whoami')

    const whoami = await jsonRpcResult(await mcpCall(accessToken, 'tools/call', { name: 'whoami', arguments: {} }))
    expect(whoami.content[0].text).toContain('paul@example.com')
  })
})
