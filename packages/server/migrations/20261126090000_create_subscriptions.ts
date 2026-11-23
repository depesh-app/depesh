import type { Knex } from 'knex'

// A team's Polar subscription, as its last webhook described it, matching src/db/schemas/billing.ts; and the accounts
// that need none (billing_exempt, set by hand in the database).
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('subscription', (t) => {
    t.text('organization_id').primary().references('id').inTable('organization').onDelete('CASCADE')
    t.text('polar_customer_id').notNullable()
    t.text('polar_subscription_id')
    t.text('product_id')
    t.text('status')
    t.integer('seats').notNullable().defaultTo(0)
    t.timestamp('current_period_end', { useTz: true })
    t.timestamp('trial_end', { useTz: true })
    t.boolean('cancel_at_period_end').notNullable().defaultTo(false)
    t.timestamp('state_changed_at', { useTz: true }).notNullable()
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
  })
  await knex.schema.alterTable('user_settings', (t) => {
    t.boolean('billing_exempt').notNullable().defaultTo(false)
  })
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('user_settings', (t) => {
    t.dropColumn('billing_exempt')
  })
  await knex.schema.dropTableIfExists('subscription')
}
