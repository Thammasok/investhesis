---
version: 1.0
status: active
date: 2026-12-11
requires: design.md
ux-design: ux-design.md
---

# Development Plan: Financials

## Summary

- **Total tasks** — 10
- **Estimated effort** — about 8 days
- **Critical path** — [T-001](#t-001--domain-line-items-periods-margins-and-merge-rule) → [T-002](#t-002--domain-file-readers-and-backup-v10) → [T-004](#t-004--financials-import-api-and-templates) → [T-008](#t-008--web-import-dialog) → [T-010](#t-010--automate-tests--financials)

Test ids use `TC-U/A/C/E-26xx`. The existing system is known (Thesis log and the stock import are
the templates), so there is no discovery task. Nothing calls Yahoo in this plan; the provider is
v1.1 ([ADR-011](design.md#key-decisions)).

## Tasks

### T-001 — Domain: line items, periods, margins and merge rule

```yaml
- title: Domain: line items, periods, margins and merge rule
- description: >
  In packages/domain add financials.ts: STATEMENTS, FREQUENCIES, FINANCIAL_LINE_ITEMS (per
  statement in requirements FR-003 order, { key, englishName, kind }), PERIOD_LIMITS,
  the strict FinancialPeriodInput({ today }) and FinancialPeriodPatch({ today }) factories
  (keys of the period's statement only, decimal strings up to 4 places and numeric(28,4) range,
  fiscalLabel 1-20 code points or null, periodEnd a real date from 1900-01-01 to today),
  the FinancialPeriod type, marginsOf(period) (gross, operating, net; one decimal, half up, on
  BigInt; null when a figure is absent or revenue <= 0), mergeValues(stored, incoming, source)
  (manual always writes; provider writes only over absent or provider), and
  scaleValue(text, kind, scale) (money and shares scaled, perShare never). Export from index.ts.
  Validation messages go in messages.ts. See design.md Components, Shapes and ADR-002..004.
- agent: software-engineer-backend
- depends_on: []
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] Every statement lists its line items in the FR-003 order with Yahoo's English names
- [ ] `FinancialPeriodInput` refuses a key of another statement, an unknown key, a float number, 5 decimal places, a value past `numeric(28,4)`, an end date before 1900 or after `today`, and a 21-character label (each with the right issue path)
- [ ] `marginsOf` matches hand-computed margins and gives `null` for absent figures and revenue zero or negative
- [ ] `mergeValues` implements the manual-wins rule for all four source pairs
- [ ] `scaleValue` scales money and shares, never per-share, and refuses a result past 4 places or the range
- [ ] Domain coverage stays at or above 95 %

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2600
    scenario: Keys belong to the statement
    given: statement income
    when: FinancialPeriodInput parses values { totalAssets: "1" }
    then: issue on path values.totalAssets (unknown key)
    test_data:
      input: { statement: income, frequency: annual, periodEnd: "2025-11-28", values: { totalAssets: "1" } }
      expected: path values.totalAssets
  - id: TC-U-2601
    scenario: Decimal strings only
    given: a valid income period
    when: totalRevenue is 23769000000 (a number), "1.23456", "-1200.5", "1e5"
    then: the number, 5 places and the exponent fail on values.totalRevenue; "-1200.5" passes
    test_data:
      input: { totalRevenue: "1.23456" }
      expected: path values.totalRevenue
  - id: TC-U-2602
    scenario: Period end bounds
    given: today 2026-12-11
    when: periodEnd 1899-12-31, 1900-01-01, 2026-12-11, 2026-12-12, 2025-02-30
    then: only 1900-01-01 and 2026-12-11 pass; the others fail on periodEnd
    test_data:
      input: periodEnd 2025-02-30
      expected: path periodEnd
  - id: TC-U-2603
    scenario: Margins
    given: totalRevenue "23769000000", grossProfit "21053000000", operatingIncome "8557000000", netIncomeCommonStockholders "7130000000"
    when: marginsOf(period)
    then: gross "88.6", operating "36.0", net "30.0"
    test_data:
      input: the values above
      expected: { gross: "88.6", operating: "36.0", net: "30.0" }
  - id: TC-U-2604
    scenario: Margins when undefined
    given: revenue absent, then revenue "0", then revenue "-5"
    when: marginsOf
    then: every margin null
    test_data:
      input: totalRevenue "0"
      expected: { gross: null, operating: null, net: null }
  - id: TC-U-2605
    scenario: Manual wins
    given: stored { a: manual "1", b: provider "2" }, c absent
    when: mergeValues(stored, { a: "9", b: "9", c: "9" }, "provider"), then with "manual"
    then: provider -> a stays manual "1", b becomes provider "9", c provider "9"; manual -> all three manual "9"
    test_data:
      input: as given
      expected: as then
  - id: TC-U-2606
    scenario: Scale
    given: kind money "23,769" cleaned to "23769", kind perShare "16.70"
    when: scaleValue with scale 1000
    then: "23769000", "16.70"; scale 1000000 on "0.00001" fails (past 4 places)
    test_data:
      input: ("23769", money, 1000)
      expected: "23769000"
```

**Notes** — Reuse `parseDecimal`, `formatDecimal` and `percentOneDecimal`; never a float. `MESSAGES` gets the new rule texts so the web can word them (`ruleOf`).

### T-002 — Domain: file readers and backup v10

```yaml
- title: Domain: file readers and backup v10
- description: >
  In packages/domain add financials-file.ts: readFinancialsCsv(rows, { statement, frequency,
  currency, scale }) over already-parsed CSV rows, and readFinancialsJson(text, { scale })
  using JSON.parse with a reviver that reads numbers from context.source (ADR-005). Both return
  { periods, warnings, errors } per design.md "File formats": key or folded English name
  matching, YYYY-MM-DD and M/D/YYYY headers, TTM column skipped with a warning, thousands
  commas, (x) negatives, -- / - / empty as absent, unknown line items as warnings, bad numbers
  and dates as errors with row and column (JSON: path), a strict JSON shape with
  format "investhesis-financials" and version 1, a 1,000-value cap. Add BackupV10 (BackupV9 +
  financials) to export.ts and make it the current Backup.
- agent: software-engineer-backend
- depends_on: [T-001]
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] A table copied from Yahoo's ADBE Financials page (fixture in `src/fixtures/`) reads into the right periods and values
- [ ] JSON numbers keep their exact text (`16.70`, `23769000000`, `12345678901234567.5`)
- [ ] Every error and warning carries its row and column (CSV) or JSON path
- [ ] `BackupV10` parses a valid backup and rejects an unknown key with the key as the path; `Backup` is V10
- [ ] Domain coverage stays at or above 95 %

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2607
    scenario: Yahoo-style CSV
    given: rows [["Breakdown","TTM","11/28/2025","2024-11-29"],["Total Revenue","24,000","23,769,000","21,505,000"],["Diluted EPS","17","16.70","12.36"]]
    when: readFinancialsCsv(rows, { statement: income, frequency: annual, currency: USD, scale: 1000 })
    then: two periods (2025-11-28, 2024-11-29); totalRevenue "23769000000"; dilutedEPS "16.70" unscaled; warning ttm_column_skipped column 2
    test_data:
      input: rows above
      expected: 2 periods, 1 warning, 0 errors
  - id: TC-U-2608
    scenario: Cell forms
    given: cells "(1,234)", "--", "-", "", "12,3a"
    when: read as money with scale 1
    then: "-1234", absent, absent, absent, error bad_number with row and column
    test_data:
      input: "12,3a" at row 4 column 3
      expected: { code: bad_number, row: 4, column: 3 }
  - id: TC-U-2609
    scenario: Unknown line item and bad header
    given: a row "Deferred Revenue" and a header "FY2025"
    when: read
    then: warning unknown_line_item row 7 text "Deferred Revenue"; error bad_period_header on that column
    test_data:
      input: as given
      expected: one warning, one error
  - id: TC-U-2610
    scenario: Exact JSON numbers
    given: '{"format":"investhesis-financials","version":1,"currency":"USD","statements":{"income":{"annual":[{"periodEnd":"2025-11-28","values":{"dilutedEPS":16.70,"totalRevenue":12345678901234567.5}}]}}}'
    when: readFinancialsJson(text, { scale: 1 })
    then: dilutedEPS "16.70" and totalRevenue "12345678901234567.5" exactly
    test_data:
      input: the text above
      expected: strings as stated
  - id: TC-U-2611
    scenario: Strict JSON shape
    given: an extra top-level key "notes", then format "other", then a syntax error on line 3
    when: readFinancialsJson
    then: error with path notes; error on path format; file error json_syntax with line 3 and its column
    test_data:
      input: as given
      expected: as then
  - id: TC-U-2612
    scenario: Value cap
    given: a JSON file with 1,001 values
    when: read
    then: file error file_too_many_values
    test_data:
      input: 1,001 values
      expected: file_too_many_values
  - id: TC-U-2613
    scenario: Backup v10
    given: a backup with financials
    when: BackupV10 parses it, then with an extra key on a period
    then: it parses; the extra key fails with its path; Backup === BackupV10
    test_data:
      input: formatVersion 10
      expected: ok / issue path
```

**Notes** — `csv-parse` stays in the API; the domain reads parsed rows so it keeps Zod as its only dependency. Check `context.source` support on Node 26 in the first test.

### T-003 — Migration and financial periods API

```yaml
- title: Migration and financial periods API
- description: >
  Add supabase/migrations/*_financials.sql (design.md Data Model), Drizzle typings in
  src/db/schema with the drift test, and apps/api/src/modules/financials/: financials.routes.ts,
  financials.service.ts, financials.repository.ts and financials-lock.ts. Routes are
  GET /stocks/{id}/financials, POST, PATCH and DELETE on /financials/periods (DELETE answers the
  snapshot) and POST /financials/periods/restore. Bodies are checked in the service with the
  domain factories and today from deps.now() (the latestThesisDate rule). Every write runs in
  one transaction under lockFinancials. Errors are 409 financial_period_exists (with
  existingId) and financial_period_limit (with limit). Add values, value and fiscalLabel to the
  logger's SECRET_KEYS, register the module in app.ts, and include src/modules/financials/ in
  coverage at 85 %.
- agent: software-engineer-backend
- depends_on: [T-001]
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] `pnpm db:reset` applies the migration; the drift test passes; RLS is on with no policy
- [ ] The read returns every period with values and sources in the design order
- [ ] Create, edit (with set, `null` removal and keep), delete and restore behave as in design.md; an unchanged PATCH writes nothing
- [ ] The limits and uniqueness hold under two concurrent creates (one 201, one 409)
- [ ] Another user's stock or period is 404 on every route; no value or label reaches a log line
- [ ] Deleting the stock removes its periods and values

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2614
    scenario: Create and read
    given: a stock ADBE of user A
    when: POST /stocks/{id}/financials/periods { statement income, frequency annual, periodEnd 2025-11-28, fiscalLabel FY2025, values { totalRevenue "23769000000" } }
    then: 201 with currency USD (the stock's) and totalRevenue { value "23769000000.0000", source manual }; GET returns it
    test_data:
      input: as given
      expected: 201, one period
  - id: TC-U-2615
    scenario: Duplicate period
    given: the period above exists
    when: the same POST again
    then: 409 financial_period_exists with existingId
    test_data:
      input: same key
      expected: 409
  - id: TC-U-2616
    scenario: Patch semantics
    given: a period with totalRevenue and costOfRevenue
    when: PATCH values { totalRevenue "1", costOfRevenue null }, then the same PATCH again
    then: totalRevenue "1.0000" manual, costOfRevenue gone; the second PATCH leaves updated_at unchanged
    test_data:
      input: as given
      expected: as then
  - id: TC-U-2617
    scenario: Limit
    given: 40 annual income periods
    when: POST a 41st, and POST a quarterly one
    then: 409 financial_period_limit limit 40; the quarterly is 201
    test_data:
      input: 41st annual
      expected: 409
  - id: TC-U-2618
    scenario: Delete and restore
    given: a period with 3 values
    when: DELETE, then POST restore { entry: snapshot }
    then: 200 snapshot; restore 201 with the same id, times and sources
    test_data:
      input: snapshot
      expected: identical period
  - id: TC-U-2619
    scenario: Isolation
    given: user B's stock and period
    when: user A calls each route with B's ids
    then: 404 not_found every time, nothing changed for B
    test_data:
      input: B's ids
      expected: 404
  - id: TC-U-2620
    scenario: No values in logs
    given: a sentinel value "777777777.1234" and label "SENTINELFY"
    when: create, patch and a failing create run
    then: neither sentinel appears in the captured log
    test_data:
      input: sentinels
      expected: absent from logs
```

**Notes** — Check that adding `value` to `SECRET_KEYS` does not hide a field another log test needs (design.md Risks).

### T-004 — Financials import API and templates

```yaml
- title: Financials import API and templates
- description: >
  Add financials-import.routes.ts and financials-import.service.ts: POST
  /stocks/{id}/financials/import/preview and /import (multipart, text fields before file,
  1 MB, the existing multipart plugin), and the authenticated GET /financials/template.csv
  (?statement=) and template.json. The CSV goes through csv-parse (UTF-8 fatal, BOM stripped),
  then the domain readers. Preview compares with the stored periods (added, changed with from,
  to and fromSource, unchanged, currencyChanged). Confirm re-reads the file and writes in one
  transaction under lockFinancials with mergeValues(..., 'manual'): 422 import_has_errors when
  any error exists, 409 financial_period_limit when the result passes the limits, nothing
  written in either case. AppDeps.financialsRepo is the fault seam.
- agent: software-engineer-backend
- depends_on: [T-002, T-003]
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] The preview reports exactly what confirm then writes (same counts)
- [ ] A value in the file replaces a stored value and becomes `manual`; a value missing from the file stays
- [ ] An error, a limit breach or an injected repository failure leaves the database unchanged
- [ ] The templates download only with a bearer token, and a template filled in with numbers imports cleanly
- [ ] The import answers its preview of 1,000 values in under 1 s (logged in the quiet timing pass)

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2621
    scenario: Preview counts
    given: stored annual income 2024-11-29 with totalRevenue "21505000000" (provider) and costOfRevenue "2358000000"
    when: preview a CSV with 2025-11-28 (15 values) and 2024-11-29 (totalRevenue 21600000000, costOfRevenue 2358000000)
    then: periodsAdded 1, valuesAdded 15, valuesChanged 1 (fromSource provider), valuesUnchanged 1
    test_data:
      input: the CSV above
      expected: counts as stated
  - id: TC-U-2622
    scenario: Confirm merges
    given: the same state
    when: confirm the same file
    then: totalRevenue "21600000000.0000" manual; other stored values untouched; counts equal the preview
    test_data:
      input: same
      expected: as then
  - id: TC-U-2623
    scenario: Errors block
    given: a file with one bad cell
    when: confirm
    then: 422 import_has_errors with the error; nothing written
    test_data:
      input: bad cell row 4 column 3
      expected: 422
  - id: TC-U-2624
    scenario: Atomic on failure
    given: financialsRepo throws on the third value insert
    when: confirm a 2-period file
    then: 500 problem; the database is as before
    test_data:
      input: injected fault
      expected: no rows written
  - id: TC-U-2625
    scenario: File problems
    given: a 1 MB + 1 byte file, a Latin-1 CSV, an empty file
    when: preview
    then: 413 file_too_large, 422 file_unreadable, 422 file_empty
    test_data:
      input: as given
      expected: as then
  - id: TC-U-2626
    scenario: Templates
    given: no token, then a token
    when: GET /financials/template.csv?statement=balance
    then: 401; then a CSV whose first column lists the 15 balance-sheet English names in order
    test_data:
      input: statement balance
      expected: 15 rows
```

**Notes** — Follow `imports.service.ts` for reading the multipart body and ordering the fields. The JSON `format` field may be omitted; then the file extension decides.

### T-005 — Backup v10 export

```yaml
- title: Backup v10 export
- description: >
  In modules/exports add listFinancialsForUser (inside the existing repeatable-read,
  read-only transaction) and write BackupV10 from GET /exports/backup.json: financials ordered
  by stock id, statement, frequency, then periodEnd descending, with values and sources and no
  user id. The stock CSV is unchanged. Update the export tests that assert the version.
- agent: software-engineer-backend
- depends_on: [T-002, T-003]
- status: backlog
- size: S
```

#### Acceptance criteria

- [ ] The backup has `formatVersion: 10` and parses with `BackupV10`
- [ ] Financials are in the stated order, with no `userId` anywhere
- [ ] The backup CSV is byte-identical to the one before this task for the same data

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2627
    scenario: Backup carries financials
    given: two stocks with periods in two statements
    when: GET /exports/backup.json
    then: formatVersion 10; financials in order; each value with source; BackupV10.parse passes
    test_data:
      input: seeded periods
      expected: ordered list
  - id: TC-U-2628
    scenario: Other users excluded
    given: user B has periods
    when: user A downloads the backup
    then: none of B's periods appear
    test_data:
      input: B's periods
      expected: absent
```

### T-006 — Web: Financials section, switches and table

```yaml
- title: Web: Financials section, switches and table
- description: >
  Add apps/web/src/features/financials/ per ux-design.md "Financials section": the stock detail
  loader returns financials (unawaited), FinancialsSection (Suspense + Await keyed per read,
  skeleton, load error with Retry), the statement and frequency ToggleGroups (fin and freq in the
  address with replace, readFinancialsView and financialsSearch, a note for bad values, no
  request on a switch), FinancialsTable on the shared DataTable (pinned row-header column,
  one memoised column per period newest first, margin rows, -- for absent, the provider
  marker, mixed-currency headers), formatThousands, and the empty states. Add the
  financials catalogue in en and th (labels and the Thai line-item names). The section sits full
  width below the stock page grid.
- agent: react-vite-developer
- depends_on: [T-001]
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] The table shows the stub API's periods per statement and frequency, newest first, in thousands with the unit line, and EPS with 2 decimals
- [ ] A switch changes the address with `replace` and sends no request
- [ ] A bad `fin` or `freq` shows the default with a note, and the address is not rewritten
- [ ] A financials load failure shows the section error with Retry, and the rest of the page renders
- [ ] The literal scan passes, and Thai shows no English leak outside the allowlist

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2629
    scenario: Format thousands
    given: money "23769000000.0000", money "-1500.0000", money "499.0000", perShare "16.7000"
    when: formatThousands
    then: "23,769,000", "-2", "0", "16.70"
    test_data:
      input: as given
      expected: as then
  - id: TC-U-2630
    scenario: Address view
    given: ?fin=balance&freq=quarterly, then ?fin=xyz
    when: readFinancialsView
    then: balance quarterly; then income annual with note badStatement
    test_data:
      input: fin=xyz
      expected: income annual + note
  - id: TC-U-2631
    scenario: Switch sends no request
    given: the stock page with financials loaded
    when: the user presses Balance sheet, then Quarterly
    then: the address has fin=balance&freq=quarterly; the stub API saw no new request; the table shows the quarterly balance sheet
    test_data:
      input: two presses
      expected: zero requests
  - id: TC-U-2632
    scenario: Table shape
    given: three annual income periods, one with totalRevenue absent
    when: rendered
    then: columns newest first; that cell shows -- with sr-only "not set"; margin rows show its margins as --
    test_data:
      input: three periods
      expected: as then
  - id: TC-U-2633
    scenario: Section failure is contained
    given: GET /stocks/:id/financials rejects with 500
    when: the stock page renders
    then: "Couldn't load the financials." with Retry; the Thesis section still shows
    test_data:
      input: 500
      expected: section alert only
```

**Notes** — Keep the column definitions stable (`useMemo`), because v9 remounts cells when columns change. Add any new timing test to `TIMING_FILES`.

### T-007 — Web: period dialog, delete and Undo

```yaml
- title: Web: period dialog, delete and Undo
- description: >
  Per ux-design.md "Period dialog" and "Delete period": FinancialsPanel owns the dialogs,
  fetchers, Undo toast (5000 ms, restore-period with the snapshot), focus requests
  (data-period-menu, the heading) and onCount. Add PeriodDialog (add and edit; the domain schema
  in financials-form-model.ts with checkValues, createBody, and a patchBody that sends only
  changed values, null when cleared), PeriodDeleteDialog (SOLID_DESTRUCTIVE_LIGHT), the period
  header menu, and the stock detail action intents add-period, edit-period, delete-period and
  restore-period (financials-actions.ts, typed results for 400/404/409). DeleteStockDialog
  gains financialPeriodCount.
- agent: react-vite-developer
- depends_on: [T-006]
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] Add creates a period and focuses its menu button once the re-read shows it
- [ ] Edit sends only changed values, and an emptied field is sent as `null`
- [ ] A taken end date is refused in the dialog before sending, and a 409 shows on the field
- [ ] Delete with Undo restores the period; focus moves to the neighbour, or to the heading
- [ ] The Delete stock dialog names the financial period count

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2634
    scenario: Patch body
    given: stored { totalRevenue "100.0000", costOfRevenue "40.0000" }
    when: the user changes totalRevenue to "120" and empties costOfRevenue
    then: patchBody is { values: { totalRevenue: "120", costOfRevenue: null } }
    test_data:
      input: as given
      expected: as then
  - id: TC-U-2635
    scenario: Taken end date
    given: an annual income period 2025-11-28 on screen
    when: Add period with that end date
    then: field error "…is already there. Edit it instead."; no request
    test_data:
      input: 2025-11-28
      expected: no POST
  - id: TC-U-2636
    scenario: Delete and Undo
    given: three periods
    when: delete the middle one, then press Undo within 5 s
    then: DELETE then restore with the snapshot; focus went to the next period's menu after the delete
    test_data:
      input: middle period
      expected: two requests in order
  - id: TC-U-2637
    scenario: Value error
    given: the Add dialog
    when: totalRevenue "12,3a" and Save
    then: field error on Total Revenue, focus on that field, no request
    test_data:
      input: "12,3a"
      expected: no POST
```

### T-008 — Web: import dialog

```yaml
- title: Web: import dialog
- description: >
  Per ux-design.md "Import dialog": FinancialsImportDialog (file -> review -> done) takes the
  ApiClient and calls the preview and import routes with FormData (text fields before the
  file), keeps the chosen File and re-sends it on confirm, shows the CSV-only options only for
  CSV, and offers template downloads through api.download + saveFile. The review shows the
  counts, errors (capped at 50 with "and N more"), changed values grouped per period in
  thousands, and warnings; Import is aria-disabled while there are errors. After success:
  a toast, a revalidate, a switch to the first imported statement and frequency, and focus on
  the heading. Problem codes are worded through problemText.
- agent: react-vite-developer
- depends_on: [T-006]
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] The preview and confirm requests carry the same fields and the same `File` object
- [ ] Errors keep Import disabled with the reason, and Back keeps the file and options
- [ ] Every API problem code of design.md has a message in en and th
- [ ] After import the table shows the imported view and focus is on the heading

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2638
    scenario: Same file twice
    given: a chosen adbe.csv, scale thousands, statement income annual
    when: Preview, then Import
    then: both FormData bodies hold format csv, scale 1000, statement, frequency, currency, then file (the same File)
    test_data:
      input: adbe.csv
      expected: identical bodies
  - id: TC-U-2639
    scenario: Errors block import
    given: a preview answer with one error
    when: the review renders
    then: "Row 4, column 3" shown; Import aria-disabled with its reason; pressing it sends nothing
    test_data:
      input: errors [{ bad_number, 4, 3 }]
      expected: no POST /import
  - id: TC-U-2640
    scenario: JSON hides CSV options
    given: the user picks data.json
    when: the file step renders
    then: the statement, frequency and currency groups are not shown; scale is
    test_data:
      input: data.json
      expected: three groups hidden
  - id: TC-U-2641
    scenario: Done
    given: a successful import of balance quarterly periods
    when: the import answers 200
    then: toast "Imported 2 periods · 33 values"; address fin=balance&freq=quarterly; focus on the Financials heading
    test_data:
      input: 200 answer
      expected: as then
