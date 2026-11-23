import { Buffer } from 'node:buffer'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { env } from '../lib/env.ts'

export const URL_TTL_SECONDS = 60 * 60

type Action = 'upload' | 'download'

interface Payload {
  a: Action
  id: string
  exp: number
}

// A key of its own, so a file token can never pass for anything else signed with AUTH_SECRET.
const key = createHmac('sha256', env.AUTH_SECRET).update('depesh file urls').digest()

function sign(data: string): string {
  return createHmac('sha256', key).update(data).digest('base64url')
}

/** A bearer token for one action on one attachment, valid for an hour: the URL alone is the credential. */
export function fileToken(action: Action, id: string): string {
  const payload: Payload = { a: action, id, exp: Math.floor(Date.now() / 1000) + URL_TTL_SECONDS }
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url')
  return `${data}.${sign(data)}`
}

/** The attachment id the token grants `action` on, or null when it is forged, expired or for another action. */
export function verifyFileToken(token: string, action: Action): string | null {
  const [data, signature] = token.split('.')
  if (!data || !signature)
    return null
  const expected = Buffer.from(sign(data))
  const given = Buffer.from(signature)
  if (expected.length !== given.length || !timingSafeEqual(expected, given))
    return null
  try {
    const payload = JSON.parse(Buffer.from(data, 'base64url').toString()) as Payload
    if (payload.a !== action || payload.exp < Date.now() / 1000 || typeof payload.id !== 'string')
      return null
    return payload.id
  }
  catch {
    return null
  }
}

export function uploadUrl(id: string): string {
  return `${env.BASE_URL}/files/u/${fileToken('upload', id)}`
}

export function downloadUrl(id: string): string {
  return `${env.BASE_URL}/files/d/${fileToken('download', id)}`
}
