import type { Locale } from '../lib/locale.ts'
import { eq, sql } from 'drizzle-orm'
import { getUser } from '../contacts/service.ts'
import { db } from '../db/index.ts'
import { oauthConsent, user, userSettings } from '../db/schemas/index.ts'
import { env } from '../lib/env.ts'
import { UserError } from '../lib/errors.ts'
import { signValue, verifyValue } from '../lib/signed.ts'
import { cleanLine } from '../lib/text.ts'

export const NAME_MAX = 80

export interface Settings {
  name: string
  email: string
  emailNotifications: boolean
  /** Null until the web app saves the browser's language. */
  locale: Locale | null
}

/** Whether the user has ever allowed an agent (an OAuth consent), to tell newcomers how to connect one. */
export async function hasConnectedAgent(userId: string): Promise<boolean> {
  const [row] = await db.select({ id: oauthConsent.id }).from(oauthConsent).where(eq(oauthConsent.userId, userId)).limit(1)
  return Boolean(row)
}

export async function getSettings(userId: string): Promise<Settings> {
  const account = await getUser(userId)
  const [row] = await db.select({ emailNotifications: userSettings.emailNotifications, locale: userSettings.locale }).from(userSettings).where(eq(userSettings.userId, userId))
  return { name: account.name, email: account.email, emailNotifications: row?.emailNotifications ?? true, locale: row?.locale ?? null }
}

/** The name contacts see and address messages to. No "@" or angle brackets: a name must not pass for an address. */
export function validateName(raw: string): string {
  const name = cleanLine(raw)
  if (!name)
    throw new UserError('Enter your name.', 'name_empty')
  if (name.length > NAME_MAX)
    throw new UserError(`Keep your name under ${NAME_MAX} characters.`, 'name_too_long', { max: NAME_MAX })
  if (/[@<>]/.test(name))
    throw new UserError('Your name cannot contain "@", "<" or ">".', 'name_characters')
  return name
}

export async function updateSettings(userId: string, changes: { name?: string, emailNotifications?: boolean, locale?: Locale }): Promise<Settings> {
  if (changes.name !== undefined)
    await db.update(user).set({ name: validateName(changes.name) }).where(eq(user.id, userId))
  if (changes.emailNotifications !== undefined)
    await setEmailNotifications(userId, changes.emailNotifications)
  if (changes.locale !== undefined) {
    await db.insert(userSettings)
      .values({ userId, locale: changes.locale })
      .onConflictDoUpdate({ target: userSettings.userId, set: { locale: changes.locale, updatedAt: sql`now()` } })
  }
  return getSettings(userId)
}

async function setEmailNotifications(userId: string, enabled: boolean): Promise<void> {
  await db.insert(userSettings)
    .values({ userId, emailNotifications: enabled })
    .onConflictDoUpdate({ target: userSettings.userId, set: { emailNotifications: enabled, updatedAt: sql`now()` } })
}

/** The page a person opens from a mail to turn notifications off; it asks before doing it. */
export function unsubscribePageUrl(userId: string): string {
  return `${env.BASE_URL}/unsubscribe?token=${signValue('unsubscribe', userId)}`
}

/** RFC 8058 one-click target, POSTed by mail clients from the List-Unsubscribe header. */
export function oneClickUnsubscribeUrl(userId: string): string {
  return `${env.BASE_URL}/api/notifications/unsubscribe?token=${signValue('unsubscribe', userId)}`
}

export async function unsubscribe(token: string): Promise<void> {
  const userId = verifyValue('unsubscribe', token)
  if (!userId)
    throw new UserError('This unsubscribe link is not valid.', 'unsubscribe_invalid')
  await setEmailNotifications(userId, false)
}
