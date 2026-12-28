import { sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { redactPath, requestLogger } from '../src/api/request-logger.ts'
import { db } from '../src/db/index.ts'
import { attachment } from '../src/db/schemas/index.ts'
import { logger } from '../src/lib/logger.ts'
import { sanitizeError, serializeError } from '../src/lib/scrub.ts'
import { connectAgent, request } from './helpers.ts'

afterEach(() => {
  vi.restoreAllMocks()
})

async function failure(run: () => Promise<unknown>): Promise<unknown> {
  try {
    await run()
  }
  catch (err) {
    return err
  }
  throw new Error('expected the query to fail')
}

describe('logs never hold tokens or user content', () => {
  it('replaces bearer tokens in paths', () => {
    expect(redactPath('/files/d/eyJhIjoiZCJ9.sig')).toBe('/files/d/:token')
    expect(redactPath('/files/u/eyJhIjoidSJ9.sig')).toBe('/files/u/:token')
    expect(redactPath('/api/invites/abc123/accept')).toBe('/api/invites/:token/accept')
    expect(redactPath('/invite/abc123')).toBe('/invite/:token')
    expect(redactPath('/api/settings')).toBe('/api/settings')
  })

  it('drops the values a failed query and Postgres quote, keeping what helps debugging', async () => {
    const err = await failure(() => db.execute(sql`select ${'SECRET BODY\nsecond line'}::int`))
    expect(JSON.stringify(err, Object.getOwnPropertyNames(err))).toContain('SECRET BODY')
    const serialized = JSON.stringify(serializeError(err))
    expect(serialized).toContain('Failed query: select $1::int (postgres 22P02)')
    expect(serialized).toContain('observability.test.ts')
    expect(serialized).not.toContain('SECRET')
    expect(serialized).not.toContain('second line')
    expect((sanitizeError(err) as Error).message).toBe('Failed query: select $1::int (postgres 22P02)')
  })

  it('drops the failing row Postgres puts in constraint errors', async () => {
    const err = await failure(() => db.insert(attachment).values({
      id: 'att_scrubcheck0000000',
      uploaderId: 'nobody',
      path: 'SECRET PATH.txt',
      size: 1,
      sha256: 'x',
      mime: 'text/plain',
      state: 'bogus' as 'ready',
      expiresAt: new Date(),
    }))
    expect(JSON.stringify(err, Object.getOwnPropertyNames(err))).toContain('SECRET PATH')
    const serialized = JSON.stringify(serializeError(err))
    expect(serialized).toContain('constraint attachment_state_check, table attachment')
    expect(serialized).not.toContain('SECRET PATH')
  })

  it('logs one line per request with a redacted path, and a request id', async () => {
    const warn = vi.spyOn(logger, 'warn')
    const res = await request('/files/d/some.token')
    expect(res.status).toBe(404)
    expect(res.headers.get('x-request-id')).toBeTruthy()
    expect(warn).toHaveBeenCalledWith(expect.objectContaining({ method: 'GET', path: '/files/d/:token', status: 404 }), 'GET /files/d/:token 404')
    expect(JSON.stringify(warn.mock.calls)).not.toContain('some.token')
  })

  it('leaves successful page and asset loads out, keeping backend requests and failed assets', async () => {
    // Tests run without the built web app, so a small app stands in for it.
    const web = new Hono()
      .use(requestLogger)
      .get('/sign-in', c => c.html('<div id="app"></div>'))
      .get('/assets/index.js', c => c.text('js'))
      .get('/api/ping', c => c.json({ ok: true }))
    const info = vi.spyOn(logger, 'info')
    const warn = vi.spyOn(logger, 'warn')
    for (const path of [
      '/sign-in',
      '/assets/index.js',
      '/api/ping',
      '/assets/old-chunk.js',
    ])
      await web.request(path)
    const paths = (spy: typeof info) => spy.mock.calls.map(([fields]) => (fields as { path?: string }).path)
    expect(paths(info)).toEqual(['/api/ping'])
    expect(paths(warn)).toEqual(['/assets/old-chunk.js'])
  })

  it('logs each tool call by name and outcome, never its arguments', async () => {
    const agent = await connectAgent('logs@observability.test', 'Logs')
    const info = vi.spyOn(logger, 'info')
    await agent.call('send_message', {
      to: [agent.email],
      subject: 'Logged?',
      body: 'SECRET TOOL BODY',
    })
    expect(info).toHaveBeenCalledWith(expect.objectContaining({ tool: 'send_message', outcome: 'ok' }), 'tool send_message ok')
    expect(JSON.stringify(info.mock.calls)).not.toContain('SECRET TOOL BODY')
  })
})

describe('health', () => {
  it('checks the database', async () => {
    const res = await request('/health')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      status: 'ok',
      services: {
        db: { status: 'ok' },
      },
    })
  })
})
