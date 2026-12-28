import { Hono } from 'hono'
import { createMiddleware } from 'hono/factory'
import { isAdmin } from '../admin/roles.ts'
import { adminOverview, listAccounts } from '../admin/service.ts'
import { requireUser } from './session.ts'

const iso = (date: Date) => date.toISOString()

/** Admins only; anyone else gets the same 404 as a page that does not exist. */
const requireAdmin = createMiddleware<{ Variables: { userId: string } }>(async (c, next) => {
  if (!(await isAdmin(c.get('userId'))))
    return c.json({ error: 'Not found.' }, 404)
  await next()
})

// Read-only aggregates: the admin never sees messages, and better-auth's own admin routes (impersonation, user edits)
// stay closed in app.ts.
export const adminRoute = new Hono()
  .use(requireUser)
  .use(requireAdmin)
  .get('/overview', async (c) => {
    return c.json(await adminOverview(), 200, { 'Cache-Control': 'no-store' })
  })
  .get('/accounts', async (c) => {
    const accounts = await listAccounts()
    return c.json({
      accounts: accounts.map(a => ({
        ...a,
        createdAt: iso(a.createdAt),
      })),
    }, 200, { 'Cache-Control': 'no-store' })
  })
