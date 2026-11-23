import type { Knex } from 'knex'

// Contact requests (invitation links and requests by email), matching src/db/schemas/messages.ts.
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('contact_request', (t) => {
    t.text('id').primary()
    t.text('from_id').notNullable().references('id').inTable('user').onDelete('CASCADE')
    t.text('to_user_id').references('id').inTable('user').onDelete('CASCADE')
    t.text('to_email')
    t.text('token_hash').notNullable().unique()
    t.text('kind').notNullable()
    t.text('status').notNullable().defaultTo('pending')
    t.timestamp('expires_at', { useTz: true }).notNullable()
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
    t.timestamp('responded_at', { useTz: true })
    t.index(['from_id', 'created_at'], 'contact_request_from_id_created_at_idx')
    t.check('?? in (\'link\', \'email\')', ['kind'], 'contact_request_kind_check')
    t.check('?? in (\'pending\', \'accepted\', \'declined\', \'expired\')', ['status'], 'contact_request_status_check')
    t.check('?? <> \'email\' or ?? is not null', ['kind', 'to_email'], 'contact_request_email_check')
  })
  await knex.raw(`create unique index contact_request_pending_pair_uidx on contact_request (from_id, to_email) where status = 'pending' and kind = 'email'`)
  await knex.raw(`create index contact_request_to_email_idx on contact_request (to_email) where status = 'pending'`)
  await knex.raw(`create index contact_request_to_user_id_idx on contact_request (to_user_id) where status = 'pending'`)

  await knex.schema.alterTable('message_recipient', (t) => {
    t.text('request_id').references('id').inTable('contact_request').onDelete('SET NULL')
  })
  await knex.raw(`create index message_recipient_request_id_idx on message_recipient (request_id) where request_id is not null`)
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('message_recipient', (t) => {
    t.dropColumn('request_id')
  })
  await knex.schema.dropTableIfExists('contact_request')
}
