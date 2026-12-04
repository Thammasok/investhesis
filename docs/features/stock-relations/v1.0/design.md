---
version: 1.0
status: approved
date: 2026-12-04
requires: requirements.md
---

# System Design: Stock Relations — suppliers, customers and competitors

Three new tables in the `app` schema: **`app.outside_companies`**, **`app.stock_relations`** (one
row per link, each end a stock *or* an outside company) and **`app.watch_points`**
([ADR-301](#key-decisions)). A new API module `relations` serves the stock page, `/chains` and the
JSON paste; every write takes **one per-investor transaction lock**, as chains do
([ADR-305](#key-decisions)). Grouping (suppliers, customers by segment, competitors, tier-2) and
the paste format live in `@investhesis/domain` (`relations.ts`), so the web preview and the API
save agree.

It follows [Thesis Log](../../thesis-log/v1.0/design.md) (a section loaded unawaited on the stock
page, DELETE returns what it removed and a restore route serves Undo),
[Stock Lists](../../stock-lists/v1.0/design.md) (composite user foreign keys, preview then confirm
that re-reads the input) and [Value Chains v2.0](../../value-chains/v2.0/design.md)
(per-investor advisory lock, `BackupV3`, the Graph import fence of
[v1.1](../../value-chains/v1.1/design.md)).

## Architecture Overview

```mermaid
flowchart LR
  subgraph Browser
    SP["/stocks/:id<br/>loader: relations (unawaited)<br/>RelationsPanel, dialogs, Paste JSON<br/>action: relation + watch-point intents"]
    CP["/chains<br/>loader + GET /relations<br/>Lanes count line, Graph arrows (rel=1)"]
  end
  subgraph Shared
    D["packages/domain relations.ts<br/>schemas, limits, keys<br/>groupStockRelations, tier2<br/>parsePaste, tickerParts, matchEntry<br/>chainRelations, BackupV4"]
  end
  subgraph API["apps/api (Fastify)"]
    R["modules/relations<br/>relations · outside-companies<br/>watch-points · paste"]
    ST["modules/stocks<br/>DELETE sweeps orphan companies"]
    EX["modules/exports<br/>BackupV4"]
    L["relation-lock + sweep<br/>(shared)"]
  end
  DB[("Postgres, schema app<br/>outside_companies · stock_relations<br/>watch_points")]

  SP -- "GET/POST/PATCH/DELETE" --> R
  CP -- "GET /relations" --> R
  R & ST & EX --> L --> DB
  SP & CP -. imports .-> D
  R & EX -. imports .-> D
```

## Components

| Component | Responsibility |
|-----------|----------------|
| `supabase/migrations/<ts>_stock_relations.sql` (new) | The three tables, checks, indexes, RLS on with no policy ([Data Model](#data-model)). |
| `packages/domain` `relations.ts` (new) | Keys (`RELATION_KINDS`, `CRITICALITIES`, `SEGMENTS`), limits, Zod schemas (`PartyRef`, `RelationInput`, `RelationPatch`, `OutsideCompanyPatch`, `WatchPointText`, `PasteChoices`), `companyKey`, `canonicalCompetes`, `groupStockRelations`, `chainRelations`, `parsePaste`, `tickerParts`, `matchEntry`, `guessTier2` ([Shared rules](#shared-rules-investhesisdomain)). |
| `packages/domain` `export.ts` (changed) | `BackupV4` = `BackupV3` + `outsideCompanies`, `relations`, `watchPoints`; `Backup` points to it. |
| `apps/api/src/db/schema/relations.ts` (new) | Drizzle typings of the three tables, checked by `schema.drift.test.ts`. |
| `apps/api/src/modules/relations/` (new) | `relations.routes.ts` → `relations.service.ts` → `relations.repository.ts`; `relation-lock.ts` (`lockRelations(tx, userId)`); `sweep.ts` (`sweepOrphanCompanies(tx, userId)` returning what it deleted); `paste.service.ts` (preview and confirm). |
| `apps/api/src/modules/stocks/` (changed) | `DELETE /stocks/{id}` takes the relation lock and runs the sweep in its transaction ([FR-309](requirements.md#fr-309)). |
| `apps/api/src/modules/exports/` (changed) | `buildBackup` reads the three tables in its snapshot transaction. |
| `apps/api/src/lib/logger.ts` (changed) | `SECRET_KEYS` gains `role`, `tickerText`, `text`; `REDACT_PATHS` covers company names ([Logging](#logging)). |
| `apps/web/src/features/relations/` (new) | `RelationsPanel` (Suspense + Await), `RelationGroup`, `RelationEntry` + `RelationMenu`, `RelationDialog`, `PartyCombobox`, `CompanyDialog`, `LinkCompanyDialog`, `WatchPoints`, `PasteDialog` (paste, preview, save), `relation-actions.ts` (`changeRelation`), `relations-model.ts`. |
| `apps/web/src/features/stocks/` (changed) | Stock detail loader adds `relations` (unawaited); action routes the new intents to `changeRelation`; `DeleteStockDialog` names the relation count. |
| `apps/web/src/features/chains/` (changed) | Loader adds `GET /relations`; `readChainsView` reads `rel`; `RelationsSwitch`, `ChainRelationsList` (text alternative, outside the lazy chunk), Lanes count line. |
| `apps/web/src/features/chains/graph/` (changed) | `buildChainGraph` takes the chain's relations and returns edges; `relation-edge.tsx` (new, inside the fence) draws them; `stock-node.tsx` gains hidden handles. |
| `apps/web/src/i18n/locales/{en,th}/relations.ts` (new) + `chains`, `stocks`, `problems` (changed) | Every new text ([FR-316](requirements.md#fr-316)). |

## Data Model

```sql
create table app.outside_companies (
  id          uuid primary key,
  user_id     uuid not null,
  name        text not null check (char_length(name) between 1 and 120 and name = btrim(name)),
  name_key    text not null,                       -- domain companyKey(name), written by the API
  ticker_text text check (char_length(ticker_text) between 1 and 40 and ticker_text = btrim(ticker_text)),
  note        text check (char_length(note) between 1 and 1000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint outside_companies_id_user unique (id, user_id),
  constraint outside_companies_user_key unique (user_id, name_key)
);

create table app.stock_relations (
  id              uuid primary key,
  user_id         uuid not null,
  kind            text not null check (kind in ('supplies','competes')),
  from_stock_id   uuid,
  from_company_id uuid,
  to_stock_id     uuid,
  to_company_id   uuid,
  from_party      uuid generated always as (coalesce(from_stock_id, from_company_id)) stored,
  to_party        uuid generated always as (coalesce(to_stock_id, to_company_id)) stored,
  role            text check (char_length(role) between 1 and 200),
  criticality     text check (criticality in ('very_high','high','medium','low')),
  segment         text check (segment in ('hyperscaler','cloud','neocloud','enterprise',
                                          'consumer','government','oem_channel','other')),
  note            text check (char_length(note) between 1 and 1000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint stock_relations_one_from check (num_nonnulls(from_stock_id, from_company_id) = 1),
  constraint stock_relations_one_to   check (num_nonnulls(to_stock_id, to_company_id) = 1),
  constraint stock_relations_not_self check (from_party <> to_party),
  constraint stock_relations_competes_order check (kind <> 'competes' or from_party < to_party),
  constraint stock_relations_competes_fields check (
    kind = 'supplies' or (role is null and criticality is null and segment is null)),
  constraint stock_relations_has_stock check (
    from_stock_id is not null or to_stock_id is not null or kind = 'supplies'),
  constraint stock_relations_unique unique (user_id, kind, from_party, to_party),
  foreign key (from_stock_id,   user_id) references app.stocks (id, user_id)            on delete cascade,
  foreign key (to_stock_id,     user_id) references app.stocks (id, user_id)            on delete cascade,
  foreign key (from_company_id, user_id) references app.outside_companies (id, user_id) on delete cascade,
  foreign key (to_company_id,   user_id) references app.outside_companies (id, user_id) on delete cascade
);
create index stock_relations_to on app.stock_relations (user_id, to_party);
-- (user_id, kind, from_party, to_party) from the unique constraint serves lookups by from_party.

create table app.watch_points (
  id         uuid primary key,
  user_id    uuid not null,
  stock_id   uuid not null,
  text       text not null check (char_length(text) between 1 and 300 and text = btrim(text)),
  sort_order integer not null check (sort_order >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint watch_points_stock_order unique (stock_id, sort_order) deferrable initially deferred,
  foreign key (stock_id, user_id) references app.stocks (id, user_id) on delete cascade
);

alter table app.outside_companies enable row level security;   -- no policy, as every app table
alter table app.stock_relations   enable row level security;
alter table app.watch_points      enable row level security;
```

- **Ownership.** Every reference is a composite key with `user_id`, so the database refuses a
  relation joining two investors' rows ([NFR-304](requirements.md#nfr-304)). A composite foreign
  key with a `null` id column is not checked (`MATCH SIMPLE`), which is exactly "this end is the
  other type".
- **One party per end.** `from_party` / `to_party` are generated, so the uniqueness of
  [FR-302](requirements.md#fr-302) is one constraint over both end types: one `supplies` per
  ordered pair, and, because a `competes` row is stored with the smaller id first
  (`canonicalCompetes`), one per unordered pair ([ADR-302](#key-decisions)). Stock and company ids
  are both random UUIDs, so they never collide.
- **Tier-2 rows.** `stock_relations_has_stock` lets a `supplies` row join two outside companies
  (ASML → TSMC). The service accepts such a row only when its customer company supplies, or is
  supplied by, a saved stock at the time of the write ([FR-306](requirements.md#fr-306)).
- **Orphans** ([FR-307](requirements.md#fr-307), [ADR-303](#key-decisions)): after every delete
  (relation, stock) the sweep deletes, in the same transaction, the investor's outside companies
  with no relation to a saved stock; their company-to-company relations go by cascade. The sweep
  first selects the rows it will remove, so the response can hand them to Undo.
- **Fields.** Text is stored trimmed, CRLF folded to LF, empty as `null`; `name_key` is
  `companyKey(name)` (`foldText(name.trim())`, the `chainKey` rule). `updated_at` moves only when a
  field changed.
- **Limits** ([OQ-301](requirements.md#oq-301)) are checked by the service under the lock: 500
  companies (`409 company_limit`), 3,000 relations per investor and 150 per party
  (`409 relation_limit`), 20 watch points per stock (`409 watch_point_limit`).
- **Watch-point order** is dense from 0 per stock, as chain order: append, swap, close the gap,
  restore at the old index.

## Shared rules (`@investhesis/domain`)

`relations.ts` (no I/O, Zod only):

- **Keys** — `RELATION_KINDS = ['supplies','competes']`, `CRITICALITIES` in display order
  (`very_high` … `low`), `SEGMENTS` in [OQ-303](requirements.md#oq-303) order; `LIMITS`.
- **`PartyRef`** — `{ stockId }` | `{ companyId }` | `{ newCompany: { name, tickerText? } }`
  (strict, exactly one key).
- **`RelationInput`** — `{ kind, from: PartyRef, to: PartyRef, role?, criticality?, segment?,
  note? }`; rejects role/criticality/segment on `competes`, the same ref at both ends, and two
  `newCompany` ends. **`RelationPatch`** — the four optional fields, `null` clears.
  **`OutsideCompanyPatch`** — `name?`, `tickerText?` (`null` clears), `note?`. **`WatchPointText`**.
  Lengths count code points; NUL is refused (Postgres text cannot hold it). Messages join
  `messages.ts`.
- **`canonicalCompetes(a, b)`** — orders two party ids by code unit, as Postgres orders `uuid`
  text of the same case.
- **`groupStockRelations(stockId, read)`** → `{ suppliers, customers: { segment, entries }[],
  competitors, tier2: { party, via: Party[], relation }[], counts }` with the orders of
  [FR-303](requirements.md#fr-303) (criticality rank, segment order, then name by code unit;
  never `localeCompare`, as i18n requires) and the tier-2 rule of
  [FR-306](requirements.md#fr-306).
- **`chainRelations(relations, stockIds)`** → `{ drawn, leaveChain, countsByStock }` for the Graph
  arrows, the note and the Lanes line ([FR-310](requirements.md#fr-310),
  [FR-312](requirements.md#fr-312)).
- **Paste** — `parsePaste(text)` → `{ entries: PasteEntry[], watchPoints, focalTicker, ignored,
  problems }` or `{ error: { line, column, message } }`; each entry has `index`, `section`, the
  relation it maps to ([FR-313](requirements.md#fr-313)), its fields and its own errors. A
  `customers[].type` outside `SEGMENTS` becomes `other` with `type: <text>` at the start of the
  note ([OQ-303](requirements.md#oq-303)). `tickerParts(text)` splits on `/`, `,` and spaces,
  normalises with `normaliseTicker`, maps a `.BK` suffix to market TH and drops parts that fail
  `TICKER_PATTERN`. `matchEntry(entry, stocks, companies)` → `stock` | `ambiguous` (candidates) |
  `company` | `new` ([FR-314](requirements.md#fr-314)). `guessTier2(entry, suppliers)` returns the
  suppliers whose name (`companyKey`) or ticker part appears in the entry's `relation` text
  ([OQ-304](requirements.md#oq-304)).

## API Contracts

All routes follow the existing conventions: identity required (`401 unauthenticated`), JSON,
problem bodies with `code`, `errors: [{ path, message }]` and `requestId`, `503 db_unavailable`
without a database. Every query is scoped by `identity.userId`; another investor's id answers
`404 not_found`.

```json
// Party: a saved stock or an outside company
{ "type": "stock", "id": "uuid", "market": "US", "ticker": "MSFT", "name": "Microsoft", "held": true }
{ "type": "company", "id": "uuid", "name": "TSMC", "tickerText": "TSM / 2330.TW", "note": null }

// Relation
{ "id": "uuid", "kind": "supplies", "fromId": "uuid", "toId": "uuid",
  "role": "Wafers + CoWoS", "criticality": "very_high", "segment": null, "note": null,
  "createdAt": "…", "updatedAt": "…" }
```

### GET /stocks/{stockId}/relations

- **Response 200** — `{ parties: Record<id, Party>, relations: Relation[], watchPoints:
  WatchPoint[] }`: every relation touching the stock, plus the `supplies` relations whose customer
  is one of the stock's suppliers (the tier-2 candidates), and the parties they name. The web
  groups them with `groupStockRelations`. One query per table, no N+1 ([NFR-301](requirements.md#nfr-301)).

### GET /relations

- **Response 200** — `{ relations: Relation[], outsideCounts: Record<stockId, number> }`:
  every relation whose two ends are stocks, and per stock the number of its relations with an
  outside company. Read by `/chains` ([FR-310](requirements.md#fr-310)).

### GET /outside-companies

- **Response 200** — `{ companies: (Party & { relationCount })[] }` by name. Read by the party
  combobox and the paste preview.

### POST /relations

- **Request** — `RelationInput`. A `newCompany` is created in the same transaction (an existing
  `name_key` is used instead of failing, since the combobox only offers it when none matched).
- **Response 201** — `{ relation, parties }`.
- **Errors** — `400 validation_failed`; `404 not_found` (a stock or company id);
  `409 relation_exists` with `existingRelationId`; `409 tier2_unreachable` (two companies, the
  customer not linked to a stock); limits.

### PATCH /relations/{id}

- **Request** — `RelationPatch`. **Response 200** — `{ relation }`. Writes only when a field
  differs.

### DELETE /relations/{id}

- **Response 200** — `{ snapshot: { relations: Relation[], companies: Company[] } }`: the
  relation and whatever the sweep removed ([ADR-303](#key-decisions)).

### POST /relations/restore

- **Request** — `{ snapshot }` as returned by DELETE (ids, fields and times kept).
- **Response 201** — `{ restored }`. **Errors** — `409 restore_conflict` (a row with that id, a
  company name key or a relation pair now exists), `404 not_found` (a stock is gone). All or
  nothing.

### PATCH /outside-companies/{id}

- **Request** — `OutsideCompanyPatch`. **Response 200** — `{ company }`.
  **Errors** — `409 company_name_taken`.

### POST /outside-companies/{id}/link

- **Request** — `{ stockId, dryRun?: boolean }`.
- **Response 200** — `{ moved, merged, dropped }`; with `dryRun` nothing is written (the
  confirmation's figures, [FR-308](requirements.md#fr-308)). Moves each relation's company end to
  the stock, merges duplicates (stock's fields first, empty ones filled), drops self-joins,
  re-canonicalises `competes` rows, deletes the company, then sweeps.

### Watch points

- `POST /stocks/{stockId}/watch-points` `{ text }` → 201 `{ watchPoint }`.
- `PATCH /watch-points/{id}` `{ text }` → 200; `POST /watch-points/{id}/move` `{ direction: 'up' |
  'down' }` → 200.
- `DELETE /watch-points/{id}` → 200 `{ watchPoint, index }`; `POST /stocks/{stockId}/watch-points/restore`
  `{ watchPoint, index }` → 201 (409 `watch_point_exists`).

### POST /stocks/{stockId}/relations/paste/preview

- **Request** — `{ text }` (up to 100 KB, `413 paste_too_large` above).
- **Response 200** — `{ entries: [{ index, section, name, tickerText, kind, outcome: 'stock' |
  'ambiguous' | 'company' | 'new' | 'exists' | 'error', match?, candidates?, tier2Guess?, errors? }],
  watchPoints, focalMismatch, ignored }`. Nothing is written.
- **Errors** — `400 paste_invalid_json` with `line`, `column`; `400 paste_too_many_entries`.

### POST /stocks/{stockId}/relations/paste

- **Request** — `{ text, choices: [{ index, include, match?: PartyRef, tier2Customers?: id[] }],
  includeWatchPoints }`.
- **Response 201** — `{ added, companiesCreated, watchPointsAdded, skipped }`.
- Re-parses and re-matches under the lock (as the import confirm re-reads its file, [ADR-306](#key-decisions)),
  applies the choices, skips entries that became `exists` since the preview (counted in
  `skipped`), and writes everything in one transaction. A choice naming a party of another
  investor is `404`; an entry index out of range is `400`.

### Changed routes

- `DELETE /stocks/{id}` takes the relation lock and runs the sweep. Its answer is unchanged (no
  Undo for stocks).
- `GET /exports/backup.json` is `BackupV4`. The CSV backup is unchanged.

### Logging

No body is logged. `SECRET_KEYS` gains `role`, `tickerText` and `text` (`note` is already there);
`REDACT_PATHS` adds the company `name` paths (`companies[*].name`, `parties.*.name`,
`newCompany.name`, `entries[*].name`). The module logs ids and counts only; sentinel tests as in
`theses.logging.test.ts` ([NFR-305](requirements.md#nfr-305)).

## Web

- **Stock page loader** — `createStockDetailLoader` returns `relations:
  api.get('/stocks/:id/relations')` **unawaited**, beside `theses` ([ADR-307](#key-decisions)).
  `RelationsPanel` renders `Suspense` + `Await` (keyed per read), a skeleton, and a local error
  with Retry; the last resolved data stays on screen while a re-read runs. `DeleteStockDialog`
  gets `relationCount` (`null` while loading or failed).
- **Stock page action** — new intents routed to `changeRelation` (`relation-actions.ts`):

  | Intent | Call | Result data |
  |---|---|---|
  | `add-relation` | `POST /relations` | `{ ok, relationId }`, field errors, `exists` (`existingRelationId`) |
  | `edit-relation` | `PATCH /relations/{id}` | `{ ok }`, errors, `gone` |
  | `delete-relation` / `restore-relation` | `DELETE` / `POST /relations/restore` | `{ ok, snapshot }` / `{ ok }`, `conflict` |
  | `edit-company` | `PATCH /outside-companies/{id}` | `{ ok }`, `nameTaken` |
  | `link-company` | `POST …/link` | `{ ok, moved, merged, dropped }` |
  | `add-watch-point`, `edit-watch-point`, `move-watch-point`, `delete-watch-point`, `restore-watch-point` | watch-point routes | `{ ok, … }` |
  | `paste-relations` | `POST …/paste` | `{ ok, added, companiesCreated, watchPointsAdded, skipped }` |

  The dialogs send the JSON body as the `payload` form field (thesis pattern). Toasts are worded
  with `i18n.t`; delete toasts carry Undo for 5,000 ms.
- **Components** (`features/relations/components/`):
  - `RelationDialog` (add and edit; the kind as a `RadioGroup` worded from the stock's point of
    view, mapped to `from`/`to` by `relations-model.ts`; a fixed customer for Add supplier of X).
  - `PartyCombobox` (`Popover` + `Command`, `shouldFilter={false}`): reads `GET /stocks` and
    `GET /outside-companies` once per opening through the api client (as `ImportWizard`), searches
    ticker, name and ticker text, marks Held and Outside company, ends with **Add outside company
    "<text>"** when no company key matches.
  - `RelationEntry` + `RelationMenu` (`DropdownMenu`): Edit, Delete, and for companies Edit
    company, Link to saved stock…; for suppliers Add supplier of <name>.
  - `CompanyDialog`, `LinkCompanyDialog` (stock picker, figures from `dryRun`, no Undo wording).
  - `WatchPoints`: ordered list, inline `Textarea` dialog, Move up/down, Delete with Undo.
  - `PasteDialog`: step 1 a `Textarea` (100 KB counter), Preview calls the preview route directly;
    step 2 a scrolling list grouped by section with a checkbox per entry, outcome badge (text +
    icon), a `Select` for ambiguous stocks and to force a new company, a tier-2 multi-pick; Save
    submits `paste-relations`. Focus moves to the step heading on each step.
- **Focus** — after every re-read the panel finds its target by `data-relation-entry=<id>`,
  `data-relation-menu=<id>`, `data-watch-point=<id>` or the group heading, with the existing
  `FocusRequest` pattern; a delete focuses the neighbour found when the menu opened, or the group
  heading.
- **`/chains`** — the loader adds `GET /relations` to `readPortfolio` + `GET /chains` (all in
  parallel); `revalidateOnSubmitOrPathChange` is unchanged, so `rel`, scope, search and filter
  changes send no request ([NFR-302](requirements.md#nfr-302)). `readChainsView` reads `rel=1`
  (any other value is a note and off) and `chainGraphSearch` writes it with `replace`.
  `RelationsSwitch` (a `Switch` with a visible label) sits beside the view switch, Graph view only,
  hidden below 768 px. `chainRelations` over the selected chain's stocks in view gives the arrows,
  the note and `ChainRelationsList` (a `Collapsible` under the canvas, in the page chunk).
  Lanes entries show the count line from `countsByStock`.
- **Graph** ([ADR-308](#key-decisions)) — `buildChainGraph(chain, { relations })` returns `edges`:
  `supplies` as React Flow's default bezier edge with an arrow `markerEnd`, `competes` dashed
  without markers, class names by criticality (`rel-strong` for very high and high). Edges are
  not focusable, selectable or updatable (`edgesFocusable={false}`, `elementsSelectable={false}`
  stays). `stock-node.tsx` gets a hidden source and target `Handle`. `relation-edge.css` styles
  edges from theme tokens (`--foreground` at 3:1 against the canvas, `--primary` for strong).
  When `rel` is off, no edge is passed and the canvas is the v1.1 canvas.
- **i18n** — namespace `relations`; criticality, segment and kind labels by key; `literal-scan`
  covers the new folder.

## Key Decisions

| Decision | Options Considered | Chosen | Rationale |
|----------|-------------------|--------|-----------|
| ADR-301: Where the other end lives | (a) `outside_companies` table + nullable stock/company columns on each end; (b) one `parties` table that every stock also gets a row in; (c) free text per relation | (a) | Owner chose saved stock or reusable outside company. (b) would add a row per stock and a sync rule on every stock write; (c) cannot share TSMC between NVDA and AMD. Two nullable columns per end keep real foreign keys (with cascade) on both types. |
| ADR-302: Uniqueness over two end types | (a) generated `from_party`/`to_party` + one unique constraint, `competes` stored ordered; (b) partial unique indexes per type combination (4 × 2); (c) service check only | (a) | One constraint covers every combination and concurrent writes ([NFR-303](requirements.md#nfr-303)); ordering `competes` makes A–B and B–A one row without a second index. |
| ADR-303: Outside companies with no stock link | (a) sweep in the same transaction after every delete, returned for Undo; (b) keep them, add a management page; (c) a trigger | (a) | [OQ-305](requirements.md#oq-305): no page needed and nothing invisible lingers; a trigger is business logic in the database, which the architecture avoids, and could not hand the rows to Undo. |
| ADR-304: Directed links vs per-stock lists | (a) one row per link, customers and tier-2 derived; (b) lists owned by a stock | (a) | Owner decision. One fact, both pages; tier-2 needs no second entry. |
| ADR-305: Concurrency | (a) `pg_advisory_xact_lock(hashtextextended('relations:' \|\| user_id, 0))` per write, limits and sweep under it; (b) row locks | (a) | Same as chains ADR-203: limits, the sweep, link-merge and watch-point order need a stable view of the investor's rows; one investor's writes are rare. Chains and relations never take each other's lock, so no lock order issue. |
| ADR-306: Paste preview and confirm | (a) preview route + confirm route that re-parses and re-matches under the lock, with the investor's choices by index; (b) the browser sends resolved rows only | (a) | As the import confirm ([Stock Lists](../../stock-lists/v1.0/design.md#key-decisions)): the API never trusts a match made before data changed, and the same domain `parsePaste` runs on both sides. |
| ADR-307: Loading on the stock page | (a) unawaited `relations` beside `theses`; (b) awaited | (a) | [FR-303](requirements.md#fr-303): the section must not block the page or reach `RouteError`; the thesis pattern is proven. |
| ADR-308: Drawing arrows | (a) React Flow edges inside the existing lazy chunk; (b) an SVG overlay outside React Flow | (a) | Edges follow pan and zoom for free; the import fence and the chunk stay as they are ([NFR-302](requirements.md#nfr-302)). Nodes inside stage groups can be edge ends in React Flow 12. |
| ADR-309: What `/chains` reads | (a) `GET /relations` (stock-to-stock rows + outside counts); (b) all relations with companies | (a) | Outside companies are never drawn there; the counts are enough for the note. |
| ADR-310: Backup | `BackupV4` with three new arrays; CSV unchanged | — | [OQ-307](requirements.md#oq-307); full JSON export stays a brief requirement. |

## Dependencies

- No new package. React Flow 12.12.1 (already pinned) for edges. shadcn `switch` is the one new
  `ui/` file (`pnpm dlx shadcn@latest add switch` in `apps/web`, then the `cn` import fix and the
  i18n check of shared `ui/` files); `collapsible`, `dialog`, `dropdown-menu`, `command`,
  `popover`, `radio-group`, `select`, `checkbox` and `textarea` are installed.
- Postgres generated stored columns (12+) and `num_nonnulls` (9.6+).
