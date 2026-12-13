---
version: 1.0
status: approved
date: 2026-12-13
requires: requirements.md
---

# System Design: Portfolio Cash

Implements [requirements.md](requirements.md). It follows the patterns of Stock Shares v1.0 and
Portfolios v1.0/v1.1: a log table, an aggregate computed by a pure domain function, a whole-log
check inside one transaction under the per-investor `lockPortfolios` advisory lock, a DELETE that
answers a snapshot for Undo, and a restore route.

## Architecture Overview

```mermaid
flowchart LR
  subgraph web[apps/web]
    PD[portfolio-detail: Cash tab] --> CT[CashTable + CashEntryDialog]
    TD[TransactionDialog / first-buy card] --> CL[cash line + Add cash]
    PC[portfolio cards] --> BAL[balances]
  end
  subgraph api[apps/api]
    CR[cash.routes] --> CS[cash.service]
    TS[transactions.service] --> CK[assertCash]
    PS[portfolios.service move/delete] --> CK
    SS[stocks.service create firstBuy / delete] --> CK
    CS --> CK
    CK --> REPO[cash.repository]
  end
  subgraph domain[packages/domain cash.ts]
    LED[cashLedger] --- NEG[firstNegativeCash] --- EFF[tradeCash] --- IN[CashEntryInput]
  end
  web -->|HTTPS + bearer| api
  CK --> domain
  CL --> domain
  REPO --> DB[(app.cash_entries + app.share_transactions)]
```

## Components

| Component | Responsibility |
|-----------|----------------|
| `packages/domain/src/cash.ts` | Kinds, `CashEntryInput` / `CashPatch` (strict, discriminated by `kind`), `conversionReceived`, `tradeCash` (cash effect of one trade), `cashLedger` (merged, ordered rows with running THB and USD balances), `firstNegativeCash` (first point a balance goes below zero, with the amount missing), `availableFrom(ledger, currency, date)` (lowest balance from that date on), `BackupV12`. Exact BigInt decimals, no floats. |
| `apps/api/src/modules/cash/` | `cash.routes.ts` → `cash.service.ts` → `cash.repository.ts`: list, create, patch, delete, restore of cash entries; `cash-check.ts` `assertCash(tx, userId, portfolioIds, change)` reads the portfolio's cash entries and trades, applies the pending change and throws 409 `insufficient_cash`. |
| `transactions.service.ts` (changed) | Every write takes `lockPortfolios` (delete included, ADR-003) and calls `assertCash` for each portfolio the change touches (the old and the new one on a move). |
| `portfolios.service.ts` (changed) | `movePortfolio` checks both portfolios; `deletePortfolio` counts cash entries as "not empty"; `GET /portfolios` adds `cash` balances. |
| `stocks.service.ts` (changed) | `firstBuy.deposit` adds a deposit before the buy in the same transaction; deleting a stock checks cash of every portfolio its trades were in (ADR-005). |
| `modules/exports` (changed) | `BackupV12` adds `cash`. |
| `apps/web/src/features/cash/` | `CashPanel` (Cash tab body), `CashBalances`, `CashTable` (shared `DataTable`, `tableId` `cash`), `CashEntryDialog` (Deposit, Withdraw, Convert, Dividend; add and edit), `CashDeleteDialog`, Undo, `cash-data.ts` (action intents), `cash-model.ts`. |
| `features/transactions`, `features/stocks` first-buy card (changed) | Cash available line, balance after, `insufficient_cash` on the form, **Add cash** nested dialog; the first-buy card gets a deposit field. |
| `features/portfolios` (changed) | Cards show THB and USD balances; `/portfolios/:id` gets the third tab `cash`. |

## Data Model

New migration `supabase/migrations/20261215000000_portfolio_cash.sql`:

```sql
create table app.cash_entries (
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
  foreign key (portfolio_id, user_id) references app.portfolios (id, user_id),   -- no cascade: FR-013
  foreign key (stock_id, user_id) references app.stocks (id, user_id) on delete set null (stock_id),
  check ((kind = 'conversion') = (rate is not null and amount_received is not null)),
  check (kind = 'dividend' or stock_id is null)
);
create index cash_entries_order on app.cash_entries (user_id, portfolio_id, entry_date, entry_time nulls first, seq);
alter table app.cash_entries enable row level security;   -- no policy
```

- A dividend whose stock is deleted keeps its cash and loses its link (`set null`, Postgres 15+
  column list); the row then reads "Deleted stock". The DB is Postgres 17 in Supabase.
- Trade cash is **not stored**: it is derived from `app.share_transactions` each time (ADR-001).
- **Opening deposits** (FR-012), in the same migration, idempotent (skips a portfolio that already
  has an `opening` entry):

```sql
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
having min(bal) < 0;
```

A portfolio's trades all share one currency (Portfolios v1.1), so one row per portfolio. Drizzle
typing in `src/db/schema/cash.ts`, checked by `schema.drift.test.ts`.

