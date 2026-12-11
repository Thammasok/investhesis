---
version: 1.0
status: active
date: 2026-12-11
requires: dev-plan.md
---

# Test Cases: Financials

Designed for T-009 and automated in T-010. Sources: [requirements.md](requirements.md) (FR-001..FR-017, NFR-001..NFR-005),
[design.md](design.md), [ux-design.md](ux-design.md) and the TDD contracts `TC-U-2600..2643` inside [dev-plan.md](dev-plan.md)
(T-001..T-008). Those unit cases are **not repeated** here. This file adds the `TC-A-` (database, API, scripts), `TC-C-`
(web component, jsdom) and `TC-E-` (Playwright) cases of the 26xx range. Every test title starts with its id. Ids with the same
number but a different letter are different cases. Series used here: `TC-A-2650..2699`, `TC-C-2650..2692`, `TC-E-2650..2685`.
The reference fixtures are the owner's three files `docs/resources/ADBE_{income_statement,balance_sheet,cash_flow}.json`
(copied to `packages/domain/src/fixtures/financials/`).

Each row below carries its **Level** (the section it is in, plus the `Level` column for the three kinds of `TC-A-`), its
**Input** and **Preconditions** (one column), its **Expected output**, and the **Mock needed**.

## Step 0: System under test

| Part | What it is | Boundary |
|---|---|---|
| Domain | `financials.ts` (kinds, starter trees, limits, `FinancialPeriodInput/Patch`, `marginsOf`, `mergeValues`, `scaleValue`, `mergeTree`, `normaliseFileTicker`), `financials-file.ts` (`readStatementJson`, `readStatementCsv`), `BackupV10` | pure; its cases are `TC-U-2600..2615` and are the oracle of the rules below |
| Database | `*_financials.sql`: `app.financial_line_items`, `app.financial_periods`, `app.financial_values`, CHECKs, two partial unique indexes, composite FKs with cascade, RLS on with no policy | Postgres through Drizzle typings (`schema.drift.test.ts`), local Supabase |
| API | `modules/financials/`: `GET /stocks/{id}/financials`, `POST|PATCH|DELETE /stocks/{id}/financials/periods[/{pid}]`, `POST .../periods/restore`, `POST .../import/preview`, `POST .../import`, `GET /financials/template.json|.csv`; `modules/exports` `BackupV10`; `plugins/multipart.ts` per-route `files: 3`; `lib/logger.ts` redaction | `buildTestApp` on the real database, `app.inject`; `deps.now` for the clock; `AppDeps.financialsRepo` as the fault seam |
| Web | `features/financials/` (`FinancialsSection`, `FinancialsPanel`, switches, `FinancialsTable`, `PeriodDialog`, `PeriodDeleteDialog`, `FinancialsImportDialog`, `financials-model.ts`, `financials-actions.ts`), the fourth entry of `STOCK_TABS`, `DeleteStockDialog` count, the `financials` catalogue (en, th) | Vitest + Testing Library with `StubApi`; no network |
| E2E | the same through a real browser, API and database | Playwright, Chromium, supabase-mode pair, `apiAs` to seed and read back, `e2e/lib/fin.ts` |

Inputs: statement files (JSON or CSV, 1 to 3, at most 1 MB each, at most 5,000 values), period bodies (statement, frequency,
`ttm` or `periodEnd`, currency, label, `values` of decimal strings), address parameters `tab`, `fin`, `freq`, the form's scale,
currency, statement and frequency.
Outputs: `FinancialsRead` (columnar), snapshots, preview and confirm totals, problem bodies with codes, `BackupV10`, the table on
screen, toasts and focus.
Invariants:

- I-1 an absent value has no row; zero is a stored value; a value is an exact decimal string, never a float.
- I-2 a stock has at most one TTM and one dated period per end date, per statement and frequency.
- I-3 a value written by an import or an edit is `manual`; a `manual` value is never replaced by a `provider` value.
- I-4 an import, a save, a delete and a restore are atomic.
- I-5 the screen never sends a request for a tab, statement, frequency or expand change.
- I-6 no value, label, note, file text or file name reaches a log line, and v1.0 makes no outbound call.
- I-7 a user reads and writes only their own rows.

Out of the SUT: Yahoo or any provider (v1.1), computing TTM, hand editing of line items, charts, Radix and React Router
internals, and the other tabs' content (their slices stay green; only the tab list and the Delete stock sentence are touched).

## Step 1: Business flow

1. **Read.** Investor opens `/stocks/:id?tab=financials`: income statement, annual, rows collapsed, TTM first then newest first,
   unit and source line, margin rows. Expands a row or all rows, switches statement or frequency: no request, address updated.
2. **Import.** Investor opens Import, chooses the three ADBE files, previews (counts, errors, changed values), confirms: one
   transaction, toast, the tab re-reads and shows the first imported statement.
3. **Re-import.** Same files again: nothing added; an edited file: the review lists the changed values; confirm replaces them
   as `manual`; values absent from the file stay; the TTM column is replaced as a whole.
4. **Enter by hand.** Empty statement: Add period (dated or TTM), values by label search over the stock's tree or the starter tree.
5. **Correct.** Edit one period: change, clear or fill values; nothing changed means nothing sent.
6. **Remove.** Delete one period (or TTM) with a confirm; Undo for 5 s restores it identically, also after a tab switch.
7. **Keep.** The JSON backup carries trees, periods, values, sources and provenance; deleting the stock deletes them and the
   Delete stock dialog counts them from any tab.
8. **Exceptions.** Wrong stock's file, two files for one statement, bad number or period header, unreadable file, too large,
   too many files or values, a period or item over its limit, a taken period, a conflict between two windows, a failed read.

### Decision table: what an import confirm writes for one value (oracle for `TC-A-2680`, `2682`, `2683`, `2684`)

`stored` is what the database holds before; `file` is the value in the file for the same period and item. Rows D1..D8 are for a
dated period; D9..D11 for the TTM period.

| # | Period | stored | file | Result | Source after | In preview |
|---|---|---|---|---|---|---|
| D1 | dated, new | no row | `1500` | row written | manual | `valuesAdded` |
| D2 | dated | `1500` manual | `1500` | untouched, `updated_at` kept | manual | `valuesUnchanged` |
| D3 | dated | `1500` manual | `1600` | replaced | manual | `valuesChanged` `{ from: 1500, to: 1600, fromSource: manual }` |
| D4 | dated | `1500` manual | `null` | untouched | manual | not counted |
| D5 | dated | `1500` manual | period key absent from `values` | untouched | manual | not counted |
| D6 | dated | `1500` provider (SQL) | `1500` | rewritten as manual (the file is a manual write) | manual | `valuesChanged` with `fromSource: provider`, or `valuesUnchanged` if the oracle of `TC-U-2605` says same value keeps source: **pin the domain's answer** (G-4) |
| D7 | dated | `1500` provider | `1600` | replaced | manual | `valuesChanged` `fromSource: provider` |
| D8 | dated | `0` manual | `null` | untouched (zero is a value) | manual | not counted |
| D9 | TTM | TTM period with items a, b | TTM with item a only | TTM replaced as a whole: b removed (G-5) | manual | `ttmReplaced: 1` |
| D10 | TTM | none | TTM column | TTM period created | manual | `periodsAdded` +1 |
| D11 | TTM | TTM with a, b | file has no TTM | TTM untouched | manual | no change |

### State transition of an import dialog (oracle for `TC-C-2679..2682`)

| From | Event | To | Effect |
|---|---|---|---|
| files (none) | choose 1 to 3 files | files (chosen) | each file named with its statement (JSON) or a statement picker (CSV) |
| files | choose a 4th file | files | refused with "Choose up to 3 files"; the three stay |
| files | Preview | previewing | all files sent; Preview `aria-disabled` |
| previewing | 200, no errors | review | focus on the summary |
| previewing | 200 with errors | review (blocked) | Import `aria-disabled` with its reason |
| previewing | 413, 422, 400 or network failure | files | `Alert` in the step; nothing changes |
| review | Back | files | files and options kept, focus on Files |
| review | Import | importing | the same `File` objects re-sent |
| importing | 200 | closed | toast, re-read, view moves to the first imported statement, focus on the card heading |
| importing | 409, 422, network | review | `Alert`; nothing written; dialog stays |

## Step 2: Field specification

| Item | Value |
|---|---|
| Statements | `income`, `balance`, `cashflow`; file names `Income Statement`, `Balance Sheet`, `Cash Flow` |
| Frequencies | `annual`, `quarterly` |
| Period | `ttm: true` with no `periodEnd`, or `ttm: false` with `periodEnd` real, from `1900-01-01` to today |
| Currency | `USD` or `THB`, default the stock's trading currency |
| `fiscalLabel` | 1-20 characters, `null` clears |
| `sourceNote` | 1-500 characters |
| Item key | `^[a-z][A-Za-z0-9]{0,119}$`; label 1-200 characters; kind from `kindOfKey` |
| Value | decimal string, up to 4 places, negative allowed, `numeric(28,4)` (24 integer digits), source `manual` or `provider` |
| Limits | 40 annual and 80 quarterly dated periods per stock and statement (TTM not counted), 400 items per stock and statement, 5,000 values per import, 3 files, 1 MB each |
| Address | `tab=financials`, `fin` (`income` default, `balance`, `cashflow`), `freq` (`annual` default, `quarterly`); defaults are not written; `replace` |
| Margins | `gross`, `operating`, `net` over `totalRevenue`, one decimal, half up; absent when a figure is absent or revenue is not positive |
| Undo | 5000 ms |
| ADBE profile | income: 62 items, annual TTM + 4, quarterly TTM + 5, 598 values; balance: 109 items, annual 4, quarterly 5, no TTM, 890 values; cash flow: 61 items, TTM + 4 and TTM + 5, 608 values; together 31 periods, 2,096 values, 232 items, source `https://finance.yahoo.com/quote/ADBE/financials/`, `retrievedAt` 2026-12-11 |

## Step 3: Scenarios and test cases

### Database, API and scripts (`TC-A-2650..2699`)

