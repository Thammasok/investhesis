-- CEO Style v1.0: one row per stock and year naming the CEO and their style.
create table app.ceo_years (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null,
  stock_id    uuid not null,
  year        smallint not null check (year between 1900 and 2200),
  ceo_name    text not null check (char_length(ceo_name) between 1 and 100),
  style       text not null check (style in ('founder_led','professional_manager','turnaround','operator','visionary','financial_engineer','other')),
  note        text check (char_length(note) between 1 and 1000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint ceo_years_stock_year_key unique (stock_id, year),
  foreign key (stock_id, user_id) references app.stocks (id, user_id) on delete cascade
);
create index ceo_years_user_stock_year on app.ceo_years (user_id, stock_id, year desc);

-- No policies: deny by default for anything but the owner role the API connects as.
alter table app.ceo_years enable row level security;
