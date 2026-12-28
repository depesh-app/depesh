import { describe, expect, it } from 'vitest'
import { renderMessage } from './markdown'

const render = (body: string) => renderMessage(body, 'Image')

describe('renderMessage', () => {
  it('renders Markdown', () => {
    expect(render('# Plan\n\n**bold** and `code`\n- one\n- two')).toBe(
      '<h1>Plan</h1>\n<p><strong>bold</strong> and <code>code</code></p>\n<ul>\n<li>one</li>\n<li>two</li>\n</ul>\n',
    )
  })

  it('escapes raw HTML instead of rendering it', () => {
    const html = render('<script>alert(1)</script>\n\n<img src=x onerror=alert(1)> <a href="https://evil.example">x</a>')
    expect(html).not.toMatch(/<(script|img)\b/)
    expect(html).toContain('&lt;script&gt;')
    expect(html).toContain('&lt;a href=')
  })

  it('shows the destination next to each link, opened in a new tab', () => {
    expect(render('[your bank](https://evil.example/login)')).toBe(
      '<p><a href="https://evil.example/login" target="_blank" rel="noopener noreferrer nofollow ugc">your bank</a> <span class="link-destination">(evil.example)</span></p>\n',
    )
    expect(render('[paypal.com](https://evil.example)')).toContain('(evil.example)')
    expect(render('[mail us](mailto:attacker@evil.example?subject=hi)')).toContain('(attacker@evil.example)')
  })

  it('does not repeat a destination the link text already spells', () => {
    expect(render('See https://example.com/a and <https://example.com>')).not.toContain('link-destination')
    expect(render('<someone@example.com>')).not.toContain('link-destination')
  })

  it('shows look-alike domains in punycode, even when the text spells the URL', () => {
    const html = render('[https://pаypal.com](https://pаypal.com)')
    expect(html).toContain('(xn--')
    expect(render('https://pаypal.com/x')).toContain('(xn--')
  })

  it('drops links that are not http(s) or mailto, keeping their text', () => {
    for (const href of [
      'javascript:alert(1)',
      '/api/contacts',
      'ftp://example.com/x',
      'data:text/html,x',
      'vbscript:x',
    ])
      expect(render(`[click](${href})`), href).not.toContain('<a')
    expect(render('[click](/api/contacts)')).toBe('<p>click</p>\n')
  })

  it('never loads an image: it becomes a link to its address', () => {
    expect(render('![chart](https://tracker.example/pixel.png)')).toBe(
      '<p><a href="https://tracker.example/pixel.png" target="_blank" rel="noopener noreferrer nofollow ugc">Image: chart</a> <span class="link-destination">(tracker.example)</span></p>\n',
    )
    expect(render('![](data:image/png;base64,AAAA)')).toBe('<p>Image</p>\n')
    expect(render('[![logo](https://x.example/l.png)](https://y.example)')).toBe(
      '<p><a href="https://y.example" target="_blank" rel="noopener noreferrer nofollow ugc">logo</a> <span class="link-destination">(y.example)</span></p>\n',
    )
  })

  it('escapes the content of code blocks and attributes', () => {
    expect(render('```"><script>\n<b>x</b>\n```')).not.toMatch(/<(script|b)>/)
    expect(render('[x](https://example.com/"onmouseover="alert(1))')).not.toContain('" onmouseover')
  })
})
