import type { Person, Tx } from '../contacts/service.ts'
import { APIError } from 'better-auth/api'
import { and, asc, count, eq, gt, inArray, ne, or, sql } from 'drizzle-orm'
import { auth } from '../auth/index.ts'
import { blockedEitherWay, connect, getUser, isEmail } from '../contacts/service.ts'
import { db } from '../db/index.ts'
import { contact, invitation, member, organization, user } from '../db/schemas/index.ts'
import { UserError } from '../lib/errors.ts'
import { newId } from '../lib/ids.ts'
import { cleanLine } from '../lib/text.ts'
import { TEAM_RULES } from './rules.ts'

export { TEAM_RULES }

export type TeamRole = 'owner' | 'member'

export interface Team {
  id: string
  name: string
  role: TeamRole
}

export interface TeamView extends Team {
  members: { id: string, name: string, email: string, role: TeamRole, since: Date }[]
  /** Pending invitations, for the owner only. */
  invitations: { id: string, email: string, createdAt: Date, expiresAt: Date }[]
}

// What the plugin's errors mean here, in the words the web app translates by code.
const PLUGIN_ERRORS: Record<string, [string, string]> = {
  YOU_HAVE_REACHED_THE_MAXIMUM_NUMBER_OF_ORGANIZATIONS: ['You are already in a team. Leave it first.', 'team_already_in_one'],
  USER_IS_ALREADY_A_MEMBER_OF_THIS_ORGANIZATION: ['This person is already in your team.', 'team_already_member'],
  USER_IS_ALREADY_INVITED_TO_THIS_ORGANIZATION: ['This address already has a pending invitation.', 'team_already_invited'],
  INVITATION_LIMIT_REACHED: [`Your team has ${TEAM_RULES.pendingInvitations} pending invitations, the limit. Cancel one or wait for answers.`, 'team_invitation_quota'],
  ORGANIZATION_MEMBERSHIP_LIMIT_REACHED: ['This team is full.', 'team_full'],
  YOU_CANNOT_LEAVE_THE_ORGANIZATION_AS_THE_ONLY_OWNER: ['As its owner, you cannot leave the team. Delete it instead.', 'team_owner_leave'],
  INVITATION_NOT_FOUND: ['This invitation is no longer valid: it was cancelled, answered or has expired.', 'team_invitation_invalid'],
  YOU_ARE_NOT_THE_RECIPIENT_OF_THE_INVITATION: ['This invitation was sent to another address. Sign in with that one.', 'team_invitation_other_address'],
  MEMBER_NOT_FOUND: ['This person is not in your team.', 'team_not_member'],
  YOU_ARE_NOT_ALLOWED_TO_INVITE_USERS_TO_THIS_ORGANIZATION: ['Only the team owner can do this.', 'team_owner_only'],
  YOU_ARE_NOT_ALLOWED_TO_DELETE_THIS_MEMBER: ['Only the team owner can do this.', 'team_owner_only'],
  YOU_ARE_NOT_ALLOWED_TO_UPDATE_THIS_ORGANIZATION: ['Only the team owner can do this.', 'team_owner_only'],
  YOU_ARE_NOT_ALLOWED_TO_DELETE_THIS_ORGANIZATION: ['Only the team owner can do this.', 'team_owner_only'],
  YOU_ARE_NOT_ALLOWED_TO_CANCEL_THIS_INVITATION: ['Only the team owner can do this.', 'team_owner_only'],
}

async function plugin<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  }
  catch (error) {
    const known = error instanceof APIError && PLUGIN_ERRORS[(error.body as { code?: string } | undefined)?.code ?? '']
    if (known)
      throw new UserError(known[0], known[1])
    throw error
  }
}

/** The user's team and their role in it, or null. One team per person. */
export async function teamOf(userId: string): Promise<Team | null> {
  const [row] = await db.select({ id: organization.id, name: organization.name, role: member.role })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .where(eq(member.userId, userId))
  return row
    ? {
        ...row,
        role: row.role === 'owner'
          ? 'owner'
          : 'member',
      }
    : null
}

async function requireTeam(userId: string): Promise<Team> {
  const team = await teamOf(userId)
  if (!team)
    throw new UserError('You are not in a team.', 'team_none')
  return team
}

export async function getTeam(userId: string): Promise<TeamView | null> {
  const team = await teamOf(userId)
  if (!team)
    return null
  const members = await db.select({
    id: user.id,
    name: user.name,
    email: user.email,
    role: member.role,
    since: member.createdAt,
  })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(eq(member.organizationId, team.id))
    .orderBy(asc(sql`${member.role} <> 'owner'`), asc(sql`lower(${user.name})`), asc(user.email))
  const invitations = team.role === 'owner'
    ? await db.select({
        id: invitation.id,
        email: invitation.email,
        createdAt: invitation.createdAt,
        expiresAt: invitation.expiresAt,
      })
        .from(invitation)
        .where(and(eq(invitation.organizationId, team.id), eq(invitation.status, 'pending'), gt(invitation.expiresAt, sql`now()`)))
        .orderBy(asc(invitation.createdAt))
    : []
  return {
    ...team,
    members: members.map(m => ({
      ...m,
      role: m.role === 'owner'
        ? 'owner' as const
        : 'member' as const,
    })),
    invitations,
  }
}

