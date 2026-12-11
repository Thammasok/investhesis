-- Financials v1.0: per-stock financial statements as a line-item tree, periods and values.
create table app.financial_line_items (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null,
  stock_id    uuid not null,
  statement   text not null check (statement in ('income','balance','cashflow')),
  key         text not null check (key ~ '^[a-z][A-Za-z0-9]{0,119}$'),
  label       text not null check (char_length(label) between 1 and 200),
  parent_key  text,
  position    integer not null,
  kind        text not null check (kind in ('money','shares','perShare','ratio')),
  constraint financial_line_items_stock_key unique (stock_id, statement, key),
  constraint financial_line_items_id_user unique (id, user_id),
  foreign key (stock_id, user_id) references app.stocks (id, user_id) on delete cascade,
  constraint financial_line_items_parent foreign key (stock_id, statement, parent_key)
    references app.financial_line_items (stock_id, statement, key) deferrable initially deferred
);

create table app.financial_periods (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null,
  stock_id      uuid not null,
  statement     text not null check (statement in ('income','balance','cashflow')),
  frequency     text not null check (frequency in ('annual','quarterly')),
  is_ttm        boolean not null default false,
  period_end    date check (period_end >= date '1900-01-01'),
  currency      text not null check (currency in ('USD','THB')),
  fiscal_label  text check (char_length(fiscal_label) between 1 and 20),
  source_note   text check (char_length(source_note) between 1 and 500),
  retrieved_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check ((is_ttm and period_end is null) or (not is_ttm and period_end is not null)),
  constraint financial_periods_id_user unique (id, user_id),
  foreign key (stock_id, user_id) references app.stocks (id, user_id) on delete cascade
);
create unique index financial_periods_dated
  on app.financial_periods (stock_id, statement, frequency, period_end) where not is_ttm;
create unique index financial_periods_ttm
  on app.financial_periods (stock_id, statement, frequency) where is_ttm;
create index financial_periods_user_stock on app.financial_periods (user_id, stock_id);

create table app.financial_values (
  period_id     uuid not null,
  line_item_id  uuid not null,
  user_id       uuid not null,
  value         numeric(28,4) not null,
  source        text not null check (source in ('manual','provider')),
  updated_at    timestamptz not null default now(),
  primary key (period_id, line_item_id),
  foreign key (period_id, user_id) references app.financial_periods (id, user_id) on delete cascade,
  foreign key (line_item_id, user_id) references app.financial_line_items (id, user_id) on delete cascade
);
create index financial_values_item on app.financial_values (line_item_id);

-- No policies: deny by default for anything but the owner role the API connects as.
alter table app.financial_line_items enable row level security;
alter table app.financial_periods enable row level security;
alter table app.financial_values enable row level security;
