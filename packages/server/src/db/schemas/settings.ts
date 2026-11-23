// Per-user preferences, created by migrations/20261123190000_create_user_settings.ts. No row means the defaults.
import { boolean, pgTable, text, timestamp } from 'drizzle-orm/pg-core'
import { user } from './auth.ts'

export const userSettings = pgTable('user_settings', {
  userId: text('user_id').primaryKey().references(() => user.id, { onDelete: 'cascade' }),
  emailNotifications: boolean('email_notifications').notNull().default(true),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
})
