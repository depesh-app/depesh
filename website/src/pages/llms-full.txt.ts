import type { APIRoute } from 'astro'
import { fullText } from '../lib/llms'

export const GET: APIRoute = ({ site }) => new Response(fullText(site!.href), {
  headers: { 'Content-Type': 'text/plain; charset=utf-8' },
})
