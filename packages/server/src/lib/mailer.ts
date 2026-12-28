import nodemailer from 'nodemailer'
import { env } from './env.ts'
import { logger } from './logger.ts'

/** What a mail is, for the logs: they never get its address or subject (subjects carry people's names). */
export type MailKind = 'sign-in' | 'contact-request' | 'team-invitation' | 'notification' | 'deletion-request' | 'account-deleted'

export interface Mail {
  kind: MailKind
  to: string
  subject: string
  text: string
  headers?: Record<string, string>
}

const transport = env.SMTP_HOST && env.SMTP_PORT && env.SMTP_FROM
  ? nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      // 465 is implicit TLS; 587/25 upgrade via STARTTLS.
      secure: env.SMTP_PORT === 465,
      auth: env.SMTP_USER && env.SMTP_PASS
        ? { user: env.SMTP_USER, pass: env.SMTP_PASS }
        : undefined,
    })
  : null

function described(mail: Mail) {
  return {
    kind: mail.kind,
    toDomain: mail.to.split('@').pop(),
  }
}

/**
 * Resolves false when sending failed. Without SMTP (dev and tests only: env.ts requires it in production), the mail
 * is logged whole, links included, and counts as delivered: jobs that mark what they mailed must not retry forever.
 */
export async function deliverMail(mail: Mail): Promise<boolean> {
  if (!transport) {
    logger.info({ to: mail.to, subject: mail.subject, text: mail.text }, 'smtp not configured, mail logged')
    return true
  }
  const { kind: _kind, ...message } = mail
  try {
    await transport.sendMail({ from: env.SMTP_FROM, ...message })
    logger.info(described(mail), 'mail sent')
    return true
  }
  catch (err) {
    logger.error({
      err,
      ...described(mail),
    }, 'mail send failed')
    return false
  }
}

// Fire-and-forget: auth flows must not await delivery (timing attacks) nor fail on it.
export function sendMail(mail: Mail): void {
  void deliverMail(mail)
}
