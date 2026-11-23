import type { AppType } from '@depesh/server'
import { hc } from 'hono/client'
import { i18n } from '@/i18n'

export const api = hc<AppType>(window.location.origin)

/**
 * What to show for a failed answer: the translation of the error's code when there is one, else the server's own
 * message (in English), else a generic one.
 */
export async function errorOf(res: Response): Promise<string> {
  const { t, te } = i18n.global
  try {
    const body = await res.json() as { error?: unknown, code?: unknown, params?: Record<string, unknown> }
    if (typeof body.code === 'string' && te(`errors.${body.code}`))
      return t(`errors.${body.code}`, body.params ?? {})
    if (typeof body.error === 'string')
      return body.error
  }
  catch {}
  return t('errors.generic')
}
