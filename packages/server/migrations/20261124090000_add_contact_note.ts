import type { Knex } from 'knex'

// A private note a user keeps about one of their contacts, on their own row of the pair, matching
// src/db/schemas/messages.ts. Written on the web only; the user's agent reads it.
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('contact', (t) => {
    t.text('note')
  })
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('contact', (t) => {
    t.dropColumn('note')
  })
}
