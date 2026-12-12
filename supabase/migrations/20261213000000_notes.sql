-- Stock notes v1.0: rich-text notes per stock (Tiptap JSON body plus a derived plain-text copy for search).
create table app.notes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null,
  stock_id    uuid not null,
  title       text not null check (char_length(title) between 1 and 120 and title !~ '[\r\n]'),
  body        jsonb not null check (octet_length(body::text) <= 204800),
  body_text   text not null check (char_length(body_text) <= 50000),
  pinned      boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, user_id),
  foreign key (stock_id, user_id) references app.stocks (id, user_id) on delete cascade
);
create index notes_user_order
  on app.notes (user_id, pinned desc, updated_at desc, id desc);
create index notes_user_stock_order
  on app.notes (user_id, stock_id, pinned desc, updated_at desc, id desc);

-- No policies: deny by default for anything but the owner role the API connects as.
alter table app.notes enable row level security;
