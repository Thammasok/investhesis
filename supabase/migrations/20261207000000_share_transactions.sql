-- Stock shares v1.0: buys and sells per stock. The position is derived (domain positionOf)
-- and cached in app.holdings by the API in the same transaction.
create table app.share_transactions (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null,
  stock_id         uuid not null,
  seq              bigint generated always as identity,
  type             text not null check (type in ('buy','sell')),
  trade_date       date not null,
  trade_time       time(0),
  shares           numeric(18,4) not null check (shares > 0),
  price            numeric(18,4) not null check (price >= 0),
  fee              numeric(18,4) check (fee >= 0),
  currency         text not null check (currency in ('USD','THB')),
  note             text check (char_length(note) between 1 and 500),
  opening_balance  boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, user_id),
  foreign key (stock_id, user_id) references app.stocks (id, user_id) on delete cascade
);
create index share_transactions_order
  on app.share_transactions (user_id, stock_id, trade_date, trade_time nulls first, seq);

-- No policies: deny by default for anything but the owner role the API connects as.
alter table app.share_transactions enable row level security;

-- FR-012, idempotent: one opening buy for each held stock that has amounts and no log yet.
insert into app.share_transactions
  (user_id, stock_id, type, trade_date, shares, price, currency, opening_balance)
select h.user_id, h.stock_id, 'buy', current_date, h.shares, h.average_cost, h.cost_currency, true
from app.holdings h
where h.shares is not null and h.average_cost is not null
  and not exists (select 1 from app.share_transactions t where t.stock_id = h.stock_id);
