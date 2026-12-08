---
version: 1.1
status: approved
date: 2026-12-08
requires: requirements.md
builds-on: ../v1.0/design.md
---

# System Design: Portfolio Currency

The change is small and spans every layer: one nullable column, the domain schemas, the
portfolios and transactions services, and the portfolio and trade dialogs. Nothing new is added
to the architecture. Every write still runs in one transaction under the existing per-investor
`lockPortfolios` advisory lock, which is what makes the currency lock safe
([NFR-002](requirements.md#nfr-002)).

## Architecture Overview

```mermaid
flowchart LR
  subgraph Web["apps/web"]
    PD["PortfolioDialog<br/>+ Currency combobox"]
    PC["PortfolioCard / detail header<br/>currency or 'not set'"]
    TD["TransactionDialog<br/>no Currency field,<br/>currency from portfolio"]
    FB["Add stock first-buy card"]
  end
  subgraph Domain["packages/domain"]
    PS["PortfolioInput / Patch / Restore<br/>+ currency"]
    TS["transactionInput / Patch<br/>- currency"]
    BK["BackupV8"]
  end
  subgraph API["apps/api"]
    PR["modules/portfolios<br/>lock rule"]
    TR["modules/transactions<br/>currency from portfolio"]
    EX["modules/exports"]
  end
  DB[("app.portfolios.currency")]
  PD --> PR
  TD --> TR
  FB -->|"POST /stocks firstBuy"| TR
  PR --> DB
  TR --> DB
  EX --> DB
  PS -.-> PR & PD
  TS -.-> TR & TD
  BK -.-> EX
```

## Components

| Component | Responsibility | Change |
|---|---|---|
| Migration `supabase/migrations/20261210000000_portfolio_currency.sql` | Schema | Adds `app.portfolios.currency` ([FR-001](requirements.md#fr-001), [NFR-001](requirements.md#nfr-001)) |
| `src/db/schema` (Drizzle typing) | Table typing | Adds `currency`; the drift test covers it |
| `packages/domain/src/portfolios.ts` | Portfolio vocabulary | `Portfolio.currency`, `PortfolioCurrency`, `currency` in `PortfolioInput` (required), `PortfolioPatch` (optional, not nullable), `PortfolioRestore` (required, nullable) |
| `packages/domain/src/share-transactions.ts` | Trade schemas | Drops `currency` from `transactionInput` and `transactionPatch` (`KNOWN`), so it becomes an unknown key ([FR-006](requirements.md#fr-006)). `Transaction.currency` and the restore shape keep it |
| `packages/domain/src/export.ts` | Backup | `BackupV8` (`formatVersion: 8`, portfolio `currency`); `Backup = BackupV8` ([FR-013](requirements.md#fr-013)) |
| `packages/domain/src/messages.ts` | Rule messages | Any new message for a missing currency |
| `modules/portfolios` | Portfolio CRUD | Writes and returns `currency`; `patchPortfolio` lock rule ([FR-004](requirements.md#fr-004)); restore writes it ([FR-012](requirements.md#fr-012)); `ensureDefaultPortfolio(tx, userId, currency)` ([FR-010](requirements.md#fr-010)) |
| `modules/transactions` | Trade writes | `create` takes the currency from the resolved portfolio, refuses an unset one ([FR-008](requirements.md#fr-008)) and keeps the `currency_mismatch` check ([FR-007](requirements.md#fr-007)); `update` keeps the stored currency ([FR-009](requirements.md#fr-009)) |
| `modules/stocks` (`POST /stocks` `firstBuy`) | First buy | Same path as `create`, through `addInTx` + `resolvePortfolio` |
| `modules/exports` | Backup | Emits `BackupV8` |
| `features/portfolios/components/portfolio-dialog.tsx` | New / Edit portfolio | Currency combobox (Popover + Command), required on create, read-only when locked ([FR-002](requirements.md#fr-002), [FR-003](requirements.md#fr-003)) |
| `features/portfolios/components/portfolio-card.tsx`, detail page header | Display | Currency, or "Currency not set" plus Set currency ([FR-011](requirements.md#fr-011)) |
| `features/transactions/components/transaction-dialog.tsx`, `transaction-form-model.ts` | Add / Edit trade | Currency fieldset removed; currency derived; unset and mismatch problems on the Portfolio field ([FR-005](requirements.md#fr-005), [FR-007](requirements.md#fr-007), [FR-008](requirements.md#fr-008)) |
| `features/stocks` first-buy card (`stock-form-model.ts`, `buy-input.tsx`) | First buy | The Cost currency radios are removed (`costCurrency` leaves the form values); symbol and checks come from the picked portfolio |
| `features/transactions/types.ts` | `PortfolioChoice` | `Pick<PortfolioSummary, 'id' \| 'name' \| 'currency' \| 'transactions'>` |
| `i18n/locales/{en,th}/{portfolios,transactions}.ts` | Text | New keys; `dialog.currency` and `dialog.currencyHint` removed from `transactions` ([FR-014](requirements.md#fr-014)) |
| `e2e/lib/*` `apiAs.addPortfolio`, seeds | Test helpers | Send `currency` (default `THB`, or the seed's choice) |

## Data Model

```sql
-- 20261210000000_portfolio_currency.sql — Portfolios v1.1. Idempotent; rewrites no row.
alter table app.portfolios
  add column if not exists currency text
  check (currency in ('USD','THB'));        -- NULL only for portfolios made before v1.1
```

- No backfill and no default. Existing rows stay `NULL` (owner decision). `share_transactions`,
  `holdings` and `portfolio_holdings` are untouched.
- "Always set after v1.1" ([FR-001](requirements.md#fr-001)) is enforced by the API (create
  requires it, PATCH cannot clear it, restore writes the snapshot's value). A `NOT NULL` is
  impossible while migrated rows are `NULL` ([ADR-002](#key-decisions)).
- RLS stays on with no policy. The Data API refusal checks of v1.0 cover the table.

Domain types:

```ts
export type PortfolioCurrency = 'USD' | 'THB'
export interface Portfolio { id; name; description; currency: PortfolioCurrency | null; createdAt; updatedAt }
export const PortfolioInput   = strict({ name, description: nullish, currency: oneOf(CURRENCIES) })          // required
export const PortfolioPatch   = strict({ name?, description?, currency?: oneOf(CURRENCIES) })                 // null refused
export const PortfolioRestore = strict({ entry: { ..., currency: oneOf(CURRENCIES).nullable() } })            // required key
```

## API Contracts

Every route keeps its auth, ownership scoping (another user's id is `404 not_found`), problem
format and `requestId`.

### Create portfolio

- **Method / Path** — `POST /portfolios`
- **Request** — `{ "name": "Dime THB", "description": null, "currency": "THB" }`. `currency` is required.

```json
{ "id": "…", "name": "Dime THB", "description": null, "currency": "THB", "heldStocks": 0, "transactions": 0, "costBasis": { "USD": null, "THB": null }, "createdAt": "…", "updatedAt": "…" }
```

- **Errors** — 400 `validation_failed` (path `currency`: required / must be one of: USD, THB); the existing `portfolio_exists` and `portfolio_limit`.

### Edit portfolio

- **Method / Path** — `PATCH /portfolios/{id}`
- **Request** — any of `name`, `description`, `currency` (`USD | THB`; `null` is 400).
- **Rule** — under `lockPortfolios`, read the row and its trade count:
  - `currency` equal to the stored one: no change.
  - stored `NULL`: always allowed, even with trades ([requirements decision](requirements.md#decisions-taken-for-this-slice)).
  - stored set, different value, `transactions > 0`: **409 `portfolio_currency_locked`** with `extensions: { currency, transactions }`.
  - otherwise saved, and `updated_at` moves.
- **Response** — the `PortfolioSummary` with `currency`.

### List, delete, restore, move

- `GET /portfolios` items carry `currency` (the detail page reads them from there).
- `DELETE /portfolios/{id}` → `{ snapshot }`, where the snapshot includes `currency`.
- `POST /portfolios/restore` → `{ entry }` must carry `currency` (`USD | THB | null`); a missing key is 400 on path `entry.currency`.
- `POST /portfolios/{id}/move` is unchanged: no currency check ([FR-009](requirements.md#fr-009)).

### Add trade

- **Method / Path** — `POST /stocks/{id}/transactions` (and `POST /stocks` `firstBuy`).
- **Request** — as v1.0 without `currency`: `{ type, date, time?, shares, price, fee?, note?, portfolioId? }`. Sending `currency` is 400 `validation_failed`, path `currency`, `is not allowed`.
- **Flow** in the existing `write(..., namesPortfolio = true)` transaction (stock row lock + `lockPortfolios`):
  1. `resolvePortfolio(tx, userId, portfolioId, stock.currency)`: with no portfolios, `ensureDefaultPortfolio` creates "Main" with `currency = stock.currency` ([FR-010](requirements.md#fr-010)).
  2. Read the portfolio. `currency IS NULL` → **409 `portfolio_currency_unset`** with `extensions: { portfolioId }`.
  3. `addInTx(..., currency = portfolio.currency)`. When the stock's log is in another currency → existing **409 `currency_mismatch`** with `extensions: { currency: <log currency> }`.
- **Response** — unchanged from v1.0.

### Edit trade

- **Method / Path** — `PATCH /stocks/{id}/transactions/{tid}`
- **Request** — `currency` is an unknown key (400). The stored currency is kept, including when `portfolioId` moves the trade to a portfolio with another currency or none ([FR-009](requirements.md#fr-009)).

### Restore trade

- `POST /stocks/{id}/transactions/restore` is unchanged: the entry carries its own `currency`, checked against the log (`currency_mismatch`) and not against the portfolio, like a move.

### Backup

- `GET /exports/backup.json` → `BackupV8`. `GET /exports/backup.csv` is unchanged.

## Web Design

- **Trade dialog currency** (`transaction-dialog.tsx`):

  ```ts
  const picked = portfolios.find((p) => p.id === values.portfolioId)
  const currency: TransactionCurrency | null =
    original ? original.currency                                   // edit keeps the stored one
    : portfolios.length === 0 ? stock.currency                     // Main will take it (FR-010)
    : picked?.currency ?? null                                     // null = unset
  ```

  - `currency === null` on add → a Portfolio field problem "Set a currency for <name> first" with a **Set currency** button that opens `PortfolioDialog` (edit mode) on top of the trade dialog. Save is blocked ([FR-008](requirements.md#fr-008)).
  - `locked = others[0]?.currency` (as today) `!== currency` on add → a Portfolio field error naming both, and Save is blocked ([FR-007](requirements.md#fr-007)). The server's 409 `currency_mismatch` / `portfolio_currency_unset` map onto the same field.
  - The symbol, the preview and the `formatExactMoney` calls use `currency`. With `null` the price field shows no symbol and no preview.
  - `FormValues`, `FIELD_ORDER`, `TransactionField`, `emptyValues`, `createBody` and `patchBody` drop `currency`.
- **Set currency from the trade dialog** ([ADR-003](#key-decisions)): `PortfolioDialog` gains an optional `action` (default: the current route) and submits to `/portfolios` from the stock page. After the save, React Router revalidates the stock page loader, the `portfolios` promise brings the currency, and the trade dialog (still mounted, values kept) clears the problem. Focus returns to the Portfolio select.
- **`PortfolioDialog`**: a `Popover` + `Command` combobox "Currency" (USD, THB; the trigger is a `Button role="combobox"`, a visually hidden input keeps arrow keys and typeahead), no default on create (the trigger shows the placeholder "Select a Currency", its own text; the card badge and the trade option keep "Currency not set"). Edit preselects the stored value. Locked when `currency !== null && transactions > 0`: rendered `disabled`, with `FieldDescription` "Locked because this portfolio has trades" linked by `aria-describedby`. The body sends `currency` on create and on edit only when changed. A 409 `portfolio_currency_locked` (a race) shows on the field.
- **`PortfolioCard` / detail header**: an outline `Badge` with `USD` / `THB`, or italic "Currency not set" plus a ghost **Set currency** button that opens the Edit dialog.
- **First-buy card** (Add stock): the currency follows the picked portfolio (`stock-form-model.ts` `costCurrencyOf` becomes portfolio first, market when there are no portfolios). An unset portfolio gives the same problem and Set currency link, and blocks the save. A new stock has no log, so there is no mismatch case.
- **Address and requests**: no new route or address param. A dialog opening sends no request.

## Key Decisions

| Decision | Options Considered | Chosen | Rationale |
|----------|-------------------|--------|-----------|
| ADR-001: Where the trade's currency comes from | Client sends it and the API checks it against the portfolio; API derives it from the portfolio | API derives it; `currency` becomes an unknown key | One source of truth. A stale client can't write a wrong currency, and the field the owner asked to remove is gone from the contract too. A breaking change for the API's only client, which ships with it |
| ADR-002: Column nullability | `NOT NULL` with a backfill (most-used or THB); nullable with API enforcement | Nullable, `CHECK` on values, API requires it on create | The owner chose "investor picks" for existing portfolios, so `NULL` must exist. The API is the only writer (architecture rule) |
| ADR-003: Setting the currency from the trade dialog | Link that navigates to `/portfolios/:id` (the typed trade is lost); nested `PortfolioDialog` submitting to the `/portfolios` action | Nested dialog | Keeps the investor's typed trade. Reuses the existing dialog and action; revalidation brings the new currency with no extra code |
| ADR-004: Lock check concurrency | Optimistic count check; check under `lockPortfolios` | Under `lockPortfolios`, which trade creation also takes | A trade and a currency change on the same investor can't interleave, so no currency changes under a trade ([NFR-002](requirements.md#nfr-002)) |
| ADR-005: Moves and restores | Check against the target portfolio's currency; keep the trade's currency | Keep, no check | Owner decision ([OQ-1](requirements.md#oq-1)). Restore is treated like a move: the snapshot is history |
| ADR-006: Backup version | Add an optional key to V7; new V8 | `BackupV8` | Every earlier shape change bumped the version, and strict schemas reject unknown keys |

## Dependencies

- None new. Reuses Zod, Drizzle, `Popover` and `Command` (already installed), react-i18next.
