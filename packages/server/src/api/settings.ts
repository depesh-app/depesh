import { Hono } from 'hono'
import { z } from 'zod'
import { LOCALES } from '../lib/locale.ts'
import { getSettings, unsubscribe, updateSettings } from '../settings/service.ts'
import { requireUser, sameOrigin } from './session.ts'

const settingsPatch = z.object({
  name: z.string().optional(),
  emailNotifications: z.boolean().optional(),
  locale: z.enum(LOCALES).optional(),
})

export const settingsRoute = new Hono()
  .get('/', requireUser, async c => c.json(await getSettings(c.get('userId'))))
  .patch('/', sameOrigin, requireUser, async (c) => {
    const parsed = settingsPatch.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success)
      return c.json({ error: 'Invalid settings.' }, 400)
    return c.json(await updateSettings(c.get('userId'), parsed.data))
  })

// RFC 8058 one-click unsubscribe: mail clients POST here from the List-Unsubscribe header, with no session and
// no origin. The unsubscribe page posts here too. A GET never unsubscribes: link scanners follow GETs.
export const notificationsRoute = new Hono()
  .post('/unsubscribe', async (c) => {
    await unsubscribe(c.req.query('token') ?? '')
    return c.json({ ok: true as const })
  })
