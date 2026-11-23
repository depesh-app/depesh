import process from 'node:process'
import { vi } from 'vitest'
import { TEST_ENV } from './test-env.ts'

for (const [key, value] of Object.entries(TEST_ENV))
  process.env[key] = value

vi.mock('../src/lib/mailer.ts', async () => {
  const { sentMails } = await import('./mail-capture.ts')
  return {
    sendMail: (mail: (typeof sentMails)[number]) => sentMails.push(mail),
    deliverMail: async (mail: (typeof sentMails)[number]) => sentMails.push(mail) > 0,
  }
})
