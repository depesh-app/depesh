import type { Knex } from 'knex'

// The name a user had before renaming themselves, and when, matching src/db/schemas/settings.ts. Kept in our own
// user_settings rather than better-auth's user table, which its CLI generates.
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('user_settings', (t) => {
    t.text('previous_name')
    t.timestamp('name_changed_at', { useTz: true })
  })
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('user_settings', (t) => {
    t.dropColumn('previous_name')
    t.dropColumn('name_changed_at')
  })
}
