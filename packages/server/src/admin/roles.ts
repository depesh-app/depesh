import { eq } from 'drizzle-orm'
import { db } from '../db/index.ts'
import { user } from '../db/schemas/index.ts'

// Roles are set by hand in the database. admin: the operator, who sees the admin page. comp: an account given a
// subscription for free (reviewers, partners, friends), with no admin access.
export type Role = 'admin' | 'comp'

/** better-auth's admin plugin keeps roles as a comma-separated list. */
export function hasRole(role: string | null | undefined, wanted: Role): boolean {
  return (role ?? '').split(',').map(r => r.trim()).includes(wanted)
}

export function hasAdminRole(role: string | null | undefined): boolean {
  return hasRole(role, 'admin')
}

async function roleOf(userId: string): Promise<string | null> {
  const [row] = await db.select({ role: user.role }).from(user).where(eq(user.id, userId))
  return row?.role ?? null
}

export async function isAdmin(userId: string): Promise<boolean> {
  return hasAdminRole(await roleOf(userId))
}

/** Admins and comp accounts send without a subscription. */
export async function needsNoSubscription(userId: string): Promise<boolean> {
  const role = await roleOf(userId)
  return hasRole(role, 'admin') || hasRole(role, 'comp')
}
