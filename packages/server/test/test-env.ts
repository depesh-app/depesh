import type { Env } from '../src/lib/env.ts'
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
}
