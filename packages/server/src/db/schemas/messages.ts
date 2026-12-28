// Contacts, contact requests, messages and attachments, created by migrations/20261123160000_create_messages.ts,
// 20261123170000_create_contact_requests.ts and 20261123180000_create_attachments.ts.
import { sql } from 'drizzle-orm'
import { bigint, boolean, check, foreignKey, index, pgTable, primaryKey, text, timestamp, unique, uniqueIndex } from 'drizzle-orm/pg-core'
import { organization, user } from './auth.ts'

const timestamptz = (name: string) => timestamp(name, { withTimezone: true })

// One row per direction, always written in pairs.
export const contact = pgTable('contact', {
  ownerId: text('owner_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  contactId: text('contact_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  // The name the owner gave this contact (20261123220000_add_contact_alias.ts). Only the owner sees it.
  alias: text('alias'),
  // The owner's private note about this contact (20261124090000_add_contact_note.ts): context for their agent, which
  // can read it but never write it.
  note: text('note'),
  // The team that made them contacts (20261125090000_create_teams.ts): leaving it ends the pair. Null for contacts
  // made by request or link, which outlive any team.
  organizationId: text('organization_id').references(() => organization.id, { onDelete: 'cascade' }),
  createdAt: timestamptz('created_at').defaultNow().notNull(),
}, table => [
  primaryKey({
    columns: [table.ownerId, table.contactId],
  }),
  index('contact_contact_id_idx').on(table.contactId),
  index('contact_organization_id_idx').on(table.organizationId),
  uniqueIndex('contact_owner_alias_uidx').on(table.ownerId, sql`lower(${table.alias})`).where(sql`${table.alias} is not null`),
])

// Created by 20261124100000_create_contact_groups.ts. Private to their owner: recipients never see a group's name.
export const contactGroup = pgTable('contact_group', {
  id: text('id').primaryKey(),
  ownerId: text('owner_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  createdAt: timestamptz('created_at').defaultNow().notNull(),
}, table => [
  unique('contact_group_id_owner_uidx').on(table.id, table.ownerId),
  uniqueIndex('contact_group_owner_name_uidx').on(table.ownerId, sql`lower(${table.name})`),
])

// Points at the owner's contact row: a contact removed, blocked or gone leaves every group by cascade.
export const contactGroupMember = pgTable('contact_group_member', {
  groupId: text('group_id').notNull(),
  ownerId: text('owner_id').notNull(),
  contactId: text('contact_id').notNull(),
  createdAt: timestamptz('created_at').defaultNow().notNull(),
}, table => [
  primaryKey({
    columns: [table.groupId, table.contactId],
  }),
  foreignKey({
    columns: [table.groupId, table.ownerId],
    foreignColumns: [contactGroup.id, contactGroup.ownerId],
  }).onDelete('cascade'),
  foreignKey({
    columns: [table.ownerId, table.contactId],
    foreignColumns: [contact.ownerId, contact.contactId],
  }).onDelete('cascade'),
  index('contact_group_member_contact_idx').on(table.ownerId, table.contactId),
])

// Created by 20261123200000_create_contact_blocks.ts, keyed by address since 20261123230000_block_by_address.ts so
// that deleting and recreating an account lifts nothing. A permanent block (no expiry) is set from the contacts page;
// a decline lasts 30 days, and its blocker may have no account (a request declined from its mail). The blocked
// person is told no more than after a declined request.
export const contactBlock = pgTable('contact_block', {
  blockerEmail: text('blocker_email').notNull(),
  blockedEmail: text('blocked_email').notNull(),
  expiresAt: timestamptz('expires_at'),
  createdAt: timestamptz('created_at').defaultNow().notNull(),
}, table => [
  primaryKey({
    columns: [table.blockerEmail, table.blockedEmail],
  }),
  index('contact_block_expires_at_idx').on(table.expiresAt).where(sql`${table.expiresAt} is not null`),
])

export const CONTACT_REQUEST_KINDS = ['link', 'email'] as const
export const CONTACT_REQUEST_STATUSES = [
  'pending',
  'accepted',
  'declined',
  'expired',
] as const

// `link`: a single-use invitation link anyone can open. `email`: a request mailed to `to_email`, only its owner can accept.
export const contactRequest = pgTable('contact_request', {
  id: text('id').primaryKey(),
  fromId: text('from_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  toUserId: text('to_user_id').references(() => user.id, { onDelete: 'cascade' }),
  toEmail: text('to_email'),
  tokenHash: text('token_hash').notNull().unique(),
  kind: text('kind', { enum: CONTACT_REQUEST_KINDS }).notNull(),
  status: text('status', { enum: CONTACT_REQUEST_STATUSES }).notNull().default('pending'),
  expiresAt: timestamptz('expires_at').notNull(),
  createdAt: timestamptz('created_at').defaultNow().notNull(),
  respondedAt: timestamptz('responded_at'),
}, table => [
  index('contact_request_from_id_created_at_idx').on(table.fromId, table.createdAt),
  uniqueIndex('contact_request_pending_pair_uidx').on(table.fromId, table.toEmail).where(sql`${table.status} = 'pending' and ${table.kind} = 'email'`),
  index('contact_request_to_email_idx').on(table.toEmail).where(sql`${table.status} = 'pending'`),
  index('contact_request_to_user_id_idx').on(table.toUserId).where(sql`${table.status} = 'pending'`),
  check('contact_request_kind_check', sql`${table.kind} in ('link', 'email')`),
  check('contact_request_status_check', sql`${table.status} in ('pending', 'accepted', 'declined', 'expired')`),
  check('contact_request_email_check', sql`${table.kind} <> 'email' or ${table.toEmail} is not null`),
])

export const thread = pgTable('thread', {
  id: text('id').primaryKey(),
  createdAt: timestamptz('created_at').defaultNow().notNull(),
})

export const message = pgTable('message', {
  id: text('id').primaryKey(),
  threadId: text('thread_id').notNull().references(() => thread.id, { onDelete: 'cascade' }),
  senderId: text('sender_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  subject: text('subject').notNull(),
  body: text('body').notNull(),
  createdAt: timestamptz('created_at').defaultNow().notNull(),
  expiresAt: timestamptz('expires_at').notNull(),
}, table => [
  index('message_thread_id_created_at_idx').on(table.threadId, table.createdAt),
  index('message_sender_id_created_at_idx').on(table.senderId, table.createdAt),
  index('message_expires_at_idx').on(table.expiresAt),
])

export const ATTACHMENT_STATES = ['pending', 'ready', 'expired'] as const

// pending: declared by prepare_upload, content not received yet. ready: content stored and verified.
// expired: content deleted after 30 days, metadata kept so the message still lists the file.
export const attachment = pgTable('attachment', {
  id: text('id').primaryKey(),
  uploaderId: text('uploader_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  // Null until send_message attaches the upload.
  messageId: text('message_id').references(() => message.id, { onDelete: 'cascade' }),
  path: text('path').notNull(),
  size: bigint('size', { mode: 'number' }).notNull(),
  sha256: text('sha256').notNull(),
  mime: text('mime').notNull(),
  sensitive: boolean('sensitive').notNull().default(false),
  // Set once the content is stored, cleared when it is deleted.
  storageKey: text('storage_key'),
  state: text('state', { enum: ATTACHMENT_STATES }).notNull().default('pending'),
  createdAt: timestamptz('created_at').defaultNow().notNull(),
  expiresAt: timestamptz('expires_at').notNull(),
}, table => [
  uniqueIndex('attachment_message_id_path_uidx').on(table.messageId, table.path).where(sql`${table.messageId} is not null`),
  index('attachment_uploader_id_idx').on(table.uploaderId).where(sql`${table.messageId} is null`),
  index('attachment_expires_at_idx').on(table.expiresAt).where(sql`${table.state} <> 'expired'`),
  check('attachment_state_check', sql`${table.state} in ('pending', 'ready', 'expired')`),
  check('attachment_ready_check', sql`${table.state} <> 'ready' or ${table.storageKey} is not null`),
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
  // The request the message waits on while the recipient is not a contact.
  requestId: text('request_id').references(() => contactRequest.id, { onDelete: 'set null' }),
}, table => [
  primaryKey({
    columns: [table.messageId, table.recipientEmail],
  }),
  index('message_recipient_request_id_idx').on(table.requestId).where(sql`${table.requestId} is not null`),
  index('message_recipient_inbox_idx').on(table.recipientId, table.deliveredAt.desc()).where(sql`${table.state} = 'delivered'`),
  // Created by 20261123190000_create_user_settings.ts, for the notification job.
  index('message_recipient_unnotified_idx').on(table.deliveredAt).where(sql`${table.state} = 'delivered' and ${table.notifiedAt} is null`),
  check('message_recipient_state_check', sql`${table.state} in ('pending_contact', 'delivered')`),
  check('message_recipient_delivered_check', sql`${table.state} <> 'delivered' or (${table.recipientId} is not null and ${table.deliveredAt} is not null)`),
])
