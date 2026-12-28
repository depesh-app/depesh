import { Hono } from 'hono'
import { validator } from 'hono/validator'
import { z } from 'zod'
import { requireCovered } from '../billing/service.ts'
import { createGroup, deleteGroup, renameGroup, setMembers } from '../contacts/groups.ts'
import {
  blockRequester,
  blockUser,
  invite,
  listContacts,
  removeContact,
  respondToRequest,
  unblockUser,
  updateContact,
  withdrawRequest,
} from '../contacts/service.ts'
import { requireUser, sameOrigin } from './session.ts'

const inviteBody = z.object({
  email: z.string().trim().min(1),
})
const contactBody = z.object({
  alias: z.string().nullable().optional(),
  note: z.string().nullable().optional(),
})
const unblockBody = z.object({
  email: z.string().trim().min(1),
})
const groupBody = z.object({
  name: z.string(),
})
const membersBody = z.object({
  contactIds: z.array(z.string()).max(100),
})

const iso = (date: Date) => date.toISOString()

// The web contacts page. Renaming, blocking and removing a contact live only here, never in the MCP tools: a message
// could otherwise get an agent to cut the user off from a contact, or to give an attacker a trusted contact's name.
export const contactsRoute = new Hono()
  .use(requireUser)
  .get('/', async (c) => {
    const book = await listContacts(c.get('userId'))
    return c.json({
      contacts: book.contacts.map(item => ({
        ...item,
        since: iso(item.since),
        renamedFrom: item.renamedFrom && {
          name: item.renamedFrom.name,
          at: iso(item.renamedFrom.at),
        },
      })),
      received: book.received.map(item => ({
        ...item,
        createdAt: iso(item.createdAt),
      })),
      sent: book.sent.map(item => ({
        ...item,
        createdAt: iso(item.createdAt),
        expiresAt: iso(item.expiresAt),
      })),
      links: book.links.map(item => ({
        ...item,
        createdAt: iso(item.createdAt),
        expiresAt: iso(item.expiresAt),
      })),
      blocked: book.blocked.map(item => ({
        ...item,
        since: iso(item.since),
      })),
      groups: book.groups,
    }, 200, { 'Cache-Control': 'no-store' })
  })
  .post('/invites', sameOrigin, async (c) => {
    const parsed = inviteBody.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success)
      return c.json({ error: 'Enter an email address.' }, 400)
    await requireCovered(c.get('userId'), 'Adding a contact')
    const result = await invite(c.get('userId'), parsed.data.email)
    if (result.kind === 'already_contact')
      return c.json({ outcome: 'already_contact' as const, email: result.email }, 200)
    if (result.kind === 'connected')
      return c.json({ outcome: 'connected' as const, email: result.person.email }, 200)
    if (result.kind === 'request') {
      return c.json({
        outcome: result.existing ? 'already_pending' as const : 'sent' as const,
        email: result.email,
      }, 200)
    }
    return c.json({ error: 'Unexpected invitation result.' }, 500)
  })
  .post('/links', sameOrigin, async (c) => {
    await requireCovered(c.get('userId'), 'Adding a contact')
    const result = await invite(c.get('userId'))
    if (result.kind !== 'link')
      return c.json({ error: 'Unexpected invitation result.' }, 500)
    return c.json({
      url: result.url,
      expiresAt: iso(result.expiresAt),
    }, 200)
  })
  .post('/requests/:id/accept', sameOrigin, async (c) => {
    const { delivered } = await respondToRequest(c.get('userId'), c.req.param('id'), true)
    return c.json({ ok: true as const, delivered }, 200)
  })
  .post('/requests/:id/decline', sameOrigin, async (c) => {
    await respondToRequest(c.get('userId'), c.req.param('id'), false)
    return c.json({ ok: true as const }, 200)
  })
  .post('/requests/:id/block', sameOrigin, async (c) => {
    await blockRequester(c.get('userId'), c.req.param('id'))
    return c.json({ ok: true as const }, 200)
  })
  // Withdraws a request or an invitation link the user sent.
  .delete('/requests/:id', sameOrigin, async (c) => {
    await withdrawRequest(c.get('userId'), c.req.param('id'))
    return c.json({ ok: true as const }, 200)
  })
  // What only the user sees about this contact: the name they gave them and their note. Null or empty clears either.
  .patch('/people/:id', sameOrigin, validator('json', (value, c) => {
    const parsed = contactBody.safeParse(value)
    return parsed.success
      ? parsed.data
      : c.json({ error: 'Invalid contact details.' }, 400)
  }), async (c) => {
    return c.json(await updateContact(c.get('userId'), c.req.param('id'), c.req.valid('json')), 200)
  })
  .delete('/people/:id', sameOrigin, async (c) => {
    await removeContact(c.get('userId'), c.req.param('id'))
    return c.json({ ok: true as const }, 200)
  })
  .post('/people/:id/block', sameOrigin, async (c) => {
    await blockUser(c.get('userId'), c.req.param('id'))
    return c.json({ ok: true as const }, 200)
  })
  // By address: a block outlives the account it was set on, so there may be no id to name.
  .delete('/blocks', sameOrigin, validator('json', (value, c) => {
    const parsed = unblockBody.safeParse(value)
    return parsed.success
      ? parsed.data
      : c.json({ error: 'Invalid address.' }, 400)
  }), async (c) => {
    await unblockUser(c.get('userId'), c.req.valid('json').email)
    return c.json({ ok: true as const }, 200)
  })
  // Groups are managed here only, like names and blocks: a message must never get an agent to change who one reaches.
  .post('/groups', sameOrigin, validator('json', (value, c) => {
    const parsed = groupBody.safeParse(value)
    return parsed.success
      ? parsed.data
      : c.json({ error: 'Invalid group.' }, 400)
  }), async (c) => {
    await requireCovered(c.get('userId'), 'Creating a group')
    return c.json(await createGroup(c.get('userId'), c.req.valid('json').name), 200)
  })
  .patch('/groups/:id', sameOrigin, validator('json', (value, c) => {
    const parsed = groupBody.safeParse(value)
    return parsed.success
      ? parsed.data
      : c.json({ error: 'Invalid group.' }, 400)
  }), async (c) => {
    return c.json(await renameGroup(c.get('userId'), c.req.param('id'), c.req.valid('json').name), 200)
  })
  .delete('/groups/:id', sameOrigin, async (c) => {
    await deleteGroup(c.get('userId'), c.req.param('id'))
    return c.json({ ok: true as const }, 200)
  })
  .put('/groups/:id/members', sameOrigin, validator('json', (value, c) => {
    const parsed = membersBody.safeParse(value)
    return parsed.success
      ? parsed.data
      : c.json({ error: 'Invalid members.' }, 400)
  }), async (c) => {
    await setMembers(c.get('userId'), c.req.param('id'), c.req.valid('json').contactIds)
    return c.json({ ok: true as const }, 200)
  })
