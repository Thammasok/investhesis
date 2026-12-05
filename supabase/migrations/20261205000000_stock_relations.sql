-- Stock relations v1.0: outside companies, relations between parties (saved stocks or outside
-- companies) and watch points per stock.

create table app.outside_companies (
  id          uuid primary key,
  user_id     uuid not null,
  name        text not null check (char_length(name) between 1 and 120 and name = btrim(name)),
  name_key    text not null,
  ticker_text text check (char_length(ticker_text) between 1 and 40 and ticker_text = btrim(ticker_text)),
  note        text check (char_length(note) between 1 and 1000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint outside_companies_id_user unique (id, user_id),
  constraint outside_companies_user_key unique (user_id, name_key)
);

create table app.stock_relations (
  id              uuid primary key,
  user_id         uuid not null,
  kind            text not null check (kind in ('supplies','competes')),
  from_stock_id   uuid,
  from_company_id uuid,
  to_stock_id     uuid,
  to_company_id   uuid,
  from_party      uuid generated always as (coalesce(from_stock_id, from_company_id)) stored,
  to_party        uuid generated always as (coalesce(to_stock_id, to_company_id)) stored,
  role            text check (char_length(role) between 1 and 200),
  criticality     text check (criticality in ('very_high','high','medium','low')),
  segment         text check (segment in ('hyperscaler','cloud','neocloud','enterprise',
                                          'consumer','government','oem_channel','other')),
  note            text check (char_length(note) between 1 and 1000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint stock_relations_one_from check (num_nonnulls(from_stock_id, from_company_id) = 1),
  constraint stock_relations_one_to   check (num_nonnulls(to_stock_id, to_company_id) = 1),
  constraint stock_relations_not_self check (from_party <> to_party),
  constraint stock_relations_competes_order check (kind <> 'competes' or from_party < to_party),
  constraint stock_relations_competes_fields check (
    kind = 'supplies' or (role is null and criticality is null and segment is null)),
  constraint stock_relations_has_stock check (
    from_stock_id is not null or to_stock_id is not null or kind = 'supplies'),
  constraint stock_relations_unique unique (user_id, kind, from_party, to_party),
  foreign key (from_stock_id,   user_id) references app.stocks (id, user_id)            on delete cascade,
  foreign key (to_stock_id,     user_id) references app.stocks (id, user_id)            on delete cascade,
  foreign key (from_company_id, user_id) references app.outside_companies (id, user_id) on delete cascade,
  foreign key (to_company_id,   user_id) references app.outside_companies (id, user_id) on delete cascade
);
create index stock_relations_to on app.stock_relations (user_id, to_party);

create table app.watch_points (
  id         uuid primary key,
  user_id    uuid not null,
  stock_id   uuid not null,
  text       text not null check (char_length(text) between 1 and 300 and text = btrim(text)),
  sort_order integer not null check (sort_order >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint watch_points_stock_order unique (stock_id, sort_order) deferrable initially deferred,
  foreign key (stock_id, user_id) references app.stocks (id, user_id) on delete cascade
);

-- No policies: deny by default for anything but the owner role the API connects as.
alter table app.outside_companies enable row level security;
alter table app.stock_relations   enable row level security;
alter table app.watch_points      enable row level security;
