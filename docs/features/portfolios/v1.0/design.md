---
version: 1.0
status: approved
date: 2026-12-07
requires: requirements.md
builds-on: ../../stock-shares/v1.0/design.md
---

# System Design: Portfolios

The design adds one table of portfolios (`app.portfolios`), a required `portfolio_id` on
`app.share_transactions`, and a second position cache (`app.portfolio_holdings`, one row per
stock **held** in a portfolio). A `portfolios` API module serves the containers. The
transaction routes keep their paths and gain `portfolioId`. In `@investhesis/domain`, the
position calculator is split per portfolio and summed into the total.

**The two caches are written together.** After every write that touches a stock's log, the API
recomputes the stock's per-portfolio and total positions with the domain calculator. It then
writes both `app.holdings` (the total, unchanged shape) and `app.portfolio_holdings` (one row per
held portfolio), in the same database transaction ([ADR-001](#key-decisions)). So `holding`, the
Held column, concentration, chains, filters and exports keep reading the total exactly as today
([NFR-009](requirements.md#nfr-009)). `GET /stocks` adds a `portfolios` array to each stock.

**A portfolio scope is a projection.** On `/concentration` and `/chains`, the scope
`portfolio:<id>` keeps the stocks held in that portfolio and replaces each stock's `holding` with
that portfolio's position before grouping. `groupConcentration` and `groupChains` need no change
([FR-014](requirements.md#fr-014), [ADR-004](#key-decisions)).

The slice follows the patterns of [Stock Shares v1.0](../../stock-shares/v1.0/design.md),
[Stock Lists v1.0](../../stock-lists/v1.0/design.md) (named containers, `list_name_taken`) and
[Value Chains v2.0](../../value-chains/v2.0/design.md) (delete snapshot and restore, advisory
lock, limits):

- the `app` schema, with composite `(…_id, user_id)` foreign keys;
- RLS on, with no policy;
- hand-written Drizzle typings with a drift test;
- decimals as strings;
- user-scoped repositories;
- Undo through a delete snapshot and a restore route.

## Architecture Overview

```mermaid
flowchart LR
  subgraph Web["apps/web (Vite SPA)"]
    PP["/portfolios, /portfolios/:id<br/>features/portfolios"]
    SP["/stocks/:id<br/>PositionCard + Transactions<br/>(portfolio picker, breakdown)"]
    CC["/concentration, /chains<br/>Scope: portfolio:&lt;id&gt; (projection)"]
    FS["Filters sheet<br/>portfolio filter"]
  end
  subgraph Domain["@investhesis/domain"]
    POS["positionsOf(log)<br/>per portfolio + total"]
    PF["PortfolioInput / Patch<br/>portfolio filter, BackupV7"]
  end
  subgraph API["apps/api (Fastify)"]
    PR["modules/portfolios<br/>CRUD, move-all, restore"]
    TR["modules/transactions<br/>+ portfolioId"]
    SY["syncPositions()<br/>the only cache writer"]
    ST["modules/stocks<br/>GET /stocks + portfolios[]"]
  end
  DB[("Postgres app schema<br/>portfolios, share_transactions,<br/>holdings, portfolio_holdings")]
  Web --> API
  Web -.uses.-> Domain
  API -.uses.-> Domain
  PR --> SY
  TR --> SY
  SY --> DB
  PR --> DB
  ST --> DB
```

## Components

| Component | Responsibility |
|-----------|----------------|
| `packages/domain/src/portfolios.ts` | `PortfolioInput`, `PortfolioPatch`, `PortfolioMove` (strict Zod), `portfolioKey` (= `foldText(name.trim())`), `MAX_PORTFOLIOS = 50`, `DEFAULT_PORTFOLIO_NAME = 'Main'`, `Portfolio` and `StockPortfolioPosition` types. |
| `packages/domain/src/share-transactions.ts` | `positionsOf(log)` → `{ byPortfolio: Map<id, Position>, total: Position }` ([ADR-002](#key-decisions)); `firstNegativeByPortfolio(log)` → `{ portfolioId, date } \| null`; `Transaction` gains `portfolioId`; `transactionInput`/`transactionPatch` gain `portfolioId` (uuid). `positionOf` stays for a one-portfolio log. |
| `packages/domain/src/filters.ts` | A `portfolio` filter after `favorite` (20 filters): values are portfolio ids, empty value = "Not held in any portfolio"; generic over a stock type carrying `portfolios`. |
| `packages/domain/src/export.ts` | `BackupV7` (`formatVersion: 7`): `BackupV6` plus `portfolios`, and `portfolioId` on each transaction. |
| `supabase/migrations/20261209000000_portfolios.sql` | Creates `app.portfolios` and `app.portfolio_holdings`, adds and backfills `share_transactions.portfolio_id`, then makes it required ([FR-018](requirements.md#fr-018)). |
| `apps/api/src/modules/portfolios/` | `portfolios.routes.ts` → `portfolios.service.ts` → `portfolios.repository.ts`: list, create, patch, delete (snapshot), restore, move-all. `lockPortfolios` (per-user advisory lock). `AppDeps.portfoliosRepo` is the fault seam. |
| `apps/api/src/modules/transactions/` | Validates and stores `portfolioId`; the negative check runs per portfolio; `ensureDefaultPortfolio` creates "Main" when the investor has none ([FR-005](requirements.md#fr-005)). `holdings-writes.ts` `syncHolding` becomes `syncPositions` and writes both caches. |
| `apps/api/src/modules/stocks/` | `GET /stocks` and `GET /stocks/{id}` add `portfolios: { portfolioId, shares, averageCost, costCurrency }[]` (held portfolios only, one sub-select). `POST /stocks` `firstBuy` takes `portfolioId`. |
| `apps/api/src/modules/exports/` | The backup reads portfolios in the same `repeatable read` transaction. The CSV is unchanged. |
| `apps/web/src/features/portfolios/` | Routes `/portfolios` and `/portfolios/:id` (`portfoliosRoutes(api)`), `PortfolioDialog` (create and edit), `MovePortfolioDialog`, `DeletePortfolioDialog`, `PortfolioMenu`, `PortfolioHoldingsTable`, `portfolios-model.ts` (totals, weights), `portfolios` i18n namespace. Sidebar entry "Portfolios". |
| `apps/web/src/features/stock-filters/` | `readScope` and `stocksInScope` accept `portfolio:<id>` and project the holding ([ADR-004](#key-decisions)); `ScopeSelect` gets a Portfolios group. The page data loader is renamed from `readPortfolio`/`Portfolio` to `readPageData`/`PageData`, so the word means one thing in the code. |
| `apps/web/src/features/transactions/` | `TransactionDialog` and `FirstBuyCard` gain a Portfolio select; `PositionCard` gains a per-portfolio breakdown; the Transactions section gains a portfolio column and an in-browser portfolio picker. |

## Data Model

```sql
-- Portfolios v1.0: named containers of share transactions (stock trades only, no cash).
create table app.portfolios (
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

-- Every transaction belongs to one portfolio of the same user (FR-006, NFR-003).
alter table app.share_transactions add column if not exists portfolio_id uuid;

-- Per-portfolio position cache: one row per stock HELD in a portfolio (shares > 0).
create table app.portfolio_holdings (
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
create index portfolio_holdings_stock on app.portfolio_holdings (user_id, stock_id);
alter table app.portfolio_holdings enable row level security;   -- no policy

-- FR-018, idempotent: one "Main" per user who has transactions and no portfolio yet ...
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
where h.shares is not null and h.shares > 0
on conflict (portfolio_id, stock_id) do nothing;

-- ... then the link becomes required. Restrict: a portfolio with transactions cannot be deleted (OQ-2).
alter table app.share_transactions alter column portfolio_id set not null;
alter table app.share_transactions
  add constraint share_transactions_portfolio_fk
  foreign key (portfolio_id, user_id) references app.portfolios (id, user_id) on delete restrict;
create index share_transactions_portfolio on app.share_transactions (user_id, portfolio_id);
```

Notes on the model:

- **`app.holdings` keeps its shape and meaning** (Stock Shares design, "Notes on the model"). Its
  amounts are now the **total** of [FR-010](requirements.md#fr-010). In a one-portfolio log the
  total equals `positionOf(log)`, so the migrated values do not move.
- **`app.portfolio_holdings` holds only held rows.** A portfolio where the stock is sold out has
  no row, which is exactly what [OQ-3](requirements.md#oq-3) says the scope, filter and detail
  page read. The stock page shows sold-out portfolio rows from the transaction log itself.
- **The cache invariant** extends Stock Shares': for every stock with a log, the holdings row
  equals `holdingOfPosition(total)`, and the set of `portfolio_holdings` rows equals the held
  entries of `byPortfolio`. A DB-backed test checks it after random add, edit, move and delete
  sequences.
- **Delete is `restrict`.** Even if the service check races with a new transaction, the database
  refuses to delete a portfolio that has transactions (`23503`, mapped to
  `409 portfolio_not_empty`).
- **Name uniqueness** is the unique `(user_id, name_key)` index; `name_key` is written by the API
  from the domain fold, the same way `app.chains.name_key` is.
- The migration is idempotent: a second run creates no portfolio (`not exists`), updates no row
  (`portfolio_id is null` matches nothing), inserts no cache row (`on conflict do nothing`), and
  the `alter`s are wrapped in `do $$ … $$` guards in the real file
  (`if not exists` on the constraint and the index).

## Shared vocabulary and rules (`@investhesis/domain`)

```ts
type Portfolio = { id: string; name: string; description: string | null; createdAt: string; updatedAt: string }
type PortfolioSummary = Portfolio & {
  heldStocks: number; transactions: number
  costBasis: { USD: string | null; THB: string | null }   // 2 dp, sums of held positions
}
type StockPortfolioPosition = { portfolioId: string; shares: string; averageCost: string; costCurrency: 'USD' | 'THB' }
type Positions = { byPortfolio: Map<string, Position>; total: Position }
```

- `portfolioKey(name)` = `foldText(name.trim())`, as `chainKey`.
- `PortfolioInput` `{ name, description? }` and `PortfolioPatch` (strict; `description: null`
  clears; name 1-60 code points, trimmed; description 1-500, CRLF normalised, trimmed, empty →
  `null`). `PortfolioMove` `{ to: uuid }`. Messages go in `messages.ts`.
- `positionsOf(log)` groups the ordered log by `portfolioId` and runs the existing walk on each
  group with exact fractions. The total is built from the **exact** fractions, not the rounded
  outputs: `shares = Σ shares`, `basis = Σ basis`, `averageCost = basis / shares` rounded half up
  to 4 places, `costBasis` to 2; `minBuyPrice`/`maxBuyPrice` over every buy; `count`,
  `firstDate`, `lastDate` over the whole log; `soldOut` when the log is non-empty and the total
  is 0 ([FR-009](requirements.md#fr-009), [FR-010](requirements.md#fr-010),
  [OQ-1](requirements.md#oq-1)).
- `firstNegativeByPortfolio(log)`: the earliest `(date, portfolioId)` where a portfolio's running
  total drops below 0, or `null` ([FR-008](requirements.md#fr-008)).
- `positionOf(log)` is kept and equals `positionsOf(log).total` for any one-portfolio log (a
  property test pins it, [NFR-005](requirements.md#nfr-005)).
- The `portfolio` filter reads `stock.portfolios` (held rows only). Its options come from the
  investor's portfolios (the caller passes them, like the list names), with counts; "Not held in
  any portfolio" (`''`) is last.

## API Contracts

Every route needs a signed-in user ([NFR-003](requirements.md#nfr-003)). Another user's
portfolio, stock or entry is `404 not_found`. Problem bodies are RFC 7807 with `requestId`.

**Locks.** Portfolio writes take `lockPortfolios(userId)` (an advisory lock per investor), after
`lockChains` and `lockRelations` when a request takes those too. Transaction writes keep taking
the stock row `FOR UPDATE`; a transaction write that names a portfolio also takes
`lockPortfolios` first, so a move-all or delete never interleaves with it. Move-all then locks the
affected stock rows `FOR UPDATE` in id order ([ADR-005](#key-decisions)).

### GET /portfolios

- **Response** — `200 { items: PortfolioSummary[] }`, ordered by `name_key` then `id`. It never
  writes (an investor with no portfolio gets `[]`).

```json
{ "items": [
  { "id": "…", "name": "Dime", "description": null, "createdAt": "…", "updatedAt": "…",
    "heldStocks": 7, "transactions": 42,
    "costBasis": { "USD": "15230.55", "THB": null } }
] }
```

`costBasis` is the sum of `shares × average_cost` of the held cache rows, per currency, 2 places
half up; the THB-converted total is computed in the browser at the saved rate
([FR-012](requirements.md#fr-012)).

### POST /portfolios

- **Request** — `PortfolioInput`.
- **Response** — `201 PortfolioSummary`.
- **Errors** — `400 validation_failed`; `409 portfolio_exists` (`extensions.existingId`,
  `existingName`); `409 portfolio_limit` (`extensions.limit: 50`).

### PATCH /portfolios/{id}

- **Request** — `PortfolioPatch`. Nothing is written, and `updated_at` does not move, when no
  field differs. A case-only rename of the same portfolio is a plain rename.
- **Response** — `200 PortfolioSummary`.
- **Errors** — `400`; `404`; `409 portfolio_exists`.

### DELETE /portfolios/{id}

- **Response** — `200 { snapshot: Portfolio }` for Undo.
- **Errors** — `409 portfolio_not_empty` (`extensions.transactions`), also when the FK refuses;
  `409 last_portfolio`; `404`.

### POST /portfolios/restore

- **Request** — `{ entry: Portfolio }` (the snapshot; validation paths prefixed `entry.`).
- **Response** — `201 PortfolioSummary`, same id and times.
- **Errors** — `409 portfolio_restore_exists` (the id is back already),
  `409 portfolio_exists` (the name was taken meanwhile), `409 portfolio_limit`.

### POST /portfolios/{id}/move

- **Request** — `{ to }`: another portfolio of the investor.
- **Response** — `200 { moved: number, stocks: number }`. Every transaction of `{id}` gets
  `portfolio_id = to`; `syncPositions` runs for every affected stock; one database transaction
  ([FR-004](requirements.md#fr-004), [NFR-006](requirements.md#nfr-006)). `to = id` is
  `400 validation_failed`. Moving an empty portfolio answers `{ moved: 0, stocks: 0 }`.
- **Errors** — `400`; `404` (either portfolio).

### Transaction routes (changed)

- `GET /stocks/{stockId}/transactions` — each transaction gains `portfolioId`, and the answer
  gains `positions: [{ portfolioId, position }]` (every portfolio with at least one entry,
  sold-out ones included, in portfolio name order); `position` stays the total.
- `POST /stocks/{stockId}/transactions` — `portfolioId` is required, except when the investor has
  **no** portfolio: then it must be omitted and "Main" is created in the same transaction
  ([FR-005](requirements.md#fr-005)). An unknown or foreign id is `404 not_found` with
  `extensions.field: 'portfolioId'`; omitted while portfolios exist is
  `400 validation_failed` on `portfolioId`.
- `PATCH …/{id}` — may change `portfolioId` ([FR-007](requirements.md#fr-007)).
- `409 negative_position` gains `extensions.portfolioId` next to `date` (per portfolio,
  [FR-008](requirements.md#fr-008)).
- `POST …/restore` — the snapshot carries `portfolioId`; a deleted portfolio is
  `409 portfolio_gone`.
- Every write answer's `position` is the total, plus `positions` as in GET.

### POST /stocks (changed)

`firstBuy` gains `portfolioId` with the same rule as `POST …/transactions`.

### GET /stocks, GET /stocks/{id} (extended)

Each stock gains `portfolios: StockPortfolioPosition[]` (held portfolios only, ordered by
portfolio name), one indexed sub-select per stock like `holding`. `holding` is unchanged.

### GET /exports/backup.json (changed)

`BackupV7` (`formatVersion: 7`): adds `portfolios` (no user id) and `portfolioId` on each
transaction. `GET /exports/backup.csv` is unchanged (26 columns, total position).

### Logging

No body is logged. `REDACT_PATHS` adds `name` under portfolio paths, `description` and the
`portfolio` key; `SECRET_KEYS` gains `description`. Problem `detail` texts name no portfolio
name: `portfolio_exists` carries the name only in `extensions` (as `chain_exists` does), and the
request logger never logs problem extensions.

## Web

- **Routes.** `/portfolios` (`portfoliosRoute(api)`, loader `GET /portfolios` + `GET /settings`,
  action `create | edit | delete | restore | move` as JSON in the `payload` field) and
  `/portfolios/:id` (loader `GET /portfolios` + `GET /stocks` + `GET /lists` + `GET /settings`;
  crumb = the portfolio name; an unknown id is the route's not-found). Sidebar entry
  "Portfolios" after "Stocks" in `nav-items.ts`.
- **`/portfolios` page.** One card per portfolio: name, description, "N held stocks · M
  transactions", cost basis USD and THB, the converted THB total or the "no rate" note, a View
  link, and `PortfolioMenu` (Edit…, Move all transactions…, Delete…). Delete is disabled with a
  reason (`aria-disabled` + description) when the portfolio has transactions or is the last one
  ([OQ-2](requirements.md#oq-2)). New portfolio is `aria-disabled` at 50. Empty state: "No
  portfolios yet" with New portfolio.
- **`/portfolios/:id` page.** `FilterToolbar` + `useStockFilters(projected, { sort: true })` over
  the stocks held in the portfolio, each projected to the portfolio's position, rendered by its
  own `PortfolioHoldingsTable` (table from `sm`, stacked rows below; sort keys `ticker | shares |
  costBasis | weight` in the usual `sort`/`dir` params) with Shares, Average cost, Cost basis and
  Weight from `portfolios-model.ts` (`portfolioWeights`: exact BigInt, one decimal, half up; USD
  without a rate gets "—" and a note). Links: See concentration
  (`/concentration?scope=portfolio:<id>`), each ticker to its stock page.
- **Dialogs.** `PortfolioDialog` (create and edit, mounts its form with the dialog, takes
  `returnFocusTo`), `MovePortfolioDialog` (target select over the other portfolios, counts what
  moves), `DeletePortfolioDialog` (`SOLID_DESTRUCTIVE_LIGHT`; Undo toast 5000 ms submits
  `restore`). Focus after an action is a `FocusRequest`: the saved card's menu
  (`data-portfolio-menu`), the neighbour card after a delete, the h1 when none is left.
- **Scope and filter.** `readScope(params, lists, portfolios)` accepts `portfolio:<id>`;
  `stocksInScope` keeps stocks whose `portfolios` has the id and replaces `holding` with that row
  ([ADR-004](#key-decisions)). `ScopeSelect` lists "Portfolios" as a group with "<name> (N)".
  `/concentration` and `/chains` add `GET /portfolios` to their loader. The `portfolio` filter
  appears in the Filters sheet; its option labels come from the portfolio names (an unknown id in
  the address is dropped with one note). A scope or filter change sends no request.
- **Stock page.** `PositionCard` shows the total and, with entries in more than one portfolio, a
  breakdown list (name, shares, average cost, cost basis; "Sold out" rows kept). The Transactions
  section gets a Portfolio column (a line in the stacked rows below `sm`) and a Select "All
  portfolios | <name>…" that filters in the browser; the selection is component state, not an
  address param. `TransactionDialog` gets a Portfolio select (default: latest entry's portfolio,
  else the first portfolio; with no portfolio it shows "Main (new)" and sends no `portfolioId`).
  `negative_position` with `portfolioId` is worded "Not enough shares in <portfolio> on <date>"
  on the shares field. The live preview shows the chosen portfolio's position after the save.
- **Add stock.** `FirstBuyCard` gets the same Portfolio select.
- **i18n.** A new `portfolios` namespace (en, th); `filters`, `shares`, `concentration` and
  `chains` gain the scope and filter labels. Portfolio names are shown as typed
  ([FR-020](requirements.md#fr-020)); the literal scan covers the new folder.

## Testing approach

- **Domain** (`portfolios.test.ts`, `share-transactions.test.ts`): schema boundaries; `portfolioKey`;
  `positionsOf` worked examples (two portfolios, a sell in one, sold out in one, a move); a
  property test over random logs spread over random portfolios: per-portfolio figures equal the
  reference walk, totals equal the exact sums, one-portfolio logs equal `positionOf`
  ([NFR-005](requirements.md#nfr-005)); `firstNegativeByPortfolio`; the `portfolio` filter;
  `BackupV7`. Coverage stays at 95 %.
- **Database:** constraints (name check, unique key, restrict FK, composite FKs);
  `scripts/portfolios-integration.test.ts` under `test:supabase`: the migration on populated data
  run twice, every `holding` and concentration figure equal before and after, the cache rows equal
  the total, RLS and Data API refusal.
- **API:** `modules/portfolios/portfolios.{routes,cases,move,privacy,supabase,atomicity}.test.ts`
  and `portfolios.timing.test.ts` (quiet pass); `modules/transactions/transactions.portfolios.test.ts`
  (required id, implicit Main, per-portfolio negative, move by PATCH, restore into a deleted
  portfolio, the extended cache invariant); races: a delete against a concurrent add (exactly one
  wins), two creates of one name; `GET /stocks` timing with 200 × 100 entries over 10 portfolios.
  Coverage config adds `src/modules/portfolios/` at 85 %.
- **Web:** TC-U and TC-C for the pages, dialogs, model, scope projection, the filter, the
  Position breakdown, the transaction picker and the Thai screens; the static scan for HTML
  injection in names and descriptions.
- **E2E:** `pf-{portfolios,trades,scope,migration,privacy,a11y,responsive,keyboard,perf}.spec.ts`
  with `e2e/lib/pf.ts` (`seedPfA`: three portfolios, a stock split over two, a sold-out row, USD
  and THB) and `PF_STATES` (× light, dark, Thai light, Thai dark); `pf-perf` in `FINAL_SPECS`;
  `apiAs` helpers `portfolios`, `addPortfolio`, `patchPortfolio`, `deletePortfolio`,
  `restorePortfolio`, `movePortfolio`, and `addTransaction` taking `portfolioId` (defaulting to the
  user's first portfolio so existing `ss-*` specs keep working). `e2e/quick-map.json` maps
  `features/portfolios/` to `pf-*`. A `pnpm test:report:pf` script prints the table per TC id.

## Key Decisions

| Decision | Options Considered | Chosen | Rationale |
|----------|-------------------|--------|-----------|
| ADR-001: Where per-portfolio positions live | (a) compute from the log on every read; (b) a second cache table written with `app.holdings`; (c) a SQL view | (b) `app.portfolio_holdings`, written only by `syncPositions` | Same reasons as Stock Shares ADR-001: `GET /stocks` stays one indexed sub-select per stock ([NFR-002](requirements.md#nfr-002)), the domain calculator stays the one source of truth with no SQL copy of the maths and no trigger. The oxlint fence that guards `holdings` writes now covers both tables. |
| ADR-002: Total from per-portfolio positions | One walk over the whole log; sum of the per-portfolio exact fractions | Sum of exact fractions ([OQ-1](requirements.md#oq-1)) | The total always equals the sum of the rows the investor sees; in a one-portfolio log it is the old figure exactly, so the migration moves nothing. Rounding happens only at output. |
| ADR-003: Portfolio link on a transaction | Nullable ("Unassigned"); required with a default created by the migration | Required, `on delete restrict`, composite FK `(portfolio_id, user_id)` | Owner decision (required, default "Main"). Restrict makes "never lose trade history" ([OQ-2](requirements.md#oq-2)) a database guarantee, and the composite key makes a cross-user link impossible ([NFR-003](requirements.md#nfr-003)). |
| ADR-004: How a portfolio scope reaches concentration and chains | New grouping functions per portfolio; project `holding` before grouping | Projection in `stocksInScope` | `groupConcentration`, `groupChains`, `valueAtCost` and their tests stay unchanged; the projected stock has the same shape, so value at cost is that portfolio's shares × its average cost ([FR-014](requirements.md#fr-014)). |
| ADR-005: Concurrency | Row lock on each stock only; per-user advisory lock for portfolio writes | Advisory `lockPortfolios` for portfolio writes and for transaction writes that name a portfolio, then stock rows `FOR UPDATE` in id order | Move-all spans many stocks and must not interleave with a single trade write; one lock order (chains → relations → portfolios → stock rows) rules out deadlocks. The restrict FK is the backstop for delete. |
| ADR-006: The implicit default portfolio | Create "Main" for every user at sign-in; create lazily on `GET /portfolios`; create with the first transaction | With the first transaction, in the same DB transaction ([FR-005](requirements.md#fr-005)) | Reads never write (as `GET /settings`); no empty portfolio appears for users who never trade; the migration covers existing users. |
| ADR-007: Scope and filter address | Bare id (as lists); a `portfolio:` prefix | `scope=portfolio:<id>`; filter `portfolio=<id>`, empty = not held in any | A prefix keeps list and portfolio scopes apart without a lookup order and reads clearly in a shared link. The filter follows the existing one-param-per-key rule with empty as the "none" value. |
| ADR-008: Ordering portfolios | By hand (like chains); by name | By name (`name_key`, then id) | Hand ordering is out of scope; name order is stable and language-neutral (no `localeCompare`). |

## Dependencies

- **No new libraries.** Domain: BigInt and Zod. Web: existing shadcn parts (`dialog`,
  `alert-dialog`, `select`, `dropdown-menu`, `card`, `table`, `badge`).

## Risks

- **Two caches drift**, if a write path forgets one. Mitigation: `syncPositions` is the only
  writer of both tables (oxlint fence), and the extended invariant test runs after random
  sequences including moves.
- **Migration on the owner's hosted data.** Idempotent, tested on populated data, every figure
  compared before and after; the `not null` step runs only after the backfill in the same file.
- **Existing tests that add transactions.** Every `ss-*`, `hc-*` spec and API test that posts a
  transaction must name a portfolio or rely on the implicit "Main"; `apiAs.addTransaction`
  defaults it so those specs do not change. Their TC ids are unchanged.
- **The word "portfolio" already names the page-data loader** (`readPortfolio`, type `Portfolio`)
  in `features/stock-filters/portfolio.ts`. It is renamed in the first web task so the feature
  owns the word.