### Order of the merged log (FR-001)

Rows are ordered by **date, time (no time first), then cash entries before trades, then `seq`**
within each table. So a deposit on the day of a buy, both with no time, always comes first, and
the opening deposit, dated the first trade's date, always comes before it (ADR-002).

### Cash effect of each row (exact, 4 places, half up)

| Row | THB | USD |
|---|---|---|
| deposit / opening / dividend | +amount in `currency` | |
| withdrawal | −amount in `currency` | |
| conversion THB→USD | −amount | +amount_received (= amount ÷ rate) |
| conversion USD→THB | +amount_received (= amount × rate) | −amount |
| buy | −(round(shares × price, 4) + fee) in the trade's currency | |
| sell | +(round(shares × price, 4) − fee) in the trade's currency | |

A sell with a fee larger than its proceeds gives a negative inflow; it is allowed and checked
like any outflow.

## API Contracts

All routes need a bearer token, scope by `identity.userId` and answer RFC 7807 problems with
`requestId`. Another investor's portfolio, entry or stock is `404 not_found`. Amounts and rates
travel as decimal strings.

### List cash of a portfolio

- **Method / Path** — `GET /portfolios/{id}/cash`
- **Response** — newest first; trade rows are read-only and carry their stock.

```json
{
  "balances": { "THB": "12500.0000", "USD": "310.2500" },
  "entries": [
    { "source": "trade", "id": "…", "kind": "buy", "date": "2026-12-01", "time": null,
      "thb": null, "usd": "-2530.0000", "balanceThb": "12500.0000", "balanceUsd": "310.2500",
      "stock": { "id": "…", "ticker": "ADBE", "name": "Adobe Inc.", "market": "US" } },
    { "source": "cash", "id": "…", "kind": "conversion", "date": "2026-11-30", "time": null,
      "currency": "THB", "amount": "100000.0000", "rate": "35.200000", "amountReceived": "2840.9091",
      "stock": null, "note": null, "seq": 12, "createdAt": "…", "updatedAt": "…",
      "thb": "-100000.0000", "usd": "2840.9091", "balanceThb": "12500.0000", "balanceUsd": "2840.2500" }
  ]
}
```

### Add a cash entry

- **Method / Path** — `POST /portfolios/{id}/cash`
- **Request** — one of (strict; unknown keys are 400 with the key as the path):
  - `{ kind: "deposit" | "withdrawal", date, time?, currency, amount, note? }`
  - `{ kind: "conversion", date, time?, from: "THB" | "USD", amount, rate, note? }`
  - `{ kind: "dividend", date, time?, stockId, amount, note? }` (currency = the portfolio's)
- **Response** — `201 { entry, balances }`
- **Errors** — 400 `validation_failed` (date after today: the thesis-log clock rule
  `latestThesisDate`; amount not a positive decimal with at most 4 places; rate at most 6 places;
  `opening` is not accepted on POST); 404; 409 `insufficient_cash`
  `{ portfolioId, currency, date, missing }`; 409 `portfolio_currency_unset` (dividend into a
  portfolio with no currency); 409 `dividend_stock_not_in_portfolio` (the stock has no trade in this
  portfolio); 409 `cash_entry_limit` `{ limit: 5000 }`.

### Edit, delete and restore

- `PATCH /portfolios/{id}/cash/{entryId}` — any field of the entry's own kind (the kind never
  changes; `time` and `note` accept `null`); a conversion recomputes `amountReceived`. An
  `opening` entry accepts `date`, `amount`, `note`. Same errors. Writes nothing when nothing changes.
- `DELETE /portfolios/{id}/cash/{entryId}` — `200 { snapshot, balances }`; 409 `insufficient_cash`.
- `POST /portfolios/{id}/cash/restore { entry }` — puts a whole snapshot back with its id and
  `seq` (Undo, 5000 ms in the web); 409 `cash_entry_exists`, 409 `insufficient_cash`.

### Changed routes

| Route | Change |
|---|---|
| `POST`, `PATCH`, `DELETE /stocks/{id}/transactions…`, `…/restore` | 409 `insufficient_cash` `{ portfolioId, currency, date, missing }`, checked after `negative_position`. A PATCH that changes `portfolioId` checks both portfolios. |
| `POST /stocks` | `firstBuy.deposit?` (positive decimal): a deposit in the trade's currency, dated the buy's date, saved before the buy (also when it creates Main). Without it and without cash: 409 `insufficient_cash` (field path `firstBuy`). |
| `DELETE /stocks/{id}` | 409 `insufficient_cash` when removing the stock's trades would leave a balance negative (ADR-005). |
| `POST /portfolios/{id}/move` | Checks the source and target portfolios. |
| `DELETE /portfolios/{id}` | 409 `portfolio_not_empty` now also carries `cashEntries` (count); refused while any exist. |
| `GET /portfolios` | Each summary adds `cash: { THB, USD }`. |
| `GET /exports/backup.json` | `formatVersion: 12`, adds `cash` (cash entries only, ordered by portfolio, date, time, seq). CSV unchanged. |

