import type { Locale } from '../lib/locale.ts'
import { requestMail } from '../lib/mail-texts.ts'
import { sendMail } from '../lib/mailer.ts'
import { cleanLine, cleanName, defang } from '../lib/text.ts'

interface RequestMail {
  sender: { name: string, email: string }
  to: string
  url: string
  expiresAt: Date
  /** The subject of the message waiting on the request, never its body. */
  subject?: string
}

export function sendRequestMail(locale: Locale, { sender, to, url, expiresAt, subject }: RequestMail): void {
  // The verified address is depesh's to show as is; the name and subject are the sender's, defanged.
  const name = defang(cleanName(sender.name))
  sendMail({
    kind: 'contact-request',
    to,
    ...requestMail(locale, {
      who: name ? `${name} (${sender.email})` : sender.email,
      shortName: name || sender.email,
      url,
      expiresAt,
      subject: subject === undefined ? undefined : defang(cleanLine(subject)),
    }),
  })
}
