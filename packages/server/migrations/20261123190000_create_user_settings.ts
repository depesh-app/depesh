import type { Knex } from 'knex'

// Per-user preferences, matching src/db/schemas/settings.ts. No row means the defaults.
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('user_settings', (t) => {
    t.text('user_id').primary().references('id').inTable('user').onDelete('CASCADE')
    t.boolean('email_notifications').notNullable().defaultTo(true)
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
  })
  // The notification job looks for delivered, unnotified messages of the last day.
  await knex.raw(`create index message_recipient_unnotified_idx on message_recipient (delivered_at) where state = 'delivered' and notified_at is null`)
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw('drop index if exists message_recipient_unnotified_idx')
  await knex.schema.dropTableIfExists('user_settings')
}
