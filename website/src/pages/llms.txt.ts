import type { APIRoute } from 'astro'
import { overview } from '../lib/llms'

export const GET: APIRoute = ({ site }) => new Response(overview(site!.href), {
  headers: { 'Content-Type': 'text/plain; charset=utf-8' },
})
