import { and, gt, inArray, isNotNull, sql } from 'drizzle-orm'
import { db } from '../db/index.ts'
import { userSettings } from '../db/schemas/index.ts'

/** How long contacts see someone's former name after they rename themselves. */
export const RENAME_DAYS = 30

export interface Rename {
  /** The name they had before this window's first rename. */
  name: string
  at: Date
}

/** The recent renames of these users, by id. Users who did not rename themselves in the last 30 days are absent. */
export async function renamesOf(userIds: string[]): Promise<Map<string, Rename>> {
  if (!userIds.length)
    return new Map()
  const rows = await db.select({ userId: userSettings.userId, name: userSettings.previousName, at: userSettings.nameChangedAt })
    .from(userSettings)
    .where(and(
      inArray(userSettings.userId, userIds),
      isNotNull(userSettings.previousName),
      gt(userSettings.nameChangedAt, sql`now() - make_interval(days => ${RENAME_DAYS})`),
    ))
  return new Map(rows.map(row => [
    row.userId,
    { name: row.name!, at: row.at! },
  ]))
}
