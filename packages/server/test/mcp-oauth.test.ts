import { describe, expect, it } from 'vitest'
import { MCP_RESOURCE } from '../src/lib/env.ts'
import { authorizeQuery, BASE, jsonRpcResult, mcpCall, pkce, REDIRECT_URI, registerClient, request, signIn } from './helpers.ts'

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
    const res = await request('/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    })
    expect(res.status).toBe(401)
    expect(res.headers.get('www-authenticate')).toContain(`resource_metadata="${BASE}/.well-known/oauth-protected-resource/mcp"`)
  })
})

describe('mcp authorization flow', () => {
  it('registers a client, signs in by magic link, consents and calls a tool', async () => {
    const clientId = await registerClient()

    const cookie = await signIn('paul@example.com')
    expect(cookie).toContain('session_token')

    const { verifier, challenge } = pkce()
    const toConsent = await request(`/api/auth/oauth2/authorize?${authorizeQuery(clientId, challenge)}`, {
      headers: { cookie, accept: 'text/html' },
      redirect: 'manual',
    })
    const consentUrl = new URL(toConsent.headers.get('location')!, BASE)
    expect(consentUrl.pathname).toBe('/consent')

    const consent = await request('/api/auth/oauth2/consent', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'origin': BASE, cookie },
      body: JSON.stringify({
        accept: true,
        oauth_query: consentUrl.search.slice(1),
      }),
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
