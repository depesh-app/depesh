import type { Interval } from './plans.ts'
import { createCheckouts } from '@polar-sh/sdk/2026-10/services/checkouts'
import { createCustomerSessions } from '@polar-sh/sdk/2026-10/services/customer_sessions'
import { listExternalMembers } from '@polar-sh/sdk/2026-10/services/customers/members'
import { listSubscriptions, revokeSubscriptions } from '@polar-sh/sdk/2026-10/services/subscriptions'
import { and, asc, count, eq, gt, sql } from 'drizzle-orm'
import { needsNoSubscription } from '../admin/roles.ts'
import { db } from '../db/index.ts'
import { invitation, member, subscription, user, userSettings } from '../db/schemas/index.ts'
import { env } from '../lib/env.ts'
import { UserError } from '../lib/errors.ts'
import { asLocale, DEFAULT_LOCALE } from '../lib/locale.ts'
import { cleanName } from '../lib/text.ts'
import { createTeam, teamOf } from '../teams/service.ts'
import { intervalOf, productFor } from './plans.ts'
import { polarClient } from './polar.ts'

/** Where the user subscribes or sees their subscription. */
export const BILLING_URL = `${env.BASE_URL}/settings#subscription`

// A renewal webhook can arrive late: the period a subscription covers ends two days after Polar says.
const GRACE_MS = 2 * 24 * 3600 * 1000

export interface SubscriptionView {
  status: string | null
  interval: Interval | null
  seats: number
  currentPeriodEnd: Date | null
  trialEnd: Date | null
  cancelAtPeriodEnd: boolean
}

export interface Coverage {
  /** Whether the user can send beyond replies and to themselves. */
  covered: boolean
  /** An admin or comp account, which needs no subscription. */
  exempt: boolean
  team: { id: string, name: string, role: 'owner' | 'member', owner: { name: string, email: string } } | null
  subscription: SubscriptionView | null
  /** Members, owner first then by arrival: the first `seats` of them are covered. */
  members: number
  pendingInvitations: number
}

function isLive(sub: { status: string | null, currentPeriodEnd: Date | null } | null, now: Date): boolean {
  if (!sub || (sub.status !== 'active' && sub.status !== 'trialing'))
    return false
  return !sub.currentPeriodEnd || sub.currentPeriodEnd.getTime() + GRACE_MS > now.getTime()
}

export async function coverageOf(userId: string): Promise<Coverage> {
  // Admins and comp accounts send without a subscription.
  const exempt = await needsNoSubscription(userId)
  const team = await teamOf(userId)
  if (!team)
    return { covered: exempt, exempt, team: null, subscription: null, members: 0, pendingInvitations: 0 }

  const roster = await db.select({ userId: member.userId, role: member.role, name: user.name, email: user.email })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(eq(member.organizationId, team.id))
    .orderBy(asc(sql`${member.role} <> 'owner'`), asc(member.createdAt), asc(member.id))
  const [sub] = await db.select().from(subscription).where(eq(subscription.organizationId, team.id))
  const [pending] = await db.select({ n: count() })
    .from(invitation)
    .where(and(eq(invitation.organizationId, team.id), eq(invitation.status, 'pending'), gt(invitation.expiresAt, sql`now()`)))
  const view = sub
    ? { status: sub.status, interval: intervalOf(sub.productId), seats: sub.seats, currentPeriodEnd: sub.currentPeriodEnd, trialEnd: sub.trialEnd, cancelAtPeriodEnd: sub.cancelAtPeriodEnd }
    : null
  const rank = roster.findIndex(m => m.userId === userId)
  const covered = exempt || (isLive(view, new Date()) && rank >= 0 && rank < view!.seats)
  const owner = roster.find(m => m.role === 'owner') ?? roster[0]!
  return {
    covered,
    exempt,
    team: { ...team, owner: { name: owner.name, email: owner.email } },
    subscription: view,
    members: roster.length,
    pendingInvitations: pending?.n ?? 0,
  }
}

/** For agents and the web alike: what the user can still do, and where to subscribe. */
export function subscriptionRequired(action: string): UserError {
  return new UserError(
    `${action} takes a depesh subscription, and your user has none. Without one they can still read their inbox, reply to the people in a thread (reply_to) and send to themselves. They can start a 14-day trial at ${BILLING_URL}.`,
    'subscription_required',
  )
}

export async function requireCovered(userId: string, action: string): Promise<void> {
  if (!(await coverageOf(userId)).covered)
    throw subscriptionRequired(action)
}

/** Whether the owner's team can take one more person: members and pending invitations both hold a seat. */
export async function requireFreeSeat(userId: string): Promise<void> {
  const coverage = await coverageOf(userId)
  if (coverage.exempt && !isLive(coverage.subscription, new Date()))
    return
  if (!isLive(coverage.subscription, new Date()))
    throw subscriptionRequired('Inviting people to a team')
  const used = coverage.members + coverage.pendingInvitations
  if (used >= coverage.subscription!.seats) {
    throw new UserError(
      `All ${coverage.subscription!.seats} seats of the subscription are taken (members and pending invitations). Add seats from the billing portal first.`,
      'team_no_seat',
      { seats: coverage.subscription!.seats },
    )
  }
}

