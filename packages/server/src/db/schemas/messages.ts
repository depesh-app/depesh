// Contacts and messages, created by migrations/20261123160000_create_messages.ts.
import { sql } from 'drizzle-orm'
import { check, index, pgTable, primaryKey, text, timestamp } from 'drizzle-orm/pg-core'
import { user } from './auth.ts'

const timestamptz = (name: string) => timestamp(name, { withTimezone: true })

// One row per direction, always written in pairs.
export const contact = pgTable('contact', {
  ownerId: text('owner_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  contactId: text('contact_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  createdAt: timestamptz('created_at').defaultNow().notNull(),
}, table => [
  primaryKey({ columns: [table.ownerId, table.contactId] }),
  index('contact_contact_id_idx').on(table.contactId),
])

export const thread = pgTable('thread', {
  id: text('id').primaryKey(),
  createdAt: timestamptz('created_at').defaultNow().notNull(),
})

export const MESSAGE_STATUSES = ['awaiting_uploads', 'sent'] as const

export const message = pgTable('message', {
  id: text('id').primaryKey(),
  threadId: text('thread_id').notNull().references(() => thread.id, { onDelete: 'cascade' }),
  senderId: text('sender_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  subject: text('subject').notNull(),
  body: text('body').notNull(),
  status: text('status', { enum: MESSAGE_STATUSES }).notNull().default('sent'),
  createdAt: timestamptz('created_at').defaultNow().notNull(),
  expiresAt: timestamptz('expires_at').notNull(),
}, table => [
  index('message_thread_id_created_at_idx').on(table.threadId, table.createdAt),
  index('message_sender_id_created_at_idx').on(table.senderId, table.createdAt),
  index('message_expires_at_idx').on(table.expiresAt),
  check('message_status_check', sql`${table.status} in ('awaiting_uploads', 'sent')`),
])

export const RECIPIENT_STATES = ['pending_contact', 'delivered'] as const

export const messageRecipient = pgTable('message_recipient', {
  messageId: text('message_id').notNull().references(() => message.id, { onDelete: 'cascade' }),
  // Null until the address belongs to an account (invitations, step 3).
  recipientId: text('recipient_id').references(() => user.id, { onDelete: 'cascade' }),
  recipientEmail: text('recipient_email').notNull(),
  state: text('state', { enum: RECIPIENT_STATES }).notNull(),
  // Inbox order: a message waiting for a contact request lands when it is accepted, not when it was sent.
  deliveredAt: timestamptz('delivered_at'),
  readAt: timestamptz('read_at'),
  doneAt: timestamptz('done_at'),
  notifiedAt: timestamptz('notified_at'),
}, table => [
  primaryKey({ columns: [table.messageId, table.recipientEmail] }),
  index('message_recipient_inbox_idx').on(table.recipientId, table.deliveredAt.desc()).where(sql`${table.state} = 'delivered'`),
  check('message_recipient_state_check', sql`${table.state} in ('pending_contact', 'delivered')`),
  check('message_recipient_delivered_check', sql`${table.state} <> 'delivered' or (${table.recipientId} is not null and ${table.deliveredAt} is not null)`),
])
