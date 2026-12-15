-- Portfolio Cash v1.0: cash entries per portfolio (deposit, withdrawal, conversion, dividend, opening).
-- Trade cash is not stored: it is derived from app.share_transactions each time.
-- Every statement is idempotent: a second run changes no row.
create table if not exists app.cash_entries (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null,
  portfolio_id    uuid not null,
  seq             bigint generated always as identity,
  kind            text not null check (kind in ('deposit','withdrawal','conversion','dividend','opening')),
  entry_date      date not null,
  entry_time      time(0),
  currency        text not null check (currency in ('USD','THB')),   -- conversion: the currency paid
  amount          numeric(18,4) not null check (amount > 0),         -- conversion: the amount paid
  rate            numeric(18,6) check (rate > 0),                    -- THB per 1 USD, conversion only
  amount_received numeric(18,4) check (amount_received > 0),         -- conversion only
  stock_id        uuid,                                              -- dividend only
  note            text check (char_length(note) between 1 and 500),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (id, user_id),
  foreign key (portfolio_id, user_id) references app.portfolios (id, user_id),   -- no cascade: a portfolio with cash cannot be deleted
  foreign key (stock_id, user_id) references app.stocks (id, user_id) on delete set null (stock_id),
  -- rate and amount_received exist together, and only on a conversion (each against kind, so a stray rate on a deposit fails too)
  check ((kind = 'conversion') = (rate is not null) and (kind = 'conversion') = (amount_received is not null)),
  check (kind = 'dividend' or stock_id is null)
);
create index if not exists cash_entries_order on app.cash_entries (user_id, portfolio_id, entry_date, entry_time nulls first, seq);
alter table app.cash_entries enable row level security;   -- no policy

-- Opening deposits: one row per portfolio whose running trade balance goes below zero, dated its first trade,
-- for exactly the deepest shortfall, so every existing portfolio starts with no negative balance. A portfolio
-- that already has an opening entry is skipped. A portfolio's trades share one currency. A shortfall of 1e14 or
-- more does not fit one entry (numeric(18,4)); such a portfolio is skipped, not allowed to fail the whole migration.
with deltas as (
  select user_id, portfolio_id, currency, trade_date, trade_time, seq,
         case when type = 'sell' then round(shares * price, 4) - coalesce(fee, 0)
              else -(round(shares * price, 4) + coalesce(fee, 0)) end as delta
  from app.share_transactions
), running as (
  select *, sum(delta) over (partition by portfolio_id order by trade_date, trade_time nulls first, seq) as bal,
         min(trade_date) over (partition by portfolio_id) as first_date
  from deltas
)
insert into app.cash_entries (user_id, portfolio_id, kind, entry_date, currency, amount)
select user_id, portfolio_id, 'opening', first_date, currency, -min(bal)
from running
where not exists (select 1 from app.cash_entries c where c.portfolio_id = running.portfolio_id and c.kind = 'opening')
group by user_id, portfolio_id, currency, first_date
having min(bal) < 0 and -min(bal) < 100000000000000;