function checkName(raw: string): string {
  const name = cleanLine(raw)
  if (!name)
    throw new UserError('Give the team a name.', 'team_name_empty')
  if (name.length > TEAM_RULES.nameMax)
    throw new UserError(`Keep the team name under ${TEAM_RULES.nameMax} characters.`, 'team_name_too_long')
  // Agents write to a team by its name, like a group.
  if (/[@<>]/.test(name))
    throw new UserError('The team name cannot contain "@", "<" or ">".', 'team_name_characters')
  return name
}

export async function createTeam(headers: Headers, userId: string, rawName: string): Promise<Team> {
  const name = checkName(rawName)
  if (await teamOf(userId))
    throw new UserError(...PLUGIN_ERRORS.YOU_HAVE_REACHED_THE_MAXIMUM_NUMBER_OF_ORGANIZATIONS!)
  // The slug is the plugin's, unique and unused here: the name may be shared by several teams.
  const created = await plugin(() => auth.api.createOrganization({
    headers,
    body: {
      name,
      slug: newId('team'),
    },
  }))
  return { id: created!.id, name, role: 'owner' }
}

export async function renameTeam(headers: Headers, userId: string, rawName: string): Promise<Team> {
  const team = await requireTeam(userId)
  const name = checkName(rawName)
  await plugin(() => auth.api.updateOrganization({
    headers,
    body: {
      organizationId: team.id,
      data: { name },
    },
  }))
  return { ...team, name }
}

/** Invitations sent in the last 24 hours that were not accepted, by anyone in the inviter's account. */
async function unansweredInvitationsToday(inviterId: string): Promise<number> {
  const [row] = await db.select({
    n: count(),
  })
    .from(invitation)
    .where(and(eq(invitation.inviterId, inviterId), ne(invitation.status, 'accepted'), gt(invitation.createdAt, sql`now() - interval '1 day'`)))
  return row?.n ?? 0
}

/** Invites an address into the owner's team. The answer is the same whether or not it has a depesh account. */
export async function inviteToTeam(headers: Headers, userId: string, rawEmail: string): Promise<{ email: string, expiresAt: Date }> {
  const team = await requireTeam(userId)
  if (team.role !== 'owner')
    throw new UserError(...PLUGIN_ERRORS.YOU_ARE_NOT_ALLOWED_TO_INVITE_USERS_TO_THIS_ORGANIZATION!)
  const email = rawEmail.trim().toLowerCase()
  if (!isEmail(email))
    throw new UserError(`${rawEmail.trim()} is not a valid email address.`, 'not_an_email')
  if (await unansweredInvitationsToday(userId) >= TEAM_RULES.invitationsPerDay)
    throw new UserError(`You sent ${TEAM_RULES.invitationsPerDay} invitations nobody accepted in the last 24 hours, the limit. Try again later.`, 'team_invitation_daily_quota')
  const created = await plugin(() => auth.api.createInvitation({
    headers,
    body: { organizationId: team.id, email, role: 'member' },
  }))
  return {
    email,
    expiresAt: new Date(created.expiresAt),
  }
}

export async function cancelInvitation(headers: Headers, userId: string, invitationId: string): Promise<void> {
  const team = await requireTeam(userId)
  const [found] = await db.select({ id: invitation.id }).from(invitation).where(and(eq(invitation.id, invitationId), eq(invitation.organizationId, team.id), eq(invitation.status, 'pending')))
  if (!found)
    throw new UserError(...PLUGIN_ERRORS.INVITATION_NOT_FOUND!)
  await plugin(() => auth.api.cancelInvitation({
    headers,
    body: { invitationId },
  }))
}

export interface InvitationView {
  team: string
  inviter: { name: string, email: string }
  expiresAt: Date
  /** The team the user is already in, which they must leave first. */
  currentTeam: string | null
}

/** A pending invitation addressed to the signed-in user; never says who else it was for. */
export async function getInvitation(userId: string, invitationId: string): Promise<InvitationView> {
  const me = await getUser(userId)
  const [row] = await db.select({
    email: invitation.email,
    team: organization.name,
    expiresAt: invitation.expiresAt,
    inviterName: user.name,
    inviterEmail: user.email,
  })
    .from(invitation)
    .innerJoin(organization, eq(organization.id, invitation.organizationId))
    .innerJoin(user, eq(user.id, invitation.inviterId))
    .where(and(eq(invitation.id, invitationId), eq(invitation.status, 'pending'), gt(invitation.expiresAt, sql`now()`)))
  if (!row)
    throw new UserError(...PLUGIN_ERRORS.INVITATION_NOT_FOUND!)
  if (row.email.toLowerCase() !== me.email.toLowerCase())
    throw new UserError(...PLUGIN_ERRORS.YOU_ARE_NOT_THE_RECIPIENT_OF_THE_INVITATION!)
  const current = await teamOf(userId)
  return {
    team: row.team,
    inviter: { name: row.inviterName, email: row.inviterEmail },
    expiresAt: row.expiresAt,
    currentTeam: current?.name ?? null,
  }
}

