import { Hono } from 'hono'
import { acceptInvite, declineInvite, getInvite } from '../contacts/service.ts'
import { hasConnectedAgent } from '../settings/service.ts'
import { requireUser, sameOrigin } from './session.ts'

// The token is the credential to see or decline an invitation; accepting it also takes a session.
export const invitesRoute = new Hono()
  .get('/:token', async (c) => {
    const invite = await getInvite(c.req.param('token'))
    if (!invite)
      return c.json({ error: 'This invitation does not exist.', code: 'invite_not_found' }, 404)
    return c.json({
      ...invite,
      expiresAt: invite.expiresAt.toISOString(),
    }, 200, { 'Cache-Control': 'no-store' })
  })
  .post('/:token/accept', sameOrigin, requireUser, async (c) => {
    const { delivered } = await acceptInvite(c.req.param('token'), c.get('userId'))
    return c.json({ ok: true as const, delivered, hasAgent: await hasConnectedAgent(c.get('userId')) })
  })
  .post('/:token/decline', sameOrigin, async (c) => {
    await declineInvite(c.req.param('token'))
    return c.json({ ok: true as const, delivered: 0 })
  })
