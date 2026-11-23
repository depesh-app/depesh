import type { Knex } from 'knex'

// The name a user gives one of their contacts, on their own row of the pair, matching src/db/schemas/messages.ts.
// Unique per owner; the app also compares without accents, which a plain index cannot.
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('contact', (t) => {
    t.text('alias')
  })
  await knex.raw('create unique index contact_owner_alias_uidx on contact (owner_id, lower(alias)) where alias is not null')
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw('drop index if exists contact_owner_alias_uidx')
  await knex.schema.alterTable('contact', (t) => {
    t.dropColumn('alias')
  })
}
