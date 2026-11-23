/** Mails the mocked mailer received, in order. Shared by setup-env.ts and the helpers. */
export const sentMails: { to: string, subject: string, text: string }[] = []
