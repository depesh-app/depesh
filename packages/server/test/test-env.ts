import type { Env } from '../src/lib/env.ts'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'

export const TEST_ENV: Record<keyof Env, string> = {
  NODE_ENV: 'test',
  PORT: '3400',
  LOG_LEVEL: 'warn',
  POSTGRES_USER: process.env.POSTGRES_USER ?? 'depesh',
  POSTGRES_PASSWORD: process.env.POSTGRES_PASSWORD ?? 'depesh',
  POSTGRES_HOST: process.env.POSTGRES_HOST ?? 'localhost',
  POSTGRES_PORT: process.env.POSTGRES_PORT ?? '5442',
  POSTGRES_DB: 'depesh_test',
  BASE_URL: 'http://localhost:5185',
  AUTH_SECRET: 'integration-tests-secret-not-used-for-anything-real',
  CLIENT_IP_HEADER: '',
  WEB_DIST_DIR: '',
  SMTP_HOST: '',
  SMTP_PORT: '',
  SMTP_USER: '',
  SMTP_PASS: '',
  SMTP_FROM: '',
  STORAGE_DIR: join(tmpdir(), 'depesh-test-files'),
  S3_ENDPOINT: '',
  S3_REGION: '',
  S3_BUCKET: '',
  S3_ACCESS_KEY_ID: '',
  S3_SECRET_ACCESS_KEY: '',
  SENTRY_DSN: '',
  // Never called in tests: webhooks are signed here, and checkout stops before Polar.
  // The billing tests need the cloud; selfhost.test.ts turns it off.
  DEPESH_CLOUD: 'true',
  POLAR_ACCESS_TOKEN: 'polar_test_token',
  POLAR_WEBHOOK_SECRET: 'polar-test-webhook-secret',
  POLAR_SERVER: 'sandbox',
  POLAR_PRODUCT_MONTHLY: 'prod_monthly',
  POLAR_PRODUCT_YEARLY: 'prod_yearly',
}
