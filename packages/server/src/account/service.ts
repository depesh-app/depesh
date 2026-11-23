import { and, eq, isNotNull, sql } from 'drizzle-orm'
import { revokeSubscriptionsOf } from '../billing/service.ts'
import { getUser } from '../contacts/service.ts'
import { db } from '../db/index.ts'
import { attachment, contactBlock, oauthAccessToken, oauthConsent, oauthRefreshToken, session, user, userSettings, verification } from '../db/schemas/index.ts'
import { storage } from '../files/storage.ts'
import { env } from '../lib/env.ts'
import { UserError } from '../lib/errors.ts'
import { asLocale, DEFAULT_LOCALE } from '../lib/locale.ts'
import { logger } from '../lib/logger.ts'
import { accountDeletedMail, deletionRequestMail } from '../lib/mail-texts.ts'
import { deliverMail } from '../lib/mailer.ts'
import { signValue, verifyValue } from '../lib/signed.ts'
import { deleteOwnedTeams } from '../teams/service.ts'

const LINK_TTL_SECONDS = 15 * 60
const DELETE_CONCURRENCY = 8

async function localeOf(userId: string) {
  const [row] = await db.select({ locale: userSettings.locale }).from(userSettings).where(eq(userSettings.userId, userId))
  return asLocale(row?.locale) ?? DEFAULT_LOCALE
}

/** Mails a confirmation link: reading the mailbox is what signing in takes, so a session left open is not enough. */
export async function requestDeletion(userId: string): Promise<{ email: string }> {
  const account = await getUser(userId)
  const expires = Math.floor(Date.now() / 1000) + LINK_TTL_SECONDS
  const url = `${env.BASE_URL}/account/delete?token=${signValue('delete-account', `${userId}:${expires}`)}`
  const sent = await deliverMail({ kind: 'deletion-request', to: account.email, ...deletionRequestMail(await localeOf(userId), url) })
  if (!sent)
    throw new UserError('The confirmation mail could not be sent. Try again.', 'mail_failed')
  return { email: account.email }
}

/** The account a deletion link is for, or a UserError when it is forged, expired, or its account is gone. */
export async function checkDeletionToken(token: string): Promise<{ userId: string, email: string }> {
  const value = verifyValue('delete-account', token)
  const [userId, expires] = value?.split(':') ?? []
  if (!userId || !expires || Number(expires) * 1000 < Date.now())
    throw new UserError('This link is invalid or has expired. Ask for a new one in your settings.', 'deletion_link_invalid')
  const [account] = await db.select({ email: user.email }).from(user).where(eq(user.id, userId))
  if (!account)
    throw new UserError('This account was already deleted.', 'deletion_link_invalid')
  return { userId, email: account.email }
}

/**
 * Deletes an account. Access goes first, so nothing new is sent or uploaded meanwhile; then the subscriptions it pays
 * for, ended at once in Polar, and the files in storage, stopping before the database if either fails (running it
 * again is safe); then the teams they own and the user row, whose cascade takes messages sent (out of their recipients' inboxes too), contacts, requests, blocks and settings.
 */
export async function deleteAccount(userId: string): Promise<void> {
  const { email } = await getUser(userId)
  const locale = await localeOf(userId)

  await db.transaction(async (tx) => {
    await tx.delete(session).where(eq(session.userId, userId))
    await tx.delete(oauthConsent).where(eq(oauthConsent.userId, userId))
    await tx.delete(oauthAccessToken).where(eq(oauthAccessToken.userId, userId))
    await tx.delete(oauthRefreshToken).where(eq(oauthRefreshToken.userId, userId))
  })

  // Before anything is deleted, so a Polar failure stops here and the deletion can run again.
  const revoked = await revokeSubscriptionsOf(userId)

  const files = await db.select({ key: attachment.storageKey })
    .from(attachment)
    .where(and(eq(attachment.uploaderId, userId), isNotNull(attachment.storageKey)))
  const keys = files.map(file => file.key!)
  for (let start = 0; start < keys.length; start += DELETE_CONCURRENCY)
    await Promise.all(keys.slice(start, start + DELETE_CONCURRENCY).map(key => storage.delete(key)))

  await db.transaction(async (tx) => {
    // Sign-in links in flight would recreate the account on click. Their address sits in JSON; CASE skips other rows.
    await tx.delete(verification).where(sql`lower(case when ${verification.value} like '{%' then ${verification.value}::jsonb ->> 'email' end) = ${email.toLowerCase()}`)
    // Blocks are by address, not by account: the ones this user set go with them; the ones set on them stay.
    await tx.delete(contactBlock).where(eq(contactBlock.blockerEmail, email.toLowerCase()))
    await deleteOwnedTeams(tx, userId)
    await tx.delete(user).where(eq(user.id, userId))
  })
  logger.info({ files: keys.length, subscriptions: revoked }, 'account deleted')

  await deliverMail({ kind: 'account-deleted', to: email, ...accountDeletedMail(locale) })
}
