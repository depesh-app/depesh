import type { Context } from 'hono'
import { Hono } from 'hono'
import { auth } from '../auth/index.ts'
import { acceptInvite, declineInvite, getInvite } from '../contacts/service.ts'
import { env } from '../lib/env.ts'
import { UserError } from '../lib/errors.ts'

function sameOrigin(c: Context): boolean {
  return c.req.header('origin') === env.BASE_URL
}

async function answer(c: Context, action: () => Promise<{ delivered: number } | void>) {
  if (!sameOrigin(c))
    return c.json({ error: 'Cross-origin request refused.' }, 403)
  try {
    const result = await action()
    return c.json({ ok: true as const, delivered: result?.delivered ?? 0 })
  }
  catch (err) {
    if (err instanceof UserError)
      return c.json({ error: err.message }, 409)
    throw err
  }
}

// The token is the credential to see or decline an invitation; accepting it also takes a session.
export const invitesRoute = new Hono()
  .get('/:token', async (c) => {
    const invite = await getInvite(c.req.param('token'))
    if (!invite)
      return c.json({ error: 'This invitation does not exist.' }, 404)
    return c.json({ ...invite, expiresAt: invite.expiresAt.toISOString() }, 200, { 'Cache-Control': 'no-store' })
  })
  .post('/:token/accept', async (c) => {
    const session = await auth.api.getSession({ headers: c.req.raw.headers })
    if (!session)
      return c.json({ error: 'Sign in to accept this invitation.' }, 401)
    return answer(c, () => acceptInvite(c.req.param('token'), session.user.id))
  })
  .post('/:token/decline', c => answer(c, () => declineInvite(c.req.param('token'))))
