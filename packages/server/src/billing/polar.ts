import { polar, webhooks } from '@polar-sh/better-auth'
import { createPolarCore } from '@polar-sh/sdk/2026-10'
import { env } from '../lib/env.ts'
import { logger } from '../lib/logger.ts'
import { syncCustomerState } from './sync.ts'

export const polarClient = env.DEPESH_CLOUD && env.POLAR_ACCESS_TOKEN
  ? createPolarCore({ accessToken: env.POLAR_ACCESS_TOKEN, environment: env.POLAR_SERVER })
  : null

/**
 * The plugin only receives Polar's webhooks: checkout and the customer portal go through /api/billing
 * (src/billing/service.ts), which picks the team and its seats first. The Polar customer is the team's owner.
 */
export function polarPlugin() {
  if (!polarClient || !env.POLAR_WEBHOOK_SECRET || !env.POLAR_PRODUCT_MONTHLY || !env.POLAR_PRODUCT_YEARLY)
    return null
  return polar({
    client: polarClient,
    createCustomerOnSignUp: false,
    use: [
      webhooks({
        secret: env.POLAR_WEBHOOK_SECRET,
        onCustomerStateChanged: async ({ data, timestamp }) => {
          await syncCustomerState({
            userId: data.external_id,
            polarCustomerId: data.id,
            eventAt: new Date(timestamp),
            subscriptions: data.active_subscriptions.map(s => ({
              id: s.id,
              productId: s.product_id,
              status: s.status,
              seats: s.seats,
              currentPeriodEnd: s.current_period_end
                ? new Date(s.current_period_end)
                : null,
              trialEnd: s.trial_end
                ? new Date(s.trial_end)
                : null,
              cancelAtPeriodEnd: s.cancel_at_period_end,
              referenceId: typeof s.metadata?.referenceId === 'string'
                ? s.metadata.referenceId
                : null,
            })),
          })
        },
        onPayload: async (payload) => {
          logger.info({ event: payload.type }, 'polar webhook')
        },
      }),
    ],
  })
}
