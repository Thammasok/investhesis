-- i18n v2.0: the language the user chose for the interface.
-- null = never chosen; the browser decides. No default, no backfill.
alter table app.user_settings
  add column language text check (language in ('en', 'th'));
