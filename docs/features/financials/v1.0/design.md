---
version: 1.0
status: approved
date: 2026-12-11
requires: requirements.md
---

# System Design: Financials

A stock-scoped data slice modelled on the [Thesis log](../../thesis-log/v1.0/design.md) (module,
streamed section, dialogs, Undo) and on the [stock import](../../stock-lists/v1.0/design.md)
(multipart preview, then confirm, re-reading the files in one transaction). It adds one module,
three tables and one web feature folder. There is no new infrastructure, no outbound call and no
new package.

Revised on 2026-12-11 for the owner's example files and the full-tree and TTM decisions (see
[the revision note](requirements.md#revision-note-2026-12-11)). The reference fixtures are
`docs/resources/ADBE_income_statement.json`, `ADBE_balance_sheet.json` and
`ADBE_cash_flow.json`.

## Architecture Overview

```mermaid
flowchart LR
  Web["apps/web<br/>features/financials<br/>stock page Financials tab"] -->|"GET /stocks/:id/financials"| API["apps/api<br/>modules/financials"]
  Web -->|"periods: POST / PATCH / DELETE / restore"| API
  Web -->|"import/preview, import (multipart, 1-3 files)"| API
  Web -->|"template.csv / .json (bearer)"| API
  API --> DB[("app.financial_line_items<br/>app.financial_periods<br/>app.financial_values")]
  Exp["modules/exports"] -->|"BackupV10"| DB
  Dom["packages/domain<br/>financials.ts, financials-file.ts"] --- Web
  Dom --- API
  Prov["integrations/financials<br/>FinancialsProvider (v1.1)"] -.->|"not built in v1.0"| API
```

## Components

| Component | Responsibility |
|-----------|----------------|
| `packages/domain/src/financials.ts` | `STATEMENTS`, `FREQUENCIES`, `LINE_ITEM_KINDS` (`money`, `shares`, `perShare`, `ratio`), `kindOfKey(key)` ([FR-003](requirements.md#fr-003): `EPS` -> perShare; `/Shares(Outstanding\|Number)$/` -> shares; `RATIO_KEYS` or `/Rate$/` -> ratio; else money), `STARTER_TREES` (per statement: the top-level items Yahoo shows, with keys as in the ADBE files and Thai names in the catalogue), `LIMITS` (40 annual, 80 quarterly, 400 items, 5,000 values per import), the strict `FinancialPeriodInput({ today })` / `FinancialPeriodPatch({ today })`, `MARGINS` with their fallback keys and `marginsOf(values)` ([FR-006](requirements.md#fr-006)), `mergeValues(stored, incoming, source)` (the manual-wins rule), `scaleValue(text, kind, scales)`, `mergeTree(stored, incoming)` (order rules below), `normaliseFileTicker` |
| `packages/domain/src/financials-file.ts` | Pure readers shared by the API (and by web tests): `readStatementJson(text)` for Yahoo's statement file and `readStatementCsv(rows, options)` over already-parsed rows. Both return `{ statement, ticker, provenance, tree, frequencies: { annual?, quarterly? }, warnings, errors }`, with every number from its source text ([ADR-005](#key-decisions)) |
| `packages/domain/src/fixtures/financials/` | Copies of the three ADBE files, the reference fixtures for domain, API and web tests |
| `packages/domain/src/export.ts` | `BackupV10` (`BackupV9` plus `financials: { lineItems, periods }`), `Backup` = V10 |
| Migration `*_financials.sql` | The three tables below, CHECKs, partial unique indexes, composite FKs with cascade, RLS on and no policy |
| `apps/api/src/modules/financials/` | `financials.routes.ts` (read and period writes), `financials-import.routes.ts` (preview, confirm, templates) -> `financials.service.ts`, `financials-import.service.ts` -> `financials.repository.ts`; `financials-lock.ts` (an advisory lock per stock); `financials.template.ts` |
| `plugins/multipart.ts` | A per-route limit of `files: 3` for the import routes; every other route keeps `files: 1` |
| `modules/exports` | `listFinancialsForUser` feeds `BackupV10`; the stock CSV is unchanged |
| `lib/logger.ts` | Adds `values`, `value`, `label`, `fiscalLabel` and `sourceNote` to `SECRET_KEYS` |
| `apps/web/src/features/financials/` | `FinancialsSection` (Suspense + Await keyed per read, skeleton, load error with Retry), `FinancialsPanel` (owns the dialogs, fetchers, Undo, focus and `onCount`), `StatementSwitch` and `FrequencySwitch`, `FinancialsTable` (shared `DataTable`, a pinned tree column with disclosure buttons, one column per period), `PeriodDialog` (add and edit, searchable item list), `PeriodDeleteDialog`, `FinancialsImportDialog` (files -> review -> done), `financials-model.ts` (`readFinancialsView`, `financialsSearch`, `treeRows(items, view, expanded)`, `formatFigure`) and `financials-actions.ts` |
| Web wiring | The stock detail loader returns `financials: api.get('/stocks/:id/financials')` **unawaited**. Action intents are `add-period`, `edit-period`, `delete-period` and `restore-period`. Financials is the fourth tab of the stock page ([Stock Detail Tabs v1.0](../../stock-detail-tabs/v1.0/dev-plan.md)): `financials` is appended to `STOCK_TABS`, its label goes in the `stocks` catalogue, and its panel is `forceMount` like the others. `DeleteStockDialog` gains `financialPeriodCount`. The `financials` catalogue (en, th) holds the screen texts and the starter-tree names |

## Data Model

```
app.financial_line_items
  id          uuid pk default gen_random_uuid()
  user_id     uuid not null
  stock_id    uuid not null
  statement   text not null check (statement in ('income','balance','cashflow'))
  key         text not null check (key ~ '^[a-z][A-Za-z0-9]{0,119}$')
  label       text not null check (char_length(label) between 1 and 200)
  parent_key  text                       -- null = top level
  position    integer not null           -- order among siblings
  kind        text not null check (kind in ('money','shares','perShare','ratio'))
  unique (stock_id, statement, key)
  unique (id, user_id)
  foreign key (stock_id, user_id) references app.stocks (id, user_id) on delete cascade
  foreign key (stock_id, statement, parent_key)
    references app.financial_line_items (stock_id, statement, key) deferrable initially deferred

app.financial_periods
  id            uuid pk default gen_random_uuid()
  user_id       uuid not null
  stock_id      uuid not null
  statement     text not null check (statement in ('income','balance','cashflow'))
  frequency     text not null check (frequency in ('annual','quarterly'))
  is_ttm        boolean not null default false
  period_end    date check (period_end >= date '1900-01-01')   -- upper bound (today) in the service
  currency      text not null check (currency in ('USD','THB'))
  fiscal_label  text check (char_length(fiscal_label) between 1 and 20)
  source_note   text check (char_length(source_note) between 1 and 500)
  retrieved_at  timestamptz
  created_at    timestamptz not null default now()
  updated_at    timestamptz not null default now()
  check ((is_ttm and period_end is null) or (not is_ttm and period_end is not null))
  unique (id, user_id)
  foreign key (stock_id, user_id) references app.stocks (id, user_id) on delete cascade
unique index financial_periods_dated on (stock_id, statement, frequency, period_end) where not is_ttm
unique index financial_periods_ttm   on (stock_id, statement, frequency) where is_ttm
index financial_periods_user_stock on (user_id, stock_id)

app.financial_values
  period_id     uuid not null
  line_item_id  uuid not null
  user_id       uuid not null
  value         numeric(28,4) not null
  source        text not null check (source in ('manual','provider'))
  updated_at    timestamptz not null default now()
  primary key (period_id, line_item_id)
  foreign key (period_id, user_id) references app.financial_periods (id, user_id) on delete cascade
  foreign key (line_item_id, user_id) references app.financial_line_items (id, user_id) on delete cascade
RLS on all three, no policy.
```

- **Tree** — one tree per stock and statement, shared by annual and quarterly. Items are
  matched by key. A section header is an item that no value row points at. The service checks
  that a value's item and period belong to the same stock and statement.
- **Absent and zero stay distinct** — an absent value has no row.
- **Precision** — `numeric(28,4)` holds 24 integer digits, so a THB figure in full units has room
  to spare. The ADBE files' 2-decimal figures in thousands become exact values in full units
  (`8909380.86` thousands is `8909380860`).
- **Tree merge** (`mergeTree`, used by every import) — walk the file's annual tree depth first,
  then its quarterly tree.
  - An existing key takes the file's label and parent; for a key in both trees, the annual
    tree's place wins.
  - A new key is placed after its previous sibling in the file, or first under its parent.
  - Stored items that are not in the file keep their order, after the file's items under the
    same parent.
  - A parent that would make a cycle is an error.

## Shapes

The read is columnar, so about 9,000 values (the NFR-001 dataset) stay about 300 KB
([ADR-006](#key-decisions)):

```ts
type FinancialsRead = {
  statements: Record<Statement, {
    items: { key: string; label: string; parent: string | null; kind: Kind }[]   // depth-first tree order
    annual: FrequencyBlock
    quarterly: FrequencyBlock
  }>
}
type FrequencyBlock = {
  periods: {                       // TTM first, then period_end descending
    id: string; ttm: boolean; periodEnd: string | null; currency: 'USD' | 'THB'
    fiscalLabel: string | null; sourceNote: string | null; retrievedAt: string | null
    createdAt: string; updatedAt: string
  }[]
  values: Record<string, (string | null)[]>   // item key -> one canonical decimal per period (no trailing zeros), null = absent
  provider: Record<string, number[]>          // item key -> indexes of periods whose value is provider (empty in v1.0)
}
```

A period in a write body or a snapshot is
`{ statement, frequency, ttm, periodEnd, currency, fiscalLabel, sourceNote, retrievedAt, values: Record<key, { value, source }> }`.

## File formats

### Yahoo statement JSON ([FR-009](requirements.md#fr-009))

This is the shape of `docs/resources/ADBE_*.json`:

```json
{
  "ticker": "ADBE",
  "statement": "Income Statement",
  "source": "https://finance.yahoo.com/quote/ADBE/financials/",
  "retrievedAt": "2026-12-11T01:24:32.289Z",
  "units": { "default": "thousands (as shown in Yahoo \"K\" mode)", "eps": "per share", "shares": "thousands of shares" },
  "note": "…",
  "annual": {
    "periods": ["TTM", "2025-11-30", "2024-11-30"],
    "items": [
      { "key": "totalRevenue", "label": "Total Revenue",
        "values": { "TTM": 25970000, "2025-11-30": 23769000, "2024-11-30": 21505000 },
        "children": [ { "key": "businessRevenue", "label": "Business Revenue", "values": { … } } ] },
      { "key": "incomeStatementSupplemental", "label": "Income Statement, Supplemental", "values": null, "children": [ … ] }
    ]
  },
  "quarterly": { "periods": [ … ], "items": [ … ] }
}
```

- **Statement** — `statement` maps `Income Statement` -> `income`, `Balance Sheet` ->
  `balance` and `Cash Flow` -> `cashflow`. Any other text is the error `unknown_statement`.
- **Ticker** — `ticker` is compared with the stock after `normaliseFileTicker` (upper case, a
  trailing `.BK` dropped, `-` read as `.`). A difference is the error `ticker_mismatch`, which
  names both tickers.
- **Units** — `units.default` and `units.shares` give the scales. The first word decides: `units`
  or `ones` is 1, `thousands` is 1,000, `millions` is 1,000,000, `billions` is
  1,000,000,000. Without `units`, the form's scale applies. `perShare` and `ratio` items are
  never scaled ([FR-003](requirements.md#fr-003)).
- **Periods** — a period header is `TTM` or a real `YYYY-MM-DD`. Anything else is
  `bad_period_header`.
- **Values** — a period key missing from `values`, or a `null`, means absent. `values: null`
  marks a section header. A number is read from its source text through the `JSON.parse`
  reviver's `context.source`. A string holding a decimal is accepted too. Anything else is
  `bad_number` with its JSON path (for example
  `annual.items[3].children[1].values.2024-11-30`).
- **Strictness** — an unknown key at the top level or on an item is the warning
  `unknown_field` and is ignored. A missing `key` or `label`, a `key` that breaks the pattern,
  or a key repeated within one frequency's tree is an error.
- **Provenance** — `source` and `retrievedAt` become each written period's `sourceNote` and
  `retrievedAt`. `note` is not stored.

### CSV

One statement and one frequency per file, chosen in the form with the currency and the unit:

```
key,label,parent,TTM,2025-11-30,2024-11-30
totalRevenue,Total Revenue,,"25,970,000","23,769,000","21,505,000"
businessRevenue,Business Revenue,totalRevenue,25970000,23769000,21505000
dilutedEPS,Diluted EPS,,17.92,16.70,12.36
```

- **Rows** — `key` may be empty. The row then matches a stored or starter item by folded
  label, or else gets a camelCase key made from the label. `parent` is optional. A row with
  only a label matches as above, which is how a table copied from Yahoo imports.
- **Period headers** — `TTM`, `YYYY-MM-DD` or `M/D/YYYY`.
- **Cells** — `(1,234)` is `-1234`. Empty, `-` or `--` is absent. Anything else is a cell error
  with its row and column.
- **Reading** — UTF-8 with the BOM stripped, through `csv-parse`, as the stock import does.

## API Contracts

All routes need a bearer token and scope by `identity.userId`. Another user's stock or period is
`404 not_found` ([NFR-002](requirements.md#nfr-002)). Every write runs in one transaction that
first takes `lockFinancials(tx, stockId)`, an advisory transaction lock on
`'financials:' || stockId`.

### Read

- **Method / Path** — `GET /stocks/{stockId}/financials`
- **Response 200** — `FinancialsRead` for all three statements and both frequencies, so a switch
  needs no request ([FR-007](requirements.md#fr-007)). Statements with nothing stored have
  `items: []` and empty blocks.
- **Errors** — 401, 404

### Create a period

- **Method / Path** — `POST /stocks/{stockId}/financials/periods`
- **Request** — `{ statement, frequency, ttm, periodEnd?, currency?, fiscalLabel?, values }`
  (strict). `values` maps an item key to a decimal string. A key must be in the stock's tree for
  that statement, or in its starter tree, which then adds the item with its English name.
- **Response 201** — the period, with every value `manual`
- **Errors** — 400 `validation_failed` (for example a key on neither tree, at the path
  `values.<key>`); 404; 409 `financial_period_exists` with `existingId` (TTM included); 409
  `financial_period_limit` with `limit` ([FR-014](requirements.md#fr-014))

### Edit a period

- **Method / Path** — `PATCH /stocks/{stockId}/financials/periods/{periodId}`
- **Request** — any of `periodEnd` (dated periods only), `currency`, `fiscalLabel` (`null`
  clears it), and `values`. Within `values`, a string sets the value and marks it `manual`, a
  `null` removes it, and an absent key keeps it ([FR-012](requirements.md#fr-012)).
- **Response 200** — the period. Nothing is written when nothing differs.
- **Errors** — 400, 404, 409 `financial_period_exists`

### Delete and restore

- `DELETE /stocks/{stockId}/financials/periods/{periodId}` -> 200 `{ snapshot }` (the period with
  values, sources and provenance)
- `POST /stocks/{stockId}/financials/periods/restore` `{ entry: snapshot }` -> 201, with the id,
  times, sources and provenance kept. A missing item is added again from the snapshot's key at
  the end of the top level. 409 `financial_period_exists` if the key was filled meanwhile, 409
  `financial_period_limit`, and 404 when the stock is gone
  ([FR-013](requirements.md#fr-013)).

### Import preview

- **Method / Path** — `POST /stocks/{stockId}/financials/import/preview` (multipart; the text
  fields come before the files, then 1-3 `file` parts of at most 1 MB each)
- **Fields** — `scale` (`1` | `1000` | `1000000`, used when a file has no `units`; default
  `1000`) and `currency` (default the stock's). A CSV also needs `statement` and `frequency`, and
  with several files these are sent per file as `csv.<index>.statement` and so on.
- **Response 200**

```json
{ "files": [
    { "name": "ADBE_income_statement.json", "statement": "income", "frequencies": ["annual", "quarterly"],
      "periodsAdded": 11, "ttmReplaced": 0, "valuesAdded": 598, "valuesChanged": [], "valuesUnchanged": 0,
      "itemsAdded": 62, "warnings": [], "errors": [] },
    { "name": "ADBE_balance_sheet.json", "statement": "balance", "…": "…" } ],
  "totals": { "periodsAdded": 31, "valuesAdded": 2096, "valuesChanged": 0, "itemsAdded": 232 },
  "errors": [] }
```

  `valuesChanged` lists up to 200 entries `{ frequency, period, key, label, from, to, fromSource }`
  per file, plus a `valuesChangedCount`. The top-level `errors` holds cross-file problems: the
  same statement twice (`duplicate_statement`) and the total over 5,000 values.
- **Errors** — 400 `validation_failed` (fields, or more than 3 files); 404; 413
  `file_too_large`; 422 `file_unreadable` (a bad encoding, bad CSV, or JSON syntax with line and
  column), `file_empty`

### Import confirm

- **Method / Path** — `POST /stocks/{stockId}/financials/import` (the same fields and files)
- **Behaviour** — re-reads the files, then does everything in one transaction under
  `lockFinancials`:
  1. merge each tree (`mergeTree`);
  2. create the missing periods and replace each TTM period's values;
  3. apply `mergeValues(stored, incoming, 'manual')` to every value in the files;
  4. stamp provenance on the written periods.

  Any error means nothing is written: 422 `import_has_errors` with the same errors. Going past a
  limit is 409 `financial_period_limit` or `line_item_limit` ([FR-010](requirements.md#fr-010),
  [FR-011](requirements.md#fr-011)).
- **Response 200** — the `totals` of the preview.

### Templates

- `GET /financials/template.json?statement=income` (authenticated) -> a Yahoo-shaped file with
  the starter tree and empty values
- `GET /financials/template.csv?statement=income` -> the CSV header plus one row per
  starter-tree item

### Existing routes changed

- `GET /exports/backup.json` is `BackupV10` (`formatVersion: 10`). It adds
  `financials.lineItems`, ordered by stock id, statement, then tree order, and
  `financials.periods`, ordered by stock id, statement, frequency, then TTM first and
  `periodEnd` descending, with `values: { key: { value, source } }` and no user id
  ([FR-015](requirements.md#fr-015)).
- `DELETE /stocks/{id}` is unchanged; the cascade removes the financials
  ([FR-016](requirements.md#fr-016)).

## Web

- **Placement** — the fourth tab of the stock page, **Financials**, after Overview,
  Transactions and CEO history ([Stock Detail Tabs v1.0](../../stock-detail-tabs/v1.0/dev-plan.md), R-9). It is always shown. Its panel holds one
  full-width card and is `forceMount` and `hidden` while inactive (R-5), so:
  - the streamed read starts with the page and opening the tab sends no request;
  - an open dialog, a fetcher and an Undo toast survive a tab switch, and a focus request whose
    target is on a hidden tab is dropped;
  - `FinancialsPanel`'s `onCount` reaches `DeleteStockDialog` from any tab.
- **Address** — `tab=financials` selects the tab (written by the tab list, with `replace`).
  `fin` (`income` by default, not written; `balance`, `cashflow`) and `freq` (`annual` by
  default, not written; `quarterly`) are written with `replace` and kept on a switch to another
  tab (`stockTabSearch` keeps every other parameter), so coming back shows the same view. A bad
  `fin` or `freq` gives a note inside the Financials panel and the default; it is read only for
  that panel, so it never adds a note to another tab. The stock routes already use
  `revalidateUnlessQueryOnly`, so a tab, statement or frequency switch reads nothing.
- **Links** — the app links to the tab with `/stocks/:id?tab=financials` (for example from the
  Delete stock dialog's count, if one is added later); no hash landing is needed.
- **Rows** — `treeRows(items, block, expanded)` gives the visible rows in tree order, with
  `depth`, `hasChildren` and `expanded`. An item is shown in a frequency only when it, or one of
  its descendants, has a value there; section headers then show with empty cells. All rows start
  collapsed, as on Yahoo. The expanded set lives in component state, keyed by statement, and
  survives a frequency switch.
- **Table** — the shared `DataTable`, with no pages and no Columns menu. The tree column is
  pinned and indented by depth (`ps-[calc(var(--depth)*1rem)]`), with a disclosure button on
  rows that have children. There is one column per period (TTM first), memoised on the period
  ids, the language and the view. The margin rows follow on the income statement. Each period
  header carries its menu (Edit, Delete).
- **Formatting** — `formatFigure(value, kind)`:
  - `money` and `shares` are divided by 1,000, half up, with no decimals and grouped;
  - `perShare` and `ratio` show 2 decimals;
  - a negative shows with a minus sign, as Yahoo shows it.

  The unit line names the currency, "in thousands, except per-share and ratio figures", and the
  newest provenance of the shown periods.
- **Dialogs** — `PeriodDialog` lists the tree (or the starter tree) as indented inputs, with a
  search box that filters by label. Section headers are shown as text only, without an input.
  The dialog validates with the domain schema and sends only the changed values.
  `FinancialsImportDialog` calls the API directly with `FormData`, keeps the chosen `File`s and
  re-sends them on confirm.
- **Focus and Undo** — as the Thesis panel does: focus returns to the period menu
  (`data-period-menu`) or to the heading, and Undo lasts 5000 ms.

## Key Decisions

| Decision | Options Considered | Chosen | Rationale |
|----------|-------------------|--------|-----------|
| ADR-001: Value storage | One wide table; JSONB per period; a period table plus value rows | Line-item rows plus period rows plus value rows | The tree varies by company (57-108 items for ADBE), each value carries a source ([FR-004](requirements.md#fr-004)), and absent stays distinct from zero |
| ADR-002: Line items | A fixed list in the domain; the tree as imported | The tree as imported, stored per stock and statement, plus a starter tree for manual entry | Owner decision 2026-12-11. Only 16 of 42 fixed keys appeared in real files, and a fixed list would drop most of each file |
| ADR-003: Keys and labels | Map to our own keys; keep the file's | Keep the file's keys and labels; the kind comes from rules on the key | Re-importing a later file from the same source lines up without a mapping table, and the labels are the source's own text |
| ADR-004: Manual wins | Last write wins; a source per value with a merge rule | `mergeValues` in the domain: `manual` always writes; `provider` writes only over an absent or `provider` value | One pure rule, used by import now and by the fetch in v1.1 |
| ADR-005: JSON numbers | Through `JSON.parse` (doubles); from the source text | From the reviver's `context.source` | `8909380.86` thousands and `16.7` must stay exact ([NFR-004](requirements.md#nfr-004)); Node 24+ has `context.source` |
| ADR-006: Read shape | One request per statement; everything at once, per period object; everything at once, columnar | Everything at once, columnar | A switch must send no request ([FR-007](requirements.md#fr-007)). Columnar arrays keep the NFR-001 dataset (about 9,000 values) near 300 KB |
| ADR-007: Concurrency | Unique indexes only; a row lock; an advisory lock per stock | `lockFinancials`, an advisory transaction lock per stock | Imports touch the tree, periods and values together, and limits need counting; the same pattern as `lockChains` |
| ADR-008: Import path | Through `/import-export`; a dialog on the stock page taking 1-3 files | A dialog on the stock page, own preview and confirm routes, 1-3 files | Yahoo gives one file per statement, so one action loads a stock's three files |
| ADR-009: Edit granularity | Inline cell editing; a dialog per period | A dialog per period, with search over the tree | Works by keyboard and at 360 px with 100+ items; one PATCH per save |
| ADR-010: TTM | Skip; compute from quarters; store as imported | Stored as its own period (`is_ttm`, no end date), one per stock, statement and frequency, replaced by each import | Owner decision 2026-12-11. Computing it would disagree with the source for non-additive rows |
| ADR-011: Section loading | Await in the loader; stream | Stream, unawaited | A failure here never reaches `RouteError` |
| ADR-012: Provider seam (v1.1, not built) | Call `yahoo-finance2` from the service; a port | `integrations/financials/` with the port `FinancialsProvider { fetch({ market, ticker }) }`, a `yahoo` adapter (`TICKER` for US with `.` -> `-`, `TICKER.BK` for TH), a fake and a contract suite. v1.1 adds a table mapping the library's keys onto the page keys | Follows the integration rule. The library is unofficial, and only the ticker leaves the API |

## Dependencies

- **[Stock Detail Tabs v1.0](../../stock-detail-tabs/v1.0/dev-plan.md)** — built first. Financials adds an entry to its `STOCK_TABS` and a panel to its
  tab layout; nothing in that slice is reworked.
- **Zod, Drizzle on `pg`, Fastify, `@fastify/multipart`, `csv-parse`, shadcn `Dialog`,
  `AlertDialog`, `ToggleGroup`, `Input`, sonner, the shared `DataTable`** — all are already in the
  repo. v1.0 adds no new package.
- **v1.1 only:** `yahoo-finance2` (v3, server-only, exact pin), behind the port.

## Risks and notes for the plan

- **Thai screen** — labels that came from files are English in the Thai UI by decision
  ([FR-017](requirements.md#fr-017)). The `englishLeaks` checks of the Thai walkers must exclude
  the table body's label cells, though not the screen texts around them.
- **Read size** — the columnar read grows with the history kept. At the limits (400 items, 121
  periods) it could reach several MB; the NFR-001 timing test pins the realistic size, and a
  later version can read per statement if needed.
- **Backup version** — `BackupV10` changes the version asserted in the export tests.
- **Log redaction** — `SECRET_KEYS` gaining `value`, `values` and `label` may redact log fields
  that other tests read; the log tests must be checked.
- **Multipart limits** — the per-route `files: 3` limit must not loosen the stock import's
  one-file rule.
- **Stock page tabs** — adding `financials` to `STOCK_TABS` makes `tab=financials` a good
  value, so the Stock Detail Tabs test that uses it as the bad value (TC-U-2704) must switch to
  another bad value in the same task. The tab list gains a fourth label, so the Thai tab list at
  360 px must still scroll in its own box (R-7).
- **E2E states** — new walker states (`FIN_STATES`, each entered at `?tab=financials`): empty, ADBE income annual collapsed,
  expanded all, balance quarterly, add dialog, edit dialog with search, import review with
  errors, three-file review, delete confirm.
- **Test ids and tooling** — `TC-U/A/C/E-26xx`, `pnpm test:report:fin`, and a `quick-map.json`
  entry (`features/financials/` -> `fin-*`).
