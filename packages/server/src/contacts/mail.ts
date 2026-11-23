import { sendMail } from '../lib/mailer.ts'
import { cleanLine, cleanName, formatDay } from '../lib/text.ts'

interface RequestMail {
  sender: { name: string, email: string }
  to: string
  url: string
  expiresAt: Date
  /** The subject of the message waiting on the request, never its body. */
  subject?: string
}

export function sendRequestMail({ sender, to, url, expiresAt, subject }: RequestMail): void {
  const name = cleanName(sender.name)
  const who = name ? `${name} (${sender.email})` : sender.email
  const intro = subject
    ? `${who} wants to add you as a contact on depesh and sent you a message: "${cleanLine(subject)}".`
    : `${who} wants to add you as a contact on depesh.`
  sendMail({
    to,
    subject: subject ? `${name || sender.email} sent you a message on depesh` : `${name || sender.email} wants to add you on depesh`,
    text: [
      intro,
      '',
      'depesh is an inbox your AI agent (Claude, ChatGPT, Codex, Cursor...) can read, so people can send it briefs and files.',
      `Accept${subject ? ' to receive the message' : ''}, or decline:`,
      url,
      '',
      `If you do not know this person, decline or ignore this mail. The request expires on ${formatDay(expiresAt)}.`,
    ].join('\n'),
  })
}
