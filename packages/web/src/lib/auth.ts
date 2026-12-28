import { oauthProviderClient } from '@better-auth/oauth-provider/client'
import { magicLinkClient } from 'better-auth/client/plugins'
import { createAuthClient } from 'better-auth/vue'

// oauthProviderClient forwards the signed OAuth query of the current page (sign-in, consent) to the server.
export const authClient = createAuthClient({
  baseURL: window.location.origin,
  plugins: [
    magicLinkClient(),
    oauthProviderClient(),
  ],
})

export interface SessionUser {
  email: string
  name: string
  /** better-auth's admin plugin: "admin" for the operator, set by hand in the database. */
  role?: string | null
}

export function isAdmin(user: SessionUser | null): boolean {
  return (user?.role ?? '').split(',').map(r => r.trim()).includes('admin')
}

let current: SessionUser | null | undefined

export async function currentUser(): Promise<SessionUser | null> {
  if (current === undefined) {
    const { data } = await authClient.getSession()
    current = data?.user ?? null
  }
  return current
}

/** Updates the cached user after a change made through the API (the name, from settings or consent). */
export function setCurrentUser(user: SessionUser): void {
  current = user
}

export async function signOut(): Promise<void> {
  await authClient.signOut()
  current = null
}

/** True when the page was opened by the OAuth authorize endpoint (an agent is connecting). */
export function hasSignedOAuthQuery(): boolean {
  return new URLSearchParams(window.location.search).has('sig')
}

/**
 * Where the magic link lands: back to the authorize endpoint when an agent is connecting, so the flow
 * resumes with the new session (the link may open in another tab, which loses the signed page state).
 */
export function magicLinkCallback(fallback: string): string {
  if (!hasSignedOAuthQuery())
    return fallback
  const params = new URLSearchParams(window.location.search)
  for (const key of ['sig', 'exp', 'ba_param', 'ba_iat'])
    params.delete(key)
  return `/api/auth/oauth2/authorize?${params}`
}
