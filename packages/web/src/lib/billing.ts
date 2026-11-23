import { currentLocale } from '@/i18n'
import { api, json } from '@/lib/api'

const billing = api.api.billing

export type Interval = 'month' | 'year'

// What Polar charges per seat, in US dollars: shown before checkout, which shows the real amount with taxes.
export const SEAT_PRICES: Record<Interval, number> = { month: 9, year: 90 }

export function formatPrice(amount: number): string {
  return new Intl.NumberFormat(currentLocale(), { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(amount)
}

export async function fetchBilling() {
  return json(await billing.$get())
}

export type Billing = Awaited<ReturnType<typeof fetchBilling>>

export async function startCheckout(interval: Interval, seats: number) {
  return json(await billing.checkout.$post({ json: { interval, seats } }))
}

export async function openPortal() {
  return json(await billing.portal.$post())
}
