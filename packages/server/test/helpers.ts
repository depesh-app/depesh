import { createHash, randomBytes } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { expect } from 'vitest'
import { app } from '../src/app.ts'
import { db } from '../src/db/index.ts'
import { contact, user, userSettings } from '../src/db/schemas/index.ts'
import { MCP_RESOURCE } from '../src/lib/env.ts'
import { sentMails } from './mail-capture.ts'

export const BASE = 'http://localhost:5185'
export const REDIRECT_URI = 'http://127.0.0.1:33418/callback'

export async function request(path: string, init: RequestInit = {}): Promise<Response> {
  return app.fetch(new Request(new URL(path, BASE), init))
}

export function cookiesOf(res: Response): string {
  return res.headers.getSetCookie().map(cookie => cookie.split(';')[0]).join('; ')
}

export async function signIn(email: string): Promise<string> {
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

export async function registerClient(): Promise<string> {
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
  return (await registered.json() as { client_id: string }).client_id
}

export function pkce(): { verifier: string, challenge: string } {
  const verifier = randomBytes(32).toString('base64url')
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') }
}

export function authorizeQuery(clientId: string, challenge: string): URLSearchParams {
  return new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: REDIRECT_URI,
    scope: 'openid inbox offline_access',
    state: 'xyz',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    resource: MCP_RESOURCE,
  })
}

export async function mcpCall(token: string, method: string, params: Record<string, unknown> = {}) {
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

export async function jsonRpcResult(res: Response): Promise<any> {
  const body = await res.text()
  // Streamable HTTP may answer as SSE: take the data line.
  const json = body.startsWith('{') ? body : body.split('\n').find(line => line.startsWith('data:'))!.slice(5)
  return JSON.parse(json).result
}

export interface Agent {
  userId: string
  email: string
  token: string
  /** Web session cookie of the account. */
  cookie: string
  call: (tool: string, args?: Record<string, unknown>) => Promise<{ text: string, isError: boolean }>
}

/**
 * Signs `email` in, runs the whole OAuth flow for a fresh client, and returns an agent holding its access token.
 * The account is billing-exempt unless `exempt` is false: only the billing tests deal with subscriptions.
 */
export async function connectAgent(email: string, name = '', { exempt = true } = {}): Promise<Agent> {
  const clientId = await registerClient()
  const cookie = await signIn(email)
  const { verifier, challenge } = pkce()
  const toConsent = await request(`/api/auth/oauth2/authorize?${authorizeQuery(clientId, challenge)}`, { headers: { cookie, accept: 'text/html' }, redirect: 'manual' })
  const consentUrl = new URL(toConsent.headers.get('location')!, BASE)
  const consent = await request('/api/auth/oauth2/consent', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'origin': BASE, cookie },
    body: JSON.stringify({ accept: true, oauth_query: consentUrl.search.slice(1) }),
  })
  const callback = new URL((await consent.json() as { url: string }).url)
  const tokenRes = await request('/api/auth/oauth2/token', {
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
  expect(tokenRes.status).toBe(200)
  const { access_token: token } = await tokenRes.json() as { access_token: string }

  const [account] = await db.update(user).set({ name }).where(eq(user.email, email)).returning({ id: user.id })
  await db.insert(userSettings).values({ userId: account!.id, billingExempt: exempt }).onConflictDoUpdate({ target: userSettings.userId, set: { billingExempt: exempt } })
  return {
    userId: account!.id,
    email,
    token,
    cookie,
    call: async (tool, args = {}) => {
      const result = await jsonRpcResult(await mcpCall(token, 'tools/call', { name: tool, arguments: args }))
      return { text: result.content.map((c: { text: string }) => c.text).join('\n'), isError: result.isError === true }
    },
  }
}

export async function makeContacts(a: Agent, b: Agent): Promise<void> {
  await db.insert(contact).values([{ ownerId: a.userId, contactId: b.userId }, { ownerId: b.userId, contactId: a.userId }])
}
