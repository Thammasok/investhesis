-- ui-theme v1.0: the colour scheme the user chose for the interface.
-- null = never chosen; the device decides (System). No default, no backfill.
alter table app.user_settings
  add column theme text check (theme in ('light', 'dark', 'system'));
