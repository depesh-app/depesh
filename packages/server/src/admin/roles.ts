import { eq } from 'drizzle-orm'
import { db } from '../db/index.ts'
import { user } from '../db/schemas/index.ts'

/** better-auth's admin plugin keeps roles as a comma-separated list. */
export function hasAdminRole(role: string | null | undefined): boolean {
  return (role ?? '').split(',').map(r => r.trim()).includes('admin')
}

/** Admins are set by hand in the database: they need no subscription and see the admin page. */
export async function isAdmin(userId: string): Promise<boolean> {
  const [row] = await db.select({ role: user.role }).from(user).where(eq(user.id, userId))
  return hasAdminRole(row?.role)
}
