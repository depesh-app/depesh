import type { Knex } from 'knex'

// Contacts, threads, messages and their recipients, matching src/db/schemas/messages.ts.
export async function up(knex: Knex): Promise<void> {
  await knex.schema
    .createTable('contact', (t) => {
      t.text('owner_id').notNullable().references('id').inTable('user').onDelete('CASCADE')
      t.text('contact_id').notNullable().references('id').inTable('user').onDelete('CASCADE')
      t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
      t.primary(['owner_id', 'contact_id'])
      t.index(['contact_id'], 'contact_contact_id_idx')
    })
    .createTable('thread', (t) => {
      t.text('id').primary()
      t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
    })
    .createTable('message', (t) => {
      t.text('id').primary()
      t.text('thread_id').notNullable().references('id').inTable('thread').onDelete('CASCADE')
      t.text('sender_id').notNullable().references('id').inTable('user').onDelete('CASCADE')
      t.text('subject').notNullable()
      t.text('body').notNullable()
      t.text('status').notNullable().defaultTo('sent')
      t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
      t.timestamp('expires_at', { useTz: true }).notNullable()
      t.index(['thread_id', 'created_at'], 'message_thread_id_created_at_idx')
      t.index(['sender_id', 'created_at'], 'message_sender_id_created_at_idx')
      t.index(['expires_at'], 'message_expires_at_idx')
      t.check('?? in (\'awaiting_uploads\', \'sent\')', ['status'], 'message_status_check')
    })
    .createTable('message_recipient', (t) => {
      t.text('message_id').notNullable().references('id').inTable('message').onDelete('CASCADE')
      t.text('recipient_id').references('id').inTable('user').onDelete('CASCADE')
      t.text('recipient_email').notNullable()
      t.text('state').notNullable()
      t.timestamp('delivered_at', { useTz: true })
      t.timestamp('read_at', { useTz: true })
      t.timestamp('done_at', { useTz: true })
      t.timestamp('notified_at', { useTz: true })
      t.primary(['message_id', 'recipient_email'])
      t.check('?? in (\'pending_contact\', \'delivered\')', ['state'], 'message_recipient_state_check')
      t.check('?? <> \'delivered\' or (?? is not null and ?? is not null)', ['state', 'recipient_id', 'delivered_at'], 'message_recipient_delivered_check')
    })
  await knex.raw(`create index message_recipient_inbox_idx on message_recipient (recipient_id, delivered_at desc) where state = 'delivered'`)
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema
    .dropTableIfExists('message_recipient')
    .dropTableIfExists('message')
    .dropTableIfExists('thread')
    .dropTableIfExists('contact')
}
