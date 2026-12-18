import type { Knex } from 'knex'

// depesh is English only: the web app and the mails no longer have a language to save.
export async function up(knex: Knex): Promise<void> {
  await knex.raw('alter table user_settings drop constraint if exists user_settings_locale_check')
  await knex.schema.alterTable('user_settings', (t) => {
    t.dropColumn('locale')
  })
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('user_settings', (t) => {
    t.text('locale')
  })
  await knex.raw(`alter table user_settings add constraint user_settings_locale_check check (locale is null or locale in ('en', 'fr'))`)
}
