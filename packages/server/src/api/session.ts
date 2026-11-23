import { createMiddleware } from 'hono/factory'
import { auth } from '../auth/index.ts'
import { env } from '../lib/env.ts'

/** Requires a web session and exposes its user id. */
export const requireUser = createMiddleware<{ Variables: { userId: string } }>(async (c, next) => {
  const session = await auth.api.getSession({ headers: c.req.raw.headers })
  if (!session)
    return c.json({ error: 'Sign in first.' }, 401)
  c.set('userId', session.user.id)
  await next()
})

/** Refuses cross-site mutations: cookies alone would let another site act for the user. */
export const sameOrigin = createMiddleware(async (c, next) => {
  if (c.req.header('origin') !== env.BASE_URL)
    return c.json({ error: 'Cross-origin request refused.' }, 403)
  await next()
})
