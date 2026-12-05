---
version: 1.0
status: approved
date: 2026-12-06
requires: requirements.md
---

# System Design: Favorite Stocks

The flag is **one boolean column on `app.stocks`** and **one idempotent write route**,
`PUT /stocks/{id}/favorite`. Everything that narrows, sorts or exports stocks already works from
the `Stock` objects the pages hold, so the rest of the slice extends existing tables of rules
(`STOCK_FILTERS`, `SORTABLE_COLUMNS`, `readScope`, `EXPORT_ONLY_HEADERS`, the backup schema)
instead of adding new paths ([constraint](requirements.md#constraints)).

On the web, a `FavoriteButton` submits through a **keyed fetcher** to an action-only route
`/stocks/:id/favorite`. It shows the pressed value at once, and it **does not re-read the page's
data** after the save. The answer carries the stored flag, and a small per-page overlay applies it
over the loader data until a later re-read agrees ([ADR-003](#key-decisions)).

## Architecture Overview

```mermaid
flowchart LR
  subgraph Browser
    T["/stocks, /lists/:id<br/>StockTable: star column + FavoriteButton"]
    D["/stocks/:id<br/>header FavoriteButton"]
    R["/stocks/:id/favorite<br/>action-only route"]
    N["Sidebar: Favorites → /stocks?favorite=yes"]
    S["/concentration, /chains<br/>Scope = favorites"]
  end
  subgraph Shared["packages/domain"]
    F["filters.ts: favorite filter<br/>export.ts: favorite column, BackupV(n+1)"]
  end
  subgraph API["apps/api"]
    SR["modules/stocks<br/>PUT /stocks/{id}/favorite"]
    E["modules/exports, modules/imports"]
  end
  DB[("app.stocks.favorite boolean")]

  T & D -- "fetcher.submit (no re-read)" --> R -- "PUT" --> SR --> DB
  S -- "GET /stocks (existing)" --> SR
  E --> DB
  T & S & E -. imports .-> F
```

### Star press

```mermaid
sequenceDiagram
  participant U as Investor
  participant B as FavoriteButton
  participant A as route action /stocks/:id/favorite
  participant API as PUT /stocks/{id}/favorite
  U->>B: press (star off)
  B->>B: show pressed (fetcher.formData)
  B->>A: fetcher.submit({ favorite: true }, defaultShouldRevalidate: false)
  A->>API: PUT { favorite: true }
  API-->>A: 200 { id, favorite: true }
  A-->>B: { ok: true, favorite: true }
  B->>B: overlay[id] = true until loader data says true
  Note over B: on failure: { ok: false } → star shows the last known value, toast with Retry
```

## Components

| Component | Responsibility |
|-----------|----------------|
| `supabase/migrations/20261206000000_stock_favorite.sql` | `alter table app.stocks add column favorite boolean not null default false` ([FR-001](requirements.md#fr-001), [NFR-006](requirements.md#nfr-006)). No index: every read already loads all of a user's stocks. |
| `apps/api/src/db/schema/stock-lists.ts` | `favorite: boolean('favorite').notNull().default(false)`; the drift test covers it. |
| `stocks.repository.ts` `setFavorite(db, userId, id, value)` | `update app.stocks set favorite = $v where id = $id and user_id = $user returning id, favorite`. Leaves `updated_at` alone ([FR-003](requirements.md#fr-003), [ADR-002](#key-decisions)). `undefined` = not found. |
| `stocks.routes.ts` | `PUT /stocks/{id}/favorite`, body `FavoriteInput`, answer `{ id, favorite }`; `toStockView` adds `favorite` to every stock answer ([FR-004](requirements.md#fr-004)). |
| `packages/domain/src/favorites.ts` | `FavoriteInput = z.strictObject({ favorite: z.boolean() })`. |
| `packages/domain/src/filters.ts` | `FilterKey` gains `'favorite'`; a `favorite` filter (`kind: 'single'`, vocabulary `['yes','no']`, no Not set, `get: s => s.favorite ? 'yes' : 'no'`) right after `held` ([FR-008](requirements.md#fr-008)). The filter count becomes 19. |
| `packages/domain/src/export.ts` | `EXPORT_ONLY_HEADERS` = `lists, held, favorite, shares, average_cost, cost_currency`; `exportRow` writes `yes`/`no` ([FR-014](requirements.md#fr-014)). `BackupV(n+1)`: the stock row schema gains `favorite: z.boolean()`, `formatVersion: n+1`, and `Backup` points to it. |
| `modules/imports` | Nothing new: `mapHeaders` already treats every `EXPORT_ONLY_HEADERS` entry as known and unmapped ([FR-015](requirements.md#fr-015)). `mergeUpdate` never names `favorite`. |
| `modules/exports` | `buildBackup` selects `favorite`; the CSV backup follows `EXPORT_COLUMNS`. |
| `apps/web/src/features/favorites/` | `FavoriteButton`, `useFavorite(stock)`, `useFavoriteOverlay(stocks)`, `favorite-route.ts` (`favoriteRoute(api)`: action + a loader that redirects to `/stocks/:id`). |
| `features/stocks/components/stock-table.tsx` | Leading star column (sortable header `favorite`, cell `FavoriteButton`) ([FR-005](requirements.md#fr-005), [FR-009](requirements.md#fr-009)). |
| `features/stocks/sort-stocks.ts` | `SORTABLE_COLUMNS` gains `favorite`; `nextSort` starts it `asc`; rank `favorite ? 0 : 1`, then ticker. |
| `features/stocks` stock page header | `FavoriteButton` beside the ticker ([FR-006](requirements.md#fr-006)). |
| `features/stock-filters/scope.ts`, `scope-select.tsx` | `favorites` scope: `readScope` accepts it, `stocksInScope` keeps `s.favorite`, `scopeName`, a `SelectItem` after Held with its count ([FR-010](requirements.md#fr-010)). |
| `features/concentration`, `features/chains` | Favorites scope empty state with a link to `/stocks` ([FR-011](requirements.md#fr-011)). |
| `features/stocks` stocks page | "No favorites yet" when the favorite picks are exactly `yes` and no stock has the flag ([FR-013](requirements.md#fr-013)). |
| `components/layout/sidebar/nav-items.ts`, `nav-main.tsx` | `Favorites` item (`StarIcon`, `to: '/stocks?favorite=yes'`); `isActive` reads the search too ([FR-012](requirements.md#fr-012), [ADR-005](#key-decisions)). |
| `src/i18n/locales/{en,th}/*` | `common:nav.favorites`, `stocks:favorite.*`, `filters:favorite.*`, `filters:scope.favorites*`, empty states and toasts ([FR-016](requirements.md#fr-016)). |

## Data Model

```
app.stocks (existing)
  ...
  favorite   boolean  not null  default false     -- new
```

There is no new table, so there is no new RLS surface: `app.stocks` already has RLS on and no
policy ([NFR-003](requirements.md#nfr-003)). Deleting a stock removes the flag with the row
([FR-001](requirements.md#fr-001)). The migration only adds a column with a constant default, so
Postgres does not rewrite the table and no other value changes ([NFR-006](requirements.md#nfr-006)).

`Stock` (API and web) gains `favorite: boolean`.

## API Contracts

### Set a stock's favorite flag

- **Method / Path** — `PUT /stocks/{id}/favorite` (bearer auth, as every non-public route)
- **Request** — `{ "favorite": true }`; strict (`FavoriteInput`). The body states the wanted
  value, so the call is idempotent ([FR-002](requirements.md#fr-002)).

```json
{ "id": "5b2e…", "favorite": true }
```

- **Errors** —
  - `400 validation_failed`: a missing or non-boolean `favorite`, or an unknown key; `errors[].path`
    names the key.
  - `401 unauthenticated`: no token or a bad one.
  - `404 not_found`: no such stock for this user, including another user's id.
  - `503 db_unavailable`: no database.
- **Logging** — The log line has the request id and status only; no ticker or name.

### Stock reads and writes (changed)

`GET /stocks`, `GET /stocks/{id}`, `POST /stocks`, `PATCH /stocks/{id}`: every stock in the
answer carries `"favorite": boolean`. `POST` and `PATCH` do **not** accept `favorite`: it stays an
unknown key there (400), so the one write path is the route above ([ADR-001](#key-decisions)).

### Exports (changed)

- `GET /exports/backup.json`: `formatVersion` n+1. Every `stocks[]` entry has `favorite`.
- `GET /exports/backup.csv` and the web's CSV export and clipboard: the column `favorite` (`yes`/`no`)
  comes after `held`.

## Web behaviour

**Optimistic value and overlay** (`useFavorite(stock)`):

1. **Keyed fetcher.** `useFavorite` uses a fetcher keyed `favorite:<stockId>`, so the table row
   and the stock-page header share one state.
2. **What the star shows.** The shown value is the first of these that exists:
   - `fetcher.formData`'s `favorite` (a request in flight);
   - the overlay's stored answer;
   - `stock.favorite` from the loader.
3. **Storing the answer.** An `{ ok: true, favorite }` answer goes into a page-level overlay
   (`Map<stockId, { value, base }>`, where `base` is the `stocks` array it was set against). The
   entry is dropped when the loader gives a new `stocks` array (a fresher read).
4. **Filter, sort and scope read the overlaid stocks.** `useFavoriteOverlay(stocks)` returns
   `stocks` with the overlay and pending values applied. This keeps them consistent with the stars
   ([FR-008](requirements.md#fr-008)–[FR-010](requirements.md#fr-010)).
5. **No re-read.** `fetcher.submit` passes `defaultShouldRevalidate: false`. The app route's
   `shouldRevalidate` and `revalidateOnSubmitOrPathChange` already return `defaultShouldRevalidate`
   for a submit, so no loader re-runs, `/me` included ([ADR-003](#key-decisions)).
6. **Failure.** `{ ok: false, message }` shows the last known value again, through the overlay or
   the loader. A sonner error toast with **Retry** re-submits the wanted value. A `401` goes the
   api-client's session-ended way and raises no toast ([FR-007](requirements.md#fr-007)).

**Rows leaving the view:**
- **Where focus goes.** With `favorite=yes` picked or the Favorites scope, unstarring a row removes
  it from the table straight away. Focus moves to the next row's star, else the previous row's,
  else the page h1. A polite status says "AAPL removed from favorites".
- **Rows with the star sort.** With the star column sorted, a pressed row moves to its new place
  and keeps focus on its own button, because rows are keyed by stock id.

**Star button:**
- **Base:** `Button variant="ghost" size="icon"`, with a 32 px hit area (at least 24 px,
  [NFR-004](requirements.md#nfr-004)).
- **Icon:** `StarIcon`, filled with `fill-current` when on and outline when off.
- **Name:** `aria-label="Favorite <TICKER>"` with `aria-pressed`. The label stays the same in both
  states, as WAI-ARIA asks of toggle buttons.
- **Clicks:** `onClick` calls `stopPropagation`, so the row link never opens
  ([FR-005](requirements.md#fr-005)).
- **Visual spec:** `ux-design.md`.

## Key Decisions

| Decision | Options Considered | Chosen | Rationale |
|----------|-------------------|--------|-----------|
| ADR-001: Where the flag lives and how it is written | (a) column on `app.stocks`, written by `PUT /stocks/{id}/favorite`; (b) `app.favorites(stock_id, user_id)` join table; (c) `favorite` in `PATCH /stocks/{id}` | (a) | One value per stock, so a column needs no join, no new RLS surface and no cascade work. `PATCH` re-parses the merged stock with `StockInput` and rebuilds `lens_sources` on every write; keeping the flag out of it guarantees [FR-003](requirements.md#fr-003) and keeps one write path. `PUT` with the wanted value is idempotent ([FR-002](requirements.md#fr-002)). |
| ADR-002: `updated_at` on a star | move it; leave it | Leave it | A star is a mark, not an edit of the stock's data; nothing reads `updated_at` as "last starred". |
| ADR-003: Refresh after a star | (a) usual re-read of every loader; (b) no re-read + answer overlay | (b) | A re-read of `GET /stocks` (and `/me`) per press is waste for a one-bit change. It is also exposed to the known cancel hazard (F-6, HF-8): a filter click during the re-read cancels it and the page shows stale data. The answer already carries the stored value. Other pages re-read on path change, so they never show an old flag. |
| ADR-004: Action route | per-page `intent` in each page's action; one action-only route `/stocks/:id/favorite` | Action-only route | Three pages share one button; one route means one action, one test set and one place for failure wording. Its loader redirects to `/stocks/:id`, so the address is never a blank page. |
| ADR-005: Sidebar active state | path-only matching; path + search | Path + search for this one item | `Favorites` and `Stocks` share `/stocks`. `Favorites` is active when `getAll('favorite')` is exactly `['yes']`, `Stocks` otherwise ([FR-012](requirements.md#fr-012)). Other items keep path matching. |
| ADR-006: Backup version | reuse the current version; next version | Next version (`BackupV(n+1)`) | `BackupVn` stock rows are strict, so an extra key breaks the schema; whichever of this slice and Stock Shares v1.0 ships second takes the higher number ([constraint](requirements.md#constraints)). |
| ADR-007: CSV column place | append at the end; right after `held` | After `held` | As [FR-014](requirements.md#fr-014) says; import reads columns by header, not position, so moving `shares…cost_currency` one place right breaks nothing in the app. |
| ADR-008: OQ-1, Delete dialog | mention favorite; say nothing | Say nothing | As proposed in [OQ-1](requirements.md#oq-1): the flag goes with the stock. |

## Testing notes

- **Domain** — Cover the `favorite` filter (counts, AND with `held`), `exportRow`'s `favorite` cell,
  `BackupV(n+1)` (a strict stock row, `favorite` required) and `FavoriteInput`.
- **API** — Cover these cases:
  - `PUT` true then true (no change), and false;
  - another user's id answers 404;
  - other columns, `lens_sources` and `updated_at` stay unchanged;
  - `PATCH { favorite }` answers 400;
  - the import ignores `favorite`, and an update import keeps the flag;
  - the backup carries `favorite`;
  - p95 within 300 ms with 1,000 stocks ([NFR-001](requirements.md#nfr-001)), in the `*.timing.test.ts` pass;
  - the Data API refuses the column (`scripts/`).
- **Web** — Cover these cases:
  - the optimistic star, and the revert and Retry after a failure;
  - no request after a successful press other than the `PUT`;
  - a filter, sort or scope change sends no request ([NFR-002](requirements.md#nfr-002));
  - where focus goes when a row leaves the view;
  - the sidebar's active item;
  - both empty states;
  - Thai text.
- **E2E** — Cover these cases:
  - star in each place and reload;
  - two tabs;
  - the Favorites scope on concentration and chains;
  - export and backup files;
  - axe and contrast in the four variants;
  - 360 px.

## Dependencies

- No new library. `lucide-react` `StarIcon` is already in the bundle's icon set; React Router's
  keyed `useFetcher({ key })` and the call-site `defaultShouldRevalidate` option are part of the
  installed version (checked in the React Router docs, 2026-12-06).
