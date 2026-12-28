import { existsSync } from 'node:fs'
import process from 'node:process'
import { z } from 'zod'

if (existsSync('.env'))
  process.loadEnvFile()

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']),
  PORT: z.coerce.number().int(),
  LOG_LEVEL: z.enum([
    'trace',
    'debug',
    'info',
    'warn',
    'error',
    'fatal',
  ]),
  POSTGRES_USER: z.string(),
  POSTGRES_PASSWORD: z.string(),
  POSTGRES_HOST: z.string(),
  POSTGRES_PORT: z.coerce.number().int(),
  POSTGRES_DB: z.string(),
  // Public URL users reach (dev: the Vite server). Also the OAuth issuer origin and the MCP resource origin.
  BASE_URL: z.url().transform(url => url.replace(/\/$/, '')),
  AUTH_SECRET: z.string().min(32),
  // Header holding the client's IP for rate limits, e.g. `cf-connecting-ip` behind Cloudflare. Unset: X-Forwarded-For.
  CLIENT_IP_HEADER: z.string().trim().toLowerCase().optional().transform(v => v || undefined),
  // Built web app to serve (the Docker image sets it). Unset in dev, where Vite serves the UI.
  WEB_DIST_DIR: z.string().optional().transform(v => v || undefined),
  // SMTP for magic links and notifications (Resend in production, where it is required). Unset: mails are logged.
  SMTP_HOST: z.string().optional().transform(v => v || undefined),
  SMTP_PORT: z.coerce.number().int().optional(),
  SMTP_USER: z.string().optional().transform(v => v || undefined),
  SMTP_PASS: z.string().optional().transform(v => v || undefined),
  SMTP_FROM: z.string().optional().transform(v => v || undefined),
  // Attachments: an S3-compatible bucket (Hetzner in production) when all S3_* are set, else files under STORAGE_DIR.
  STORAGE_DIR: z.string().optional().transform(v => v || '.data'),
  S3_ENDPOINT: z.string().optional().transform(v => v || undefined),
  S3_REGION: z.string().optional().transform(v => v || undefined),
  S3_BUCKET: z.string().optional().transform(v => v || undefined),
  S3_ACCESS_KEY_ID: z.string().optional().transform(v => v || undefined),
  S3_SECRET_ACCESS_KEY: z.string().optional().transform(v => v || undefined),
  // DSN of the "depesh-backend" project in Sonar (Sentry-compatible). Unset: no error reports.
  SENTRY_DSN: z.string().optional().transform(v => v || undefined),
  // depesh's own service (inbox.depesh.app): subscriptions through Polar, and the tracker. Off for a self-hosted
  // instance, where everyone can send and nothing reaches depesh's own services.
  DEPESH_CLOUD: z.enum(['true', 'false', '']).optional().transform(v => v === 'true'),
  // Billing through Polar, cloud only (sandbox outside production).
  POLAR_ACCESS_TOKEN: z.string().optional().transform(v => v || undefined),
  POLAR_WEBHOOK_SECRET: z.string().optional().transform(v => v || undefined),
  POLAR_SERVER: z.enum(['sandbox', 'production']).optional().transform(v => v ?? 'sandbox'),
  POLAR_PRODUCT_MONTHLY: z.string().optional().transform(v => v || undefined),
  POLAR_PRODUCT_YEARLY: z.string().optional().transform(v => v || undefined),
})
  // Without SMTP, mails are logged with their links: in production that would put sign-in links in the logs.
  .refine(value => value.NODE_ENV !== 'production' || Boolean(value.SMTP_HOST && value.SMTP_PORT && value.SMTP_FROM), {
    message: 'SMTP_HOST, SMTP_PORT and SMTP_FROM are required in production',
    path: ['SMTP_HOST'],
  })

  .refine(value => value.NODE_ENV !== 'production' || !value.DEPESH_CLOUD || Boolean(value.POLAR_ACCESS_TOKEN && value.POLAR_WEBHOOK_SECRET && value.POLAR_PRODUCT_MONTHLY && value.POLAR_PRODUCT_YEARLY && value.POLAR_SERVER === 'production'), {
    message: 'POLAR_ACCESS_TOKEN, POLAR_WEBHOOK_SECRET, POLAR_PRODUCT_MONTHLY, POLAR_PRODUCT_YEARLY and POLAR_SERVER=production are required with DEPESH_CLOUD in production',
    path: ['POLAR_ACCESS_TOKEN'],
  })
  // A production with Polar set but the flag forgotten would quietly let everyone send for free.
  .refine(value => value.NODE_ENV !== 'production' || value.DEPESH_CLOUD || !value.POLAR_ACCESS_TOKEN, {
    message: 'POLAR_ACCESS_TOKEN is set without DEPESH_CLOUD=true: set it, or remove POLAR_* on a self-hosted instance',
    path: ['DEPESH_CLOUD'],
  })

export type Env = z.input<typeof envSchema>

export const env = envSchema.parse(process.env)

/** The MCP endpoint: the URL users paste as a connector, and the audience of every access token. */
export const MCP_RESOURCE = `${env.BASE_URL}/mcp`
