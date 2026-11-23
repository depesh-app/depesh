import type { AppType } from '@depesh/server'
import { hc } from 'hono/client'

export const api = hc<AppType>(window.location.origin)

/** The `error` field the API sends with a failure, or a generic message. */
export async function errorOf(res: Response): Promise<string> {
  try {
    const body = await res.json() as { error?: unknown }
    if (typeof body.error === 'string')
      return body.error
  }
  catch {}
  return 'Something went wrong. Try again.'
}
