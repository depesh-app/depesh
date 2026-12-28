import type { AppType } from '@depesh/server'
import { hc } from 'hono/client'

export const api = hc<AppType>(window.location.origin)

/** A failed answer: the message to show, and the server's error code when it sent one. */
export class ApiError extends Error {
  readonly code: string | undefined

  constructor(message: string, code?: string) {
    super(message)
    this.code = code
  }
}

/** What to show for a failed answer: the server's own message, else a generic one. */
export async function apiError(res: Response): Promise<ApiError> {
  try {
    const body = await res.json() as { error?: unknown, code?: unknown }
    const code = typeof body.code === 'string'
      ? body.code
      : undefined
    if (typeof body.error === 'string')
      return new ApiError(body.error, code)
  }
  catch {}
  return new ApiError('Something went wrong. Try again.')
}

export async function errorOf(res: Response): Promise<string> {
  return (await apiError(res)).message
}

type Success<R> = Extract<R, { ok: true }> extends { json: () => Promise<infer T> } ? T : never

/** The typed body of a successful answer; throws an ApiError otherwise. */
export async function json<R extends Response>(res: R): Promise<Success<R>> {
  if (!res.ok)
    throw await apiError(res)
  return res.json() as Promise<Success<R>>
}