`lib/logger.ts` `REDACT_PATHS` adds `amount`, `amountReceived`, `rate`, `deposit`, `balances`.

## Key Decisions

| Decision | Options Considered | Chosen | Rationale |
|----------|-------------------|--------|-----------|
| ADR-001: Where trade cash lives | (a) derive from `share_transactions`; (b) write a cash row per trade | (a) | One source of truth: an edit, move, delete or restore of a trade cannot leave a stale cash row, and no trade route needs a second write. Deriving is cheap at the limits (1,000 trades + 5,000 entries). |
| ADR-002: Same-day order | (a) cash before trades, then `seq`; (b) by creation time across tables; (c) end-of-day check only | (a) | Matches how investors work (money in, then buy), makes the opening deposit come first, and stays the same when entries are edited. (c) would let the running balance column show negatives. A withdrawal after a same-day sell needs a time; the dialog explains it. Owner approved 2026-12-13. |
| ADR-003: Locking | (a) every trade and cash write takes `lockPortfolios`; (b) row lock on the portfolio | (a) | The lock already exists and is taken by trade writes that name a portfolio; adding it to trade delete and stock delete keeps one lock order (chains, relations, portfolios, stock rows) and serialises the cash check (NFR-002). |
| ADR-004: Where the check runs | (a) domain function in TS under the lock; (b) SQL window query | (a) | Same pattern as `firstNegativeByPortfolio`; one implementation shared with the web preview; exact BigInt arithmetic. |
| ADR-005: Deleting a stock with sells | (a) refuse with `insufficient_cash`; (b) keep its cash as a generated deposit; (c) allow negative | (a) | Keeps the invariant with no hidden rows. The web shows the problem in the Delete stock dialog with the portfolio and amount. Owner approved 2026-12-13. |
| ADR-006: Dividend link | (a) FK `on delete set null`; (b) cascade | (a) | A dividend is real money received; deleting the stock must not change balances. |
| ADR-007: Amount scale | 2 places vs 4 | 4, trade cost rounded half up to 4 | Trade amounts are `numeric(18,4)`; the display uses `formatMoney` (2 places). |
| ADR-008: First buy | (a) `firstBuy.deposit`; (b) create Main empty, then send the investor to deposit | (a) | Owner decision (OQ-2); one transaction, also useful when portfolios exist. |
| ADR-009: Ledger shape | (a) server returns merged rows with running balances; (b) web merges | (a), with the same domain `cashLedger` used by the web for previews | One rule set; the Cash tab needs no second read of the trades. |
| ADR-010: Portfolio tabs | Tabs only when the portfolio holds a stock (v1.3) vs always | Always: Stocks, Weights, Cash; Weights shows its empty card when nothing is held | A new portfolio needs Cash before its first buy (FR-009). |

## Web

- **Cash tab** (`tab=cash`, `readPortfolioTab` gains `cash`; written with `replace`, no request
  on a switch). The tab's data is read by the `/portfolios/:id` loader **unawaited**
  (`cash: api.get('/portfolios/:id/cash')`, as theses and relations are), so a cash failure shows
  a local error with Retry, never `RouteError`.
- **Dialogs**: `CashEntryDialog` with kind radios (Deposit, Withdraw, Convert, Dividend) on add;
  Convert shows `from` radios, amount, rate and the live "= 2,840.91 USD"; Dividend shows a stock
  picker over the stocks traded in this portfolio. Problems come from the domain input first,
  then the server answer (`insufficient_cash` names the date and amount). Focus after save: the
  row's menu button (`data-cash-menu`), after delete the neighbour, as trades do.
- **Trade dialog / first-buy card**: a line "Cash available on 1 Dec 2026: 310.25 USD · after this
  buy: −2,219.75 USD" from `availableFrom` over the ledger (the dialog loads the portfolio's cash
  when the portfolio is picked). A negative result shows the problem before submit and an **Add
  cash** button that opens a nested deposit dialog prefilled with the missing amount (the pattern
  of "Set currency" in Portfolios v1.1). The first-buy card has a **Deposit** field (default the
  buy's cost when the chosen portfolio, or the Main to be created, lacks cash).
- **Catalogue**: new namespace `cash` (en, th). The entry-chunk ceiling (136,000 B) and the
  catalogue ceiling (72 kB) are close; the T-plan measures both and reports, never raises them
  without the owner.

## Dependencies

- None new. Uses the shared `DataTable`, `DatePicker`, `formatMoney`, sonner, React Router
  fetchers already in the web, and Drizzle, Zod and the domain decimal helpers in the API.

## Risks

- **Existing data**: the opening deposit makes every past trade fit, but a later edit of an old
  trade (bigger buy) can now be refused. The problem text says by how much and offers Add cash.
- **Stock delete refusal** (ADR-005) is a new way delete can fail; covered by the dialog.
- **Bundle budgets** above.
