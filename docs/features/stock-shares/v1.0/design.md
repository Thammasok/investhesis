---
version: 1.0
status: approved
date: 2026-12-05
requires: requirements.md
---

# System Design: Stock Shares (transaction log)

The design adds one table (`app.share_transactions`), a `transactions` API module nested under a
stock (`/stocks/{stockId}/transactions`), and one pure position calculator in
`@investhesis/domain`. On the web, a Position card and a Transactions section on the stock page
replace the Holding card. Another part is a First buy card in the Add stock form, and a new backup
format version (`BackupV5`).

**`app.holdings` stays, as the position cache.** After every transaction write, the API
recomputes the stock's position with the domain calculator and writes the result to the existing
`app.holdings` row, in the same database transaction. `GET /stocks`, concentration, filters, the
Held column and the CSV export keep reading `holding` exactly as they do today
([NFR-008](requirements.md#nfr-008), [ADR-001](#key-decisions)).

The slice follows the patterns of [Holdings and Concentration v1.0](../../holdings-concentration/v1.0/design.md)
and [Thesis Log v1.0](../../thesis-log/v1.0/design.md):

- the `app` schema, with composite `(stock_id, user_id)` foreign keys that cascade;
- RLS on, with no policy;
- hand-written Drizzle typings with a drift test;
- decimals as strings;
- user-scoped repositories;
- an unawaited loader read with Undo on delete;
- the date bound from `latestThesisDate`.

## Architecture Overview

```mermaid
flowchart LR
  subgraph Browser
    P["/stocks/:id<br/>loader: lists + transactions (deferred)<br/>Position card, Transactions, dialogs"]
    F["/stocks/new<br/>First buy card"]
    C["/stocks, /lists/:id, /concentration<br/>read stock.holding (unchanged)"]
  end
  subgraph Shared["packages/domain"]
    D["share-transactions.ts<br/>TransactionInput/Patch, orderTransactions,<br/>positionOf, firstNegative, BackupV5"]
  end
  subgraph API["apps/api (Fastify)"]
    T["modules/transactions<br/>/stocks/{stockId}/transactions"]
    S["modules/stocks<br/>POST firstBuy, PATCH holding {} / null"]
    E["modules/exports<br/>backup.json v5"]
    R["repositories (Drizzle, user-scoped)"]
  end
  DB[("Postgres, schema app<br/>stocks · holdings (position cache)<br/>share_transactions")]

  P -- "GET / POST / PATCH / DELETE / restore" --> T
  F -- "POST /stocks { firstBuy }" --> S
  C -- "GET /stocks" --> S
  T & S & E --> R --> DB
  P & F -. imports .-> D
  T & S & E -. imports .-> D
```

A write follows the same path on every route:

```mermaid
sequenceDiagram
  participant W as Web
  participant T as transactions.service
  participant D as domain
  participant DB as Postgres
  W->>T: POST /stocks/{id}/transactions {...}
  T->>D: TransactionInput({ today }).parse(body)
  T->>DB: BEGIN; SELECT stock FOR UPDATE (user-scoped)
  T->>DB: SELECT log of the stock
  T->>D: next log = log + entry → currencyOf, firstNegative, positionOf
  alt negative / currency / limit
    T->>DB: ROLLBACK → 409
  else ok
    T->>DB: INSERT entry; UPSERT or DELETE holdings row from position
    T->>DB: COMMIT
    T-->>W: 201 { transaction, position }
  end
```

## Components

| Component | Responsibility |
|-----------|----------------|
| `packages/domain/src/share-transactions.ts` | `TRANSACTION_TYPES`, schema factories `transactionInput({ today })` and `transactionPatch({ today })`, `orderTransactions`, `positionOf`, `firstNegative`, `logCurrency`, `holdingOfPosition`, `MAX_TRANSACTIONS_PER_STOCK = 1000`, and the backup row schema. Pure; it never reads the clock. |
| `packages/domain/src/rational.ts` | Exact fractions on BigInt (`add`, `mul`, `div`, reduced by gcd, and `roundHalfUp(scale)` to a decimal string). Used only by `positionOf`. |
| `packages/domain/src/export.ts` | `BackupV5` = `BackupV4` + `transactions`, `formatVersion: 5`; `Backup` points to it. |
| `supabase/migrations/20261206000000_share_transactions.sql` | Creates the table and turns each held stock that has amounts into one opening buy ([FR-012](requirements.md#fr-012)). |
| `apps/api/src/db/schema/transactions.ts` | Drizzle typing; the drift test covers it. |
| `apps/api/src/modules/transactions/` | `transactions.routes.ts` → `transactions.service.ts` → `transactions.repository.ts`. `syncHolding(tx, userId, stockId, log)` writes the position cache. |
| `apps/api/src/modules/stocks/` | `POST /stocks` takes `firstBuy` (in the same transaction, through `transactions.service`). `PATCH /stocks/{id}` `holding` accepts only `{}` or `null` on a stock with no transactions ([ADR-004](#key-decisions)). `GET /stocks/{id}` is unchanged. |
| `apps/api/src/modules/exports/` | Writes `transactions` into the JSON backup. The CSV stays the same, filled from `holding`. |
| `apps/api/src/lib/logger.ts` | `SECRET_KEYS` gains `price`, `fee`, `firstBuy` and `transaction`. `shares` and `note` are already listed. |
| `apps/web/src/features/transactions/` | The page and dialog components, `transaction-form-model.ts`, `transaction-actions.ts` and `TransactionsPanel`, described under [Web](#web). |
| `apps/web/src/features/stocks/` | The stock page swaps `HoldingCard`/`HoldingDialog` for `PositionCard` + `TransactionsPanel`. `StockForm` create mode swaps the Holding card for `FirstBuyCard`; edit mode drops it and links to the stock page. |
| `apps/web/src/i18n/locales/{en,th}/shares.ts` | New `shares` namespace. |

## Data Model

```sql
-- Stock shares v1.0: buys and sells per stock. The position is derived (domain positionOf)
-- and cached in app.holdings by the API in the same transaction.
create table app.share_transactions (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null,
  stock_id         uuid not null,
  seq              bigint generated always as identity,          -- creation order, the last tie-break
  type             text not null check (type in ('buy','sell')),
  trade_date       date not null,
  trade_time       time(0),                                      -- local HH:mm, no zone; null = untimed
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
alter table app.share_transactions enable row level security;   -- no policy

-- Migration of v1.0 holdings (FR-012), idempotent: only stocks with amounts and no log yet.
insert into app.share_transactions
  (user_id, stock_id, type, trade_date, shares, price, currency, opening_balance)
select h.user_id, h.stock_id, 'buy', current_date, h.shares, h.average_cost, h.cost_currency, true
from app.holdings h
where h.shares is not null and h.average_cost is not null
  and not exists (select 1 from app.share_transactions t where t.stock_id = h.stock_id);
```

Notes on the model:

- **`app.holdings` keeps its shape.** It means:
  - *no row*: not held, either never held or sold out;
  - *a row with null amounts*: held, amount unknown, which is only allowed with an empty log;
  - *a row with amounts*: the cache of `positionOf(log)` (shares, `averageCost` rounded half up
    to 4 places, `costCurrency` = the log's currency).

  The migration's opening buy uses the old `average_cost` as its price with no fee, so the
  derived average equals the old value exactly and every concentration figure is unchanged
  ([FR-011](requirements.md#fr-011)).
- **The cache must match the log** after every write. The invariant is that the holdings row
  equals `holdingOfPosition(positionOf(log))` for every stock with a log. A DB-backed test checks
  it after random add, edit and delete sequences.
- **One currency per stock** is enforced in the service, not with a constraint, because the check
  spans rows ([FR-006](requirements.md#fr-006)).
- `trade_time` is `time(0)`, and the API reads and writes it as `HH:mm`. Dates come back as
  `YYYY-MM-DD` strings (`date({ mode: 'string' })`), as in theses.

## Shared vocabulary and rules (`@investhesis/domain`)

```ts
type TransactionType = 'buy' | 'sell'
type Transaction = {
  id: string; type: TransactionType; date: string /* YYYY-MM-DD */; time: string | null /* HH:mm */
  shares: string; price: string; fee: string | null; currency: 'USD' | 'THB'
  note: string | null; openingBalance: boolean; seq: number; createdAt: string; updatedAt: string
}
type Position = {
  shares: string            // "0" when sold out
  averageCost: string | null // 4 dp, half up; null when shares = 0
  costBasis: string | null   // 2 dp, half up; null when shares = 0
  minBuyPrice: string | null; maxBuyPrice: string | null  // every buy in the log, without fees (OQ-1)
  count: number; firstDate: string | null; lastDate: string | null
  currency: 'USD' | 'THB' | null
  soldOut: boolean          // count > 0 and shares = 0
}
```

- `orderTransactions(log)`: sorts by date, then time (null first), then `seq`
  ([FR-003](requirements.md#fr-003)).
- `positionOf(log)`: walks the ordered log with exact fractions ([ADR-002](#key-decisions)).
  - A buy sets `basis += shares × price + (fee ?? 0)` and `held += shares`.
  - A sell sets `basis -= basis × shares / held` and `held -= shares`.
  - When `held = 0`, the basis resets to 0.
  - It rounds only at output: average to 4 places, basis to 2.
- `firstNegative(log)`: the first date where the running total drops below 0, or `null`
  ([FR-004](requirements.md#fr-004)).
- `logCurrency(log)`: the one currency of the log, or `null` when the log is empty.
- `transactionInput({ today })` and `transactionPatch({ today })`: strict Zod schemas.
  - Decimal fields are strings matching `^\d{1,14}(\.\d{1,4})?$`. `shares` must be above 0.
    Numbers are rejected.
  - `time` matches `^([01]\d|2[0-3]):[0-5]\d$` or is null.
  - `note` normalises CRLF, is trimmed, holds 1 to 500 code points, and an empty note becomes
    `null`.
  - The date must be real and no later than `today`.
  - Unknown keys fail, with the key as the issue path.
  - The messages go in `messages.ts`.
- The web computes the same `positionOf` for the live preview in the dialog: "After this sell:
  12 shares". The API answer is still the authority.

## API Contracts

Every route needs a signed-in user ([NFR-003](requirements.md#nfr-003)). A missing stock, or
another user's stock or entry, is `404 not_found`. Problem bodies are RFC 7807 with `requestId`.
Each write takes the stock row `FOR UPDATE`, so two writes to one stock run one after the other.

### GET /stocks/{stockId}/transactions

- **Method / Path** — `GET /stocks/{stockId}/transactions`
- **Request** — none

```json
{
  "position": { "shares": "15", "averageCost": "101.3333", "costBasis": "1520.00",
                "minBuyPrice": "95", "maxBuyPrice": "110", "count": 3,
                "firstDate": "2026-01-10", "lastDate": "2026-11-02",
                "currency": "USD", "soldOut": false },
  "heldUnknown": false,
  "transactions": [
    { "id": "…", "type": "sell", "date": "2026-11-02", "time": "14:30", "shares": "5",
      "price": "120", "fee": "1.5", "currency": "USD", "note": null,
      "openingBalance": false, "seq": 41, "createdAt": "…", "updatedAt": "…" }
  ]
}
```

- **Order** — The list comes newest first: the reverse of [FR-003](requirements.md#fr-003).
- **Errors** — `404 not_found`.

### POST /stocks/{stockId}/transactions

- **Request** — `{ type, date, time?, shares, price, fee?, currency?, note? }`. `currency`
  defaults to the log's currency, or to the stock's trading currency when the log is empty.
- **Response** — `201 { transaction, position }`.
- **Errors** — `400 validation_failed` (paths per field); `409 currency_mismatch`
  (`extensions.currency`); `409 negative_position` (`extensions.date`, the first date where the
  total goes negative); `409 transaction_limit` (`extensions.limit: 1000`); `404 not_found`.

Adding the first entry to a *held, amount unknown* stock replaces the mark: the holdings row
gets amounts.

### PATCH /stocks/{stockId}/transactions/{id}

- **Request** — any subset of the input fields. `null` clears `time`, `fee` or `note`. The patch is
  merged into the stored entry and re-parsed. Nothing is written, and `updated_at` does not move,
  when no field differs.
- **Response** — `200 { transaction, position }`.
- **Errors** — as POST, plus `404` for an unknown entry. Changing `currency` is allowed only when
  this entry is the stock's only one; otherwise it is `409 currency_mismatch`.

### DELETE /stocks/{stockId}/transactions/{id}

- **Response** — `200 { snapshot, position }`. The snapshot is the whole entry, ids and times
  kept, for Undo.
- **Errors** — `409 negative_position` when a later sell depends on this buy; `404`.

Deleting the last entry deletes the holdings row: the stock is not held.

### POST /stocks/{stockId}/transactions/restore

- **Request** — `{ entry }`: the snapshot DELETE returned. It is validated with the same schema
  plus `id`, `seq`, `openingBalance`, `createdAt` and `updatedAt`, and validation paths are
  prefixed `entry.`.
- **Response** — `201 { transaction, position }`. The `id` and `seq` are kept, so the entry
  goes back to its old place.
- **Errors** — `409 transaction_exists`; `409 negative_position`, `currency_mismatch` or
  `transaction_limit` when the log changed meanwhile; `404` when the stock is gone.

### POST /stocks (changed)

- **Request** — gains an optional `firstBuy`: a `TransactionInput` whose `type` must be `buy`.
  It cannot be sent together with `holding`, which is `400 validation_failed` on path `firstBuy`.
  `holding` now accepts only `{}` (held, amount unknown); amounts are
  `400` ([ADR-004](#key-decisions)).
- **Response** — `201 Stock`, with `holding` filled from the first buy. The stock, the lists,
  the chains, the buy and the holdings row are written in one transaction.

### PATCH /stocks/{stockId} (changed)

- **Request** — `holding: {}` sets *held, amount unknown*, and `holding: null` clears it. Both
  are allowed only when the stock has no transactions; otherwise the answer is
  `409 has_transactions`. Any amount key is `400 validation_failed`.

### GET /stocks, GET /stocks/{id} (unchanged shape)

These keep `holding: null | { shares, averageCost, costCurrency }`, read from the cache, so
[NFR-002](requirements.md#nfr-002) costs one indexed sub-select per stock, as today.

### GET /exports/backup.json (changed)

The JSON backup becomes `BackupV5` (`formatVersion: 5`). It adds `transactions`: every entry
ordered by stock id and then chronologically, with no user id. Stocks keep their derived
`holding`. `GET /exports/backup.csv` keeps its 24 columns.

### Logging

No body is logged. Redaction adds `price`, `fee`, `firstBuy` and `transaction`; `shares` and
`note` are already covered. Problem `detail` texts name no amounts: `negative_position` names
only the date. The pg error serializer already drops `detail` and `where`.

## Web

- **Stock page (`/stocks/:id`).** `createStockDetailLoader` adds
  `transactions: api.get('/stocks/:id/transactions')`, **unawaited** like `theses` and
  `relations`. A failed read stays inside the section (Retry) and never reaches `RouteError`.
  `TransactionsPanel` owns the dialogs, the fetchers, the 5000 ms Undo toast and the focus
  requests, because the `Await` subtree remounts on every re-read.
  - `PositionCard` shows total shares, average cost, cost basis, lowest and highest buy, and the
    count, or a *Sold out* or *Held, amount unknown* state with its toggle
    ([FR-007](requirements.md#fr-007)). It sits where `HoldingCard` was.
  - `TransactionsList` is a table from `sm` up and stacked rows below it
    ([NFR-007](requirements.md#nfr-007)). Buy and sell carry a text badge
    ([NFR-006](requirements.md#nfr-006)), and opening balances are labelled.
- **Stock detail action.** It gains the intents `add-transaction`, `edit-transaction`,
  `delete-transaction`, `restore-transaction` and `set-held-unknown`, routed to
  `transaction-actions.ts`. The JSON body goes in the `payload` form field, as theses do. A 409 is
  returned as data and worded by `problemText`. A `negative_position` problem goes on the
  shares field with its date, and `currency_mismatch` goes on the currency field.
- **`TransactionDialog`.**
  - Buy and Sell radios, a date with a time input, and shares, price, fee, currency and note.
  - Currency is read-only while other entries exist. A short note explains why.
  - A live preview from the domain `positionOf` shows the position after the save.
  - Validation uses `transactionInput({ today: local date })`.
  - Focus after a save goes to the saved row's menu; after a delete, to the neighbour, or to the
    section heading when the list is empty.
- **`StockForm`.**
  - Create mode shows `FirstBuyCard`: an "I already hold this stock" checkbox that opens the buy
    fields, or the choice "Held, amount unknown". It sends `firstBuy` or `holding: {}`.
  - Edit mode no longer has a Holding card. A note links to the stock page's Position section.
  - `createBody` and `patchBody` drop the amount fields.
- **Unchanged:** `StockTable`, concentration, filters and exports read `stock.holding` as before.
  `holding-card.tsx` and `holding-dialog.tsx`, with their tests, are deleted, and their TC ids
  are retired in the test report.
- **i18n.** The new `shares` namespace in English and Thai. Numbers come from
  `lib/number-format.ts`, and dates from `formatDay`; the time is shown as stored. The literal
  scan covers the new folder.

## Testing approach

- **Domain** (`share-transactions.test.ts`):
  - schema boundaries for each field;
  - the order rules;
  - `positionOf` on worked examples: buy, buy, sell; selling out and then buying again; fees;
    zero price;
  - a property test that checks `positionOf` against a slow reference over random logs and their
    permutations ([NFR-005](requirements.md#nfr-005));
  - `firstNegative` cases.

  Coverage stays at 95 % or more.
- **Database:**
  - constraints;
  - the migration on populated data, run twice, with concentration figures before and after
    compared equal (`scripts/shares-integration.test.ts`, under `test:supabase`);
  - RLS and Data API refusal.
- **API:**
  - the routes, with happy and error paths;
  - cross-user 404s;
  - races: two concurrent sells, of which exactly one succeeds;
  - atomicity: a fault injected through the `AppDeps.transactionsRepo` seam;
  - the cache invariant after random sequences;
  - logging sentinels;
  - latency with 1,000 entries, and `GET /stocks` with 200 × 100 entries
    (`*.timing.test.ts`, quiet pass).

  Coverage config adds `src/modules/transactions/` at 85 %.
- **Web:**
  - TC-U and TC-C for the panel, the dialog, the form model and the first-buy form;
  - the Thai screens;
  - a static scan for HTML injection in notes.
- **E2E:** `ss-*.spec.ts` covers add, edit, delete with Undo, the negative refusal, sold out, the
  first buy on Add stock, the migrated opening balance, a11y states (`SS_STATES` × light, dark,
  Thai light, Thai dark), 360 px, keyboard and privacy. Add an `e2e/quick-map.json` entry for
  `features/transactions/`.

## Key Decisions

| Decision | Options Considered | Chosen | Rationale |
|----------|-------------------|--------|-----------|
| ADR-001: Where the position lives | (a) compute on every read from the log; (b) keep `app.holdings` as a cache written by the API in the same transaction; (c) a SQL view | (b) | The `holding` field, `GET /stocks`, concentration, filters, exports and their tests stay unchanged ([NFR-008](requirements.md#nfr-008)). Reads stay one indexed lookup ([NFR-002](requirements.md#nfr-002)). The domain calculator is the one source of truth; there is no SQL copy of the maths and no trigger (business logic stays out of the DB). A property test and the cache-invariant test guard drift. |
| ADR-002: Arithmetic | Round the average on each step; exact fractions on BigInt | Exact fractions, rounded only at output | A sell scales the basis by `remaining/held`, which is not a finite decimal. Rounding on each step drifts over many trades. Fractions reduced by gcd stay small for 1,000 entries; NFR-001 measures it. |
| ADR-003: Ordering and ties | Timestamp with zone; date + optional local time + creation `seq` | Date + optional `HH:mm` + `seq` | Matches "date + optional time" ([FR-003](requirements.md#fr-003)) with no zone shift, like thesis dates. `seq` makes untimed same-day entries stable and lets Undo put an entry back in its old place. |
| ADR-004: The old holding write path | Remove `holding` entirely; keep it for the held-unknown mark only | `holding: {}` / `null` only, and only with an empty log | The *held, amount unknown* state ([FR-007](requirements.md#fr-007)) still needs a switch. The only client is our web app ([OQ-2](requirements.md#oq-2)). Amounts always go through transactions, so there is one write path for figures. |
| ADR-005: Concurrency | Per-user advisory lock (as chains); row lock on the stock | `SELECT … FOR UPDATE` on the stock row | The rule spans one stock's log only. A row lock serialises writes per stock without blocking other stocks, and composes with the chain and relation locks: always take the advisory locks first, then the stock row. |
| ADR-006: Migration date of opening buys | The holding's `created_at`; the migration day | Migration day, with no time ([FR-012](requirements.md#fr-012)) | Owner decision. The *Opening balance* label tells the investor it is not a real trade date, and they can edit the date afterwards. |
| ADR-007: Web data loading | Awaited in the stock loader; unawaited with `Await` | Unawaited (Thesis ADR-004) | A slow or failed log read never blocks or breaks the stock page. |

## Dependencies

- **No new libraries.** The domain uses BigInt and Zod; the web uses existing shadcn parts
  (`dialog`, `radio-group`, `table`, `badge`, `input`, `textarea`). The time field is a native
  `<input type="time">` (keyboard-operable, and it gives `HH:mm`).

## Risks

- **Cache drift**, if a future write path forgets `syncHolding`. Mitigation: holdings are
  written only through `syncHolding` (an oxlint `no-restricted-imports` rule on the holdings
  repository functions outside `modules/transactions` and `modules/stocks`), plus the invariant
  test.
- **Migration on real data.** The owner's hosted database runs the migration once. It is
  idempotent and is tested on populated data, and concentration figures are compared before and
  after.
- **A removed write path.** The holding and concentration E2E specs that typed amounts into the
  Holding dialog (`hc-holdings`) must move to transactions. Their TC ids are mapped in the test
  report, and none is silently dropped.
