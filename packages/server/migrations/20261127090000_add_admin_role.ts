import type { Knex } from 'knex'

// better-auth's admin plugin (user.role, ban fields, session.impersonated_by), matching src/db/schemas/auth.ts. An
// admin needs no subscription, which replaces user_settings.billing_exempt.
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('user', (t) => {
    t.text('role')
    t.boolean('banned').defaultTo(false)
    t.text('ban_reason')
    t.timestamp('ban_expires', { useTz: false })
  })
  await knex.schema.alterTable('session', (t) => {
    t.text('impersonated_by')
  })
  await knex.schema.alterTable('user_settings', (t) => {
    t.dropColumn('billing_exempt')
  })
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('user_settings', (t) => {
    t.boolean('billing_exempt').notNullable().defaultTo(false)
  })
  await knex.schema.alterTable('session', (t) => {
    t.dropColumn('impersonated_by')
  })
  await knex.schema.alterTable('user', (t) => {
    t.dropColumn('role')
    t.dropColumn('banned')
    t.dropColumn('ban_reason')
    t.dropColumn('ban_expires')
  })
}