function requirePolar() {
  if (!polarClient)
    throw new UserError('Subscriptions are not available right now. Try again later.', 'billing_unavailable')
  return polarClient
}

async function localeOf(userId: string) {
  const [row] = await db.select({ locale: userSettings.locale }).from(userSettings).where(eq(userSettings.userId, userId))
  return asLocale(row?.locale) ?? DEFAULT_LOCALE
}

/** A subscriber without a team gets one of their own, which they can rename and invite people to later. */
async function ensureOwnTeam(headers: Headers, userId: string): Promise<{ id: string, members: number, pending: number }> {
  let team = await teamOf(userId)
  if (!team) {
    const [me] = await db.select({ name: user.name, email: user.email }).from(user).where(eq(user.id, userId))
    const first = cleanName(me!.name).split(' ')[0] || me!.email.split('@')[0]!
    const name = (await localeOf(userId)) === 'fr' ? `Équipe de ${first}` : `${first}'s team`
    team = await createTeam(headers, userId, name)
  }
  if (team.role !== 'owner')
    throw new UserError('Only the team owner can subscribe for the team.', 'team_owner_only')
  const coverage = await coverageOf(userId)
  return { id: team.id, members: coverage.members, pending: coverage.pendingInvitations }
}

/** A Polar checkout for the user's team, at least one seat per member and pending invitation. */
export async function startCheckout(headers: Headers, userId: string, interval: Interval, wantedSeats: number): Promise<{ url: string }> {
  const client = requirePolar()
  const productId = productFor(interval)!
  const team = await ensureOwnTeam(headers, userId)
  const [current] = await db.select({ status: subscription.status, currentPeriodEnd: subscription.currentPeriodEnd })
    .from(subscription)
    .where(eq(subscription.organizationId, team.id))
  if (isLive(current ?? null, new Date()))
    throw new UserError('Your team already has a subscription. Change it from the billing portal.', 'subscription_exists')
  const minimum = Math.max(1, team.members + team.pending)
  const seats = Math.max(minimum, Math.min(wantedSeats, 1000))
  const [me] = await db.select({ email: user.email, name: user.name }).from(user).where(eq(user.id, userId))
  const checkout = await createCheckouts(client)({
    products: [productId],
    external_customer_id: userId,
    customer_email: me!.email,
    customer_name: me!.name || undefined,
    seats,
    min_seats: minimum,
    metadata: { referenceId: team.id },
    success_url: `${env.BASE_URL}/settings?checkout=success#subscription`,
    return_url: `${env.BASE_URL}/settings#subscription`,
  })
  return { url: checkout.url }
}

/** Polar's customer portal for the owner: invoices, payment method, seats, plan, cancellation. */
export async function portalUrl(userId: string): Promise<{ url: string }> {
  const client = requirePolar()
  const team = await teamOf(userId)
  if (!team || team.role !== 'owner')
    throw new UserError('Only the team owner manages the subscription.', 'team_owner_only')
  const [sub] = await db.select({ id: subscription.organizationId }).from(subscription).where(eq(subscription.organizationId, team.id))
  if (!sub)
    throw new UserError('Your team has no subscription yet.', 'subscription_none')
  const open = (member_id?: string) => createCustomerSessions(client)({ external_customer_id: userId, member_id, return_url: BILLING_URL })
  try {
    return { url: (await open()).customer_portal_url }
  }
  catch (error) {
    // A seat-based checkout makes the customer a Polar team, whose portal opens for one of its members: the owner.
    if ((error as { statusCode?: number }).statusCode !== 422 || !String((error as Error).message).includes('member_id'))
      throw error
    const owners = await listExternalMembers(client)(userId, { role: 'owner', limit: 1 })
    if (!owners.items[0])
      throw error
    return { url: (await open(owners.items[0].id)).customer_portal_url }
  }
}

/** Deleting a team that still pays would keep billing for nothing: the owner cancels first. */
export async function requireNoLiveSubscription(userId: string): Promise<void> {
  const team = await teamOf(userId)
  if (!team)
    return
  const [sub] = await db.select({ status: subscription.status, currentPeriodEnd: subscription.currentPeriodEnd, cancelAtPeriodEnd: subscription.cancelAtPeriodEnd })
    .from(subscription)
    .where(eq(subscription.organizationId, team.id))
  if (sub && isLive(sub, new Date()) && !sub.cancelAtPeriodEnd)
    throw new UserError('Your team has a running subscription. Cancel it from the billing portal first, then delete the team.', 'team_subscription_active')
}

/**
 * Ends every subscription the user pays for, at once, before their account goes: nobody is left billed for a team
 * that no longer exists. Throws when Polar cannot be reached, so the deletion stops and can be retried.
 */
export async function revokeSubscriptionsOf(userId: string): Promise<number> {
  const [owned] = await db.select({ id: subscription.organizationId })
    .from(subscription)
    .innerJoin(member, and(eq(member.organizationId, subscription.organizationId), eq(member.userId, userId), eq(member.role, 'owner')))
  if (!owned || !polarClient)
    return 0
  const page = await listSubscriptions(polarClient)({ external_customer_id: userId, active: true, limit: 100 })
  for (const sub of page.items)
    await revokeSubscriptions(polarClient)(sub.id)
  return page.items.length
}
