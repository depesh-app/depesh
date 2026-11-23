import type { Knex } from 'knex'

// Groups of contacts, private to their owner, matching src/db/schemas/messages.ts. A member row points at the owner's
// contact row, so removing, blocking or losing a contact takes them out of every group; and at its group with the
// same owner, so a group never holds someone else's contacts.
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('contact_group', (t) => {
    t.text('id').primary()
    t.text('owner_id').notNullable().references('id').inTable('user').onDelete('CASCADE')
    t.text('name').notNullable()
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
    t.unique(['id', 'owner_id'], { indexName: 'contact_group_id_owner_uidx' })
  })
  await knex.raw('create unique index contact_group_owner_name_uidx on contact_group (owner_id, lower(name))')
  await knex.schema.createTable('contact_group_member', (t) => {
    t.text('group_id').notNullable()
    t.text('owner_id').notNullable()
    t.text('contact_id').notNullable()
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
    t.primary(['group_id', 'contact_id'])
    t.foreign(['group_id', 'owner_id']).references(['id', 'owner_id']).inTable('contact_group').onDelete('CASCADE')
    t.foreign(['owner_id', 'contact_id']).references(['owner_id', 'contact_id']).inTable('contact').onDelete('CASCADE')
    t.index(['owner_id', 'contact_id'], 'contact_group_member_contact_idx')
  })
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('contact_group_member')
  await knex.schema.dropTableIfExists('contact_group')
}
