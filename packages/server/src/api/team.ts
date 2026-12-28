import { Hono } from 'hono'
import { validator } from 'hono/validator'
import { z } from 'zod'
import { requireFreeSeat, requireNoLiveSubscription } from '../billing/service.ts'
import { hasConnectedAgent } from '../settings/service.ts'
import {
  acceptInvitation,
  cancelInvitation,
  createTeam,
  declineInvitation,
  deleteTeam,
  getInvitation,
  getTeam,
  inviteToTeam,
  leaveTeam,
  removeMember,
  renameTeam,
} from '../teams/service.ts'
import { requireUser, sameOrigin } from './session.ts'

const nameBody = z.object({
  name: z.string(),
})
const inviteBody = z.object({
  email: z.string().trim().min(1),
})

const iso = (date: Date) => date.toISOString()

const nameValidator = validator('json', (value, c) => {
  const parsed = nameBody.safeParse(value)
  return parsed.success
    ? parsed.data
    : c.json({ error: 'Invalid team name.' }, 400)
})

// Teams are managed here only, on the web: never through MCP tools, so a message cannot get an agent to change who
// the user's team reaches. Every change goes through this route, which keeps team contacts in step with membership.
export const teamRoute = new Hono()
  .use(requireUser)
  .get('/', async (c) => {
    const team = await getTeam(c.get('userId'))
    return c.json({
      team: team && {
        ...team,
        members: team.members.map(m => ({
          ...m,
          since: iso(m.since),
        })),
        invitations: team.invitations.map(i => ({
          ...i,
          createdAt: iso(i.createdAt),
          expiresAt: iso(i.expiresAt),
        })),
      },
    }, 200, { 'Cache-Control': 'no-store' })
  })
  .post('/', sameOrigin, nameValidator, async (c) => {
    return c.json(await createTeam(c.req.raw.headers, c.get('userId'), c.req.valid('json').name), 200)
  })
  .patch('/', sameOrigin, nameValidator, async (c) => {
    return c.json(await renameTeam(c.req.raw.headers, c.get('userId'), c.req.valid('json').name), 200)
  })
  .delete('/', sameOrigin, async (c) => {
    await requireNoLiveSubscription(c.get('userId'))
    await deleteTeam(c.req.raw.headers, c.get('userId'))
    return c.json({ ok: true as const }, 200)
  })
  .post('/leave', sameOrigin, async (c) => {
    await leaveTeam(c.req.raw.headers, c.get('userId'))
    return c.json({ ok: true as const }, 200)
  })
  .delete('/members/:id', sameOrigin, async (c) => {
    await removeMember(c.req.raw.headers, c.get('userId'), c.req.param('id'))
    return c.json({ ok: true as const }, 200)
  })
  .post('/invitations', sameOrigin, validator('json', (value, c) => {
    const parsed = inviteBody.safeParse(value)
    return parsed.success
      ? parsed.data
      : c.json({ error: 'Enter an email address.' }, 400)
  }), async (c) => {
    await requireFreeSeat(c.get('userId'))
    const sent = await inviteToTeam(c.req.raw.headers, c.get('userId'), c.req.valid('json').email)
    return c.json({
      email: sent.email,
      expiresAt: iso(sent.expiresAt),
    }, 200)
  })
  .delete('/invitations/:id', sameOrigin, async (c) => {
    await cancelInvitation(c.req.raw.headers, c.get('userId'), c.req.param('id'))
    return c.json({ ok: true as const }, 200)
  })
  // The invitee's side: only the account the invitation was mailed to can see it.
  .get('/invitations/:id', async (c) => {
    const view = await getInvitation(c.get('userId'), c.req.param('id'))
    return c.json({
      ...view,
      expiresAt: iso(view.expiresAt),
    }, 200, { 'Cache-Control': 'no-store' })
  })
  .post('/invitations/:id/accept', sameOrigin, async (c) => {
    const team = await acceptInvitation(c.req.raw.headers, c.get('userId'), c.req.param('id'))
    return c.json({ ...team, hasAgent: await hasConnectedAgent(c.get('userId')) }, 200)
  })
  .post('/invitations/:id/decline', sameOrigin, async (c) => {
    await declineInvitation(c.req.raw.headers, c.get('userId'), c.req.param('id'))
    return c.json({ ok: true as const }, 200)
  })
