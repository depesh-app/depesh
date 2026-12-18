// Per-user preferences, created by migrations/20261123190000_create_user_settings.ts (the previous name added by
// 20261124110000_add_previous_name.ts, the locale dropped by 20261218170000_drop_user_locale.ts).
// No row means the defaults.
import { boolean, pgTable, text, timestamp } from 'drizzle-orm/pg-core'
import { user } from './auth.ts'

export const userSettings = pgTable('user_settings', {
  userId: text('user_id').primaryKey().references(() => user.id, { onDelete: 'cascade' }),
  emailNotifications: boolean('email_notifications').notNull().default(true),
  // What contacts see for 30 days after a rename ("formerly Paul Martin"), so a contact cannot quietly turn into
  // someone else. Set by updateSettings in src/settings/service.ts.
  previousName: text('previous_name'),
  nameChangedAt: timestamp('name_changed_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
})