/**
 * Makes the newcomer a contact of everyone in the team, tagged with it so leaving ends those pairs. Contacts they
 * already had keep their own row and outlive the team; a block or a recent decline either way keeps a pair apart.
 */
async function connectTeammates(tx: Tx, teamId: string, newcomer: Person): Promise<void> {
  const teammates = await tx.select({ id: user.id, name: user.name, email: user.email })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(and(eq(member.organizationId, teamId), ne(member.userId, newcomer.id)))
  for (const teammate of teammates) {
    if (await blockedEitherWay(tx, newcomer.email, teammate.email))
      continue
    await connect(tx, newcomer, teammate, teamId)
  }
}

/** Ends the contacts the team made for this person. The ones they made themselves stay. */
async function dropTeammates(tx: Tx, teamId: string, userId: string): Promise<void> {
  await tx.delete(contact).where(and(
    eq(contact.organizationId, teamId),
    or(eq(contact.ownerId, userId), eq(contact.contactId, userId)),
  ))
}

export async function acceptInvitation(headers: Headers, userId: string, invitationId: string): Promise<Team> {
  const view = await getInvitation(userId, invitationId)
  if (view.currentTeam)
    throw new UserError(`You are already in the team "${view.currentTeam}". Leave it first.`, 'team_already_in_one')
  const accepted = await plugin(() => auth.api.acceptInvitation({
    headers,
    body: { invitationId },
  }))
  const teamId = accepted!.member.organizationId
  const me = await getUser(userId)
  await db.transaction(tx => connectTeammates(tx, teamId, me))
  return { id: teamId, name: view.team, role: 'member' }
}

export async function declineInvitation(headers: Headers, userId: string, invitationId: string): Promise<void> {
  await getInvitation(userId, invitationId)
  await plugin(() => auth.api.rejectInvitation({
    headers,
    body: { invitationId },
  }))
}

export async function removeMember(headers: Headers, userId: string, memberUserId: string): Promise<void> {
  const team = await requireTeam(userId)
  if (team.role !== 'owner')
    throw new UserError(...PLUGIN_ERRORS.YOU_ARE_NOT_ALLOWED_TO_DELETE_THIS_MEMBER!)
  if (memberUserId === userId)
    throw new UserError(...PLUGIN_ERRORS.YOU_CANNOT_LEAVE_THE_ORGANIZATION_AS_THE_ONLY_OWNER!)
  const [found] = await db.select({ email: user.email })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(and(eq(member.organizationId, team.id), eq(member.userId, memberUserId)))
  if (!found)
    throw new UserError(...PLUGIN_ERRORS.MEMBER_NOT_FOUND!)
  await plugin(() => auth.api.removeMember({
    headers,
    body: { organizationId: team.id, memberIdOrEmail: found.email },
  }))
  await db.transaction(tx => dropTeammates(tx, team.id, memberUserId))
}

export async function leaveTeam(headers: Headers, userId: string): Promise<void> {
  const team = await requireTeam(userId)
  await plugin(() => auth.api.leaveOrganization({
    headers,
    body: { organizationId: team.id },
  }))
  await db.transaction(tx => dropTeammates(tx, team.id, userId))
}

/** Deletes the owner's team: members, invitations and the contacts it made go with it, by cascade. */
export async function deleteTeam(headers: Headers, userId: string): Promise<void> {
  const team = await requireTeam(userId)
  if (team.role !== 'owner')
    throw new UserError(...PLUGIN_ERRORS.YOU_ARE_NOT_ALLOWED_TO_DELETE_THIS_ORGANIZATION!)
  await plugin(() => auth.api.deleteOrganization({
    headers,
    body: { organizationId: team.id },
  }))
}

/** Teams this user owns, deleted with their account: a team never stays without its owner. */
export async function deleteOwnedTeams(tx: Tx, userId: string): Promise<void> {
  const owned = tx.select({ id: member.organizationId }).from(member).where(and(eq(member.userId, userId), eq(member.role, 'owner')))
  await tx.delete(organization).where(inArray(organization.id, owned))
}

/**
 * The user's team as send_message sees it: its name, and the teammates who are the user's contacts (a block keeps
 * someone out), with the names the user gave them.
 */
export async function teamRecipients(userId: string): Promise<{ name: string, members: Person[] } | null> {
  const team = await teamOf(userId)
  if (!team)
    return null
  const members = await db.select({
    id: user.id,
    name: user.name,
    email: user.email,
    alias: contact.alias,
  })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .innerJoin(contact, and(eq(contact.ownerId, userId), eq(contact.contactId, member.userId)))
    .where(eq(member.organizationId, team.id))
    .orderBy(asc(sql`lower(coalesce(${contact.alias}, ${user.name}))`), asc(user.email))
  return { name: team.name, members }
}
