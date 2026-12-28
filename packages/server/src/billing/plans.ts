import { env } from '../lib/env.ts'

export type Interval = 'month' | 'year'

/** The Polar product for each billing interval: one per interval, a seat-based price each. */
export function productFor(interval: Interval): string | undefined {
  return interval === 'month'
    ? env.POLAR_PRODUCT_MONTHLY
    : env.POLAR_PRODUCT_YEARLY
}

export function intervalOf(productId: string | null | undefined): Interval | null {
  if (productId && productId === env.POLAR_PRODUCT_MONTHLY)
    return 'month'
  if (productId && productId === env.POLAR_PRODUCT_YEARLY)
    return 'year'
  return null
}
