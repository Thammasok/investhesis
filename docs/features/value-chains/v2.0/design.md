---
version: 2.0
status: approved
date: 2026-11-30
requires: requirements.md
---

# System Design: Value Chains — Managed chains and membership editing

Chains move from a free-text column on `app.stocks` to two tables, **`app.chains`** (name, name
key, description, order) and **`app.chain_stocks`** (one row per stock per chain, with a position)
([ADR-201](#key-decisions)). The migrations create them, convert every investor's existing names
and positions, and drop `stocks.value_chain` and `stocks.value_chain_position`
([FR-203](requirements.md#fr-203), [ADR-204](#key-decisions)).

The API gains a `chains` module for the chain and membership routes (it replaces
`POST /chains/rename`). Every write that changes the set, the names or the order of an
investor's chains takes **one per-investor transaction lock** ([ADR-203](#key-decisions)). A stock
carries its memberships (`chains: [{ chainId, name, order, position }]`), so `/stocks`,
`/lists/:id` and `/concentration` group and filter by chain without a new read
([ADR-206](#key-decisions)). `/chains` adds one read, `GET /chains`, for the descriptions and the
empty chains. Grouping stays in the browser ([v1.0 ADR-002](../v1.0/design.md#key-decisions)).

It follows the patterns of [Value Chains v1.0](../v1.0/design.md) and
[v1.1](../v1.1/design.md) (domain `groupChains`, `revalidateOnSubmitOrPathChange`, the Graph
import fence), [Stock Lists](../../stock-lists/v1.0/design.md) (composite user foreign keys,
membership table, import confirm transaction) and [Thesis Log](../../thesis-log/v1.0/design.md)
(DELETE returns the row, a restore route serves Undo).

## Architecture Overview

```mermaid
flowchart LR
  subgraph Browser
    CP["/chains<br/>loader: stocks, lists, settings, chains<br/>groupChains in the browser<br/>action: chain + membership intents"]
    SF["/stocks/new, /stocks/:id/edit<br/>Value chains section"]
    SP["/stocks/:id<br/>Value chains block"]
    OT["/stocks, /lists/:id, /concentration<br/>Value chain lenses and filters<br/>(from stock.chains)"]
    IM["/import-export<br/>value_chains column"]
  end
  subgraph Shared
    D["packages/domain<br/>chains.ts: ChainInput, ChainPatch,<br/>ChainAddStocks, StockChainRef,<br/>parseChainCell, groupChains,<br/>lenses by chain id, BackupV3"]
  end
  subgraph API["apps/api (Fastify)"]
    CH["modules/chains<br/>/chains, /chains/{id},<br/>/chains/{id}/stocks/…"]
    ST["modules/stocks<br/>stock.chains in/out"]
    IP["modules/imports<br/>resolve or create chains"]
    EX["modules/exports<br/>BackupV3, value_chains"]
    L["chain-lock + chains.repository<br/>(shared by the four)"]
  end
  DB[("Postgres, schema app<br/>chains · chain_stocks<br/>(stocks.value_chain dropped)")]

  CP -- "GET /chains, chain + membership writes" --> CH
  SF -- "POST/PATCH /stocks {chains}" --> ST
  IM -- "/imports, /imports/preview" --> IP
  CH & ST & IP & EX --> L --> DB
  CP & SF & SP & OT & IM -. imports .-> D
  CH & ST & IP & EX -. imports .-> D
```

Adding stocks to a lane, then undoing it:

```mermaid
sequenceDiagram
  actor U as Investor
  participant W as Web /chains
  participant API as API
  participant DB as Postgres
  U->>W: Add on the Upstream lane of "AI & Semis"
  W-->>U: dialog: every stock not in the chain, position = Upstream
  U->>W: pick TSM, ASML · Add
  W->>API: POST /chains/{id}/stocks {stockIds, position: "Upstream"}
  API->>DB: begin · chain lock · check chain and stocks are the caller's
  API->>DB: insert chain_stocks … on conflict do nothing
  API-->>W: 200 {added: [TSM, ASML], alreadyIn: []}
  W->>API: loader re-reads (stocks, lists, settings, chains)
  W-->>U: toast "2 stocks added" + Undo · focus on the lane heading
  U->>W: Undo (within 5 s)
  W->>API: POST /chains/{id}/stocks/remove {stockIds: [TSM, ASML]}
  API-->>W: 200 {removed: 2}
```

Editing a chain into another chain's name (merge):

```mermaid
sequenceDiagram
  actor U as Investor
  participant W as Web /chains
  participant API as API
  U->>W: Edit "AI semis", name "AI & Semis"
  W->>W: decideEdit: the name key is another chain's → merge step
  W-->>U: "Merge into AI & Semis (12 stocks)? 3 stocks are in both; they keep AI & Semis's position"
  U->>W: Merge
  W->>API: PATCH /chains/{id} {name, description, merge: true}
  API->>API: chain lock · 404 if gone · 409 if a merge appeared and merge is false
  API-->>W: 200 {chain: target, merged: {fromId, moved: 9, overlap: 3}}
  W-->>U: toast "Merged into AI & Semis · 21 stocks", focus on its heading
```

## Components

| Component | Responsibility |
|-----------|----------------|
| `supabase/migrations/<ts>_managed_chains.sql` (new) | Creates `app.chains` and `app.chain_stocks`, converts the data, drops the two stock columns and their `lens_sources` keys ([Data Model](#data-model)). |
| `packages/domain` `chains.ts` (changed) | Schemas, limits, the `value_chains` cell format, `groupChains` over the chains list, `decideEdit` ([Shared rules](#shared-rules-investhesisdomain)). `ChainRename` is removed. |
| `packages/domain` `concentration.ts`, `filters.ts`, `fields.ts`, `stock-schema.ts`, `template.ts`, `export.ts` (changed) | `GroupableStock.chains` replaces `valueChain`/`valueChainPosition`; both chain lenses become multi-value keyed by chain id; `StockInput`/`StockPatch` take `chains`; `value_chains` template column; `exportRow` writes the chain columns; `BackupV3`. |
| `apps/api/src/db/schema/chains.ts` (new) | Drizzle typings of the two tables, checked by `schema.drift.test.ts`; `stock-lists.ts` loses the two columns. |
| `apps/api/src/modules/chains/` (rewritten) | `chains.routes.ts` → `chains.service.ts` → `chains.repository.ts`: the routes of [API Contracts](#api-contracts). `chain-lock.ts`: `lockChains(tx, userId)`. `resolveChains(tx, userId, refs)`: ids or names to chains, creating the missing ones at the end of the order (used by stocks and imports). |
| `apps/api/src/modules/stocks/` (changed) | Reads memberships with each stock (one `left join` aggregated per stock, ordered by chain order); writes `chains` in the stock transaction through `resolveChains` and `replaceMemberships`. `valueChain`/`valueChainPosition` leave `LENS_FIELDS`. |
| `apps/api/src/modules/imports/` (changed) | `canonicaliseRow` output carries `chains`; preview reports `newChains`; confirm resolves and creates chains under the lock and writes memberships (update mode replaces the set when the row has chain cells). |
| `apps/api/src/modules/exports/` (changed) | `BackupV3` (chains, stock memberships) and the CSV columns. |
| `apps/web/src/features/chains/` (changed) | Loader adds `GET /chains`; the action routes the intents of [Web](#web); new `ChainDialog` (create and edit, merge step; replaces `ChainRenameDialog`), `ChainMenu`, `DeleteChainDialog`, `AddStocksDialog`, `StockEntryMenu`; `chains-model.ts` reads `chain=` as an id with the old-key fallback. |
| `apps/web/src/features/chains/graph/` (changed) | `buildChainGraph` keyed by chain id; `ChainHeader` gains the chain menu and Add stocks; nodes unchanged ([ADR-214](#key-decisions)). |
| `apps/web/src/features/stocks/` (changed) | `ValueChainsField` in `StockForm` (replaces the name and position fields of `ClassificationCard`); `StockChainsCard` on the stock page; form loaders add `GET /chains`. |
| `apps/web/src/features/stock-filters/` (changed) | Chain filter values are ids with names as labels; position values are `<chainId>:<position>`; old name and key values are read with a note ([ADR-207](#key-decisions)). |
| `apps/web/src/features/imports/` (changed) | The preview names the chains that will be created. |
| `apps/web/src/i18n/locales/{en,th}/` (changed) | New keys in `chains`, `stocks`, `imports`, `filters`, `lenses`, `problems`. |

## Data Model

```sql
create table app.chains (
  id          uuid primary key,
  user_id     uuid not null,
  name        text not null check (char_length(name) between 1 and 60 and name = btrim(name)),
  name_key    text not null,                               -- domain chainKey(name), written by the API
  description text check (char_length(description) between 1 and 500),
  sort_order  integer not null check (sort_order >= 0),    -- 0..n-1, dense per user
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint chains_id_user unique (id, user_id),
  constraint chains_user_key unique (user_id, name_key),
  constraint chains_user_order unique (user_id, sort_order) deferrable initially deferred
);

create table app.chain_stocks (
  chain_id   uuid not null,
  stock_id   uuid not null,
  user_id    uuid not null,
  position   text check (position in ('Upstream','Midstream','Downstream','Integrated')),  -- null = no position
  added_at   timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (chain_id, stock_id),
  foreign key (chain_id, user_id) references app.chains (id, user_id) on delete cascade,
  foreign key (stock_id, user_id) references app.stocks (id, user_id) on delete cascade
);
create index chain_stocks_stock on app.chain_stocks (stock_id);

alter table app.chains       enable row level security;   -- no policy, as every app table
alter table app.chain_stocks enable row level security;
```

- **Ownership.** The composite foreign keys make it impossible to join one investor's stock to
  another investor's chain ([NFR-205](requirements.md#nfr-205)), as `list_stocks` does.
- **Name rules.** `name` is stored trimmed; `name_key` is `chainKey(name)` from the domain, so the
  unique constraint enforces [FR-201](requirements.md#fr-201) against concurrent writes
  ([ADR-202](#key-decisions)). The description is stored trimmed with CRLF folded to LF; empty is
  `null`.
- **Order.** `sort_order` is dense from 0. Create appends `max + 1`; Move swaps two rows; delete
  and merge close the gap; restore inserts at the old index and shifts the rest. The unique
  constraint is deferred so a swap or shift passes inside its transaction
  ([ADR-203](#key-decisions)).
- **Limits** ([OQ-207](requirements.md#oq-207)) are checked by the service under the lock: 200
  chains per user (`409 chain_limit`), 20 memberships per stock (`400 validation_failed` on
  `chains` for a stock write, `409 stock_chain_limit` for an add on `/chains`).
- **Timestamps.** Membership writes move `chain_stocks.updated_at` only; `stocks.updated_at` moves
  only on a stock write that changed its memberships. An edit moves `chains.updated_at`; a move
  does not.
- **Removed.** `stocks.value_chain`, `stocks.value_chain_position`, and the `valueChain` and
  `valueChainPosition` keys of `stocks.lens_sources` (memberships are always the investor's own,
  so no source is tracked).
- **v2.1 readiness.** Custom stages will add `app.chain_stages` (per chain, ordered) and a
  nullable `chain_stocks.stage_id`; `position` stays as the built-in area (`Integrated`, no
  position) or is mapped to a default stage. Memberships stay in `chain_stocks`
  ([ADR-213](#key-decisions)).

### Conversion

```sql
with named as (
  select id as stock_id, user_id, btrim(value_chain) as name,
         lower(btrim(value_chain)) as key, value_chain_position as pos, created_at
  from app.stocks where value_chain is not null and btrim(value_chain) <> ''
),
chain_rows as (
  select distinct on (user_id, key)
         user_id, key, name, created_at,
         count(*) over (partition by user_id, key) as n
  from named
  order by user_id, key, created_at, stock_id                      -- title: earliest-created stock
),
ordered as (
  select gen_random_uuid() as id, user_id, key, name, created_at,
         row_number() over (partition by user_id order by n desc, name collate "C") - 1 as sort_order
  from chain_rows                                                 -- v1.0 order: size, then title
)
-- insert into app.chains from ordered; insert into app.chain_stocks from named join ordered on
-- (user_id, key), position = case when pos in ('Upstream','Midstream','Downstream','Integrated')
-- then pos end.
```

**Two migration files** (set by the dev plan so every task leaves `main` green,
[ADR-204](#key-decisions)): `<ts>_managed_chains.sql` creates the tables and runs the conversion
above; `<ts>_drop_stock_value_chain.sql` lands once no reader of the old columns is left. It first
re-runs the conversion idempotently for any stock whose chain name has no membership yet (a chain
matched by `(user_id, name_key)` is reused, a missing one is appended to the order; `on conflict do
nothing`), then drops the two columns and strips the `lens_sources` keys. Each file is one
transaction; a production install applies both in one `supabase db push`, so nothing can be
written between them, and the re-run makes the pair safe even if something was.

The SQL key is `lower(btrim(…))`, the domain key is `toLocaleLowerCase('en')` of the trimmed
name. They agree for ASCII, Latin-1 and Thai (which has no case); the migration test checks this
on the seeded dataset and on a sentinel set of names ([NFR-204](requirements.md#nfr-204),
[ADR-202](#key-decisions)).

## Shared rules (`@investhesis/domain`)

- `CHAIN_POSITIONS = ['Upstream', 'Midstream', 'Downstream', 'Integrated'] as const`; a
  membership's `position` is one of them or `null`. `CHAIN_AREAS` (v1.0) is unchanged:
  `NoPosition` holds `null`.
- `CHAIN_LIMITS = { chainsPerUser: 200, chainsPerStock: 20, descriptionMax: 500, addMax: 200 }`.
- `chainKey` is unchanged (v1.0). `ChainName` = the v1.0 value-chain name rule (trimmed, 1..60
  code points, no NUL). `ChainDescription` = CRLF→LF, trimmed, 0..500 code points, empty → `null`,
  no NUL.
- Schemas (strict, unknown keys fail with the key as path):

  ```ts
  ChainInput     = { name: ChainName; description?: ChainDescription }
  ChainPatch     = { name?: ChainName; description?: ChainDescription | null; merge?: boolean }  // at least one of name, description
  ChainMove      = { direction: 'up' | 'down' }
  ChainAddStocks = { stockIds: uuid[] /* 1..200, unique */; position: Position | null }
  ChainRemoveStocks = { stockIds: uuid[] /* 1..200, unique */ }
  MembershipPatch   = { position: Position | null }
  ChainRestore   = { chain: { id, name, description, order, createdAt }, members: { stockId, position, addedAt }[] }
  StockChainRef  = { chainId: uuid; position: Position | null } | { name: ChainName; position: Position | null }
  ```

  `StockInput.chains?: StockChainRef[]` (0..20, no two refs to the same chain by id or by
  `chainKey`); `StockPatch.chains?: StockChainRef[]` (absent keeps, an array replaces the whole set,
  `[]` clears) ([ADR-205](#key-decisions)). `valueChain`, `valueChainPosition` and the
  `chainNeedsName` rule are removed from `StockInput`/`StockPatch` and `CLEARABLE_SINGLE`.
- `StockChain = { chainId, name, order, position }` is what a stock carries in API responses,
  sorted by `order` ([ADR-206](#key-decisions)).
- Cell format ([FR-214](requirements.md#fr-214), [FR-216](requirements.md#fr-216)):
  `parseChainCell(text)` splits on `;`, then on the **last** `>` (so a name may contain `>`
  when it is not followed by a position word), trims both parts, matches the position ignoring
  case against `CHAIN_POSITIONS` plus `None` (→ `null`), and returns `{ refs, errors }`;
  `formatChainCell(chains)` writes `Name > Position` (`Name` alone for no position) joined by `; `.
  A name containing `;` cannot be written to a cell: export writes it as is (it then reads back as
  two names), the same accepted limit as other multi-value cells.
- `canonicaliseRow` merges the old pair and the `value_chains` cell into `chains` (union by
  `chainKey`; `value_chains` wins on a conflict, with the warning `chainPositionConflict`,
  [OQ-209](requirements.md#oq-209)).
- `groupChains({ chains, stocks, usdThbRate, narrowed })`: `chains` is the investor's list in
  order (`{ id, name, description, order }`), `stocks` the stocks in view with their
  `chains`. The result's chains follow the list order; a chain with no stock in view is
  returned with empty areas when `narrowed` is false, and counted in `hiddenEmpty` when it is true
  ([FR-204](requirements.md#fr-204), [OQ-201](requirements.md#oq-201)). `Chain` gains `id`,
  `description`, `order`; `key` stays (`chainKey(name)`) for the old-address fallback; `spellings`
  is removed. Lanes, counts, values, shares and the in-area order are unchanged.
- `decideEdit({ chain, name, description, chains })` → `invalid | unchanged | edit | merge {
  target, targetCount, overlap }` (replaces v1.0 `decideRename`, moved to the domain so the
  service and the dialog agree).
- Lenses ([FR-217](requirements.md#fr-217), [ADR-207](#key-decisions)):
  `valueChain` is `multi`, `get = s => s.chains.map(c => c.chainId)`;
  `valueChainPosition` is `multi`, `get = s => s.chains.map(c => `${c.chainId}:${c.position ?? ''}`)`.
  Both are `Not set` for a stock in no chain. `ConcentrationLens` gains an optional
  `label(value, stocks)` and `order(values, stocks)`, which these two use to show the chain's name
  (`AI & Semis › Upstream`, `AI & Semis › No position`) and the chain order, read from the stocks'
  own `StockChain` entries; the other lenses are unchanged. `foldCase` is dropped from
  `valueChain` (ids need no fold).
- `BackupV3` = `BackupV2` with `formatVersion: 3`, a top-level `chains: { id, name, description,
  order, createdAt, updatedAt }[]`, and each stock's `chains: { chainId, position, addedAt }[]`
  in place of `valueChain`/`valueChainPosition`. `Backup` is `BackupV3`.
- Messages (`messages.ts`): `chainExists(name)`, `chainLimit`, `stockChainLimit`,
  `chainDescriptionLength`, `chainDuplicateRef`, `chainUnknownPosition(text)`,
  `chainPositionConflict(name)`.

## API Contracts

All routes follow the existing conventions: identity required (`401 unauthenticated`), JSON,
problem responses `{ type, title, status, code, detail?, errors?: [{ path, message }], requestId }`,
`503 db_unavailable` without a database. Every query is scoped by `identity.userId`; another
investor's chain or stock id answers `404 not_found` ([NFR-205](requirements.md#nfr-205)). A NUL
in any text is `400 validation_failed`.

```json
// Chain
{ "id": "uuid", "name": "AI & Semis", "description": "Compute, memory and equipment",
  "order": 0, "stockCount": 12, "createdAt": "…", "updatedAt": "…" }
```

### GET /chains

- **Response 200** — `{ "chains": Chain[] }` in order. `stockCount` counts all memberships, not
  the page's view.

### POST /chains

- **Request** — `ChainInput`.
- **Response 201** — `Chain` (order = last).
- **Errors** — `400 validation_failed`; `409 chain_exists` with `existingId`, `existingName`
  ([FR-205](requirements.md#fr-205), never merges); `409 chain_limit`.

### PATCH /chains/{id}

- **Request** — `ChainPatch`, e.g. `{ "name": "AI & Semis", "description": null, "merge": true }`.
- **Response 200** — `{ "chain": Chain, "merged": null | { "fromId": "uuid", "moved": 9, "overlap": 3 } }`.
  `chain` is the target after a merge.
- **Errors** — `404 not_found`; `409 chain_exists` with `existingId`, `existingName`,
  `existingCount`, `overlap` when the name key is another chain's and `merge` is not `true`
  ([v1.0 ADR-004](../v1.0/design.md#key-decisions) kept).
- **Service** — lock; load the chain (404); if `chainKey(name)` is unchanged, update name
  (case-only) and description. Otherwise, if a chain has that key: without `merge`, 409; with it,
  `insert into chain_stocks (target, stock, …) select … from chain_stocks where chain_id = $from
  on conflict do nothing` (the target's position wins, [OQ-202](requirements.md#oq-202)), set the
  target's name as typed and its description to the target's ?? the edited chain's (or the
  patch's description when sent, [OQ-203](requirements.md#oq-203)), delete the edited chain,
  close the order gap.

### POST /chains/{id}/move

- **Request** — `ChainMove`. **Response 200** — `{ "order": 3 }`; at an end, `200` with the
  unchanged order (the web disables the item, so this is only a race).
- **Errors** — `404 not_found`.

### DELETE /chains/{id}

- **Response 200** — `ChainRestore` (the chain and its memberships), which the Undo sends back
  ([ADR-208](#key-decisions)).
- **Errors** — `404 not_found`.

### POST /chains/restore

- **Request** — `ChainRestore`.
- **Response 201** — `{ "chain": Chain, "members": 11, "skipped": 1 }`. Members whose stock no
  longer exists, or that would put a stock over 20 chains, are skipped and counted.
- **Errors** — `409 chain_exists` (the name key is taken, [FR-208](requirements.md#fr-208)),
  `409 chain_restored` (the id exists), `409 chain_limit`.

### POST /chains/{id}/stocks

- **Request** — `ChainAddStocks`.
- **Response 200** — `{ "added": ["uuid"], "alreadyIn": ["uuid"] }` (a stock already in the chain
  keeps its position).
- **Errors** — `404 not_found` (chain, or any stock that is not the caller's: nothing is added);
  `409 stock_chain_limit` with `stockIds`.

### POST /chains/{id}/stocks/remove

- **Request** — `ChainRemoveStocks` (the Undo of an add). **Response 200** — `{ "removed": 2 }`.
- **Errors** — `404 not_found` (chain).

### PATCH /chains/{id}/stocks/{stockId}

- **Request** — `MembershipPatch`. **Response 200** — `StockChain`.
- **Errors** — `404 not_found` (chain, stock, or the stock is not in the chain).

### DELETE /chains/{id}/stocks/{stockId}

- **Response 200** — `{ "chainId", "stockId", "position", "addedAt" }`; the Undo sends it back
  with `POST /chains/{id}/stocks` (`position` kept).
- **Errors** — `404 not_found`.

### Changed routes

- `GET /stocks`, `GET /stocks/{id}`, `POST /stocks`, `PATCH /stocks/{id}`: the `Stock` body loses
  `valueChain` and `valueChainPosition` and gains `chains: StockChain[]`. Requests take
  `chains: StockChainRef[]` ([ADR-205](#key-decisions)); a `name` ref matching no chain creates it
  (end of order, `409 chain_limit` at 200); an unknown `chainId` is `400 validation_failed` at
  `chains.<i>.chainId`; a sent `valueChain` or `valueChainPosition` is an unknown key (400).
- `POST /imports/preview`: response gains `newChains: string[]` (names, first-seen spelling, in
  file order) and row warnings `chainPositionConflict`.
- `POST /imports`: chains are resolved or created inside the confirm transaction after the list
  and before the stocks; response gains `chainsCreated`.
- `GET /imports/template.csv|.xlsx`: `value_chains` after `value_chain_position`; the example rows
  fill it.
- `GET /exports/backup.json`: `BackupV3`. `GET /exports/backup.csv`: the `value_chains` column.
- `POST /chains/rename`: **removed** (the web is its only client; `PATCH /chains/{id}` replaces it).

### Logging

No body is logged. `REDACT_PATHS` gains `description`, and `*.chains[*].name`; the chain module
logs only ids and counts. Sentinel tests as in v1.0 `chains.privacy.test.ts`
([NFR-206](requirements.md#nfr-206)).

## Web

- **`/chains` loader** — `readPortfolio(api)` plus `GET /chains` in parallel. `shouldRevalidate`
  unchanged (`revalidateOnSubmitOrPathChange`), so a query change still sends no request
  ([NFR-202](requirements.md#nfr-202)).
- **`/chains` action** — JSON `{ intent, … }`, one handler per intent in `chains-data.ts`:

  | Intent | Call | Result data |
  |---|---|---|
  | `create-chain` | `POST /chains` | `{ ok, chainId }` or field errors, `exists` |
  | `edit-chain` | `PATCH /chains/{id}` | `{ ok, chainId, merged }`, `needsMerge`, `gone`, errors |
  | `move-chain` | `POST /chains/{id}/move` | `{ ok }` |
  | `delete-chain` / `restore-chain` | `DELETE /chains/{id}` / `POST /chains/restore` | `{ ok, snapshot }` / `{ ok, skipped }`, `nameTaken` |
  | `add-stocks` / `undo-add` | `POST /chains/{id}/stocks` / `…/remove` | `{ ok, added }` |
  | `move-stock` | `PATCH /chains/{id}/stocks/{stockId}` | `{ ok }` |
  | `remove-stock` / `undo-remove` | `DELETE …/{stockId}` / `POST /chains/{id}/stocks` | `{ ok, membership }` |

  Toasts are worded with `i18n.t` in the action (create, edit, merge, delete with Undo, add with
  Undo, remove with Undo, move); Undo submits the matching intent through a fetcher.
- **Components** (`features/chains/components/`):
  - `ChainDialog` (`mode: 'create' | 'edit'`): name (60 code points, cut on input as v1.0),
    description (`Textarea`, 500 code points with a counter), the merge step from `decideEdit`
    and from a `409 needsMerge` (a chain that appeared after load). Mounts its form with the
    dialog; `returnFocusTo`.
  - `ChainMenu` (`DropdownMenu`): Edit, Move up, Move down (disabled at the ends), Delete. Used by
    the Lanes card and the Graph header.
  - `DeleteChainDialog`: `SOLID_DESTRUCTIVE_LIGHT` confirm, names the chain and its `stockCount`.
  - `AddStocksDialog`: cmdk list (`shouldFilter={false}`, ticker and name search, as
    `AddStockPicker`) with a checkbox per stock, Held marked, `aria-multiselectable`; a position
    `Select` preset from the area; Add disabled with no pick or over 200; the list scrolls inside
    the dialog ([NFR-208](requirements.md#nfr-208)). Candidates come from the loader's stocks
    (all stocks, not the view, [OQ-204](requirements.md#oq-204)).
  - `StockEntryMenu`: a small `DropdownMenu` button beside each lane entry (the entry itself stays
    a link): Move to <area> for each other area of the chain, Remove from chain.
- **Focus** ([NFR-207](requirements.md#nfr-207)): as in v1.0, after a re-read the page finds the
  target by data attributes (`data-chain-heading=<id>`, `data-chain-menu=<id>`,
  `data-area-heading=<id>:<area>`, `data-stock-entry=<chainId>:<stockId>`) and places focus with
  the existing `FocusRequest` pattern; Radix's own return is overridden because every action
  remounts the card.
- **Graph** ([FR-211](requirements.md#fr-211)): `chain=<id>`; `readChainsView` falls back to a
  chain whose `chainKey` equals the value ([OQ-208](requirements.md#oq-208)); `ChainHeader` shows
  `ChainMenu` and Add stocks; after a delete the next chain is selected; after a merge, the
  target. The v1.1 `pendingChain` rule (write the address only when no fetcher is busy) is kept
  with ids.
- **Stock form** ([FR-212](requirements.md#fr-212)): `ValueChainsField` keeps rows in state
  (`{ ref: { chainId } | { name }, position }`), a `Popover` + `Command` picker per row listing
  the loader's chains minus the ones already used, plus "Create “<text>”" when no name key
  matches; position `Select` with "No position". `stock-form-model.ts` `createBody` sends
  `chains`; `patchBody` sends `chains` only when the set (ids, new names, positions) differs.
  Server errors at `chains.<i>.*` map to the row. Form loaders add `GET /chains`.
- **Stock page** ([FR-213](requirements.md#fr-213)): `StockChainsCard` from `stock.chains`, links
  `/chains?view=graph&chain=<id>`.
- **Filters and concentration** ([FR-217](requirements.md#fr-217)): values are ids
  (`valueChain=<id>`, `valueChainPosition=<id>:Upstream`); `useLensLabels` resolves the label
  through the lens `label`; `filterOptions` orders them with the lens `order`. Old values (a name,
  a key, or a bare position) are read once: a name or key that matches a chain becomes its id
  for the view (the address is not rewritten), anything else is a note ([ADR-207](#key-decisions)).
- **Import** ([FR-214](requirements.md#fr-214)): the preview's status notes list `newChains`
  ("3 new chains will be created: …").
- **i18n** ([FR-219](requirements.md#fr-219)): all new text through `t()`; positions use the
  existing `lenses` labels; chain names and descriptions render as text.

## Key Decisions

| Decision | Options Considered | Chosen | Rationale |
|----------|-------------------|--------|-----------|
| ADR-201: Where chains live | (a) `app.chains` + `app.chain_stocks`; (b) keep the column and add a `chains` table keyed by name; (c) `text[]` of names on the stock | (a) | Owner decision (managed chains, many per stock, [requirements](requirements.md)). A membership table gives each stock-chain pair its own position, enforces ownership with composite keys like `list_stocks`, and a rename touches one row. |
| ADR-202: How name uniqueness is enforced | (a) stored `name_key` from the domain `chainKey` + unique index; (b) unique index on `lower(name)`; (c) check in the service only | (a) | One fold rule for web, import and API ([v1.0 ADR-005](../v1.0/design.md#key-decisions)); the index makes concurrent creates safe ([NFR-203](requirements.md#nfr-203)). The migration can only use SQL `lower()`; that agrees with the domain for ASCII, Latin-1 and Thai, and a test checks it. |
| ADR-203: Concurrency of order and limits | (a) one `pg_advisory_xact_lock(hashtextextended('chains:' \|\| user_id, 0))` per chain-structure write, dense `sort_order` with a deferred unique constraint; (b) row locks on the user's chains; (c) fractional order keys | (a) | Row locks cannot guard "no chain yet" (the first two creates race); one lock per investor makes count, `max(sort_order)`, swaps and gap-closing exact. One investor's writes are rare, so serialising them costs nothing. Dense integers keep Move up/down a swap. |
| ADR-204: The old columns | (a) drop `value_chain`/`value_chain_position` in the conversion migration; (b) keep them in sync for one release | (a) | Two sources would drift and every reader would have to pick one. The web is the API's only client and both ship together; the JSON backup taken before installing keeps the old values. During development the API keeps a compatibility shape (legacy fields derived from the first membership, `/chains/rename` as an adapter) until the web has switched; the drop is a second migration file in the release ([Conversion](#conversion)). |
| ADR-205: How a stock write names its chains | (a) `{ chainId }` or `{ name }` per ref, a name creating the chain; (b) ids only, the form creates chains first; (c) names only | (a) | (b) needs two requests and leaves an empty chain when the stock save fails; (c) creates a stray chain when a chain was renamed while the form was open. Ids for picked chains, names for "Create “X”", all in the stock transaction ([NFR-203](requirements.md#nfr-203)). |
| ADR-206: What a stock carries | (a) `chains: { chainId, name, order, position }[]`; (b) chain ids only, pages read `GET /chains` | (a) | `/stocks`, `/lists/:id` and `/concentration` already load every stock; with the name and order inline they label and order the chain lenses and filters without a new read or a changed loader ([NFR-202](requirements.md#nfr-202)). |
| ADR-207: Lens and filter values | (a) chain ids (`<id>`, `<id>:<position>`) with labels from the stocks; (b) chain names folded as in v1.0 | (a) | Required by [FR-218](requirements.md#fr-218): addresses survive renames, and two chains can no longer share a key anyway. Bare-position addresses (`valueChainPosition=Upstream`) cannot map to one chain and become a note ([OQ-208](requirements.md#oq-208)). |
| ADR-208: Undo of a chain delete | (a) DELETE returns the chain and memberships, `POST /chains/restore` puts them back; (b) soft delete with a `deleted_at` | (a) | Same pattern as thesis restore; no filter on `deleted_at` in every query, and nothing lingers after the toast. |
| ADR-209: Shape of ordering | (a) `POST /chains/{id}/move {direction}`; (b) `PUT /chains/order {ids}` | (a) | The UI only moves one step; (a) cannot lose a chain created in another tab between load and save, which (b) would have to detect. |
| ADR-210: Rename and merge call | (a) `PATCH /chains/{id}` with `merge` and the 409 guard; (b) keep `POST /chains/rename` | (a) | A chain now has an id; the v1.0 merge guard ([v1.0 ADR-004](../v1.0/design.md#key-decisions)) carries over with the overlap count the dialog needs ([OQ-202](requirements.md#oq-202)). |
| ADR-211: Where grouping runs | browser, `groupChains` over the chains list and the stocks | browser | [v1.0 ADR-002](../v1.0/design.md#key-decisions) holds; the list adds the order, the descriptions and the empty chains. |
| ADR-212: Backup format | (a) `BackupV3` with `chains` and per-stock memberships; (b) keep V2 and flatten to the first chain | (a) | Full export is a brief requirement; (b) would lose memberships, descriptions and order. |
| ADR-213: Room for custom stages (v2.1) | (a) keep `position` on `chain_stocks`, v2.1 adds `chain_stages` and `stage_id`; (b) model stages now | (a) | Owner sliced stages out; (a) needs only an added column and a backfill in v2.1, no membership move ([Constraints](requirements.md#constraints)). The `Chain › Position` lens value (`<id>:<position>`) maps to `<id>:<stageId>` then. |
| ADR-214: Editing on the Graph canvas | (a) chain-level actions in the header only; (b) a menu per node | (a) | [OQ-205](requirements.md#oq-205); keeps v1.1's single focus stop per node and its import fence. |

## Dependencies

- No new package. The web uses the installed shadcn `dropdown-menu`, `dialog`, `alert-dialog`,
  `command`, `popover`, `select`, `checkbox` and `textarea`; the API uses Drizzle, Zod and the
  existing import readers.
- Postgres `gen_random_uuid()` (core since 13) for the migration's chain ids.
