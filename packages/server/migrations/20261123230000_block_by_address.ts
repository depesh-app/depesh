import type { Knex } from 'knex'

// Blocks and decline cooldowns by address, matching src/db/schemas/messages.ts: deleting and recreating an account
// with the same address no longer lifts them. Permanent blocks have no expiry; a decline lasts 30 days.
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('contact_block', (t) => {
    t.text('blocker_email')
    t.text('blocked_email')
    t.timestamp('expires_at', { useTz: true })
  })
  await knex.raw(`
    update contact_block b set
      blocker_email = (select lower(email) from "user" where id = b.blocker_id),
      blocked_email = (select lower(email) from "user" where id = b.blocked_id)`)
  await knex.schema.alterTable('contact_block', (t) => {
    t.dropPrimary()
    t.dropIndex(['blocked_id'], 'contact_block_blocked_id_idx')
    t.dropColumn('blocker_id')
    t.dropColumn('blocked_id')
  })
  await knex.schema.alterTable('contact_block', (t) => {
    t.text('blocker_email').notNullable().alter()
    t.text('blocked_email').notNullable().alter()
    t.primary(['blocker_email', 'blocked_email'])
  })
  await knex.raw('create index contact_block_expires_at_idx on contact_block (expires_at) where expires_at is not null')

  // Declines still in their 30 days, until now found through the declined request itself.
  await knex.raw(`
    insert into contact_block (blocker_email, blocked_email, expires_at, created_at)
    select distinct on (r.to_email, lower(s.email)) r.to_email, lower(s.email), r.responded_at + interval '30 days', r.responded_at
    from contact_request r
    join "user" s on s.id = r.from_id
    where r.kind = 'email' and r.status = 'declined' and r.to_email is not null
      and r.responded_at > now() - interval '30 days'
    order by r.to_email, lower(s.email), r.responded_at desc
    on conflict do nothing`)
}

export async function down(knex: Knex): Promise<void> {
  // Only permanent blocks between existing accounts can go back to ids.
  await knex.raw('drop index if exists contact_block_expires_at_idx')
  await knex.schema.alterTable('contact_block', (t) => {
    t.text('blocker_id').references('id').inTable('user').onDelete('CASCADE')
    t.text('blocked_id').references('id').inTable('user').onDelete('CASCADE')
  })
  await knex.raw(`
    update contact_block b set
      blocker_id = (select id from "user" where lower(email) = b.blocker_email),
      blocked_id = (select id from "user" where lower(email) = b.blocked_email)`)
  await knex.raw('delete from contact_block where expires_at is not null or blocker_id is null or blocked_id is null')
  await knex.schema.alterTable('contact_block', (t) => {
    t.dropPrimary()
    t.dropColumn('blocker_email')
    t.dropColumn('blocked_email')
    t.dropColumn('expires_at')
  })
  await knex.schema.alterTable('contact_block', (t) => {
    t.text('blocker_id').notNullable().alter()
    t.text('blocked_id').notNullable().alter()
    t.primary(['blocker_id', 'blocked_id'])
    t.index(['blocked_id'], 'contact_block_blocked_id_idx')
  })
}
