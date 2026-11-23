import type { Mail } from '../src/lib/mailer.ts'

/** Mails the mocked mailer received, in order. Shared by setup-env.ts and the helpers. */
export const sentMails: Mail[] = []
