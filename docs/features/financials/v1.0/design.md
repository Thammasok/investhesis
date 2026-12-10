---
version: 1.0
status: approved
date: 2026-12-11
requires: requirements.md
---

# System Design: Financials

A stock-scoped data slice modelled on the [Thesis log](../../thesis-log/v1.0/design.md) (module,
streamed section, dialogs, Undo) and on the [stock import](../../stock-lists/v1.0/design.md)
(multipart preview, then confirm, re-reading the file in one transaction). It adds one module,
two tables and one web feature folder. There is no new infrastructure, no outbound call and no new
package. The provider seam for v1.1 is named here but not built
([NFR-005](requirements.md#nfr-005)).

## Architecture Overview

```mermaid
flowchart LR
  Web["apps/web<br/>features/financials<br/>stock page section"] -->|"GET /stocks/:id/financials"| API["apps/api<br/>modules/financials"]
  Web -->|"periods: POST / PATCH / DELETE / restore"| API
  Web -->|"import/preview, import (multipart)"| API
  Web -->|"template.csv / .json (bearer)"| API
  API --> DB[("app.financial_periods<br/>app.financial_values")]
  Exp["modules/exports"] -->|"BackupV10"| DB
  Dom["packages/domain<br/>financials.ts, financials-file.ts"] --- Web
  Dom --- API
  Prov["integrations/financials<br/>FinancialsProvider (v1.1)"] -.->|"not built in v1.0"| API
```

## Components

| Component | Responsibility |
|-----------|----------------|
| `packages/domain/src/financials.ts` | `STATEMENTS` (`income`, `balance`, `cashflow`), `FREQUENCIES` (`annual`, `quarterly`), `FINANCIAL_LINE_ITEMS` (per statement, in display order: `{ key, englishName, kind: 'money' \| 'shares' \| 'perShare' }`; `englishName` equals Yahoo's display name, for example `Total Revenue`), `PERIOD_LIMITS` (`annual` 40, `quarterly` 80), the strict `FinancialPeriodInput` / `FinancialPeriodPatch` factories (`{ today }`, as `thesisInput`), the `FinancialPeriod` type, `MARGINS` and `marginsOf(period)` ([FR-006](requirements.md#fr-006), on `parseDecimal` and `percentOneDecimal`), `mergeValues(stored, incoming, source)` (the manual-wins rule, used by import now and by the provider in v1.1), `scaleValue(text, kind, scale)` |
| `packages/domain/src/financials-file.ts` | Pure file readers shared by the API (and by web tests): `readFinancialsCsv(rows, { statement, frequency })` and `readFinancialsJson(text)` -> `{ periods, warnings, errors }`; line-item matching by key or folded English name; number and date parsing rules (below); `FINANCIALS_JSON_FORMAT` |
| `packages/domain/src/export.ts` | `BackupV10` (`BackupV9` plus `financials`), `Backup` = V10 |
| Migration `*_financials.sql` | `app.financial_periods`, `app.financial_values`, CHECKs, unique period key, composite FKs with cascade, RLS on and no policy |
| `apps/api/src/modules/financials/` | `financials.routes.ts` (reads and period writes), `financials-import.routes.ts` (preview, confirm, templates) -> `financials.service.ts`, `financials-import.service.ts` -> `financials.repository.ts`; `financials-lock.ts` (advisory lock per stock); `financials.template.ts` |
| `modules/exports` | `listFinancialsForUser` feeds `BackupV10`; the stock CSV is unchanged |
| `lib/logger.ts` | Adds `values`, `value` and `fiscalLabel` to `SECRET_KEYS` |
| `apps/web/src/features/financials/` | `FinancialsSection` (Suspense + Await keyed per read, skeleton, load error with Retry), `FinancialsPanel` (owns dialogs, fetchers, Undo, focus and `onCount`), `StatementSwitch` and `FrequencySwitch`, `FinancialsTable` (shared `DataTable`, line-item column pinned, one column per period), `PeriodDialog` (add and edit), `PeriodDeleteDialog`, `FinancialsImportDialog` (file -> review -> done), `financials-model.ts` (`readFinancialsView`, `financialsSearch`, `tableRows`, `formatThousands`), `financials-actions.ts` |
| Web wiring | The stock detail loader returns `financials: api.get('/stocks/:id/financials')` **unawaited**. Action intents are `add-period`, `edit-period`, `delete-period` and `restore-period`. The section sits full width below the stock page grid. `DeleteStockDialog` gains `financialPeriodCount`. The `financials` catalogue (en, th) holds the labels and the Thai line-item names. |

## Data Model

```
app.financial_periods
  id            uuid pk default gen_random_uuid()
  user_id       uuid not null
  stock_id      uuid not null
  statement     text not null check (statement in ('income','balance','cashflow'))
  frequency     text not null check (frequency in ('annual','quarterly'))
  period_end    date not null check (period_end >= date '1900-01-01')  -- upper bound (today) in the service
  currency      text not null check (currency in ('USD','THB'))
  fiscal_label  text check (char_length(fiscal_label) between 1 and 20)
  created_at    timestamptz not null default now()
  updated_at    timestamptz not null default now()
  unique (stock_id, statement, frequency, period_end)
  unique (id, user_id)
  foreign key (stock_id, user_id) references app.stocks (id, user_id) on delete cascade
index financial_periods_user_stock on (user_id, stock_id, statement, frequency, period_end desc)

app.financial_values
  period_id     uuid not null
  user_id       uuid not null
  line_item     text not null check (line_item ~ '^[a-zA-Z][a-zA-Z0-9]{0,59}$')
  value         numeric(28,4) not null
  source        text not null check (source in ('manual','provider'))
  updated_at    timestamptz not null default now()
  primary key (period_id, line_item)
  foreign key (period_id, user_id) references app.financial_periods (id, user_id) on delete cascade
RLS on both, no policy.
```

- A value is one row. An absent value has no row, so "absent" and "0" stay distinct
  ([FR-004](requirements.md#fr-004)).
- `numeric(28,4)` holds 24 integer digits, which covers a THB revenue in full units
  (about 10^13) with room to spare, plus EPS at 4 decimal places. Values travel as decimal
  strings, as holdings do.
- The allowed keys per statement are enforced by the domain schemas in the service, not by a
  CHECK ([ADR-002](#key-decisions)).

## Shapes

```ts
type FinancialValue = { value: string; source: 'manual' | 'provider' }
type FinancialPeriod = {
  id: string; stockId: string
  statement: 'income' | 'balance' | 'cashflow'; frequency: 'annual' | 'quarterly'
  periodEnd: string /* YYYY-MM-DD */; currency: 'USD' | 'THB'; fiscalLabel: string | null
  values: Partial<Record<LineItemKey, FinancialValue>>
  createdAt: string; updatedAt: string
}
```

## File formats

### CSV ([FR-009](requirements.md#fr-009))

One statement and one frequency per file, both chosen in the import form. Yahoo's table layout:

```
Breakdown,2025-11-28,2024-11-29,2023-12-01
Total Revenue,"23,769,000",21505000,19409000
Cost of Revenue,2716000,2358000,2354000
dilutedEPS,16.70,12.36,11.82
```

- The first column is a line-item key (`totalRevenue`) or its English name, matched
  case-insensitively with outer spaces trimmed. Its header text is ignored.
- A period header is `YYYY-MM-DD`. Yahoo's own `M/D/YYYY` form is also accepted, so a table
  copied from Yahoo works. A `TTM` column is skipped with a warning.
- A cell is a decimal with optional thousands commas. `(1,234)` means `-1234`. Empty, `-` or `--`
  means absent. Anything else is a cell error with its row and column.
- The format follows the stock import's reader: UTF-8, BOM stripped, `csv-parse`.

### JSON

```json
{
  "format": "investhesis-financials",
  "version": 1,
  "currency": "USD",
  "statements": {
    "income": {
      "annual": [
        { "periodEnd": "2025-11-28", "fiscalLabel": "FY2025",
          "values": { "totalRevenue": "23769000000", "dilutedEPS": 16.70 } }
      ],
      "quarterly": []
    },
    "balance": { "annual": [], "quarterly": [] },
    "cashflow": { "annual": [], "quarterly": [] }
  }
}
```

- The JSON is strict: an unknown top-level or period key is an error. An unknown line item is a
  warning and is ignored, which matches the CSV.
- A period may carry its own `currency`, which overrides the file-level one.
- A value is a decimal string, a JSON number or `null` (absent). A number is read from its
  **source text**, using the `context.source` argument of the `JSON.parse` reviver, so
  `23769000000` and `16.70` are never rounded through a double ([ADR-005](#key-decisions)).

### Scale ([FR-011](requirements.md#fr-011))

The form's `scale` (`1`, `1000` or `1000000`) multiplies `money` and `shares` items, never
`perShare` items. The result must fit 4 decimal places and `numeric(28,4)`, or the cell is an
error.

## API Contracts

All routes need a bearer token and scope by `identity.userId`. Another user's stock or period is
`404 not_found` ([NFR-002](requirements.md#nfr-002)). Every write runs in one transaction that
first takes `lockFinancials(tx, stockId)` (an advisory transaction lock, `'financials:' ||
stockId`), so the limit counts and the uniqueness check cannot race.

### Read

- **Method / Path** — `GET /stocks/{stockId}/financials`
- **Response 200** — every period of the stock across all three statements and both
  frequencies, so a switch needs no request ([FR-007](requirements.md#fr-007)). Periods are
  ordered by statement, frequency and `periodEnd` descending.

```json
{ "periods": [ { "id": "uuid", "stockId": "uuid", "statement": "income", "frequency": "annual",
    "periodEnd": "2025-11-28", "currency": "USD", "fiscalLabel": "FY2025",
    "values": { "totalRevenue": { "value": "23769000000.0000", "source": "manual" } },
    "createdAt": "…", "updatedAt": "…" } ] }
```

- **Errors** — 401, 404

### Create a period

- **Method / Path** — `POST /stocks/{stockId}/financials/periods`
- **Request** — `{ statement, frequency, periodEnd, currency?, fiscalLabel?, values }` (strict).
  `values` maps a key of that statement to a decimal string. `currency` defaults to the stock's
  trading currency.
- **Response 201** — `FinancialPeriod` (every value `manual`)
- **Errors** — 400 `validation_failed` (paths such as `values.totalRevenue`, `periodEnd`; a key
  of another statement is an unknown key); 404; 409 `financial_period_exists` with
  `existingId`; 409 `financial_period_limit` with `limit`
  ([FR-014](requirements.md#fr-014))

### Edit a period

- **Method / Path** — `PATCH /stocks/{stockId}/financials/periods/{periodId}`
- **Request** — any of `periodEnd`, `currency`, `fiscalLabel` (`null` clears it) and `values`.
  In `values`, a key with a string sets that value and marks it `manual`, a key with `null`
  removes it, and an absent key keeps it ([FR-012](requirements.md#fr-012)).
- **Response 200** — `FinancialPeriod`. Nothing is written (and `updated_at` does not move) when
  nothing differs.
- **Errors** — 400, 404, 409 `financial_period_exists` when the new end date is taken

### Delete and restore

- `DELETE /stocks/{stockId}/financials/periods/{periodId}` -> 200 `{ snapshot: FinancialPeriod }`
- `POST /stocks/{stockId}/financials/periods/restore` `{ entry: FinancialPeriod }` -> 201 with the
  ids, times and sources kept. 409 `financial_period_exists` if that key was filled meanwhile,
  409 `financial_period_limit`, 404 when the stock is gone ([FR-013](requirements.md#fr-013))

### Import preview

- **Method / Path** — `POST /stocks/{stockId}/financials/import/preview` (multipart; text fields
  before `file`)
- **Request fields** — `format` (`csv` | `json`, or taken from the file extension), `scale`
  (`1` | `1000` | `1000000`, default `1`); for CSV, `statement`, `frequency` and `currency`
  (default the stock's)
- **Response 200**

```json
{ "periodsAdded": 2, "valuesAdded": 30, "valuesUnchanged": 4,
  "valuesChanged": [ { "statement": "income", "frequency": "annual", "periodEnd": "2024-11-29",
                       "lineItem": "totalRevenue", "from": "21505000000.0000", "to": "21505000000.0000",
                       "fromSource": "provider" } ],
  "currencyChanged": [],
  "warnings": [ { "code": "unknown_line_item", "row": 7, "text": "Deferred Revenue" },
                { "code": "ttm_column_skipped", "column": 2 } ],
  "errors": [ { "code": "bad_number", "row": 4, "column": 3 } ] }
```

- **Errors** — 400 `validation_failed` (options); 404; 413 `file_too_large`; 422 `file_unreadable`
  (not UTF-8, bad CSV, bad JSON with line and column), `file_too_many_values` (over 1,000),
  `file_empty`

### Import confirm

- **Method / Path** — `POST /stocks/{stockId}/financials/import` (the same fields and file)
- **Behaviour** — re-reads the file, then does everything in one transaction under
  `lockFinancials`: create the missing periods, and for each value in the file apply
  `mergeValues(stored, incoming, 'manual')`, so the value is replaced and becomes `manual`.
  A value missing from the file is left alone. A row with errors means nothing is written: 422
  `import_has_errors` with the same `errors`. Exceeding the limits is 409
  `financial_period_limit` ([FR-010](requirements.md#fr-010),
  [FR-011](requirements.md#fr-011)).
- **Response 200** — `{ periodsAdded, valuesAdded, valuesChanged: number, valuesUnchanged }`

### Templates

- `GET /financials/template.csv?statement=income` (authenticated) -> the header row plus one row
  per line item with its English name
- `GET /financials/template.json` -> an example of every statement and frequency with empty
  values

### Existing routes changed

- `GET /exports/backup.json` is `BackupV10` (`formatVersion: 10`). It adds `financials`, ordered
  by stock id, statement, frequency, then `periodEnd` descending, with values and sources and no
  user id ([FR-015](requirements.md#fr-015)).
- `DELETE /stocks/{id}` is unchanged; the cascade removes the financials
  ([FR-016](requirements.md#fr-016)).

## Web

- **Placement** — a full-width card below the stock page grid. The table needs width that the
  two-thirds column does not give at 1024 px.
- **Address** — `fin` (`income` default, not written; `balance`, `cashflow`) and `freq` (`annual`
  default, not written; `quarterly`), written with `replace`. A bad value gives a note and the
  default. The stock routes already use `revalidateUnlessQueryOnly`, so a switch reads nothing.
- **Table** — the shared `DataTable` with no pages and no Columns menu, like the pinned-only
  tables of data-tables T-005. The `lineItem` column is pinned. There is one column per period of
  the chosen statement and frequency, newest first. The columns are memoised on the period ids,
  the language and the view. Each period header carries its menu (Edit, Delete) with
  `data-period-menu`. Margin rows follow the income items, set apart and in italics. A
  `provider` value carries a small marker; none exists in v1.0, but the marker is built and
  tested.
- **Formatting** — `formatThousands` divides money and shares by 1,000, half up, with no
  decimals, and wraps a negative in a minus sign. `perShare` items show 2 decimals. The line above
  the table names the currency and "in thousands" (FR-005). Mixed currencies across periods show
  the currency in each column header instead.
- **Dialogs** — `PeriodDialog` lists the statement's line items as text inputs (`inputMode`
  `decimal`), validates with the domain schema and sends only the changed values in a PATCH.
  `FinancialsImportDialog` calls the API directly with `FormData`, as `ImportWizard` does. It
  keeps the chosen `File` and re-sends it on confirm, and saves the templates through
  `api.download` + `saveFile`.
- **Focus and Undo** — follow the Thesis panel. After a save, focus goes to the period's menu
  button once the re-read is in. After a delete it goes to the neighbour period, or to the section
  heading. Undo lasts 5000 ms and submits `restore-period` with the snapshot.

## Key Decisions

| Decision | Options Considered | Chosen | Rationale |
|----------|-------------------|--------|-----------|
| ADR-001: Value storage | One wide table with a column per line item; JSONB per period; a period table plus a value-row table | A period table plus one row per value | The source sits per value ([FR-004](requirements.md#fr-004)) without doubling the columns. Absent and zero stay distinct. v1.1 can add a key without a migration |
| ADR-002: Allowed keys | DB CHECK on the key list; domain only | The domain `FINANCIAL_LINE_ITEMS` enforced in the service; the DB checks only the key's shape | A list change ([OQ-1](requirements.md#oq-1)) is a domain edit, not a migration. The API is the only writer |
| ADR-003: Keys and names | Our own keys; Yahoo's `fundamentalsTimeSeries` keys | Yahoo's keys, with Yahoo's English display names as our English names | v1.1 maps one to one ([NFR-005](requirements.md#nfr-005)), and a table copied from Yahoo imports without editing |
| ADR-004: Manual wins | Last write wins; per-value source with a merge rule | `mergeValues(stored, incoming, source)` in the domain: `manual` always writes; `provider` writes only over an absent or `provider` value | One pure, tested rule, used by import now and by the fetch in v1.1 |
| ADR-005: JSON numbers | Strings only; numbers through `JSON.parse` (doubles); numbers from the source text | Strings, or numbers read from the reviver's `context.source` | People write numbers in JSON. A double would round `16.70` or a large revenue silently, which breaks [NFR-004](requirements.md#nfr-004). Node 24+ has `context.source` |
| ADR-006: Read shape | One request per statement and frequency; everything at once | Everything for the stock at once | The maximum is 360 periods of about 15 values (about 350 KB uncompressed at worst), and a switch must send no request ([FR-007](requirements.md#fr-007)) |
| ADR-007: Concurrency | Rely on the unique index; row lock on the stock; advisory lock per stock | `lockFinancials`: an advisory transaction lock per stock | The limit count and the import's multi-period write need serialising; the lock does not block other stock writes. Same pattern as `lockChains` |
| ADR-008: Import path | Through `/import-export` and its wizard; a dialog on the stock page | A dialog on the stock page, with its own preview/confirm routes, reusing the multipart plugin and `csv-parse` | Requirements default (one stock per file). Keeps the stock import untouched |
| ADR-009: Edit granularity | Inline cell editing; a per-period dialog | A per-period dialog | Accessible by keyboard and at 360 px, one PATCH per save, and it matches the other dialogs in the app |
| ADR-010: Section loading | Await in the loader; stream | Stream, unawaited, next to Thesis and Relations | A financials failure never reaches `RouteError` |
| ADR-011: Provider seam (v1.1, not built) | Call `yahoo-finance2` from the service; a port | `integrations/financials/` with port `FinancialsProvider { fetch({ market, ticker }) }`, a `yahoo` adapter (symbol `TICKER` for US with `.` -> `-`, `TICKER.BK` for TH, `fundamentalsTimeSeries` with `type` annual and quarterly and `module` financials, balance-sheet and cash-flow), a fake and a contract suite | Follows the integration rule. The library is unofficial, so it must be swappable, and only the ticker leaves the API |

## Dependencies

- **Zod, Drizzle on `pg`, Fastify, `@fastify/multipart`, `csv-parse`, shadcn `Dialog`,
  `AlertDialog`, `ToggleGroup`, `Input`, sonner, the shared `DataTable`** — all are already in the
  repo. No new package in v1.0.
- **v1.1 only:** `yahoo-finance2` (v3, server-only, exact pin), behind the port.

## Risks and notes for the plan

- `BackupV10` changes the backup version asserted in the export tests and the `Backup` alias.
- `SECRET_KEYS` gaining `value` and `values` may redact other log fields named `value`. Check the
  log tests (`TC-A-1104` and others) still read what they need.
- The stock page gets taller. The E2E 360 px and axe walkers need new states (`FIN_STATES`: empty,
  income annual, balance quarterly, mixed currency, add dialog, edit dialog, import review with
  errors, delete confirm).
- Test ids are `TC-U/A/C/E-26xx`. A `pnpm test:report:fin` script and a `quick-map.json` entry
  (`features/financials/` -> `fin-*`) come with the automation task.
- NFR-001 timing tests go in the API quiet pass (`*.timing.test.ts`) and in `TIMING_FILES` for
  the web switch.
