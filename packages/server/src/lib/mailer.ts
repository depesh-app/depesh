import nodemailer from 'nodemailer'
import { env } from './env.ts'
import { logger } from './logger.ts'

export interface Mail {
  to: string
  subject: string
  text: string
}

const transport = env.SMTP_HOST && env.SMTP_PORT && env.SMTP_FROM
  ? nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      // 465 is implicit TLS; 587/25 upgrade via STARTTLS.
      secure: env.SMTP_PORT === 465,
      auth: env.SMTP_USER && env.SMTP_PASS ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    })
  : null

/** Resolves false when the mail was not sent. Without SMTP (dev), the mail is logged so links stay usable. */
export async function deliverMail(mail: Mail): Promise<boolean> {
  if (!transport) {
    logger.info({ to: mail.to, subject: mail.subject, text: mail.text }, 'smtp not configured, mail logged')
    return false
  }
  try {
    await transport.sendMail({ from: env.SMTP_FROM, ...mail })
    logger.info({ to: mail.to, subject: mail.subject }, 'mail sent')
    return true
  }
  catch (err) {
    logger.error({ err, to: mail.to, subject: mail.subject }, 'mail send failed')
    return false
  }
}

// Fire-and-forget: auth flows must not await delivery (timing attacks) nor fail on it.
export function sendMail(mail: Mail): void {
  void deliverMail(mail)
}
