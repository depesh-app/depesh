import { blockedEitherWay } from '../contacts/service.ts'
import { db } from '../db/index.ts'
import { env } from '../lib/env.ts'
import { logger } from '../lib/logger.ts'
import { teamInvitationMail } from '../lib/mail-texts.ts'
import { sendMail } from '../lib/mailer.ts'
import { cleanLine, cleanName, defang } from '../lib/text.ts'

export function teamInvitationUrl(invitationId: string): string {
  return `${env.BASE_URL}/team/invite/${invitationId}`
}

interface TeamInvitation {
  id: string
  email: string
  team: string
  inviter: { id: string, name: string, email: string }
  expiresAt: Date
}

/**
 * Mails a team invitation, unless the invitee blocked or recently declined the inviter: the invitation still shows as
 * pending to the owner, so the answer never tells them about the block.
 */
export async function sendTeamInvitationMail({ id, email, team, inviter, expiresAt }: TeamInvitation): Promise<void> {
  if (await blockedEitherWay(db, email, inviter.email)) {
    logger.info('team invitation not mailed: blocked')
    return
  }
  // The team name and the inviter's name are theirs to choose, mailed from our domain: defanged.
  const name = defang(cleanName(inviter.name))
  sendMail({
    kind: 'team-invitation',
    to: email,
    ...teamInvitationMail({
      who: name
        ? `${name} (${inviter.email})`
        : inviter.email,
      shortName: name || inviter.email,
      team: defang(cleanLine(team)),
      url: teamInvitationUrl(id),
      expiresAt,
    }),
  })
}
