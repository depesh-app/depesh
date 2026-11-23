// Per-user preferences, created by migrations/20261123190000_create_user_settings.ts (locale added by
// 20261123210000_add_user_locale.ts, the previous name by 20261124110000_add_previous_name.ts, billing_exempt by
// 20261126090000_create_subscriptions.ts). No row means the defaults.
import { sql } from 'drizzle-orm'
import { boolean, check, pgTable, text, timestamp } from 'drizzle-orm/pg-core'
import { LOCALES } from '../../lib/locale.ts'
import { user } from './auth.ts'

export const userSettings = pgTable('user_settings', {
  userId: text('user_id').primaryKey().references(() => user.id, { onDelete: 'cascade' }),
  emailNotifications: boolean('email_notifications').notNull().default(true),
  // Null until the web app saves the browser's language.
  locale: text('locale', { enum: LOCALES }),
  // What contacts see for 30 days after a rename ("formerly Paul Martin"), so a contact cannot quietly turn into
  // someone else. Set by updateSettings in src/settings/service.ts.
  previousName: text('previous_name'),
  nameChangedAt: timestamp('name_changed_at', { withTimezone: true }),
  // Sends like a subscriber without one (the operator's own accounts, the integration tests). Set by hand only.
  billingExempt: boolean('billing_exempt').notNull().default(false),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, table => [
  check('user_settings_locale_check', sql`${table.locale} is null or ${table.locale} in ('en', 'fr')`),
])