Mock needed for every row unless it says otherwise: the real local database (`pnpm db:start`), `buildTestApp(userId)` and
`appFor(otherId)` from `apps/api/test/db.ts`, a fresh random user id per file, `seedStock` from `test/seed.ts`, the ADBE fixtures
read from `packages/domain/src/fixtures/financials/`, and `app.inject` with `test/multipart.ts` for imports. `deps.now` is fixed to
`2026-12-11T10:00:00Z` unless a row says otherwise. A fault row uses `AppDeps.financialsRepo`. Test files:
`modules/financials/financials.{routes,cases,import,privacy,atomicity,supabase}.test.ts`, the quiet-pass `*.timing.test.ts`,
`src/db/financials.constraints.test.ts`, `scripts/financials-integration.test.ts`. `ADBE` is a US stock in USD unless stated.

| ID | Level | Scenario | Preconditions and input | Expected output | Covers |
|---|---|---|---|---|---|
| TC-A-2650 | API | read after the ADBE import | the three files imported; `GET /stocks/:id/financials` | 200 `FinancialsRead`; `statements.income.items` 62 in depth-first tree order, balance 109, cashflow 61; `annual.periods` income: TTM first then `2025-11-30`, `2024-11-30`, `2023-11-30`, `2022-11-30`; quarterly: TTM then `2026-08-31` down to `2025-08-31`; balance has no TTM; `values.totalRevenue[0]` is `"25970000000"` (canonical, no trailing zeros), one array entry per period; `provider` is `{}` for every statement; total non-null values 598 / 890 / 608 | FR-001, FR-003, FR-004, NFR-005 |
| TC-A-2651 | API | read of a stock with no financials | `seedStock`, no rows | 200; all three statements have `items: []` and `annual` / `quarterly` blocks with empty `periods` and `values`; no row is written by the read | FR-008 |
| TC-A-2652 | API | auth and ownership on every route | user B's stock `sB`, user A's stock `sA` with a period `pA`; calls as A: GET `sB`, POST period on `sB`, PATCH and DELETE `pA` under path `sB`, restore into `sB`, preview and confirm on `sB`; a malformed id (`not-a-uuid`) and an unknown uuid; no bearer token and a garbage token on all routes including both templates | 404 `not_found` for every cross-user, unknown and cross-stock case (same body for "does not exist" and "is not yours"); 400 for the malformed id; 401 `unauthenticated` without a token; nothing written for B | NFR-002, I-7 |
| TC-A-2653 | API | zero, absent and flags in the read | period with `totalRevenue "0"`, `grossProfit` not set, one value inserted with `source 'provider'` through SQL | `values.totalRevenue[i]` is `"0"`, `values.grossProfit[i]` is `null`; `provider.totalRevenue` is `[]` and the provider item lists the period's index; `"0.0000"` is read as `"0"`, `"-0.5000"` as `"-0.5"` | FR-004, I-1 |
| TC-A-2654 | API | period date boundaries | POST annual income dated periods `1899-12-31`, `1900-01-01`, `2026-12-11` (today), `2026-12-12` (tomorrow), `2025-02-30`, `2025-13-01`, `"2025-1-1"`, `""` and `null` | 400 `validation_failed` at `periodEnd` for `1899-12-31`, `2026-12-12`, `2025-02-30`, `2025-13-01`, `"2025-1-1"`, `""`, `null` (with `ttm:false`); 201 for `1900-01-01` and today. The clock rule for "today" at a Bangkok evening (`now` = `2026-12-11T20:00:00Z`) is open (G-1): the case also posts `2026-12-12` then and pins whatever the service answers, with a comment naming G-1 | FR-014 |
| TC-A-2655 | API | value decimal boundaries | POST with `totalRevenue` of `"1234.5678"`, `"-0.0001"`, `"0"`, `"1234.56789"` (5 places), `"1e5"`, `"+5"`, `" 5 "`, `"1,234"`, `""`, `"abc"`, number `5`, `null`, `true`, `"999999999999999999999999.9999"` (24 integer digits), `"1000000000000000000000000"` (25 digits) | 4 places, `-0.0001`, `0` and the 24-digit value are 201 and read back exactly; the 5-place text, exponent, plus sign, spaces, comma, empty, letters, number, `null` (on POST) and boolean are 400 at `values.totalRevenue`; the 25-digit value is 400 (never a 500 from `numeric` overflow) | FR-004, NFR-004 |
| TC-A-2656 | API | text fields and strict body | POST with `fiscalLabel` of 20 and 21 characters and `""`; `sourceNote` 500 and 501; `currency` `"EUR"`, `"usd"`; unknown key `foo`; `ttm:true` with `periodEnd`; `ttm:false` without `periodEnd`; `statement:"equity"`; `frequency:"monthly"`; Thai text in the label (20 code points of a Thai string, one with combining marks counting by code point) | 20 and 500 are 201; 21, 501, `""` 400 at the field; `EUR` and `usd` 400 at `currency`; unknown key 400 with the key as the path; the TTM and date combinations 400 at `periodEnd` / `ttm`; bad statement and frequency 400; Thai label counted in code points | FR-002, FR-014 |
| TC-A-2657 | API | period uniqueness (dated and TTM) | an income annual period `2025-11-30` and an income annual TTM exist; POST again: the same end date; a second TTM; the same end date as quarterly; a TTM as quarterly; the same date on the balance statement | same date and second TTM: 409 `financial_period_exists` with `existingId` of the stored one; quarterly, other statement: 201; a TTM in each frequency and statement is allowed | FR-001, FR-014, I-2 |
| TC-A-2658 | API | keys on the stock's tree or the starter tree | stock with no tree, then an imported tree; POST `values` with `totalRevenue` (starter), `dilutedEPS` (starter), a key only in the stock's imported tree, and `notAnItem`; also a key with a bad pattern (`Total`, `1abc`) | starter keys create their item with the English starter name and the kind of `kindOfKey`; the stock's own keys are accepted; `notAnItem` and bad patterns are 400 at `values.<key>`; nothing written on the 400 | FR-003, FR-012 |
| TC-A-2659 | API | period limits | income annual: 39, 40 then a 41st dated period, then a TTM; income quarterly: 79, 80, then 81st; balance annual and income quarterly stay empty while income annual holds 40 | 40th is 201; 41st 409 `financial_period_limit` with `limit: 40`; the TTM is 201 (not counted); quarterly 80th 201, 81st 409 with `limit: 80`; the other statement and frequency are unaffected | FR-014 |
| TC-A-2660 | API | line-item cap on create | a stock with 400 items on income, POST a period with a starter key that is not in the tree; with 399 items the same POST | at 400 items: 409 `line_item_limit` and nothing written (code named by the import contract; see G-7); at 399 the POST is 201 and the stock holds 400 items | FR-014 |
| TC-A-2661 | API | patch semantics | period with `totalRevenue "100"`, `grossProfit "40"`, `fiscalLabel "FY25"`; PATCH `{ values: { totalRevenue: "120", grossProfit: null, newKey: "5" } }`; PATCH `{ fiscalLabel: null }`; PATCH `{ currency: "THB" }`; PATCH `{}`; PATCH with the same values | 200; `totalRevenue` 120 `manual`, `grossProfit` removed (no row), `newKey` 400 if on neither tree; an absent key keeps its value; `fiscalLabel` null clears; `{}` and identical values: 200 and `updated_at` unchanged (nothing written); every changed value has `source manual` and `value.updated_at` moved | FR-012, I-3 |
| TC-A-2662 | API | patch of the period itself | dated period `2025-11-30` and another `2024-11-30`; TTM period; PATCH dated `periodEnd` to `2024-11-30`, to `1899-12-31`, to tomorrow, to `2023-11-30`; PATCH the TTM with `periodEnd`; PATCH a missing period | taken date 409 `financial_period_exists` naming the other; bad dates 400; `2023-11-30` 200 and the values stay with the period; TTM with `periodEnd` 400; missing period 404 | FR-012, FR-014 |
| TC-A-2663 | API | delete and restore identity | ADBE income `2025-11-30` annual with its 58 values, `sourceNote`, `retrievedAt`; DELETE, then POST restore `{ entry: snapshot }` | DELETE 200 `{ snapshot }` with every value, source and provenance, and the period gone from the read; restore 201 with the same id, `createdAt`, `updatedAt`, sources and provenance; the read equals the one taken before the delete, byte for byte | FR-013, I-4 |
| TC-A-2664 | API | restore conflicts | after a delete: (a) POST a new period on the same date, then restore; (b) fill the limit (40) then restore a 41st; (c) delete the stock then restore; (d) restore the same snapshot twice; (e) a snapshot whose item key is missing from the tree; (f) a snapshot edited to carry user B's stock id or an unknown key `values` entry | (a) 409 `financial_period_exists`; (b) 409 `financial_period_limit`; (c) 404; (d) the second 409; (e) 201 and the item is added again at the end of the top level with the snapshot's key; (f) 400 or 404, never a write into another stock; nothing written on any refusal | FR-013, FR-014 |
| TC-A-2665 | API | preview of each ADBE file alone | preview each of the three files with the default form fields | per file: `statement` income / balance / cashflow; income `frequencies ["annual","quarterly"]`, `periodsAdded 11` (TTM + 4 and TTM + 5, both TTMs counted), `valuesAdded 598`, `itemsAdded 62`; balance `periodsAdded 9`, `valuesAdded 890`, `itemsAdded 109`; cashflow `periodsAdded 11`, `valuesAdded 608`, `itemsAdded 61`; `valuesChanged []`, `errors []`, warnings empty or only `unknown_field` | FR-010 |
| TC-A-2666 | API | preview of the three together writes nothing | the three files in one request, in each of the six orders; count rows of the three tables before and after | `totals` `{ periodsAdded: 31, valuesAdded: 2096, valuesChanged: 0, itemsAdded: 232 }` in every order; top-level `errors []`; the row counts are identical before and after (preview writes nothing) | FR-010 |
| TC-A-2667 | API | file count and size boundaries | preview with 1, 2, 3 files; 4 files; 0 files; one file of exactly 1,048,576 bytes (valid JSON padded with trailing whitespace); one of 1,048,577 bytes; three files of 1,048,576 bytes each; the stock's own `/imports/preview` with 2 files | 1 to 3 files: 200; 4 files: 400 `validation_failed` (the contract), not a stream error or a 500 (G-6); 0 files: 400; 1 MB file accepted; 1 MB + 1 byte is 413 `file_too_large`; three 1 MB files accepted (limit is per file); the stock import route still refuses a second file | FR-009, constraint |
| TC-A-2668 | API | values cap | CSV files adding up to 4,999, 5,000 and 5,001 non-empty values (several statements; one file of 5,001 rows is also covered by the row count) in the preview, and a confirm of 5,001 | 4,999 and 5,000: no top-level error; 5,001: a top-level cross-file error (code pinned by the implementation, G-5), `valuesAdded` still reported, Import blocked; confirm of 5,001: 422 `import_has_errors`, nothing written; absent and `null` cells do not count | FR-009, FR-010 |
| TC-A-2669 | API | file ticker rules | stock `ADBE` (US): files with `ticker` `ADBE`, `adbe`, `MSFT`, `ADBE.BK`, `""`, missing; stock `BRK.B` (US) with `BRK-B`; stock `PTT` (TH) with `PTT.BK`, `PTT`, `ptt.bk` | match after `normaliseFileTicker` passes (`adbe`, `BRK-B`, `PTT.BK`, `PTT`, `ptt.bk`); `MSFT` and `ADBE.BK` for a US `ADBE` per the domain rule `TC-U-2609`: error `ticker_mismatch` naming both tickers and the file, Import blocked; `""` and missing: error (a JSON file without `ticker` is not importable); preview 200 with the error in the file's block, confirm 422 | FR-009, FR-010 |
| TC-A-2670 | API | statement errors | two income files; income + balance + a second balance; a JSON with `statement` `"Equity"`, `""`, missing, `"income statement"` (case); a CSV and a JSON for the same statement | `duplicate_statement` in the top-level `errors` naming both files; `unknown_statement` on the file; the case variant per the domain rule (pin); CSV + JSON for one statement counts as a duplicate; confirm 422 `import_has_errors` with the same errors | FR-010 |
| TC-A-2671 | API | unreadable and empty files | JSON with a syntax error on line 7 column 3; JSON root `[]`; invalid UTF-8 bytes (`0xFF 0xFE` in a CSV); CSV with a BOM; empty file; whitespace-only file; a PNG renamed `.json`; a CSV with an unbalanced quote | syntax: 422 `file_unreadable` with `line: 7`, `column: 3`; root array and bad encoding 422 `file_unreadable`; BOM stripped and read; empty and whitespace-only 422 `file_empty`; the PNG and the quote 422 `file_unreadable`; no error body repeats file text (see `TC-A-2691`) | FR-009, FR-010 |
| TC-A-2672 | API | bad numbers and their paths | an edited income fixture with `annual.items[3].children[1].values["2024-11-30"]` set to `"abc"`, `true`, `{}`, `[]`, `"1,234"`, `"1e5"`, `0.12345` (5 places for a perShare item), `1e400`, and a decimal string `"1234.5"` | the paths read `annual.items[3].children[1].values.2024-11-30`; `"abc"`, `true`, `{}`, `[]`, `"1,234"`, `0.12345` after scaling beyond 4 places are `bad_number` with that path; `"1234.5"` is accepted as a decimal string; the exponent forms follow the domain rule of `TC-U-2613` (pin); one error per bad cell, listed with its place; confirm blocked | FR-010, NFR-004 |
| TC-A-2673 | API | period headers and date range in a file | `periods` `["TTM","2025-11-30"]` plus headers `"2025-13-01"`, `"2025-02-30"`, `"FY2025"`, `"ttm"`, `"2025-11-30T00:00:00Z"`, `"1899-12-31"`, `"1900-01-01"`, `"2026-12-11"`, `"2026-12-12"`, a duplicate header | `bad_period_header` with the path for each bad header; `1899-12-31` and tomorrow are errors; `1900-01-01` and today are valid; a repeated header is an error; a `values` key that is not in `periods` is a warning or an error per `TC-U-2612` (pin) | FR-010, FR-014 |
| TC-A-2674 | API | tree and field errors, warnings | items with a missing `key`, missing `label`, key `Total` (capital), key of 121 characters and of 120, label of 200 and 201 characters, the same key twice in one tree, the same key in annual and quarterly, an unknown top-level key and an unknown item key | errors for missing key and label, bad pattern, 121-character key, 201-character label and the repeat within one frequency; 120-character key and 200-character label pass; the same key in both frequencies passes; unknown keys are `unknown_field` warnings and are ignored; all errors carry their JSON path | FR-003, FR-010 |
| TC-A-2675 | API | units | the income fixture with `units.default` `thousands`, `millions`, `billions`, `units`, `ones`, `"dollars"`; with no `units` and form scale `1`, `1000`, `1000000`; `units.shares` `"thousands of shares"` and `"shares"` | `thousands` multiplies money by 1,000 (`"25970000000"`), `millions` by 1,000,000, `billions` by 1,000,000,000, `units` and `ones` by 1; `perShare` and `ratio` items are never scaled (`dilutedEPS "16.7"`, `taxRateCalculated "0.22"`); shares scale by `units.shares` (`dilutedWeightedAverageSharesOutstanding "406750000"` for thousands of shares); no `units` uses the form scale; `"dollars"` is the open case (G-5): pin the answer, error or warning with fallback | FR-003, FR-009 |
| TC-A-2676 | API | exact numbers end to end | a file with `8909380.86` (thousands), `16.7`, `0.1`, `0.2`, `123456789012345678` (beyond 2^53) and `-0` | stored `"8909380860"`, `"16.7"`, a value of `"123456789012345678000"` (scaled and exact), `-0` stored as `"0"`; the sum of two stored values read back is exact (no float drift such as `0.30000000000000004`); the same result for a decimal-string value; the read returns canonical decimals | NFR-004, ADR-005 |
| TC-A-2677 | API | CSV with a tree, a Yahoo copy and cells | CSV `key,label,parent,TTM,2025-11-30,2024-11-30` with rows from design.md (`"25,970,000"`, `(1,234)`, `-`, `--`, empty, `1,234.56`, `12abc`); a label-only CSV copied from Yahoo (`,Total Revenue,,25970000,...`); a row whose label matches a stored item by folded label (`  total   REVENUE`?) and one with no match; headers `M/D/YYYY` (`11/30/2025`, `1/5/2026`, `13/1/2026`) | `"25,970,000"` and `(1,234)` read as 25970000 and -1234 (scaled by the chosen unit); `-`, `--` and empty are absent; `12abc` is a cell error with its row and column; a label-only row matches the stored or starter item by folded label (case and outer spaces only), else gets a camelCase key made from the label; `11/30/2025` is 2025-11-30, `1/5/2026` is 5 Jan 2026 (M/D), `13/1/2026` is `bad_period_header`; a repeated period column is an error | FR-009, FR-010 |
| TC-A-2678 | API | CSV form fields and the part limits | CSV preview without `statement`, without `frequency`, with a bad `scale` (`7`), `currency` `EUR`; three CSV files with `csv.0.statement`, `csv.0.frequency` ... `csv.2.frequency` plus `scale` and `currency` (8 fields, 11 parts) | missing or bad fields are 400 `validation_failed` at the field; the three-CSV request at the maximum number of fields and parts (the multipart `fields: 10` and `parts: 12` limits) is accepted; adding one more field makes the stock import's limits the next boundary (G-10) | FR-009, constraint |
| TC-A-2679 | API | limits met by a file | stock with 40 annual income periods, import a file adding a 41st dated annual period and, separately, a file adding a new TTM; a stock with 399 items importing a file adding two items; 41 annual periods in one file | the 41st dated period: preview error (the file's block) and confirm 409 `financial_period_limit`; the TTM is accepted; 399 + 2 items: error and 409 `line_item_limit`; 41 periods in one file on an empty stock: the same refusal; nothing written | FR-010, FR-014 |
| TC-A-2680 | API | confirm of the three files | confirm the three fixtures on a fresh stock | 200 with the preview's `totals`; DB: 232 items, 31 periods, 2,096 values, every value `manual`; each written period has `source_note` `https://finance.yahoo.com/quote/ADBE/financials/` and `retrieved_at` `2026-12-11T01:24:32.289Z`; currency `USD`; kinds per `kindOfKey`; income TTM exists for annual and for quarterly, balance has none; item parents and positions follow the file | FR-011, FR-002, FR-003 |
| TC-A-2681 | API | re-import of the same files | confirm the three files twice; compare `updated_at` and row counts | second preview `periodsAdded 0`, `valuesAdded 0`, `valuesChanged []`, `valuesUnchanged 2096`, `itemsAdded 0`; second confirm 200; no row's `updated_at` moved; counts unchanged | FR-011, I-3 |
| TC-A-2682 | API | re-import with a changed, a null and an absent value | the income file edited: `totalOperatingProfitLoss` for `2024-11-30` changed; one stored value set to `null` in the file; one period key removed from another item's `values`; one new item added; the decision table rows D3, D4, D5, D8 | the preview lists exactly the changed value as `{ frequency: "annual", period: "2024-11-30", key, label, from, to, fromSource: "manual" }` in full units; `valuesChangedCount 1`; after confirm only that value differs, source `manual`; the `null` and the removed key leave the stored values alone; the new item is added at the place the file gives; `valuesChanged` lists at most 200 entries with the full count in `valuesChangedCount` (a 250-change file shows 200 and 250) | FR-010, FR-011 |
| TC-A-2683 | API | TTM replaced as a whole, TTM on the balance sheet | stored income annual TTM with items a, b; import a TTM with a only; import a file with no TTM; the balance file edited to carry a `TTM` column | rows D9, D10, D11: the TTM period is replaced by the file's TTM (b removed, G-5), kept when the file has none, never counted against the 40; a balance `TTM` column is stored and shown like any other (OQ-1 only decides the UI default, so the API accepts it) | FR-001, FR-011 |
| TC-A-2684 | API | manual wins, provider values | values inserted through SQL with `source 'provider'`; import a file with the same and with a different value; direct DB insert of `source 'x'` | rows D6 and D7: the import writes `manual` over a provider value and reports `fromSource: provider`; no API route writes `provider` in v1.0; the CHECK rejects `'x'`; a manual value is never changed by a provider write (domain `mergeValues`, `TC-U-2605`; here proved at the SQL level with a stored manual value and a simulated provider call through the repository function) | FR-004, I-3 |
| TC-A-2685 | API | tree merge order | stored tree `a, b, c` under the top level with `b` having child `b1`; import a file with `a, x, c, b` where `x` is new, `c` has a new label, `b1` moves to top level and `y` (new) is first under `a`; a key present in annual and quarterly at different places | labels and parents updated from the file; `x` is placed after its previous sibling `a`, `y` first under `a`; stored items not in the file keep their order after the file's items under the same parent; for a key in both trees, the annual tree's place wins; the read's `items` follow the merged depth-first order; positions are consecutive per parent | FR-011, design merge rules |
| TC-A-2686 | API | cycles and bad parents | CSV rows `a` parent `b` and `b` parent `a`; a row whose parent is itself; a parent key that is in no tree; a file that gives a stored item a parent that is its own descendant; deep chain of 7 levels | each of the first four is an error (cycle, self parent, unknown parent, cycle against the stored tree) naming the key and file, Import blocked, confirm 422, nothing written; the 7-level chain is accepted (the ADBE balance sheet nests to 7) | FR-010, `TC-U-2608` |
| TC-A-2687 | API | items missing from the file and frequency-only items | stock with a stored item `legacyItem` not in the new file; the quarterly-only `otherInvestmentIncome`; import annual-only (a file with no `quarterly`) and quarterly-only files | `legacyItem` and its values stay after the file's items; an item that has values only in quarterly is in the tree but its annual column has no row; a file with only `annual` writes no quarterly period and leaves the stored quarterly periods untouched | FR-003, FR-011 |
| TC-A-2688 | API | atomic on failure | fault injected (`financialsRepo`) at: after the tree merge, in the middle of the values batch, at the provenance stamp, at the commit; the same faults for create, patch, delete and restore | 500 `application/problem+json` with a `requestId` and no file or value text; the counts of the three tables and every `updated_at` are exactly what they were before; no half-merged tree, no period without its values | FR-011, NFR-004, I-4 |
| TC-A-2689 | API | concurrency | two `Promise.all` confirms of the three files; two POSTs of the same date; two POSTs at 39 periods; an import beside a DELETE of one of its periods; an import beside DELETE of the stock | the end state equals a single import; exactly one of two same-date POSTs is 201 and the other 409; at 39 exactly one gets 201 and the other 409 `financial_period_limit`; no 500, no duplicate period, no orphan value; the stock delete wins or loses cleanly (404 or a full cascade) | FR-014, ADR-007 |
| TC-A-2690 | API | templates and OpenAPI | GET `/financials/template.json?statement=` `income`, `balance`, `cashflow`, then `csv`; `statement=equity`; no `statement`; no token; re-import the downloaded templates | 200 with `content-disposition`; JSON is Yahoo-shaped with the starter tree and empty values; CSV is the header plus one row per starter item; bad or missing statement 400; no token 401; both templates import with 0 values added and 0 errors (an empty template is a valid file); `/openapi.json` lists the seven financials operations, the templates, the multipart import and `BackupV10` | FR-009 |
| TC-A-2691 | API | log sentinels | sentinels in an item label, a value, `fiscalLabel`, `sourceNote`, file name, file body, and a bad file's text; run every route including failures (400, 404, 409, 413, 422, 500 by fault) with a log stream | no sentinel appears in any log line, including the error serializer and the request log; `SECRET_KEYS` holds `values`, `value`, `label`, `fiscalLabel`, `sourceNote`; the 422 problem body does not echo the file's text; `lib/logger.test.ts` and the existing log-sentinel tests (`theses.logging`, relations and chains privacy) still pass | NFR-002, I-6 |
| TC-A-2692 | API | no outbound call | spy on `globalThis.fetch`, `http.request`, `https.request` and `net.connect` outside the database host; run every route | no outbound call is made by any route in v1.0 (no provider, no telemetry) | NFR-002 |
| TC-A-2693 | API | Supabase tokens | `supabaseEnv` tokens: expired, wrong audience, wrong issuer, `role` anonymous, valid | 401 `unauthenticated` with `WWW-Authenticate: Bearer` for the first four on every financials route and both templates; the valid token reads its own stocks only | NFR-002 |
| TC-A-2694 | API | backup v10 | ADBE (3 files) plus a second stock, user B with financials; `GET /exports/backup.json` | `formatVersion 10`, `BackupV10.parse` passes; `financials.lineItems` ordered by stock id, statement, tree order; `financials.periods` ordered by stock id, statement, frequency, TTM first then `periodEnd` descending; `values: { key: { value, source } }`, `sourceNote`, `retrievedAt`, `fiscalLabel`; no `userId` or `user_id` anywhere; user B's rows absent; a backup with the three files holds 232 items, 31 periods, 2,096 values; the stock CSV export still has its 24 `EXPORT_COLUMNS` unchanged; a row committed mid-export does not appear (one repeatable-read transaction); the backup carries no sentinel in logs | FR-015, NFR-002 |
| TC-A-2695 | API | deleting a stock deletes its financials | ADBE with 2,096 values and a second stock with a period; DELETE ADBE | 204; the three tables hold zero rows for ADBE and the other stock's rows are intact; deleting a stock with no financials is unchanged | FR-016 |
| TC-A-2696 | Database | constraints through SQL | `financials.constraints.test.ts`: insert items with key `Total`, `a`+120 characters, empty label, 201-character label, kind `x`, statement `equity`; periods with `is_ttm` and a `period_end`, not ttm without one, `period_end` `1899-12-31`, `fiscal_label` of 21, `source_note` of 501, currency `EUR`, a second TTM and a second dated period (partial unique indexes); values `numeric` overflow (25 integer digits) and 5 decimals (rounds or rejects: pin), source `x`; a value whose period and item are from different stocks, a cross-user composite FK, a parent key that does not exist (deferred FK at commit), then delete the stock | every bad row fails with its constraint code; 1900-01-01, 24 digits and 4 decimals are accepted; the deferred parent FK allows a batch insert in any order and fails at commit when the parent is missing; deleting the stock cascades to all three tables; `schema.drift.test.ts` agrees with `information_schema` for the three tables | FR-001..FR-004, NFR-004 |
| TC-A-2697 | Script | RLS, grants and the Data API | `scripts/financials-integration.test.ts` (`pnpm test:supabase`): `relrowsecurity` on the three tables, no policy, the `anon` and `authenticated` roles hold no privilege; PostgREST `GET /rest/v1/financial_periods` with the anon key and with a user's access token | RLS on and no policy for all three; the Data API answers 401/403 or an empty schema error for the three tables (the `app` schema is not exposed), for both keys | NFR-002 |
| TC-A-2698 | Script | migration on populated data | same script: reset to the migration before `*_financials.sql`, insert stocks, lists, holdings, theses, trades, portfolios, chains, relations, CEO rows for two users, hash every row of every existing table, apply the migration | the three tables exist and are empty; the hash of every existing table is unchanged; the migration applies once on top of the previous head and `pnpm db:reset` from zero reaches the same schema | NFR-004 |
| TC-A-2699 | API (quiet pass) | read and preview timing | `financials.timing.test.ts` and `financials-import.timing.test.ts` with `vitest.timing.config.ts`: dataset FIN-C (120 items per statement, 10 annual and 20 quarterly periods plus TTM, all three statements, about 9,000 values): 30 reads, then the preview of the three ADBE files together | read p95 under 300 ms (logged); the read body is about 300 KB and below 1 MB; preview of the three files under 1 s (median of 5, logged); both logged with the measured figures | NFR-001 |

### Web component (`TC-C-2650..2692`)

`renderApp(path, stubApi)` with `StubApi`, `makeStock` and the ADBE fixtures turned into a `FinancialsRead` by a test helper
(`finA`, built from `readStatementJson`, the same code path as the API), `emptyApi()` for a stock with nothing. The component
files are `features/financials/*.test.tsx`; the timing row is in `TIMING_FILES`. jsdom has no layout, so widths and overflow
are E2E. Radix Select is a `combobox`; a toggle is an `aria-pressed` button.

| ID | Level | Scenario | Preconditions and input | Expected output | Mock | Covers |
|---|---|---|---|---|---|---|
| TC-C-2650 | Component | the tab list has four tabs | ADBE page; and a stock with no financials, no data at all | `tablist` named "Stock sections" has `Overview`, `Transactions`, `CEO history`, `Financials` in that order; Financials is shown whatever data the stock has; Radix `aria-controls` links to a panel labelled by the tab | `StubApi` | FR-005 |
| TC-C-2651 | Component | deep link and default view | `/stocks/:id?tab=financials` | Financials selected, no note, address unchanged; income statement, annual; columns `TTM`, `2025-11-30`, `2024-11-30`, `2023-11-30`, `2022-11-30` in that order; top rows `Total Revenue`, `Cost of Revenue`, `Gross Profit`, collapsed | `StubApi` | FR-005, FR-007 |
| TC-C-2652 | Component | unit and source line | ADBE annual; a stock with periods in USD and THB; a stock with a non-Yahoo source `https://example.com/x`; periods with no `sourceNote` | "USD · in thousands, except per-share and ratio figures · Yahoo Finance, 11 Dec 2026"; mixed currencies drop the currency from the line and show each header's currency under its date; another host shows as its host; no provenance omits that part; the line is text, not a link | `StubApi` | FR-005 |
| TC-C-2653 | Component | figures and absent cells | `formatFigure` through the table: `25970000000`, `-2791000000`, `1499`, `1500`, `499` (money), shares `406750000`, perShare `16.7`, ratio `0.22`, zero, absent | `25,970,000`, `-2,791,000`, `1`, `2` (half up on thousands), `0`; shares `406,750`; `16.70`, `0.22`; a stored zero shows `0` and an absent cell shows `--` with an sr-only "not set"; negatives with a minus sign; the sign of exactly `-500`/`-1500` rounding is open (G-3) | none | FR-005, FR-004 |
| TC-C-2654 | Component | margin rows | ADBE income annual and quarterly; a period with revenue `0`, a negative revenue, no `grossProfit`, only `operatingIncome` and `netIncome` keys, a loss (net income negative) | Gross, Operating and Net margin rows under a dashed separator, TTM included, e.g. TTM gross `89.3 %`, 2024-11-30 net `25.9 %`; revenue zero or negative, or a missing figure gives `--`; the fallbacks apply (`operatingIncome`, `netIncomeCommonStockholders`, `netIncome`); a loss shows a negative margin with its sign; balance and cash flow have no margin rows | `StubApi` | FR-006 |
| TC-C-2655 | Component | expand and collapse one row | ADBE income annual; click the button named `Expand Total Revenue`; then `Collapse Total Revenue`; keyboard Enter and Space | the child `Business Revenue` appears at depth 1; the button's name and `aria-expanded` flip; each row header has `aria-level` depth + 1; focus stays on the button; leaves have no button but keep its width as space | `StubApi` | FR-005 |
| TC-C-2656 | Component | Expand all and Collapse all | ADBE balance quarterly (109 items); the button | every row with a child opens, `Cash` shows at depth 4, the button reads Collapse all with `aria-pressed true`; again collapses all; hidden when the table is empty; only items with a value in this frequency appear | `StubApi` | FR-005 |
| TC-C-2657 | Component | which items show in a frequency | ADBE income: `otherInvestmentIncome` (quarterly only); a section header `incomeStatementSupplemental` with no values itself; a header whose descendants have values in annual and none in quarterly (construct) | `otherInvestmentIncome` is not a row in annual and is a row in quarterly; a section header shows with empty cells when a descendant has a value, and is not shown when none has; the header has a disclosure button and no figures | `StubApi` | FR-005 |
| TC-C-2658 | Component | expanded rows kept | expand rows on income, switch to Quarterly and back, to Balance sheet and back, to another tab and back | expanded set is kept per statement across frequency and statement switches and across a tab switch (the panel stays mounted); a reload starts collapsed (not in the address) | `StubApi` | FR-005, FR-007 |
| TC-C-2659 | Component | switches write the address | click Balance sheet, Cash flow, Income statement, Quarterly, Annual on `?tab=financials&utm=1&tsort=date` | search is `tab=financials&utm=1&tsort=date&fin=balance`, then `fin=cashflow`, then no `fin`, then `freq=quarterly`, then no `freq`; defaults are not written; other parameters kept; `replace` (history length unchanged); pressing the pressed button is ignored | `StubApi` | FR-007 |
| TC-C-2660 | Component | no request on a switch | count `StubApi` calls around tab open from Overview, three switches, Expand all, and a tab round trip | the call count is unchanged (the loader did not re-run, the stock routes use `revalidateUnlessQueryOnly`) | `StubApi` | FR-007, NFR-001, I-5 |
| TC-C-2661 | Component | bad fin and freq | `?tab=financials&fin=BALANCE`, `fin=equity`, `freq=monthly`, both bad, and `?fin=x` on Overview | default view; one note per bad parameter inside the Financials panel; the address is not rewritten; the note does not appear on Overview nor add a note to another tab; a later valid switch writes and clears the note | `StubApi` | FR-007 |
| TC-C-2662 | Component | `fin` and `freq` kept across tabs | on `?tab=financials&fin=balance&freq=quarterly` click Overview, then Transactions, then Financials | Overview and Transactions clicks remove or rewrite `tab` and keep `fin` and `freq` in the address; coming back shows balance quarterly; the table DOM node is the same (no remount) | `StubApi` | FR-007 |
| TC-C-2663 | Component | empty states | `emptyApi()`; ADBE with the quarterly cash flow removed; a statement with only a TTM | "No annual income statement yet" with Import and Add period in the card (not in the header, each name once); Expand all hidden; the switches stay; a statement with data in the other frequency shows the empty card for this one; TTM only: table shows one column | `StubApi` | FR-008 |
| TC-C-2664 | Component | loading, failure and Retry | the financials promise pending, then rejected 500, then Retry resolves | the switches plus six skeleton rows with `aria-busy`; then `role="alert"` "Couldn't load the financials." with Retry; Retry revalidates and shows the table; the Overview tab still works; `RouteError` is not reached; Delete stock does not state a financial count while loading or failed | `StubApi` | FR-005, ADR-011 |
| TC-C-2665 | Component | column order and headers | ADBE with TTM; a stock whose block has no TTM; fiscal labels `FY2025`; a TTM `fiscalLabel` | TTM first then end date descending; header shows the end date (as a `time`) and the fiscal label; TTM header reads "TTM"; no TTM column for balance | `StubApi` | FR-005 |
| TC-C-2666 | Component | the provider marker | one period whose item `provider` lists its index | that cell shows a dot with sr-only "from provider"; other cells none; there are none in v1.0 data | `StubApi` | FR-004 |
| TC-C-2667 | Component | table semantics | ADBE income | the table is a `region` named by the caption "Annual income statement, ADBE" (the caption names the statement, frequency and ticker, and follows the switches); row headers are `th scope="row"`; a truncated label has its full text in `title`; the tab stop on the box exists only while it overflows | `StubApi` | NFR-003 |
| TC-C-2668 | Component | the period menu | the header menu of `2025-11-30` and of TTM | trigger named "Actions for 2025-11-30" / "Actions for TTM"; items Edit and Delete; the menu opens by keyboard; closing returns focus to the trigger | `StubApi` | FR-012, FR-013 |
| TC-C-2669 | Component | Add period dialog fields | open Add period on Balance sheet quarterly; then on income with a TTM already stored | statement and frequency preset from the screen; Ending date is the default with `max` = today; TTM option disabled with its reason when one exists; currency defaults to the stock's (THB for a TH stock); label `maxLength` 20; helper text "Values in full units, not thousands"; Esc closes and focus returns to the opener | `StubApi` | FR-012 |
| TC-C-2670 | Component | Add period validation | end date `2026-12-12`, `1899-12-31`, today, `1900-01-01`; a taken date `2025-11-30`; value texts `1234.56`, `-1200`, `1234.5678`, `1.23456`, `1e5`, `12abc`, `1,234` | tomorrow and 1899 show an error on Period; today and 1900-01-01 submit; a taken date shows "2025-11-30 is already there. Edit it instead." before any request; a taken TTM shows "This statement already has a TTM column. Edit it instead."; 4 places pass; 5 places, exponent, letters and comma show "Enter a number, for example 1234.56 or -1200"; focus moves to the first field with an error | `StubApi` | FR-012, FR-014, FR-004 |
| TC-C-2671 | Component | Add period submit | fill `totalRevenue` and clear another, then Add period | the action receives `intent add-period` with a JSON body holding only non-empty values as strings, `ttm` or `periodEnd`, currency and label; on 201 the dialog closes, a toast shows, the table re-reads and focus goes to the new period's menu or the heading | `StubApi` | FR-012 |
| TC-C-2672 | Component | Edit period dialog | open Edit on `2025-11-30`; change one value, clear one, fill one empty; then a no-change save | statement and frequency shown as text; stored values shown in full units (`23769000000`); the dialog opens on the first item with a value; the body sends only the changed values, `null` for the cleared one; an untouched save sends nothing and toasts "No changes to save"; Ctrl/Cmd+Enter submits; focus returns to `data-period-menu=<id>` after the re-read | `StubApi` | FR-012 |
| TC-C-2673 | Component | search inside the dialog | type `cash` in Find; a text with no match; clear | the list filters by label and keeps each match's ancestors as context; "No line item matches" when none; section headers are text without an input; clearing restores; a failed submit clears the search and focuses the first error | `StubApi` | FR-012 |
| TC-C-2674 | Component | starter tree for a new stock | `emptyApi()`; Add period on income, then in Thai | the list is the starter tree (top level items of `STARTER_TREES.income`), with English names, Thai names in Thai; after save the stock's read holds the items with the English name | `StubApi` | FR-003, FR-017 |
| TC-C-2675 | Component | server problems in the dialog | action answers 409 `financial_period_exists`, 409 `financial_period_limit`, 400 at `values.totalRevenue`, 404, 500, network failure | each is worded in the dialog: taken period on the Period field, limit message with its number, the value error on its field, "no longer exists" on 404, an `Alert` on 5xx and network; the Save button uses `aria-disabled` while busy and spinners have `motion-reduce:animate-none` | `StubApi` | FR-014 |
| TC-C-2676 | Component | Delete period confirm | open Delete on `2025-11-30` of ADBE income, then on the TTM | `AlertDialog` "Delete the 2025-11-30 annual income statement?" / "Delete the TTM annual income statement?", body "Its 58 values are deleted..." (the count is that period's value count); Cancel has initial focus; Delete uses `SOLID_DESTRUCTIVE_LIGHT`; Esc cancels and focus returns to the menu | `StubApi` | FR-013 |
| TC-C-2677 | Component | Undo and its time limit | confirm Delete; fake timers at 4,999 ms and 5,001 ms; press Undo | toast "Period deleted" with Undo; Undo at 4,999 ms submits `restore-period` once with the snapshot DELETE returned and the period is back; at 5,001 ms the toast is gone and no restore is sent; a failed restore (409) shows its problem and no second submit | `StubApi` | FR-013 |
| TC-C-2678 | Component | Undo after a tab switch | delete a period, switch to Overview (and with a dialog open: navigate through the router), press Undo | one restore; the period is back on Financials; no focus moves into a hidden panel; an open Period dialog survives the switch with its typed values | `StubApi` | FR-013, stock tabs R-5 |
| TC-C-2679 | Component | the Delete stock sentence | ADBE with 31 periods, 3 thesis entries, 2 relations; More, Delete on each of the four tabs; a stock with 0 periods; the financials read loading, then failed | "This also deletes its 31 financial periods" (all statements, frequencies and TTM counted) joins the thesis and relations sentences on every tab; left out when 0, loading or failed; wording singular for 1 (`_one`) | `StubApi` | FR-016 |
| TC-C-2680 | Component | import dialog, files step | choose the three fixtures; remove one; choose a 4th; choose a CSV; Templates | each JSON file shows its statement; a 4th is refused with "Choose up to 3 files" and the three stay; remove buttons are named "Remove <file>"; the CSV options (statement, frequency, unit, currency) appear only with a CSV; the template buttons call `api.download` and `saveFile`, `aria-disabled` while busy | `StubApi` (`DOWNLOAD /financials/template.json`) | FR-009 |
| TC-C-2681 | Component | import dialog, review | preview answers the three-file totals | the summary "31 new periods · 2,096 new values · 0 changed · 232 new rows"; per-file blocks collapsible (first open); focus on the summary (`tabIndex -1`); Back returns with files and options kept and focus on Files | `StubApi` | FR-010 |
| TC-C-2682 | Component | review with errors and changes | preview with a `ticker_mismatch`, 60 errors, 250 changed values (200 listed), warnings | errors listed first, at most 50 plus "and 10 more", each with its file and place; the mismatch reads "this file is for MSFT, not ADBE"; Import is `aria-disabled` with its reason in `aria-describedby` and does not submit; changed values grouped by statement, frequency and period, shown in thousands, at most 200 per file with "and 50 more", `→` `aria-hidden` and sr-only "from X to Y"; warnings collapsed | `StubApi` | FR-010 |
| TC-C-2683 | Component | confirm the import | Import after a clean review; then with a 422, a 409 and a network error | `FormData` holds the text fields first then the same `File` objects in the same order; on 200 the dialog closes, toast "Imported 31 periods · 2,096 values", the tab re-reads, the view moves to the first imported statement and frequency, focus on the card heading once the re-read is in; on failure an `Alert` in the step and the dialog stays | `StubApi` | FR-011 |
| TC-C-2684 | Component | the Thai screen | `renderInThai` on the filled tab, every dialog and the empty card | texts, switches, unit line ("พัน"), source line, empty state, dialogs, toasts and starter-tree names are Thai; file labels stay as stored (English) in the table body; `expectNoEnglish` passes on everything except the table's label cells; numbers are Arabic digits, dates CE; the tab label is `งบการเงิน` | `StubApi` | FR-017 |
| TC-C-2685 | Component | catalogues and the literal scan | `financials` and `stocks` modules in en and th; `literal-scan` over `features/financials/`; `typed-keys` | the same keys and shape in both languages (plurals `_one`/`_other` in en and `_other` in th); every starter-tree item has a Thai name; the scan finds no literal in the folder; `Financials` tab label, `financial periods` count and bad-value notes exist in both | none | FR-017 |
| TC-C-2686 | Component | text is text | labels `<img src=x onerror=alert(1)>`, `=HYPERLINK("x")`, `**bold**`, `[link](http://x)`, a 10,000-character label, RTL and combining marks; `financials-static.test.ts` scans the folder | rendered as text; no element created from a label; the long label is cut in the cell with its text in `title`; the scan finds no `dangerouslySetInnerHTML`, `innerHTML` or markdown library in `features/financials/` | `StubApi` | NFR-004 |
| TC-C-2687 | Component | stable columns and focus | focus a disclosure button, press Enter, then switch frequency and back | the focused button keeps focus after expanding (no remount: columns are memoised on period ids, language and view); the period menu keeps focus when a row opens | `StubApi` | NFR-003 |
| TC-C-2688 | Component | `STOCK_TABS` and the reader | `STOCK_TABS`, `readStockTab('financials')`, `stockTabSearch(params, 'financials')` | `financials` is the last entry; it is a good value; `?tab=financials` is written by the tab list; Overview removes `tab` and keeps `fin` and `freq`; any other bad value (for example `dividends`) is the bad-tab note | none | FR-005, FR-007 |
| TC-C-2689 | Component | exact-decimal and network guards | `financials-static.test.ts` over `features/financials/` and `packages/domain/src/financials*.ts` | no `parseFloat`, `Number(` or unary plus on a value string, no `toFixed`; no `fetch` outside the import dialog's own calls and the route actions; no outside URL in the catalogue | none | NFR-004, NFR-002 |
| TC-C-2690 | Component | decimals in the dialog stay strings | edit `0.1`, `0.2`, `123456789012345678` and `-0.0001` | the body carries exactly those strings; the dialog shows stored values without float formatting (`decimalForInput` rules) | `StubApi` | NFR-004 |
| TC-C-2691 | Component (timing) | NFR-001 in jsdom | dataset FIN-C (120 items per statement, 10A/20Q + TTM); in a `TIMING_FILES` file; open the tab, switch statement, switch frequency, Expand all, 5 runs each | each redraw under 200 ms (median logged, jsdom is an indicative bound; the real bound is `TC-E-2673`); no request; the render count of a cell is not raised by an expand | `StubApi` | NFR-001 |
| TC-C-2692 | Component | ids of existing tests are updated | the tab tests that named three tabs and `tab=financials` as bad | see "Existing tests that change" below; this case is the check that those updates are done: the whole of `stock-tabs-*.test.tsx` passes with four tabs | `StubApi` | design Risks |

### End to end (`TC-E-2650..2685`)

Dataset FIN-A through `seedFinA()` (`e2e/lib/fin.ts`: `ADBE`, the three files imported through the real API); every test signs in its
own user. Helpers: `openFin(page, user, id, search?)`, `statementOf`, `periodHeaders`, `rowOf`, `FIN_STATES`, `apiAs` with
`financials`, `importFinancials`, `addPeriod`, `patchPeriod`, `deletePeriod`, `restorePeriod`. After a click, wait for the real signal
(`aria-pressed`, `aria-selected`, the address through `expect.poll`, the toast), not just the click. Specs:
`e2e/fin-{table,periods,import,privacy,a11y,responsive,keyboard,thai}.spec.ts` and `fin-perf.spec.ts` (new, in `FINAL_SPECS`, G-9).

| ID | Level | Scenario | Preconditions and input | Expected output | Mock | Covers |
|---|---|---|---|---|---|---|
| TC-E-2650 | E2E | the tab, deep link and reload | FIN-A; open `/stocks/:id`, click Financials; reload; open `?tab=financials` in a second context | four tabs, Financials fourth; URL `?tab=financials`; reload and the second context show the same tab and the income annual table | seeded API | FR-005, FR-007 |
| TC-E-2651 | E2E | the default view | FIN-A at `?tab=financials` | columns TTM, 2025-11-30, 2024-11-30, 2023-11-30, 2022-11-30; rows collapsed; `Total Revenue` TTM `25,970,000`; unit and source line "USD · in thousands, except per-share and ratio figures · Yahoo Finance, 11 Dec 2026"; margin rows below the dashed separator | seeded API | FR-005, FR-006 |
| TC-E-2652 | E2E | expand, collapse, Expand all | click the disclosure of Total Revenue; Expand all on balance quarterly | child rows appear and the button state follows; on balance quarterly the first column is 2026-08-31 and `Cash` shows at depth 4; Collapse all restores | seeded API | FR-005 |
| TC-E-2653 | E2E | no request on tab, statement, frequency or expand | `page.on('request')` after load; Overview then Financials, three statements, both frequencies, Expand all, Collapse all | zero `/api/` requests; the address follows `fin` and `freq`; `history.length` unchanged; Back leaves the page (replace) | seeded API | FR-007, NFR-001 |
| TC-E-2654 | E2E | the round trip | `?tab=financials&fin=balance&freq=quarterly`, expand rows, go to Transactions, CEO history, back | `fin`, `freq` and the expanded rows are kept; Overview removes only `tab` | seeded API | FR-007 |
| TC-E-2655 | E2E | bad values | `?tab=financials&fin=equity&freq=monthly` and `?tab=dividends` | defaults and one note per bad parameter inside Financials; `tab=dividends` is the bad-tab note on Overview; addresses are not rewritten | seeded API | FR-007 |
| TC-E-2656 | E2E | margins against the data | FIN-A; read the three lines of every column from the table and the same from `GET /exports/backup.json` | every margin on screen equals `marginsOf` over the stored values, one decimal half up, TTM included, for annual and quarterly | seeded API | FR-006 |
| TC-E-2657 | E2E | add a period by hand | a stock with nothing: Add period from the empty card, income, annual, Ending `2025-11-30`, label `FY25`, USD, `totalRevenue 23769000000`, `grossProfit 21218000000`; then a TTM | the table shows the column with `23,769,000`; the Gross margin `89.3 %`; a second add of the same date shows the taken error; the TTM option exists once then is disabled; the backup holds the values with `source manual` | seeded API | FR-012, FR-014 |
| TC-E-2658 | E2E | edit a period | FIN-A; Edit `2025-11-30`: change a value, clear one, search `cash`; save; open Edit and save with no change | the table shows the change; the API read has the new value `manual` and the cleared one absent; the no-change save sends no PATCH and toasts "No changes to save" | seeded API | FR-012 |
| TC-E-2659 | E2E | limits in the browser | a stock with 40 annual income periods through the API; Add period (41st); a TTM | the 41st shows the limit message (409 `financial_period_limit`); the TTM saves | seeded API | FR-014 |
| TC-E-2660 | E2E | delete, Undo and its window | FIN-A; delete `2025-11-30` income annual; Undo within 5 s and compare the read with the one before; delete again and wait 5.5 s | after Undo the API read equals the one before the delete, sources and provenance included; after the wait the toast is gone and the period stays deleted; a delete of the TTM likewise | seeded API | FR-013 |
| TC-E-2661 | E2E | Undo after a tab switch | delete a period, click Overview, press Undo | the period is back when Financials is shown again; no focus moves into a hidden panel | seeded API | FR-013 |
| TC-E-2662 | E2E | import the three files | a stock `ADBE` with nothing; Import, choose the three fixtures, Preview, Import | review shows "31 new periods · 2,096 new values · 0 changed · 232 new rows"; the toast "Imported 31 periods · 2,096 values"; the view moves to the first imported statement; the API read equals the fixtures (profile counts); focus on the card heading | seeded API | FR-009..FR-011 |
| TC-E-2663 | E2E | import with errors | files: an `MSFT` income file for `ADBE`; two income files; a bad number file; a 4th file | each error is shown with its file and place, Import is disabled with its reason, a 4th file is refused; after the failed review the backup is byte-identical to before (nothing written) | seeded API | FR-010 |
| TC-E-2664 | E2E | re-import changes | FIN-A, then an edited income file with one changed value, a `null` and an extra item | the review lists the change grouped under income, annual, 2024-11-30 with old and new values in thousands; confirm; the table shows the new value; the `null` left its old value; the TTM is replaced | seeded API | FR-011 |
| TC-E-2665 | E2E | CSV import | a CSV copied from Yahoo (label-only rows, `(1,234)`, `--`), unit Thousands, currency THB for a TH stock `PTT`; and the downloaded CSV template | rows match items by label or get a made-up key; the figures scale; the period currency is THB and the unit line says THB; the template file imports with 0 values | seeded API | FR-009 |
| TC-E-2666 | E2E | Thai stock | `PTT` (TH, THB) with a `PTT.BK` JSON | accepted (`.BK` dropped); the line shows THB | seeded API | FR-009, FR-002 |
| TC-E-2667 | E2E | templates | Templates: JSON and CSV for each statement | the browser saves the file with the bearer token (not a plain link); the JSON template has the starter tree | seeded API | FR-009 |
| TC-E-2668 | E2E | Delete stock from each tab | FIN-A; open More, Delete on Overview, Transactions, CEO history and Financials; then confirm on the last | each dialog says "This also deletes its 31 financial periods"; after confirm the API answers 404 for the stock and a privileged SQL count of the three tables for it is 0 | seeded API, SQL helper | FR-016 |
| TC-E-2669 | E2E | other users | user B opens A's `?tab=financials` URL; B calls every route through `apiAs` | the stock page for B is not found; every API call is 404; B's own stock shows no A data | seeded API | NFR-002 |
| TC-E-2670 | E2E | logs | sentinel text in labels, `sourceNote`, file name and values through the UI; the whole-log scan `zz-api-logs` and `dev-server.log` without `[vite]` lines | no sentinel in any log; the file name does not appear in the API log | seeded API | NFR-002, I-6 |
| TC-E-2671 | E2E | no outside requests | `page.on('request')` over a whole flow (read, import, add, edit, delete, Undo, export) | every request goes to the app's own origin and `/api/`; none to Yahoo or any third party | seeded API | NFR-002 |
| TC-E-2672 | E2E | the backup | FIN-A; `GET /exports/backup.json` and the stock CSV | `formatVersion 10`, 232 items, 31 periods, 2,096 values, sources and provenance, no user id; the stock CSV keeps its columns | seeded API | FR-015 |
| TC-E-2673 | E2E (final) | NFR-001 in the browser | `fin-perf.spec.ts`, dataset FIN-C; p95 of 20 runs each | open the tab, switch statement, switch frequency, Expand all redraw under 200 ms and send no request; the API read p95 is under 300 ms from the browser; the three-file preview round trip under 1 s | seeded API | NFR-001 |
| TC-E-2674 | E2E | two windows | context 1 and 2 on the same stock: add the same date in both; import in one while the other deletes a period | one 201 and one 409 shown in the dialog; no error page; both windows converge after a reload | seeded API | FR-014, ADR-007 |
| TC-E-2675 | E2E | axe, light, dark, Thai light, Thai dark | `FIN_STATES` entered at `?tab=financials`: empty; ADBE income annual collapsed; expanded all; balance quarterly; add dialog; edit dialog with search; import review with errors; three-file review; delete confirm | no axe violation in any state and variant (the contrast rule follows the policy of `e2e/lib/axe.ts`, owner decision 2026-12-07: `color-contrast` is left out and the measured-contrast blocks skip until the tokens are retuned); modal states disable `aria-hidden-focus` as `sfe-a11y` does | seeded API | NFR-003 |
| TC-E-2676 | E2E | 360 px | the same states at 360 px, light | no page overflow; the table scrolls in its own box (`data-slot="data-table"`) with the tree column pinned at 144 px; switches use short labels and Expand all is an icon with its full accessible name; dialogs fit with only the item list scrolling; indent 0.75 rem per level | seeded API | NFR-003 |
| TC-E-2677 | E2E | 768 and 1280 px | the filled states | at 1280 px about five periods fit and the tree column is 288 px; at 768 px with the sidebar open the box scrolls and the pinned area stays under half of the box; no page overflow | seeded API | NFR-003 |
| TC-E-2678 | E2E | keyboard only | no pointer: Tab to the panel, Import, Add period, switches, Expand all, the box, disclosure buttons in row order, period menus; open and close every dialog; delete with Undo | the order of the UX spec; Enter and Space toggle a row and focus stays; Esc closes; focus returns to the opener (`data-period-menu`, Add ref, heading); Undo toast reachable; Ctrl/Cmd+Enter submits; a focus ring is visible each step | seeded API | NFR-003 |
| TC-E-2679 | E2E | the four-tab list by keyboard | focus the selected tab; ArrowRight x4, Home, End, ArrowLeft | selection follows focus; Right from Financials wraps to Overview; address updated each time; Tab goes to the panel, then its first control | seeded API | FR-005, NFR-003 |
| TC-E-2680 | E2E | Thai | `switchInPlace(page, 'th')` on the filled states and dialogs | all screen texts, the dialogs, toasts and starter-tree names Thai; file labels stay English in the table body; no `englishLeaks` outside those label cells; the Thai four-tab list at 360 px scrolls inside its own box with no page overflow; light and dark | seeded API | FR-017 |
| TC-E-2681 | E2E | reduced motion | `prefers-reduced-motion: reduce` on expand and a busy button | the chevron rotation has no transition; spinners do not animate | seeded API | NFR-003 |
| TC-E-2682 | E2E | file edge cases in the UI | a file of exactly 1 MB, 1 MB + 1 byte, a JSON with a syntax error, an invalid CSV, a CSV of 5,001 values | the 1 MB file previews; the larger file shows the "file too large" problem; the syntax error shows its line and column; Import stays disabled where the API says error; nothing changes after any of them | seeded API | FR-009, FR-010 |
| TC-E-2683 | E2E | the old walkers with four tabs | `st-tabs`, `st-keyboard`, `st-responsive`, `st-thai`, `st-a11y` | they pass with a fourth tab (see "Existing tests that change"); `ST_STATES` gains a Financials entry | seeded API | design Risks |
| TC-E-2684 | E2E | long and odd data | a stock with 400 items on one statement and 120 periods (FIN-C extended); a label of 200 characters; zero and negative values | the table renders, scrolls in its own box, Expand all still under the NFR-001 bound; labels cut with ellipsis; zero shows `0`; a negative shows its sign | seeded API | NFR-001, FR-005 |
| TC-E-2685 | E2E | migration through the UI | not automated in the browser (as `TC-E-1339`): the migration is proved on populated data by `TC-A-2698` | n/a | n/a | NFR-004 |

## Step 4: Test data

| Dataset | Content | Used by |
|---|---|---|
| FIN-A | stock `ADBE` (US, USD) with the three ADBE files imported: 232 items, 31 periods, 2,096 values; `sourceNote` the Yahoo URL, `retrievedAt` 2026-12-11 | TC-A-2650, 2680, 2694, 2695, TC-C-2651..2667, TC-E-2650..2662, 2668, 2672, 2675.. |
| FIN-B | a stock with no financials, and a user with no data at all | TC-A-2651, TC-C-2650, 2663, 2674, TC-E-2657 |
| FIN-C | performance set: 120 items per statement, 10 annual and 20 quarterly periods plus TTM, three statements (about 9,000 values); extended variant 400 items and 120 periods | TC-A-2699, TC-C-2691, TC-E-2673, 2684 |
| FIN-D | user B with a stock and financials, for ownership checks | TC-A-2652, 2694, TC-E-2669 |
| FIN-E | sentinel strings in labels, notes, file names and file bodies | TC-A-2691, TC-C-2686, TC-E-2670 |
| FIN-F | limit sets: 39, 40 annual and 79, 80 quarterly periods; 399, 400 items; 4,999, 5,000, 5,001 values | TC-A-2659, 2660, 2668, 2679, 2689 |
| FIN-G | file variants built by `apps/api/test/fixtures/financials/build.ts`: edited income (one changed value, one `null`, one new item), TTM variants, MSFT ticker, duplicate statement, bad number paths, bad headers, units variants, CSV with tree, Yahoo copy, `(1,234)`, 1 MB and 1 MB + 1 | TC-A-2665..2687, TC-C-2680..2683, TC-E-2662..2667, 2682 |
| FIN-H | provider values and a cross-stock row inserted through SQL | TC-A-2653, 2684, 2696 |
| FIN-I | a TH stock `PTT` (THB) and a mixed-currency stock | TC-A-2669, TC-C-2652, TC-E-2665, 2666 |

## Boundaries (acceptance criterion of T-009)

| Boundary | Below / at / above | Cases |
|---|---|---|
| period end date | `1899-12-31` refused, `1900-01-01` ok, today ok, tomorrow refused | TC-A-2654, 2662, 2673, 2696, TC-C-2670 |
| value decimals | 4 places ok, 5 refused; 24 integer digits ok, 25 refused | TC-A-2655, 2672, 2696, TC-C-2670 |
| annual periods | 40 ok, 41 refused (TTM not counted) | TC-A-2659, 2679, 2689, TC-E-2659 |
| quarterly periods | 80 ok, 81 refused | TC-A-2659 |
| line items | 400 ok, 401 refused | TC-A-2660, 2679, TC-E-2684 |
| values per import | 5,000 ok, 5,001 refused | TC-A-2668, TC-E-2682 |
| files per import | 1, 2, 3 ok; 0 and 4 refused | TC-A-2667, 2678, TC-C-2680, TC-E-2663 |
| file size | 1,048,576 bytes ok, 1,048,577 refused | TC-A-2667, TC-E-2682 |
| text lengths | key 120/121, label 200/201, fiscal label 20/21, source note 500/501 | TC-A-2656, 2674, 2696 |
| undo window | 4,999 ms ok, 5,001 ms gone | TC-C-2677, TC-E-2660 |
| revenue for margins | positive ok; zero and negative absent | TC-C-2654, `TC-U-2604` |

## Traceability

| Requirement | Cases |
|---|---|
| FR-001 | TC-U-2602, 2617, TC-A-2650, 2657, 2683, 2696 |
| FR-002 | TC-A-2656, 2680, TC-C-2652, 2669, TC-E-2666 |
| FR-003 | TC-U-2600, TC-A-2650, 2658, 2674, 2675, 2680, 2687, 2696, TC-C-2674 |
| FR-004 | TC-U-2601, TC-A-2653, 2655, 2684, 2696, TC-C-2653, 2666, 2670 |
| FR-005 | TC-A-2650, TC-C-2650..2658, 2665, 2667, 2688, TC-E-2650..2652, 2679, 2684 |
| FR-006 | TC-U-2603, 2604, 2634, TC-C-2654, TC-E-2651, 2656 |
| FR-007 | TC-U-2633, TC-C-2651, 2658..2662, 2688, TC-E-2650, 2653..2655 |
| FR-008 | TC-A-2651, TC-C-2663, TC-E-2657 |
| FR-009 | TC-U-2610..2614, TC-A-2665..2678, 2690, TC-C-2680, TC-E-2662, 2665..2667, 2682 |
| FR-010 | TC-A-2665..2674, 2679, 2686, TC-C-2681, 2682, TC-E-2662..2664, 2682 |
| FR-011 | TC-A-2680..2683, 2685, 2687, 2688, TC-C-2683, TC-E-2662, 2664 |
| FR-012 | TC-A-2658, 2661, 2662, TC-C-2668..2673, 2690, TC-E-2657, 2658 |
| FR-013 | TC-A-2663, 2664, TC-C-2676..2678, TC-E-2660, 2661 |
| FR-014 | TC-A-2654, 2657, 2659, 2660, 2662, 2664, 2673, 2679, 2689, TC-C-2670, 2675, TC-E-2657, 2659, 2674 |
| FR-015 | TC-U-2615, 2629, TC-A-2694, TC-E-2672 |
| FR-016 | TC-A-2695, TC-C-2679, TC-E-2668 |
| FR-017 | TC-C-2674, 2684, 2685, TC-E-2680 |
| NFR-001 | TC-A-2699, TC-C-2660, 2691, TC-E-2653, 2673, 2684 |
| NFR-002 | TC-A-2652, 2691, 2692, 2693, 2694, 2697, TC-C-2689, TC-E-2669..2671 |
| NFR-003 | TC-C-2667, 2668, 2687, TC-E-2675..2679, 2681 |
| NFR-004 | TC-A-2655, 2672, 2676, 2688, 2696, 2698, TC-C-2686, 2689, 2690, TC-E-2685 |
| NFR-005 | TC-A-2650 (generic storage, empty `provider` array), TC-A-2684 (the manual-wins rule the v1.1 fetch reuses) |

Every FR and NFR has at least one case; every case has its Level (the section and its column), its Input and Preconditions, its
Expected output and its Mock (`StubApi` for `TC-C`, the real database and `app.inject` for `TC-A`, `seedFinA` and `apiAs` for
`TC-E`). `TC-U-26xx` cases are in dev-plan.md.

## Coverage matrix

| Test area | Unit | Database / API | Component | E2E | Covered |
|---|---|---|---|---|---|
| Happy path (read, import, add, edit, delete) | TC-U-2616..2639 | TC-A-2650, 2663, 2680 | TC-C-2651, 2671, 2672, 2683 | TC-E-2650..2662 | yes |
| Validation and boundaries | TC-U-2601, 2602, 2620 | TC-A-2654..2660, 2667, 2668, 2672..2674, 2696 | TC-C-2670 | TC-E-2659, 2663, 2682 | yes |
| Import matrix (three files, alone, re-import, CSV, units) | TC-U-2610..2614, 2623..2628 | TC-A-2665..2687 | TC-C-2680..2683 | TC-E-2662..2667 | yes |
| Tree rules (merge, cycles, missing, frequency-only) | TC-U-2607, 2608 | TC-A-2685..2687 | TC-C-2655..2657 | TC-E-2652 | yes |
| TTM and manual wins | TC-U-2602, 2605, 2617 | TC-A-2657, 2683, 2684 | TC-C-2665, 2666 | TC-E-2651 | yes |
| Margins | TC-U-2603, 2604 | n/a | TC-C-2654 | TC-E-2656 | yes |
| Limits and races | TC-U-2620 | TC-A-2659, 2660, 2679, 2689 | n/a | TC-E-2659, 2674 | yes |
| State (dialog, tab, address) | TC-U-2633 | n/a | TC-C-2658..2662, 2678, 2681..2683 | TC-E-2653..2655, 2661 | yes |
| Auth and ownership | TC-U-2622, 2630 | TC-A-2652, 2693 | n/a | TC-E-2669 | yes |
| Privacy, logs, no outbound call | TC-U-2622 | TC-A-2691, 2692, 2697 | TC-C-2689 | TC-E-2670, 2671 | yes |
| Atomicity | TC-U-2626 | TC-A-2688 | n/a | n/a | yes (no browser level: a fault cannot be injected) |
| Backup and cascade | TC-U-2615, 2629 | TC-A-2694, 2695 | TC-C-2679 | TC-E-2668, 2672 | yes |
| Accessibility (light, dark, Thai) | n/a | n/a | TC-C-2667, 2687 | TC-E-2675..2681 | yes |
| Responsive (360, 768, 1280) | n/a | n/a | n/a | TC-E-2676, 2677, 2680 | yes |
| i18n | n/a | n/a | TC-C-2684, 2685 | TC-E-2680 | yes |
| Performance | n/a | TC-A-2699 | TC-C-2691 | TC-E-2673, 2684 | yes |
| Migration | n/a | TC-A-2696..2698 | n/a | not automated in the browser | yes |
| Security (injection of text, exact decimals) | TC-U-2601 | TC-A-2676 | TC-C-2686, 2689, 2690 | n/a | yes |

## Existing tests that change (design.md Risks, plus findings of this task)

| Existing test | Change | Task |
|---|---|---|
| `features/stocks/stock-tabs-cases.test.tsx` `TC-U-2704` (line 59, `?tab=financials` as the bad value) | use another bad value (for example `dividends`); `financials` is now valid | T-006 |
| `TC-C-2731` (stock-detail-tabs, same file family) and decision-table row D5 (`financials` in `x`, `CEO`, `financials`) in `docs/features/stock-detail-tabs/v1.0/test-cases.md` | the design names only `TC-U-2704`; these two also use `financials` as a bad value (G-8): switch them to `dividends` and edit D5 | T-006 |
| `e2e/st-tabs.spec.ts` `TC-E-2723` (line 46, `for (const bad of ['financials', 'CEO'])`) | replace `financials` with `dividends` | T-006 |
| `features/stocks/stock-tabs-cases-b.test.tsx` (line 92, `getAllByRole('tab')).toHaveLength(3)`), `TC-C-2722`, `TC-C-2744`, `TC-C-2745` (arrow wrap over three tabs), `TC-C-2746` (Thai list) | four tabs; the wrap goes Financials to Overview; add `งบการเงิน` to the Thai list | T-006 |
| `e2e/st-thai.spec.ts` (line 15, `toHaveCount(3)`), `TC-E-2720` ("three tabs"), `st-keyboard`, `st-responsive` (Thai tab list at 360 px with four labels still scrolls in its own box), `ST_STATES` | four tabs; the walkers gain the Financials tab (T-010 notes) | T-010 |
| `settings.language.test.ts` `TC-A-1008`, `settings.routes.test.ts` `TC-U-1006`, `relations.cases.test.ts` (line 606), `portfolios.cases.test.ts` (line 355), `portfolios.currency.cases.test.ts` (line 180), `portfolios.privacy.test.ts`, `theses.cases.test.ts` `TC-A-729` (OpenAPI lists `BackupV9`), and the other users of `BackupV9` and `formatVersion` 9 | `BackupV10`, `formatVersion` 10 | T-005 |
| `lib/logger.test.ts` and the log-sentinel tests that read fields named `value`, `values`, `label`, `fiscalLabel`, `sourceNote` | re-check that no test reads a field that is now redacted; add the five keys to the redaction test | T-003 |
| multipart: the stock import's one-file rule (`imports` tests) | stays `files: 1`; `TC-A-2667` asserts it beside the financials limit of 3 | T-004 |
| `i18n` suites: `bundles`, `build-cases` catalogue size, `literal-scan`, `typed-keys`, `englishLeaks` allowlist for the table's label cells; `CLAUDE.md` namespace list | add the `financials` namespace; allow file labels in the table body only | T-006 |
| `e2e/quick-map.json`, `scripts` report: `pnpm test:report:fin`, `FINAL_SPECS` (add `fin-perf`), `TIMING_FILES` (the web timing file), `serial-scan` | new entries | T-010 |

## Gaps and risks

- **G-1** The clock for "today" (FR-014: not after today) is not defined. The Thesis log uses `latestThesisDate(now)` (UTC now + 14 h so
  a Bangkok user is not refused for today). `TC-A-2654` pins what the service does at `2026-12-11T20:00:00Z` and the owner should say
  which rule applies; the design only says `FinancialPeriodInput({ today })`.
- **G-2** `ux-design.md` step 2 reads "11 periods (TTM, 4 annual, 5 quarterly)" for the income file; the fixture has a TTM in both
  the annual and the quarterly block, so it is 2 TTM + 4 + 5 = 11. The totals (31 periods, 2,096 values, 232 items) are right and
  are what the cases assert; only the wording of the wireframe is off.
- **G-3** Half-up rounding of a negative is not defined for `formatFigure` (thousands) or for a negative margin (for example `-1,500`
  or `-0.05`): toward positive infinity gives `-1` and `0`, away from zero gives `-2` and `-0.1`. `TC-C-2653` leaves exactly
  these values out until `TC-U-2631` and the domain fix the rule; add them then.
- **G-4** `mergeValues` for a stored `provider` value equal to the file's value (row D6): changed to `manual` or untouched. The
  preview and `TC-U-2605` must agree; the case pins the domain's answer.
- **G-5** FR-011 says a value absent from a file leaves the stored one alone, and also that the TTM is "replaced as a whole". For a
  TTM the two conflict when the new TTM lacks an item the old one had. The cases (D9) assume the TTM replacement removes it;
  confirm with the owner. Also unnamed in the design: the error codes for the over-5,000 total, for an unknown unit word, for a
  period out of range in a file and for a cycle, and what an exponent number (`1e5` as a JSON number) does. The cases pin whatever
  T-002 and T-004 implement and name the code in the test.
- **G-6** A fourth file: `@fastify/multipart` raises its files-limit error, which the error handler may map to 413 rather than the
  contract's 400 `validation_failed`. `TC-A-2667` pins the contract.
- **G-7** `line_item_limit` is defined only for the import in the design; FR-014 also forbids more than 400 items through the Add
  period route (a starter key can add one). `TC-A-2660` asserts the same 409 code.
- **G-8** design.md Risks name only `TC-U-2704` for the bad-tab value `financials`; `TC-C-2731`, `TC-E-2723` and row D5 of the
  Stock Detail Tabs test-case table use it too. Listed above.
- **G-9** the dev-plan lists eight E2E specs and no timing spec, but NFR-001's 200 ms redraw is a wall-clock check that must be in
  `FINAL_SPECS`. `TC-E-2673` needs `e2e/fin-perf.spec.ts` (and the report script must list it).
- **G-10** The multipart plugin allows `fields: 10` and `parts: 12`. Three CSV files with per-file statement and frequency use 8
  fields and 11 parts, which is the largest legal request; any new form field breaks it. `TC-A-2678` pins the maximum.
- **G-11** FR-010 lists "a value past the limits" among the errors without saying which limit (the 24-digit magnitude, the
  5,000 total, or the period and item limits). The cases treat it as all three (`TC-A-2655`, `2668`, `2679`).
- **G-12** The 200 ms redraw cannot be proven in jsdom (no layout); `TC-C-2691` is an indicative bound and the real one is
  `TC-E-2673`. The browser migration case `TC-E-2685` is not automated, as for value chains, because `TC-A-2698` proves it on data.
- **G-13** Not covered by design: the Undo of a delete after the stock was deleted in another window (404 on restore is covered
  at the API in `TC-A-2664`; the toast's wording for it is the generic "no longer exists" of the period dialog).
- **G-14** Provider writes cannot be exercised through the API in v1.0 (no route writes `provider`); `TC-A-2684` uses SQL and the
  repository function, and `TC-C-2666` the read shape, so the v1.1 fetch starts with its seam tested.
