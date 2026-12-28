import { Hono } from 'hono'
import { z } from 'zod'
import { checkDeletionToken, deleteAccount, requestDeletion } from '../account/service.ts'
import { listAgents, revokeAgent } from '../agents/service.ts'
import { requireUser, sameOrigin } from './session.ts'

const tokenBody = z.object({
  token: z.string().min(1),
})
const revokeBody = z.object({
  clientId: z.string().min(1),
})

const iso = (date: Date) => date.toISOString()

// Agents the user allowed, revocable only here: a message must never get an agent to disconnect another.
export const agentsRoute = new Hono()
  .use(requireUser)
  .get('/', async (c) => {
    const agents = await listAgents(c.get('userId'))
    return c.json({
      agents: agents.map(agent => ({
        ...agent,
        connectedAt: iso(agent.connectedAt),
        lastActiveAt: agent.lastActiveAt && iso(agent.lastActiveAt),
      })),
    }, 200, { 'Cache-Control': 'no-store' })
  })
  // The client id is a URL for CIMD clients: in the body, not the path.
  .post('/revoke', sameOrigin, async (c) => {
    const parsed = revokeBody.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success)
      return c.json({ error: 'Invalid agent.' }, 400)
    await revokeAgent(c.get('userId'), parsed.data.clientId)
    return c.json({ ok: true as const }, 200)
  })

// Deleting an account: a session asks for a link by mail, then the link alone (proof of the mailbox) confirms it,
// from any browser. Reading a link never deletes: scanners open links.
export const accountRoute = new Hono()
  .post('/delete-request', sameOrigin, requireUser, async (c) => {
    return c.json({
      ok: true as const,
      ...(await requestDeletion(c.get('userId'))),
    }, 200)
  })
  .get('/delete', async (c) => {
    const { email } = await checkDeletionToken(c.req.query('token') ?? '')
    return c.json({ email }, 200, { 'Cache-Control': 'no-store' })
  })
  .post('/delete', sameOrigin, async (c) => {
    const parsed = tokenBody.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success)
      return c.json({ error: 'Invalid link.' }, 400)
    const { userId } = await checkDeletionToken(parsed.data.token)
    await deleteAccount(userId)
    return c.json({ ok: true as const }, 200)
  })
