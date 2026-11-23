import type { Knex } from 'knex'

// Blocks set from the web contacts page, matching src/db/schemas/messages.ts.
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('contact_block', (t) => {
    t.text('blocker_id').notNullable().references('id').inTable('user').onDelete('CASCADE')
    t.text('blocked_id').notNullable().references('id').inTable('user').onDelete('CASCADE')
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
    t.primary(['blocker_id', 'blocked_id'])
    t.index(['blocked_id'], 'contact_block_blocked_id_idx')
  })
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('contact_block')
}