```

### T-009 — Design test cases — Financials

```yaml
- title: Design test cases — Financials
- description: >
  Using the software-tester-design skill, produce structured TC-xxx cases (TC-A/C/E-26xx,
  after the TC-U ids above) for every FR and NFR of requirements.md across domain, database,
  API, web component and E2E levels. Cover the import file matrix (CSV and JSON, scales, Yahoo
  copy-paste, bad cells, caps), the manual-wins rule, limits and races, privacy and log
  sentinels, accessibility (light, dark, Thai light, Thai dark), 360 px and keyboard walkers
  (FIN_STATES from ux-design.md), the migration on populated data, timing (NFR-001), and the
  existing-test updates named in design.md Risks. Output
  docs/features/financials/v1.0/test-cases.md in the Thesis log's format.
- agent: software-tester-design
- depends_on: []
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] SUT definition documented
- [ ] TC-xxx cases cover happy path, boundaries (dates 1899/1900/today/tomorrow, 4 and 5 decimals, 40 and 41 annual, 80 and 81 quarterly, 1,000 and 1,001 values, 1 MB), error paths, business rules and privacy
- [ ] Every FR and NFR maps to at least one case
- [ ] Each TC includes Level, Input, Expected Output, Preconditions and Mock needed

**Notes** — Runs in parallel with engineering tasks; depends only on requirements and design.

