import type { Knex } from 'knex'

// The language of the web app and of the mails a user receives, matching src/db/schemas/settings.ts. Null until the
// web app saves the browser's language.
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('user_settings', (t) => {
    t.text('locale')
  })
  await knex.raw(`alter table user_settings add constraint user_settings_locale_check check (locale is null or locale in ('en', 'fr'))`)
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw('alter table user_settings drop constraint if exists user_settings_locale_check')
  await knex.schema.alterTable('user_settings', (t) => {
    t.dropColumn('locale')
  })
}
