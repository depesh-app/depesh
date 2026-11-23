import { cimd } from '@better-auth/cimd'
import { fetchClientMetadataResource } from '@better-auth/cimd/node'
import { mcp } from '@better-auth/mcp'
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { APIError } from 'better-auth/api'
import { admin, jwt, magicLink, organization } from 'better-auth/plugins'
import { eq } from 'drizzle-orm'
import { polarPlugin } from '../billing/polar.ts'
import { db } from '../db/index.ts'
import { member } from '../db/schemas/index.ts'
import { env, MCP_RESOURCE } from '../lib/env.ts'
import { asLocale, DEFAULT_LOCALE } from '../lib/locale.ts'
import { signInMail } from '../lib/mail-texts.ts'
import { sendMail } from '../lib/mailer.ts'
import { sendTeamInvitationMail } from '../teams/mail.ts'
import { TEAM_RULES } from '../teams/rules.ts'

/** The only resource scope: full access to the user's own inbox and contacts. */
export const INBOX_SCOPE = 'inbox'

const billing = polarPlugin()

export const auth = betterAuth({
  database: drizzleAdapter(db, { provider: 'pg' }),
  baseURL: env.BASE_URL,
  secret: env.AUTH_SECRET,
  basePath: '/api/auth',
  // JWT plugin's own /token route would mint session JWTs signed with the access-token key.
  disabledPaths: ['/token'],
  ...(env.CLIENT_IP_HEADER && { advanced: { ipAddress: { ipAddressHeaders: [env.CLIENT_IP_HEADER] } } }),
  plugins: [
    magicLink({
      // The sign-in page sends its own language as metadata; no lookup by email, which would time differently for
      // an address that has an account.
      sendMagicLink: ({ email, url, metadata }) => {
        sendMail({ kind: 'sign-in', to: email, ...signInMail(asLocale(metadata?.locale) ?? DEFAULT_LOCALE, url) })
      },
    }),
    jwt({ disableSettingJwtHeader: true }),
    // Only for user.role: app.ts closes the plugin's routes (impersonation would let an admin read someone's inbox).
    admin(),
    // Teams. Managed through /api/team only (app.ts refuses the plugin's own routes), which keeps team contacts in
    // step with membership. One team per person, also held by a unique index on member.user_id.
    organization({
      organizationLimit: 1,
      membershipLimit: TEAM_RULES.members,
      invitationLimit: TEAM_RULES.pendingInvitations,
      invitationExpiresIn: TEAM_RULES.invitationDays * 24 * 60 * 60,
      organizationHooks: {
        beforeAcceptInvitation: async ({ user }) => {
          const [existing] = await db.select({ id: member.id }).from(member).where(eq(member.userId, user.id))
          if (existing)
            throw APIError.from('FORBIDDEN', { code: 'YOU_HAVE_REACHED_THE_MAXIMUM_NUMBER_OF_ORGANIZATIONS', message: 'Already in a team.' })
        },
      },
      sendInvitationEmail: ({ id, email, organization: team, inviter, invitation }) => sendTeamInvitationMail({
        id,
        email,
        team: team.name,
        inviter: { id: inviter.user.id, name: inviter.user.name, email: inviter.user.email },
        expiresAt: new Date(invitation.expiresAt),
      }),
    }),
    mcp({
      loginPage: '/sign-in',
      consentPage: '/consent',
      resource: MCP_RESOURCE,
      scopes: ['openid', 'profile', 'email', 'offline_access', INBOX_SCOPE],
      // DCR stays on for clients without CIMD (Cursor); anonymous clients only get the inbox scope.
      allowDynamicClientRegistration: true,
      allowUnauthenticatedClientRegistration: true,
      clientRegistrationDefaultApplicationType: 'infer',
      clientRegistrationDefaultScopes: ['openid', 'profile', 'email', 'offline_access', INBOX_SCOPE],
    }),
    cimd({
      fetchClientMetadataResource,
      metadataProfile: 'mcp-2026-07-28',
    }),
    ...(billing ? [billing] : []),
  ],
})
