import type { MessageView } from '../messages/service.ts'
import { Hono } from 'hono'
import { z } from 'zod'
import { getUser, receivedRequests } from '../contacts/service.ts'
import { isViewableImage } from '../files/paths.ts'
import { downloadUrl } from '../files/tokens.ts'
import { canSeeAttachment, getMessage, inboxCounts, listInbox, markDone, markThreadRead, reopen } from '../messages/service.ts'
import { hasConnectedAgent } from '../settings/service.ts'
import { requireUser, sameOrigin } from './session.ts'

const PAGE_SIZE = 50

const listQuery = z.object({
  status: z.enum(['open', 'unread', 'done']).default('open'),
  before: z.string().regex(/^msg_\w+$/).optional(),
})

const iso = (date: Date) => date.toISOString()
function isoOrNull(date: Date | null) {
  return date
    ? date.toISOString()
    : null
}
const noStore = { 'Cache-Control': 'no-store' }

function serializeMessage(view: MessageView) {
  return {
    id: view.id,
    subject: view.subject,
    body: view.body,
    createdAt: iso(view.createdAt),
    fromMe: view.fromMe,
    sender: {
      name: view.sender.name,
      email: view.sender.email,
      alias: view.sender.alias,
      renamedFrom: view.sender.renamedFrom && {
        name: view.sender.renamedFrom.name,
        at: iso(view.sender.renamedFrom.at),
      },
    },
    recipients: view.recipients.map(({ renamedFrom: _, ...recipient }) => recipient),
    received: view.received && {
      readAt: isoOrNull(view.received.readAt),
      doneAt: isoOrNull(view.received.doneAt),
    },
    files: view.files.map(file => ({
      id: file.id,
      path: file.path,
      size: file.size,
      sensitive: file.sensitive,
      expired: file.expired,
      viewable: isViewableImage(file.mime),
    })),
  }
}

// The web inbox: reading and marking done only, never writing. Bodies are rendered by the web app as untrusted content.
export const inboxRoute = new Hono()
  .use(requireUser)
  // What the home page, the menu and the inbox banners need.
  .get('/overview', async (c) => {
    const userId = c.get('userId')
    const [counts, hasAgent, requests] = await Promise.all([
      inboxCounts(userId),
      hasConnectedAgent(userId),
      getUser(userId).then(receivedRequests),
    ])
    return c.json({ ...counts, hasAgent, requests: requests.length }, 200, noStore)
  })
  .get('/', async (c) => {
    const parsed = listQuery.safeParse(c.req.query())
    if (!parsed.success)
      return c.json({ error: 'Invalid query.' }, 400)
    const inbox = await listInbox(c.get('userId'), parsed.data.status, PAGE_SIZE, parsed.data.before)
    return c.json({
      entries: inbox.entries.map(entry => ({
        id: entry.id,
        subject: entry.subject,
        deliveredAt: iso(entry.deliveredAt),
        read: Boolean(entry.readAt),
        done: Boolean(entry.doneAt),
        sender: entry.sender,
        files: entry.files,
      })),
      hasMore: inbox.hasMore,
      open: inbox.open,
      unread: inbox.unread,
    }, 200, noStore)
  })
  // Pure read: the page marks the thread read with the POST below once it shows it.
  .get('/messages/:id', async (c) => {
    const view = await getMessage(c.get('userId'), c.req.param('id'), true)
    return c.json({
      id: view.target.id,
      messages: view.messages.map(serializeMessage),
    }, 200, noStore)
  })
  .post('/messages/:id/read', sameOrigin, async (c) => {
    await markThreadRead(c.get('userId'), c.req.param('id'))
    return c.json({ ok: true as const }, 200)
  })
  .post('/messages/:id/done', sameOrigin, async (c) => {
    await markDone(c.get('userId'), c.req.param('id'))
    return c.json({ ok: true as const }, 200)
  })
  .post('/messages/:id/reopen', sameOrigin, async (c) => {
    await reopen(c.get('userId'), c.req.param('id'))
    return c.json({ ok: true as const }, 200)
  })
  // A fresh signed URL on each click, so a page left open past the token's hour still downloads; the bytes always
  // go through /files/d and its headers.
  .get('/files/:id', async (c) => {
    const id = c.req.param('id')
    if (!await canSeeAttachment(c.get('userId'), id))
      return c.text('File not found.\n', 404)
    c.header('Cache-Control', 'no-store')
    return c.redirect(downloadUrl(id), 302)
  })
