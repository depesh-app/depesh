import { Hono } from 'hono'
import { validator } from 'hono/validator'
import { z } from 'zod'
import { coverageOf, portalUrl, startCheckout } from '../billing/service.ts'
import { requireUser, sameOrigin } from './session.ts'

const checkoutBody = z.object({
  interval: z.enum(['month', 'year']),
  seats: z.number().int().min(1).max(1000),
})

const iso = (date: Date | null) => date && date.toISOString()

// The subscription is the team owner's: they start it here and manage it in Polar's portal. Members only see it.
export const billingRoute = new Hono()
  .use(requireUser)
  .get('/', async (c) => {
    const coverage = await coverageOf(c.get('userId'))
    return c.json({
      ...coverage,
      subscription: coverage.subscription && {
        ...coverage.subscription,
        currentPeriodEnd: iso(coverage.subscription.currentPeriodEnd),
        trialEnd: iso(coverage.subscription.trialEnd),
      },
    }, 200, { 'Cache-Control': 'no-store' })
  })
  .post('/checkout', sameOrigin, validator('json', (value, c) => {
    const parsed = checkoutBody.safeParse(value)
    return parsed.success
      ? parsed.data
      : c.json({ error: 'Invalid plan.' }, 400)
  }), async (c) => {
    const { interval, seats } = c.req.valid('json')
    return c.json(await startCheckout(c.req.raw.headers, c.get('userId'), interval, seats), 200)
  })
  .post('/portal', sameOrigin, async (c) => {
    return c.json(await portalUrl(c.get('userId')), 200)
  })
