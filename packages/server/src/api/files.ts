import { Readable } from 'node:stream'
import { Hono } from 'hono'
import { basename, isViewableImage } from '../files/paths.ts'
import { openDownload, receiveUpload } from '../files/service.ts'
import { verifyFileToken } from '../files/tokens.ts'
import { UserError } from '../lib/errors.ts'

// Plain-text answers: the clients are curl and coding agents, which read the body of an error.
export const filesRoute = new Hono()
  .put('/u/:token', async (c) => {
    const id = verifyFileToken(c.req.param('token'), 'upload')
    if (!id)
      return c.text('This upload URL is invalid or has expired: call prepare_upload again.\n', 403)
    try {
      const upload = await receiveUpload(id, c.req.raw.body)
      return c.text(`Uploaded ${upload.path} (${upload.size} bytes, sha256 verified).\n`, 200)
    }
    catch (err) {
      if (err instanceof UserError)
        return c.text(`${err.message}\n`, 400)
      throw err
    }
  })
  .get('/d/:token', async (c) => {
    const id = verifyFileToken(c.req.param('token'), 'download')
    const download = id
      ? await openDownload(id)
      : null
    if (!download)
      return c.text('This download URL is invalid or has expired: read the message again for a fresh one.\n', 404)
    const name = basename(download.file.path)
    // Raster images open in the browser: they cannot run code, and nosniff keeps a mislabeled file from being read as
    // anything else. Everything else (SVG included, which can hold scripts) is a download that never renders here.
    const image = isViewableImage(download.file.mime)
    return new Response(Readable.toWeb(download.stream) as ReadableStream, {
      headers: {
        'Content-Type': image ? download.file.mime : 'application/octet-stream',
        'Content-Disposition': `${image ? 'inline' : 'attachment'}; filename="${name.replace(/[^\x20-\x7E]|["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name)}`,
        'Content-Length': String(download.file.size),
        'X-Content-Type-Options': 'nosniff',
        // The browser's own image page loads the image and styles itself, which default-src 'none' alone would block.
        'Content-Security-Policy': image ? 'sandbox; default-src \'none\'; img-src *; style-src \'unsafe-inline\'' : 'sandbox; default-src \'none\'',
        'Cache-Control': 'private, no-store',
      },
    })
  })
