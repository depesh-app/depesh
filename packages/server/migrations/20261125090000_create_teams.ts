import type { Knex } from 'knex'

// Teams: better-auth's organization plugin tables, matching src/db/schemas/auth.ts, plus the contacts a team creates
// (contact.organization_id, src/db/schemas/messages.ts). One team per person, held by a unique index.
export async function up(knex: Knex): Promise<void> {
  await knex.schema
    .createTable('organization', (t) => {
      t.text('id').primary()
      t.text('name').notNullable()
      t.text('slug').notNullable().unique()
      t.text('logo')
      t.timestamp('created_at', { useTz: false }).notNullable()
      t.text('metadata')
    })
    .createTable('member', (t) => {
      t.text('id').primary()
      t.text('organization_id').notNullable().references('id').inTable('organization').onDelete('CASCADE')
      t.text('user_id').notNullable().references('id').inTable('user').onDelete('CASCADE')
      t.text('role').notNullable().defaultTo('member')
      t.timestamp('created_at', { useTz: false }).notNullable()
      t.index(['organization_id'], 'member_organizationId_idx')
      t.index(['user_id'], 'member_userId_idx')
      t.unique(['user_id'], { indexName: 'member_one_team_uidx' })
    })
    .createTable('invitation', (t) => {
      t.text('id').primary()
      t.text('organization_id').notNullable().references('id').inTable('organization').onDelete('CASCADE')
      t.text('email').notNullable()
      t.text('role')
      t.text('status').notNullable().defaultTo('pending')
      t.timestamp('expires_at', { useTz: false }).notNullable()
      t.timestamp('created_at', { useTz: false }).notNullable().defaultTo(knex.fn.now())
      t.text('inviter_id').notNullable().references('id').inTable('user').onDelete('CASCADE')
      t.index(['organization_id'], 'invitation_organizationId_idx')
      t.index(['email'], 'invitation_email_idx')
    })
  await knex.schema.alterTable('session', (t) => {
    t.text('active_organization_id')
  })
  // Set on the contact rows a team created, so leaving it ends them; rows that existed before stay null and outlive it.
  await knex.schema.alterTable('contact', (t) => {
    t.text('organization_id').references('id').inTable('organization').onDelete('CASCADE')
    t.index(['organization_id'], 'contact_organization_id_idx')
  })
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('contact', (t) => {
    t.dropColumn('organization_id')
  })
  await knex.schema.alterTable('session', (t) => {
    t.dropColumn('active_organization_id')
  })
  await knex.schema.dropTableIfExists('invitation')
  await knex.schema.dropTableIfExists('member')
  await knex.schema.dropTableIfExists('organization')
}
