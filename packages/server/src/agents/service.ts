import { and, desc, eq, max } from 'drizzle-orm'
import { db } from '../db/index.ts'
import { oauthAccessToken, oauthClient, oauthConsent, oauthRefreshToken } from '../db/schemas/index.ts'
import { UserError } from '../lib/errors.ts'
import { cleanName } from '../lib/text.ts'

export interface ConnectedAgent {
  clientId: string
  /** Chosen by the client itself: never proof of who it is. */
  name: string
  /** CIMD: the host serving the client's metadata. Otherwise the host of its redirect URI, which proves nothing. */
  domain: string
  verified: boolean
  connectedAt: Date
  /** Last token refresh: agents refresh about hourly while in use. Null before the first one. */
  lastActiveAt: Date | null
}

function hostOf(value: string): string | null {
  try {
    const url = new URL(value)
    return url.hostname || url.protocol.replace(/:$/, '')
  }
  catch {
    return null
  }
}

export function describeClient(row: { clientId: string, clientDiscoveryId: string | null, redirectUris: string[] }): { domain: string, verified: boolean } {
  // A CIMD client id is the https URL of its metadata, fetched by the server: its host is verified.
  if (row.clientDiscoveryId && row.clientId.startsWith('https://')) {
    const host = hostOf(row.clientId)
    if (host)
      return { domain: host, verified: true }
  }
  return { domain: row.redirectUris.map(hostOf).find(Boolean) ?? '', verified: false }
}

export async function listAgents(userId: string): Promise<ConnectedAgent[]> {
  const rows = await db.select({
    clientId: oauthConsent.clientId,
    connectedAt: oauthConsent.createdAt,
    name: oauthClient.name,
    clientDiscoveryId: oauthClient.clientDiscoveryId,
    redirectUris: oauthClient.redirectUris,
  })
    .from(oauthConsent)
    .innerJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId))
    .where(eq(oauthConsent.userId, userId))
    .orderBy(desc(oauthConsent.createdAt))

  const activity = await db.select({
    clientId: oauthRefreshToken.clientId,
    last: max(oauthRefreshToken.createdAt),
  })
    .from(oauthRefreshToken)
    .where(eq(oauthRefreshToken.userId, userId))
    .groupBy(oauthRefreshToken.clientId)
  const lastOf = new Map(activity.map(row => [row.clientId, row.last]))

  return rows.map((row) => {
    const { domain, verified } = describeClient(row)
    return {
      clientId: row.clientId,
      name: cleanName(row.name ?? '') || domain,
      domain,
      verified,
      connectedAt: row.connectedAt,
      lastActiveAt: lastOf.get(row.clientId) ?? null,
    }
  })
}

/**
 * Disconnects an agent: its consent goes, so does every token it holds for the user. Access tokens are JWTs checked
 * without the database, so /mcp also requires the consent (`hasGrant`) to cut the agent off at once.
 */
export async function revokeAgent(userId: string, clientId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const removed = await tx.delete(oauthConsent)
      .where(and(eq(oauthConsent.userId, userId), eq(oauthConsent.clientId, clientId)))
      .returning({ id: oauthConsent.id })
    if (!removed.length)
      throw new UserError('This agent is not connected.', 'agent_not_found')
    await tx.delete(oauthAccessToken).where(and(eq(oauthAccessToken.userId, userId), eq(oauthAccessToken.clientId, clientId)))
    await tx.delete(oauthRefreshToken).where(and(eq(oauthRefreshToken.userId, userId), eq(oauthRefreshToken.clientId, clientId)))
  })
}

/** Whether the user still allows this client: false once revoked or once the account is gone. */
export async function hasGrant(userId: string, clientId: string): Promise<boolean> {
  const [row] = await db.select({ id: oauthConsent.id })
    .from(oauthConsent)
    .where(and(eq(oauthConsent.userId, userId), eq(oauthConsent.clientId, clientId)))
    .limit(1)
  return Boolean(row)
}
