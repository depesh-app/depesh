import type { AnyColumn, SQL } from 'drizzle-orm'
import { and, count, countDistinct, desc, eq, gt, isNotNull, notInArray, or, sql } from 'drizzle-orm'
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

const escapeLike = (value: string) => value.replace(/[\\%_]/g, char => `\\${char}`)

/**
 * The operator's own accounts, left out of every count: the admins, and the "+" variants of their addresses
 * (name+test@domain), which is how the operator makes test accounts.
 */
export async function internalUserIds(): Promise<string[]> {
  const withRole = await db.select({ email: user.email, role: user.role }).from(user).where(isNotNull(user.role))
  const admins = withRole.filter(row => hasAdminRole(row.role))
  if (!admins.length)
    return []
  const matches = admins.map((admin) => {
    const [local, domain] = admin.email.toLowerCase().split('@')
    return or(
      eq(sql`lower(${user.email})`, `${local}@${domain}`),
      sql`lower(${user.email}) like ${`${escapeLike(local!)}+%@${escapeLike(domain!)}`}`,
    )!
  })
  const rows = await db.select({ id: user.id }).from(user).where(or(...matches))
  return rows.map(row => row.id)
}

/** SQL condition: the column holds no internal account, or undefined when there is none. */
function external(column: AnyColumn, internal: string[]): SQL | undefined {
  return internal.length
    ? notInArray(column, internal)
    : undefined
}

// What a seat costs per month, in dollars: the Polar prices, yearly spread over twelve months.
const MONTHLY_SEAT_VALUE = { month: 9, year: 90 / 12 } as const

async function buckets(query: Promise<{ start: string, count: number }[]>): Promise<Bucket[]> {
  return (await query).map(row => ({
    start: String(row.start).slice(0, 10),
    count: Number(row.count),
  }))
}

export async function adminOverview(): Promise<AdminOverview> {
  const internal = await internalUserIds()
  const [accounts] = await db.select({
    total: count(),
    last7Days: sql<number>`count(*) filter (where ${user.createdAt} > now() - interval '7 days')`.mapWith(Number),
    last30Days: sql<number>`count(*) filter (where ${user.createdAt} > now() - interval '30 days')`.mapWith(Number),
  }).from(user).where(external(user.id, internal))
  const [withAgent] = await db.select({
    n: countDistinct(oauthConsent.userId),
  }).from(oauthConsent).where(external(oauthConsent.userId, internal))

  const week = sql`date_trunc('week', ${user.createdAt})`
  const signupsPerWeek = await buckets(db.select({
    start: sql<string>`${week}::date::text`,
    count: sql<number>`count(*)`.mapWith(Number),
  })
    .from(user)
    .where(and(gt(user.createdAt, sql`now() - interval '12 weeks'`), external(user.id, internal)))
    .groupBy(week)
    .orderBy(week))

  const day = sql`date_trunc('day', ${message.createdAt})`
  const recent = and(gt(message.createdAt, sql`now() - interval '30 days'`), external(message.senderId, internal))
  const [sent] = await db.select({
    total: count(),
    senders: countDistinct(message.senderId),
  }).from(message).where(recent)
  const perDay = await buckets(db.select({
    start: sql<string>`${day}::date::text`,
    count: sql<number>`count(*)`.mapWith(Number),
  })
    .from(message)
    .where(recent)
    .groupBy(day)
    .orderBy(day))

  const [pairs] = await db.select({
    n: count(),
  }).from(contact).where(and(external(contact.ownerId, internal), external(contact.contactId, internal)))
  // Teams and subscriptions count by their owner: the operator's own test team and subscription stay out.
  const owner = db.select({ organizationId: member.organizationId }).from(member).where(and(eq(member.role, 'owner'), external(member.userId, internal)))
  const ownedOutside = sql`${organization.id} in ${owner}`
  const [teams] = await db.select({
    n: count(),
  }).from(organization).where(ownedOutside)
  const [members] = await db.select({
    n: count(),
  })
    .from(member)
    .where(and(sql`${member.organizationId} in ${owner}`, external(member.userId, internal)))

  const subs = await db.select({ status: subscription.status, seats: subscription.seats, productId: subscription.productId })
    .from(subscription)
    .where(and(sql`${subscription.status} in ('active', 'trialing')`, sql`${subscription.organizationId} in ${owner}`))
  const paying = subs.filter(s => s.status === 'active')
  const monthlyRevenue = paying.reduce((sum, s) => sum + s.seats * MONTHLY_SEAT_VALUE[intervalOf(s.productId) ?? 'month'], 0)

  const consents = await db.select({
    userId: oauthConsent.userId,
    clientId: oauthClient.clientId,
    clientDiscoveryId: oauthClient.clientDiscoveryId,
    redirectUris: oauthClient.redirectUris,
  })
    .from(oauthConsent)
    .innerJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId))
    .where(external(oauthConsent.userId, internal))
  const byDomain = new Map<string, { domain: string, verified: boolean, users: Set<string> }>()
  for (const row of consents) {
    if (!row.userId)
      continue
    const { domain, verified } = describeClient(row)
    const key = `${domain}|${verified}`
    const entry = byDomain.get(key) ?? {
      domain,
      verified,
      users: new Set<string>(),
    }
    entry.users.add(row.userId)
    byDomain.set(key, entry)
  }

  return {
    accounts: {
      total: accounts!.total,
      last7Days: accounts!.last7Days,
      last30Days: accounts!.last30Days,
      withAgent: withAgent?.n ?? 0,
    },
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
    agents: [
      ...byDomain.values(),
    ]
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
  /** The operator's own account (an admin or one of its "+" addresses), left out of the counts. */
  internal: boolean
  createdAt: Date
  agents: number
  sent30Days: number
  team: { name: string, role: string } | null
  subscription: { status: string | null, seats: number } | null
}

/** The newest accounts first, with what they use: never what they wrote. */
export async function listAccounts(limit = 200): Promise<AdminAccount[]> {
  const internal = new Set(await internalUserIds())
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
    internal: internal.has(row.id),
    createdAt: row.createdAt,
    agents: row.agents,
    sent30Days: row.sent30Days,
    team: row.teamName
      ? { name: row.teamName, role: row.teamRole ?? 'member' }
      : null,
    subscription: row.seats === null
      ? null
      : { status: row.status, seats: row.seats },
  }))
}
