-- Portfolios v1.0: named containers of share transactions (stock trades only, no cash).
-- Every statement is idempotent: a second run changes no row.
create table if not exists app.portfolios (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null,
  name         text not null check (char_length(name) between 1 and 60 and name = btrim(name)),
  name_key     text not null,                       -- domain portfolioKey(name), written by the API
  description  text check (char_length(description) between 1 and 500),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, name_key)                        -- 409 portfolio_exists
);
alter table app.portfolios enable row level security;           -- no policy

-- Every transaction belongs to one portfolio of the same user.
alter table app.share_transactions add column if not exists portfolio_id uuid;

-- Per-portfolio position cache: one row per stock HELD in a portfolio (shares > 0).
create table if not exists app.portfolio_holdings (
  portfolio_id   uuid not null,
  stock_id       uuid not null,
  user_id        uuid not null,
  shares         numeric(18,4) not null check (shares > 0),
  average_cost   numeric(18,4) not null check (average_cost >= 0),
  cost_currency  text not null check (cost_currency in ('USD','THB')),
  updated_at     timestamptz not null default now(),
  primary key (portfolio_id, stock_id),
  foreign key (portfolio_id, user_id) references app.portfolios (id, user_id) on delete cascade,
  foreign key (stock_id, user_id) references app.stocks (id, user_id) on delete cascade
);
create index if not exists portfolio_holdings_stock on app.portfolio_holdings (user_id, stock_id);
alter table app.portfolio_holdings enable row level security;   -- no policy

-- One "Main" per user who has transactions and no portfolio yet ...
insert into app.portfolios (user_id, name, name_key)
select distinct t.user_id, 'Main', 'main'
from app.share_transactions t
where not exists (select 1 from app.portfolios p where p.user_id = t.user_id);

-- ... every unassigned transaction goes to that user's "Main" ...
update app.share_transactions t
set portfolio_id = p.id
from app.portfolios p
where t.portfolio_id is null and p.user_id = t.user_id and p.name_key = 'main';

-- ... the per-portfolio cache equals the total cache while everything sits in "Main" ...
insert into app.portfolio_holdings (portfolio_id, stock_id, user_id, shares, average_cost, cost_currency)
select p.id, h.stock_id, h.user_id, h.shares, h.average_cost, h.cost_currency
from app.holdings h
join app.portfolios p on p.user_id = h.user_id and p.name_key = 'main'
where h.shares is not null and h.shares > 0 and h.average_cost is not null
  and exists (select 1 from app.share_transactions t where t.stock_id = h.stock_id and t.portfolio_id = p.id)
on conflict (portfolio_id, stock_id) do nothing;

-- ... then the link becomes required. Restrict: a portfolio with transactions cannot be deleted.
alter table app.share_transactions alter column portfolio_id set not null;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'share_transactions_portfolio_fk') then
    alter table app.share_transactions
      add constraint share_transactions_portfolio_fk
      foreign key (portfolio_id, user_id) references app.portfolios (id, user_id) on delete restrict;
  end if;
end $$;
create index if not exists share_transactions_portfolio on app.share_transactions (user_id, portfolio_id);
