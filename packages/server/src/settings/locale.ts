import type { Locale } from '../lib/locale.ts'
import { inArray } from 'drizzle-orm'
import { db } from '../db/index.ts'
import { userSettings } from '../db/schemas/index.ts'

/** The saved language of each user who has one; users without stay out of the map. */
export async function savedLocales(userIds: string[]): Promise<Map<string, Locale>> {
  if (!userIds.length)
    return new Map()
  const rows = await db.select({ userId: userSettings.userId, locale: userSettings.locale })
    .from(userSettings)
    .where(inArray(userSettings.userId, userIds))
  return new Map(rows.filter(row => row.locale).map(row => [row.userId, row.locale!]))
}
