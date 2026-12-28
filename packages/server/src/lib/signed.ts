import { Buffer } from 'node:buffer'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { env } from './env.ts'

type Purpose = 'unsubscribe' | 'delete-account'

function signature(purpose: Purpose, value: string): string {
  // A key per purpose: a token made for one use never passes for another.
  const key = createHmac('sha256', env.AUTH_SECRET).update(`depesh ${purpose}`).digest()
  return createHmac('sha256', key).update(value).digest('base64url')
}

/** A token binding `value` to `purpose`, without expiry of its own: put one in `value` when the link must expire. */
export function signValue(purpose: Purpose, value: string): string {
  return `${Buffer.from(value).toString('base64url')}.${signature(purpose, value)}`
}

/** The value a token was made for, or null when it was forged or made for another purpose. */
export function verifyValue(purpose: Purpose, token: string): string | null {
  const [encoded, given] = token.split('.')
  if (!encoded || !given)
    return null
  const value = Buffer.from(encoded, 'base64url').toString()
  const expected = Buffer.from(signature(purpose, value))
  const actual = Buffer.from(given)
  return expected.length === actual.length && timingSafeEqual(expected, actual)
    ? value
    : null
}
