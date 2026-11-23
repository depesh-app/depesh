import type { Knex } from 'knex'

// Attachments, matching src/db/schemas/messages.ts. Files are uploaded before the message that carries them,
// so a message is never half sent and message.status goes away.
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('attachment', (t) => {
    t.text('id').primary()
    t.text('uploader_id').notNullable().references('id').inTable('user').onDelete('CASCADE')
    t.text('message_id').references('id').inTable('message').onDelete('CASCADE')
    t.text('path').notNullable()
    t.bigInteger('size').notNullable()
    t.text('sha256').notNullable()
    t.text('mime').notNullable()
    t.boolean('sensitive').notNullable().defaultTo(false)
    t.text('storage_key')
    t.text('state').notNullable().defaultTo('pending')
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
    t.timestamp('expires_at', { useTz: true }).notNullable()
    t.check('?? in (\'pending\', \'ready\', \'expired\')', ['state'], 'attachment_state_check')
    t.check('?? <> \'ready\' or ?? is not null', ['state', 'storage_key'], 'attachment_ready_check')
  })
  await knex.raw(`create unique index attachment_message_id_path_uidx on attachment (message_id, path) where message_id is not null`)
  await knex.raw(`create index attachment_uploader_id_idx on attachment (uploader_id) where message_id is null`)
  await knex.raw(`create index attachment_expires_at_idx on attachment (expires_at) where state <> 'expired'`)

  await knex.schema.alterTable('message', (t) => {
    t.dropChecks(['message_status_check'])
    t.dropColumn('status')
  })
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('message', (t) => {
    t.text('status').notNullable().defaultTo('sent')
    t.check('?? in (\'awaiting_uploads\', \'sent\')', ['status'], 'message_status_check')
  })
  await knex.schema.dropTableIfExists('attachment')
}