### T-010 — Automate tests — Financials

```yaml
- title: Automate tests — Financials
- description: >
  Using the software-tester-automation skill, convert the TC-xxx cases of T-009 into runnable
  tests at every level: domain, database constraints, API
  (financials.{routes,cases,import,privacy,atomicity,supabase} and the quiet-pass
  financials.timing / financials-import.timing), scripts/financials-integration.test.ts (RLS,
  Data API refusal, migration on populated data), web component cases, and E2E
  e2e/fin-{table,periods,import,privacy,a11y,responsive,keyboard,thai}.spec.ts with
  e2e/lib/fin.ts (seedFinA, FIN_STATES). Add the e2e/quick-map.json entry for
  features/financials/, a pnpm test:report:fin script and the test report. Run the full gate
  (.claude/rules/test-gate.md), never beside an E2E run.
- agent: software-tester-automation
- depends_on: [T-001, T-002, T-003, T-004, T-005, T-006, T-007, T-008, T-009]
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] All TC-* from T-009 automated and passing; titles start with their TC id
- [ ] Full gate green: db:reset, test:supabase, lint, typecheck, test, build, test:e2e
- [ ] Coverage thresholds hold (domain 95 %, API financials module 85 %, web features 70 %)
- [ ] `test-report.md` produced with pass/fail per TC id; findings pinned with `test.fail` are listed

**Notes** — Report "T-010 done" with the gate report in the format of `.claude/rules/test-gate.md`. Update `CLAUDE.md` with the new module, feature folder, routes and test ids.

## Status Legend

| Status | Changed By | Meaning |
|--------|-----------|---------|
| `backlog` | Orchestrator | Ready, waiting to be picked up |
| `doing` | Orchestrator / Agent | Agent actively working |
| `blocked` | Agent | Stuck, needs human intervention |
| `test` | Agent | Dev done, needs testing |
| `review` | Agent / Tester | Human must review before advancing |
| `done` | Human | Approved and complete |
