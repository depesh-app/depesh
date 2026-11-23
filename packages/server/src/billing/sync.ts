import { and, eq, sql } from 'drizzle-orm'
import { db } from '../db/index.ts'
import { member, subscription } from '../db/schemas/index.ts'
import { logger } from '../lib/logger.ts'
import { intervalOf } from './plans.ts'

export interface CustomerState {
  /** Our user id: the Polar customer is the team's owner. */
  userId: string | null | undefined
  polarCustomerId: string
  eventAt: Date
  subscriptions: {
    id: string
    productId: string
    status: string
    seats: number | null
    currentPeriodEnd: Date | null
    trialEnd: Date | null
    cancelAtPeriodEnd: boolean
    referenceId: string | null
  }[]
}

/**
 * Applies Polar's customer state to the team the customer owns. Polar does not order its webhooks: an event older than
 * the state already applied is skipped, in the same statement, so a late one never brings back an ended subscription.
 */
export async function syncCustomerState(state: CustomerState): Promise<void> {
  if (!state.userId)
    return
  const [owned] = await db.select({ organizationId: member.organizationId })
    .from(member)
    .where(and(eq(member.userId, state.userId), eq(member.role, 'owner')))
  if (!owned) {
    if (state.subscriptions.length)
      logger.warn('polar subscription for a customer who owns no team')
    return
  }
  const ours = state.subscriptions.filter(s => intervalOf(s.productId))
  const sub = ours.find(s => s.referenceId === owned.organizationId) ?? ours[0]
  const values = {
    polarCustomerId: state.polarCustomerId,
    polarSubscriptionId: sub?.id ?? null,
    productId: sub?.productId ?? null,
    status: sub?.status ?? null,
    seats: sub?.seats ?? 0,
    currentPeriodEnd: sub?.currentPeriodEnd ?? null,
    trialEnd: sub?.trialEnd ?? null,
    cancelAtPeriodEnd: sub?.cancelAtPeriodEnd ?? false,
    stateChangedAt: state.eventAt,
  }
  await db.insert(subscription)
    .values({ organizationId: owned.organizationId, ...values })
    .onConflictDoUpdate({
      target: subscription.organizationId,
      set: values,
      setWhere: sql`${subscription.stateChangedAt} <= excluded.state_changed_at`,
    })
}
