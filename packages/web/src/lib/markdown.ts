import type { StateCore, Token } from 'markdown-it'
import MarkdownIt from 'markdown-it'

// Message bodies come from other people: raw HTML is escaped (html: false), and every link goes through `secureLinks`.
const md = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: true,
  typographer: false,
})

const LINK_PROTOCOLS = ['http:', 'https:', 'mailto:']

interface RenderEnv {
  imageLabel: string
}

function parse(href: string): URL | null {
  try {
    const url = new URL(href)
    return LINK_PROTOCOLS.includes(url.protocol)
      ? url
      : null
  }
  catch {
    return null
  }
}

/** What the reader must see next to a link: the host it opens (punycode, so look-alikes show), or the mail address. */
function destination(url: URL): string {
  return url.protocol === 'mailto:'
    ? decodeURIComponent(url.pathname)
    : url.hostname
}

/** A link whose text is already its plain ASCII address does not need the destination repeated. */
function textShowsDestination(text: string, url: URL): boolean {
  const trimmed = text.trim()
  // eslint-disable-next-line no-control-regex
  if (!trimmed || /\s/.test(trimmed) || !/^[\x00-\x7F]+$/.test(trimmed))
    return false
  if (url.protocol === 'mailto:')
    return trimmed.replace(/^mailto:/i, '').toLowerCase() === destination(url).toLowerCase()
  const asUrl = parse(/^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`)
  return asUrl?.hostname === url.hostname
}

function plainText(tokens: Token[]): string {
  return tokens.map(token => token.type === 'text' || token.type === 'code_inline'
    ? token.content
    : '').join('')
}

/**
 * Keeps only http(s) and mailto links, opened in a new tab and followed by their destination; other links become
 * their text. Images are never loaded: each becomes a link to its address (or its alt text alone inside a link).
 */
function secureLinks(state: StateCore): void {
  const env = state.env as unknown as RenderEnv
  const text = (content: string) => Object.assign(new state.Token('text', '', 0), { content })

  for (const block of state.tokens) {
    if (block.type !== 'inline' || !block.children)
      continue
    const out: Token[] = []
    // Open links: the URL to show at their close, or null for a link dropped to its text.
    const open: { url: URL | null, start: number }[] = []

    for (const token of block.children) {
      if (token.type === 'link_open') {
        const url = parse(String(token.attrGet('href') ?? ''))
        open.push({ url, start: out.length + 1 })
        if (url) {
          token.attrSet('target', '_blank')
          token.attrSet('rel', 'noopener noreferrer nofollow ugc')
          out.push(token)
        }
        continue
      }
      if (token.type === 'link_close') {
        const link = open.pop()
        if (link?.url) {
          out.push(token)
          if (!textShowsDestination(plainText(out.slice(link.start, -1)), link.url)) {
            out.push(Object.assign(new state.Token('link_destination', '', 0), {
              content: destination(link.url),
            }))
          }
        }
        continue
      }
      if (token.type === 'image') {
        const alt = plainText(token.children ?? []) || token.content
        const label = alt
          ? `${env.imageLabel}: ${alt}`
          : env.imageLabel
        const url = parse(String(token.attrGet('src') ?? ''))
        if (!url || open.length) {
          out.push(text(alt || label))
          continue
        }
        const linkOpen = new state.Token('link_open', 'a', 1)
        linkOpen.attrs = [
          ['href', url.href],
          ['target', '_blank'],
          ['rel', 'noopener noreferrer nofollow ugc'],
        ]
        out.push(linkOpen, text(label), new state.Token('link_close', 'a', -1))
        out.push(Object.assign(new state.Token('link_destination', '', 0), {
          content: destination(url),
        }))
        continue
      }
      out.push(token)
    }
    block.children = out
  }
}

md.core.ruler.push('secure_links', secureLinks)
md.renderer.rules.link_destination = (tokens, idx) => ` <span class="link-destination">(${md.utils.escapeHtml(tokens[idx]!.content)})</span>`

/** Renders an untrusted message body to HTML that is safe for v-html. `imageLabel` names an image. */
export function renderMessage(body: string, imageLabel: string): string {
  return md.render(body, { imageLabel } satisfies RenderEnv)
}
