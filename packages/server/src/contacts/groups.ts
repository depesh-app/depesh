import type { Person } from './service.ts'
import { and, asc, count, eq, inArray, ne, sql } from 'drizzle-orm'
import { db } from '../db/index.ts'
import { contact, contactGroup, contactGroupMember, member, organization, user } from '../db/schemas/index.ts'
import { UserError } from '../lib/errors.ts'
import { newId } from '../lib/ids.ts'
import { cleanLine, normalizeName } from '../lib/text.ts'

// members: a group always fits in one message (20 recipients).
export const GROUP_RULES = { nameMax: 80, members: 20, groups: 50 } as const

export interface Group {
  id: string
  name: string
  members: Person[]
}

/** The user's groups and their members (with the names the user gave them), by name. */
export async function listGroups(userId: string): Promise<Group[]> {
  const groups = await db.select({ id: contactGroup.id, name: contactGroup.name })
    .from(contactGroup)
    .where(eq(contactGroup.ownerId, userId))
    .orderBy(asc(sql`lower(${contactGroup.name})`))
  if (!groups.length)
    return []
  const members = await db.select({ groupId: contactGroupMember.groupId, id: user.id, name: user.name, email: user.email, alias: contact.alias })
    .from(contactGroupMember)
    .innerJoin(contact, and(eq(contact.ownerId, contactGroupMember.ownerId), eq(contact.contactId, contactGroupMember.contactId)))
    .innerJoin(user, eq(user.id, contactGroupMember.contactId))
    .where(inArray(contactGroupMember.groupId, groups.map(g => g.id)))
    .orderBy(asc(sql`lower(coalesce(${contact.alias}, ${user.name}))`), asc(user.email))
  return groups.map(group => ({
    ...group,
    members: members.filter(m => m.groupId === group.id).map(({ groupId: _, ...m }) => m),
  }))
}

/** The user's group with this name, ignoring accents and case, or null. */
export async function groupNamed(userId: string, name: string, exceptGroupId?: string): Promise<string | null> {
  const wanted = normalizeName(name)
  const groups = await db.select({ name: contactGroup.name })
    .from(contactGroup)
    .where(and(eq(contactGroup.ownerId, userId), exceptGroupId ? ne(contactGroup.id, exceptGroupId) : undefined))
  return groups.find(g => normalizeName(g.name) === wanted)?.name ?? null
}

/**
 * What a group name would collide with among the names the user sends to: their other groups, their team, the names
 * they gave contacts and their contacts' own names, ignoring accents and case. Null when it is free.
 */
async function nameInUse(userId: string, name: string, exceptGroupId?: string): Promise<string | null> {
  const group = await groupNamed(userId, name, exceptGroupId)
  if (group)
    return group
  const wanted = normalizeName(name)
  const [team] = await db.select({ name: organization.name })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .where(eq(member.userId, userId))
  if (team && normalizeName(team.name) === wanted)
    return team.name
  const contacts = await db.select({ name: user.name, alias: contact.alias })
    .from(contact)
    .innerJoin(user, eq(user.id, contact.contactId))
    .where(eq(contact.ownerId, userId))
  for (const c of contacts) {
    if (c.alias && normalizeName(c.alias) === wanted)
      return c.alias
    if (c.name && normalizeName(c.name) === wanted)
      return c.name
  }
  return null
}

async function checkName(userId: string, raw: string, groupId?: string): Promise<string> {
  const name = cleanLine(raw)
  if (!name)
    throw new UserError('Give the group a name.', 'group_name_empty')
  if (name.length > GROUP_RULES.nameMax)
    throw new UserError(`Keep the group name under ${GROUP_RULES.nameMax} characters.`, 'group_name_too_long', { max: GROUP_RULES.nameMax })
  if (/[@<>]/.test(name))
    throw new UserError('The group name cannot contain "@", "<" or ">".', 'group_name_characters')
  // A group name must resolve on its own in send_message: never the same as a contact or another group.
  const taken = await nameInUse(userId, name, groupId)
  if (taken)
    throw new UserError(`"${taken}" is already the name of a contact, a group or your team.`, 'group_name_taken', { name: taken })
  return name
}

async function ownGroup(userId: string, groupId: string): Promise<void> {
  const [found] = await db.select({ id: contactGroup.id }).from(contactGroup).where(and(eq(contactGroup.id, groupId), eq(contactGroup.ownerId, userId)))
  if (!found)
    throw new UserError('This group does not exist.', 'group_not_found')
}

export async function createGroup(userId: string, rawName: string): Promise<{ id: string, name: string }> {
  const [existing] = await db.select({ n: count() }).from(contactGroup).where(eq(contactGroup.ownerId, userId))
  if ((existing?.n ?? 0) >= GROUP_RULES.groups)
    throw new UserError(`You have ${GROUP_RULES.groups} groups, the limit.`, 'group_quota', { limit: GROUP_RULES.groups })
  const name = await checkName(userId, rawName)
  const id = newId('grp')
  await db.insert(contactGroup).values({ id, ownerId: userId, name })
  return { id, name }
}

export async function renameGroup(userId: string, groupId: string, rawName: string): Promise<{ id: string, name: string }> {
  await ownGroup(userId, groupId)
  const name = await checkName(userId, rawName, groupId)
  await db.update(contactGroup).set({ name }).where(and(eq(contactGroup.id, groupId), eq(contactGroup.ownerId, userId)))
  return { id: groupId, name }
}

export async function deleteGroup(userId: string, groupId: string): Promise<void> {
  await ownGroup(userId, groupId)
  await db.delete(contactGroup).where(and(eq(contactGroup.id, groupId), eq(contactGroup.ownerId, userId)))
}

/** Replaces the group's members; each must be one of the user's contacts. */
export async function setMembers(userId: string, groupId: string, contactIds: string[]): Promise<void> {
  await ownGroup(userId, groupId)
  const ids = [...new Set(contactIds)]
  if (ids.length > GROUP_RULES.members)
    throw new UserError(`A group holds ${GROUP_RULES.members} contacts at most.`, 'group_too_big', { max: GROUP_RULES.members })
  const contacts = ids.length
    ? await db.select({ id: contact.contactId }).from(contact).where(and(eq(contact.ownerId, userId), inArray(contact.contactId, ids)))
    : []
  if (contacts.length !== ids.length)
    throw new UserError('This person is not one of your contacts.', 'not_a_contact')
  await db.transaction(async (tx) => {
    await tx.delete(contactGroupMember).where(eq(contactGroupMember.groupId, groupId))
    if (ids.length)
      await tx.insert(contactGroupMember).values(ids.map(contactId => ({ groupId, ownerId: userId, contactId })))
  })
}
