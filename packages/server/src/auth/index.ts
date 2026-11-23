import { cimd } from '@better-auth/cimd'
import { fetchClientMetadataResource } from '@better-auth/cimd/node'
import { mcp } from '@better-auth/mcp'
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { jwt, magicLink } from 'better-auth/plugins'
import { db } from '../db/index.ts'
import { env, MCP_RESOURCE } from '../lib/env.ts'
import { sendMail } from '../lib/mailer.ts'

/** The only resource scope: full access to the user's own inbox and contacts. */
export const INBOX_SCOPE = 'inbox'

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
      sendMagicLink: ({ email, url }) => {
        sendMail({
          to: email,
          subject: 'Your depesh sign-in link',
          text: `Sign in to depesh:\n\n${url}\n\nThe link expires in 5 minutes. If you did not ask for it, ignore this mail.`,
        })
      },
    }),
    jwt({ disableSettingJwtHeader: true }),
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
  ],
})
