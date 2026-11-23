// A team's Polar subscription, created by migrations/20261126090000_create_subscriptions.ts. Written only from Polar's
// customer state webhooks (src/billing/service.ts); a team without a row has never subscribed.
import { boolean, integer, pgTable, text, timestamp } from 'drizzle-orm/pg-core'
import { organization } from './auth.ts'

const timestamptz = (name: string) => timestamp(name, { withTimezone: true })

export const subscription = pgTable('subscription', {
  organizationId: text('organization_id').primaryKey().references(() => organization.id, { onDelete: 'cascade' }),
  polarCustomerId: text('polar_customer_id').notNull(),
  polarSubscriptionId: text('polar_subscription_id'),
  productId: text('product_id'),
  // active or trialing while it covers anyone; null once Polar lists no active subscription.
  status: text('status'),
  seats: integer('seats').notNull().default(0),
  currentPeriodEnd: timestamptz('current_period_end'),
  trialEnd: timestamptz('trial_end'),
  cancelAtPeriodEnd: boolean('cancel_at_period_end').notNull().default(false),
  // When Polar emitted the state applied here: an older webhook arriving late never overwrites it.
  stateChangedAt: timestamptz('state_changed_at').notNull(),
  updatedAt: timestamptz('updated_at').defaultNow().$onUpdate(() => new Date()).notNull(),
})
