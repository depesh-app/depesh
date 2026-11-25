import { count, countDistinct, desc, eq, gt, sql } from 'drizzle-orm'
import { describeClient } from '../agents/service.ts'
import { intervalOf } from '../billing/plans.ts'
import { db } from '../db/index.ts'
import { contact, member, message, oauthClient, oauthConsent, organization, subscription, user } from '../db/schemas/index.ts'
import { hasAdminRole, hasRole } from './roles.ts'

// Counts only: the admin page never shows a message, a subject, a file name or a contact of anyone.

export interface Bucket {
  /** ISO date of the day or of the week's Monday. */
  start: string
  count: number
}

export interface AdminOverview {
  accounts: { total: number, last7Days: number, last30Days: number, withAgent: number }
  signupsPerWeek: Bucket[]
  messages: { last30Days: number, senders30Days: number, perDay: Bucket[] }
  contacts: number
  teams: { total: number, members: number }
  subscriptions: { trialing: number, active: number, paidSeats: number, monthlyRevenue: number }
  agents: { domain: string, verified: boolean, accounts: number }[]
}

// What a seat costs per month, in dollars: the Polar prices, yearly spread over twelve months.
const MONTHLY_SEAT_VALUE = { month: 9, year: 90 / 12 } as const

async function buckets(query: Promise<{ start: string, count: number }[]>): Promise<Bucket[]> {
  return (await query).map(row => ({ start: String(row.start).slice(0, 10), count: Number(row.count) }))
}

export async function adminOverview(): Promise<AdminOverview> {
  const [accounts] = await db.select({
    total: count(),
    last7Days: sql<number>`count(*) filter (where ${user.createdAt} > now() - interval '7 days')`.mapWith(Number),
    last30Days: sql<number>`count(*) filter (where ${user.createdAt} > now() - interval '30 days')`.mapWith(Number),
  }).from(user)
  const [withAgent] = await db.select({ n: countDistinct(oauthConsent.userId) }).from(oauthConsent)

  const week = sql`date_trunc('week', ${user.createdAt})`
  const signupsPerWeek = await buckets(db.select({ start: sql<string>`${week}::date::text`, count: sql<number>`count(*)`.mapWith(Number) })
    .from(user)
    .where(gt(user.createdAt, sql`now() - interval '12 weeks'`))
    .groupBy(week)
    .orderBy(week))

  const day = sql`date_trunc('day', ${message.createdAt})`
  const recent = gt(message.createdAt, sql`now() - interval '30 days'`)
  const [sent] = await db.select({ total: count(), senders: countDistinct(message.senderId) }).from(message).where(recent)
  const perDay = await buckets(db.select({ start: sql<string>`${day}::date::text`, count: sql<number>`count(*)`.mapWith(Number) })
    .from(message)
    .where(recent)
    .groupBy(day)
    .orderBy(day))

  const [pairs] = await db.select({ n: count() }).from(contact)
  const [teams] = await db.select({ n: count() }).from(organization)
  const [members] = await db.select({ n: count() }).from(member)

  const subs = await db.select({ status: subscription.status, seats: subscription.seats, productId: subscription.productId })
    .from(subscription)
    .where(sql`${subscription.status} in ('active', 'trialing')`)
  const paying = subs.filter(s => s.status === 'active')
  const monthlyRevenue = paying.reduce((sum, s) => sum + s.seats * MONTHLY_SEAT_VALUE[intervalOf(s.productId) ?? 'month'], 0)

  const consents = await db.select({ userId: oauthConsent.userId, clientId: oauthClient.clientId, clientDiscoveryId: oauthClient.clientDiscoveryId, redirectUris: oauthClient.redirectUris })
    .from(oauthConsent)
    .innerJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId))
  const byDomain = new Map<string, { domain: string, verified: boolean, users: Set<string> }>()
  for (const row of consents) {
    if (!row.userId)
      continue
    const { domain, verified } = describeClient(row)
    const key = `${domain}|${verified}`
    const entry = byDomain.get(key) ?? { domain, verified, users: new Set<string>() }
    entry.users.add(row.userId)
    byDomain.set(key, entry)
  }

  return {
    accounts: { total: accounts!.total, last7Days: accounts!.last7Days, last30Days: accounts!.last30Days, withAgent: withAgent?.n ?? 0 },
    signupsPerWeek,
    messages: { last30Days: sent?.total ?? 0, senders30Days: sent?.senders ?? 0, perDay },
    // One row per direction.
    contacts: Math.floor((pairs?.n ?? 0) / 2),
    teams: { total: teams?.n ?? 0, members: members?.n ?? 0 },
    subscriptions: {
      trialing: subs.length - paying.length,
      active: paying.length,
      paidSeats: paying.reduce((sum, s) => sum + s.seats, 0),
      monthlyRevenue: Math.round(monthlyRevenue * 100) / 100,
    },
    agents: [...byDomain.values()]
      .map(({ users, ...rest }) => ({ ...rest, accounts: users.size }))
      .sort((a, b) => b.accounts - a.accounts),
  }
}

export interface AdminAccount {
  id: string
  name: string
  email: string
  admin: boolean
  /** Given a subscription for free. */
  comp: boolean
  createdAt: Date
  agents: number
  sent30Days: number
  team: { name: string, role: string } | null
  subscription: { status: string | null, seats: number } | null
}

/** The newest accounts first, with what they use: never what they wrote. */
export async function listAccounts(limit = 200): Promise<AdminAccount[]> {
  const agents = sql<number>`(select count(*) from ${oauthConsent} where ${oauthConsent.userId} = ${user.id})`.mapWith(Number)
  const sent = sql<number>`(select count(*) from ${message} where ${message.senderId} = ${user.id} and ${message.createdAt} > now() - interval '30 days')`.mapWith(Number)
  const rows = await db.select({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
    agents,
    sent30Days: sent,
    teamName: organization.name,
    teamRole: member.role,
    status: subscription.status,
    seats: subscription.seats,
  })
    .from(user)
    .leftJoin(member, eq(member.userId, user.id))
    .leftJoin(organization, eq(organization.id, member.organizationId))
    .leftJoin(subscription, eq(subscription.organizationId, member.organizationId))
    .orderBy(desc(user.createdAt))
    .limit(limit)
  return rows.map(row => ({
    id: row.id,
    name: row.name,
    email: row.email,
    admin: hasAdminRole(row.role),
    comp: hasRole(row.role, 'comp'),
    createdAt: row.createdAt,
    agents: row.agents,
    sent30Days: row.sent30Days,
    team: row.teamName ? { name: row.teamName, role: row.teamRole ?? 'member' } : null,
    subscription: row.seats === null ? null : { status: row.status, seats: row.seats },
  }))
}
