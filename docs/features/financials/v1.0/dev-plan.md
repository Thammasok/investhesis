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
- **Estimated effort** — about 9 days
- **Critical path** — [T-001](#t-001--domain-tree-kinds-periods-margins-and-merge-rules) → [T-002](#t-002--domain-statement-file-readers-and-backup-v10) → [T-004](#t-004--financials-import-api-and-templates) → [T-008](#t-008--web-import-dialog) → [T-010](#t-010--automate-tests--financials)

Test ids use `TC-U/A/C/E-26xx`. The existing system is known (Thesis log and the stock import are
the templates), so there is no discovery task. Nothing calls Yahoo in this plan; the provider is
v1.1 ([ADR-012](design.md#key-decisions)). The reference fixtures are the owner's three ADBE
files (`docs/resources/ADBE_*.json`). T-002 copies them into
`packages/domain/src/fixtures/financials/`.

Revised on 2026-12-11 for the full tree, TTM and the Yahoo file format. No task had started.

Revised again on 2026-12-11 for the tabbed stock page: Financials is the fourth tab of
[Stock Detail Tabs v1.0](../../stock-detail-tabs/v1.0/dev-plan.md), not a section below the
page grid. That plan is built first: its T-001
(the tab list, `STOCK_TABS` and panels kept mounted) is a prerequisite of
[T-006](#t-006--web-financials-tab-switches-and-tree-table), so also of T-007, T-008 and T-010.
T-001..T-005 (domain and API) do not depend on it.

## Tasks

### T-001 — Domain: tree, kinds, periods, margins and merge rules

```yaml
- title: Domain: tree, kinds, periods, margins and merge rules
- description: >
  In packages/domain add financials.ts per design.md Components: STATEMENTS, FREQUENCIES,
  LINE_ITEM_KINDS, kindOfKey, RATIO_KEYS, STARTER_TREES (keys as in the ADBE files),
  LIMITS, the strict FinancialPeriodInput({ today }) and FinancialPeriodPatch({ today })
  (ttm or a real periodEnd from 1900-01-01 to today, decimal strings up to 4 places within
  numeric(28,4), fiscalLabel 1-20, sourceNote 1-500, retrievedAt ISO), MARGINS with fallback
  keys and marginsOf(values), mergeValues(stored, incoming, source), scaleValue(text, kind,
  scales), mergeTree(stored, incoming) (the order rules of design.md Data Model, cycle
  detection), and normaliseFileTicker. Messages go in messages.ts. Export from index.ts.
- agent: software-engineer-backend
- depends_on: []
- status: review
- size: L
```

#### Acceptance criteria

- [ ] `kindOfKey` classifies every key of the three ADBE files as the design rules say
- [ ] The period schemas refuse a float number, 5 decimal places, a value past `numeric(28,4)`, an end date before 1900 or after `today`, a TTM with an end date, and a dated period without one (each with its path)
- [ ] `marginsOf` gives the ADBE margins and uses the fallback keys
- [ ] `mergeValues` implements manual-wins for all four source pairs
- [ ] `mergeTree` keeps stored items that are missing from the file, places new keys after their previous sibling, lets the annual tree win, and refuses a cycle
- [ ] Domain coverage stays at or above 95 %

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2600
    scenario: Kinds from keys
    given: keys from the ADBE files
    when: kindOfKey
    then: dilutedEPS and basicEPSFromContinuingOperations perShare; dilutedWeightedAverageSharesOutstanding, ordinarySharesNumber, commonSharesOutstanding shares; reportedEffectiveTaxRate, taxRateCalculated, freeCashFlowToCashFlowFromOperatingActivities ratio; totalRevenue, capitalExpenditureCalculated money
    test_data:
      input: the keys above
      expected: the kinds above
  - id: TC-U-2601
    scenario: Decimal strings only
    given: a valid annual income period
    when: values.totalRevenue is 23769000000 (number), "1.23456", "1e5", "-2551000000"
    then: the number, 5 places and the exponent fail at values.totalRevenue; the negative passes
    test_data:
      input: { totalRevenue: "1.23456" }
      expected: path values.totalRevenue
  - id: TC-U-2602
    scenario: TTM and dated periods
    given: today 2026-12-11
    when: parse { ttm: true }, { ttm: true, periodEnd: "2025-11-30" }, { ttm: false }, periodEnd 2026-12-12, 1899-12-31, 2025-02-30
    then: only the first passes; the others fail at periodEnd
    test_data:
      input: as given
      expected: one pass, five failures
  - id: TC-U-2603
    scenario: ADBE margins
    given: totalRevenue "23769000000", grossProfit "21218000000", totalOperatingProfitLoss "8706000000", netIncomeAvailableToCommonStockholders "7130000000"
    when: marginsOf(values)
    then: gross "89.3", operating "36.6", net "30.0"
    test_data:
      input: ADBE FY ending 2025-11-30
      expected: { gross: "89.3", operating: "36.6", net: "30.0" }
  - id: TC-U-2604
    scenario: Margin fallbacks and undefined margins
    given: operatingIncome "50" and netIncome "20" with revenue "100" and no page keys; then revenue "0"
    when: marginsOf
    then: operating "50.0", net "20.0", gross null; with revenue 0 every margin null
    test_data:
      input: as given
      expected: as then
  - id: TC-U-2605
    scenario: Manual wins
    given: stored { a: manual "1", b: provider "2" }, c absent
    when: mergeValues(stored, { a: "9", b: "9", c: "9" }, "provider"), then the same with "manual"
    then: provider -> a stays manual "1", b and c become provider "9"; manual -> all three manual "9"
    test_data:
      input: as given
      expected: as then
  - id: TC-U-2606
    scenario: Scale
    given: scales { default: 1000, shares: 1000 }
    when: scaleValue("8909380.86", money), ("406750", shares), ("17.92", perShare), ("0.22", ratio), ("0.00001", money)
    then: "8909380860", "406750000", "17.92", "0.22"; the last fails (past 4 places)
    test_data:
      input: as given
      expected: as then
  - id: TC-U-2607
    scenario: Tree merge
    given: stored tree [a, b, x] (x not in the file); a file annual tree [a, c, b] and quarterly tree [a, c, d, b]
    when: mergeTree
    then: order a, c, d, b, x; c and d are new; a and b keep their ids
    test_data:
      input: as given
      expected: [a, c, d, b, x]
  - id: TC-U-2608
    scenario: Cycle refused
    given: stored b is a child of a
    when: the file makes a a child of b
    then: error tree_cycle naming a
    test_data:
      input: as given
      expected: tree_cycle
  - id: TC-U-2609
    scenario: File ticker
    given: stock tickers ADBE, PTT and BRK.B
    when: normaliseFileTicker compares "adbe", "PTT.BK", "BRK-B", "MSFT"
    then: the first three match; MSFT does not
    test_data:
      input: as given
      expected: true, true, true, false
```

**Notes** — Reuse `parseDecimal`, `formatDecimal`, `percentOneDecimal` and `normaliseTicker`; never use a float. The starter trees list Yahoo's top-level rows. Their Thai names go in the web catalogue under the same keys.

### T-002 — Domain: statement file readers and backup v10

```yaml
- title: Domain: statement file readers and backup v10
- description: >
  Copy the three ADBE files into packages/domain/src/fixtures/financials/. In
  packages/domain add financials-file.ts: readStatementJson(text) for Yahoo's statement file
  (design.md "Yahoo statement JSON": statement mapping, ticker, units parsing, TTM and dated
  headers, null and missing values, values: null section headers, numbers through the
  JSON.parse reviver's context.source, decimal strings accepted, unknown fields as warnings,
  errors with JSON paths) and readStatementCsv(rows, { statement, frequency, scale }) over
  parsed rows (key, label, parent, TTM / YYYY-MM-DD / M/D/YYYY headers, commas, (x) negatives,
  -- / - / empty as absent, label-only rows). Both return the tree, the per-frequency periods
  and values in full units, provenance, warnings and errors. Add BackupV10 to export.ts and
  make it the current Backup.
- agent: software-engineer-backend
- depends_on: [T-001]
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] Each ADBE file reads with no error, and with the item, period and value counts the profile gives (TC-U-2610)
- [ ] Every number keeps its exact value after scaling (no float anywhere)
- [ ] Every error and warning carries its JSON path, or its CSV row and column
- [ ] `BackupV10` parses a valid backup and rejects an unknown key at its path; `Backup` is V10
- [ ] Domain coverage stays at or above 95 %

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2610
    scenario: ADBE files read whole
    given: the three fixture files
    when: readStatementJson on each
    then: income (62 items, annual TTM + 4, quarterly TTM + 5, 598 values), balance (109 items, 4 + 5 periods, no TTM, 890 values), cashflow (61 items, TTM + 4 and TTM + 5, 608 values); 0 errors; provenance source and retrievedAt kept
    test_data:
      input: docs/resources/ADBE_*.json
      expected: counts as stated
  - id: TC-U-2611
    scenario: Units and exact scaling
    given: the income fixture (units thousands)
    when: read
    then: annual TTM totalRevenue "25970000000"; normalizedIncome TTM "8909380860"; dilutedEPS 2025-11-30 "16.7"; taxRateCalculated TTM "0.22"; dilutedWeightedAverageSharesOutstanding TTM "406750000"
    test_data:
      input: income fixture
      expected: as stated
  - id: TC-U-2612
    scenario: Section headers and nulls
    given: the balance fixture
    when: read
    then: balanceSheetSupplemental is an item with no values; availableForSaleSecuritiesCurrent has no value at 2025-11-30 (null in file); quarterly otherPropertyPlantAndEquipment exists only in quarterly
    test_data:
      input: balance fixture
      expected: as stated
  - id: TC-U-2613
    scenario: File errors
    given: the income fixture with statement "Equity", then a period "FY25", then a value "12,3a" at annual.items[0].values.2024-11-30, then a repeated key in annual
    when: read
    then: unknown_statement; bad_period_header; bad_number at annual.items[0].values.2024-11-30; duplicate_line_item
    test_data:
      input: four mutated files
      expected: one error each with its path
  - id: TC-U-2614
    scenario: CSV with tree and Yahoo copy
    given: rows [["key","label","parent","TTM","11/30/2025"],["totalRevenue","Total Revenue","","25,970,000","23,769,000"],["","Business Revenue","totalRevenue","25970000","23769000"],["","Cost of Revenue","","(2,791,000)","--"]]
    when: readStatementCsv(rows, { statement: income, frequency: annual, scale: 1000 })
    then: periods TTM and 2025-11-30; businessRevenue child of totalRevenue (key from label); costOfRevenue TTM "-2791000000", 2025-11-30 absent
    test_data:
      input: rows above
      expected: as stated
  - id: TC-U-2615
    scenario: Backup v10
    given: a backup with financials.lineItems and financials.periods
    when: BackupV10 parses it, then with an extra key on a period
    then: it parses; the extra key fails at its path; Backup === BackupV10
    test_data:
      input: formatVersion 10
      expected: ok / issue path
```

**Notes** — `csv-parse` stays in the API; the domain reads parsed rows. The first test checks that `context.source` is present on Node 26.

### T-003 — Migration and financial periods API

```yaml
- title: Migration and financial periods API
- description: >
  Add supabase/migrations/*_financials.sql (design.md Data Model: three tables, partial unique
  indexes for dated and TTM periods, the deferred parent FK), Drizzle typings with the drift
  test, and apps/api/src/modules/financials/: routes, service, repository and
  financials-lock.ts. Routes are GET /stocks/{id}/financials (the columnar FinancialsRead), POST,
  PATCH and DELETE /financials/periods (DELETE answers the snapshot) and POST
  /financials/periods/restore. Bodies are checked in the service with the domain factories and
  today from deps.now(); a value key must be in the stock's tree or the starter tree (which adds
  the item). Every write runs in one transaction under lockFinancials. Errors are 409
  financial_period_exists (existingId) and financial_period_limit (limit). Add the
  design's keys to the logger's SECRET_KEYS, register the module in app.ts, and include
  src/modules/financials/ in coverage at 85 %.
- agent: software-engineer-backend
- depends_on: [T-001]
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] `pnpm db:reset` applies the migration; the drift test passes; RLS is on with no policy
- [ ] The read returns the columnar shape, with TTM first and periods newest first, and values with no trailing zeros
- [ ] Create (dated and TTM), edit (set, `null` removal, keep), delete and restore behave as in design.md; an unchanged PATCH writes nothing
- [ ] One TTM per statement and frequency; two concurrent creates of the same key give one 201 and one 409
- [ ] Another user's stock or period is 404 on every route; no value, label or source reaches a log line
- [ ] Deleting the stock removes its items, periods and values

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2616
    scenario: Create from the starter tree and read
    given: stock ADBE with no financials
    when: POST periods { statement income, frequency annual, ttm false, periodEnd 2025-11-30, values { totalRevenue "23769000000" } }
    then: 201; GET has income.items containing totalRevenue (from the starter tree) and annual.values.totalRevenue ["23769000000"]
    test_data:
      input: as given
      expected: one item, one period
  - id: TC-U-2617
    scenario: TTM uniqueness
    given: an annual income TTM period exists
    when: POST another { ttm true } for income annual, then for income quarterly
    then: 409 financial_period_exists with existingId; the quarterly one is 201
    test_data:
      input: as given
      expected: 409 then 201
  - id: TC-U-2618
    scenario: Unknown key
    given: an empty tree
    when: POST values { notAThing: "1" }
    then: 400 validation_failed at values.notAThing
    test_data:
      input: notAThing
      expected: 400
  - id: TC-U-2619
    scenario: Patch semantics
    given: a period with totalRevenue and costOfRevenue
    when: PATCH values { totalRevenue "1", costOfRevenue null }, then the same PATCH again
    then: totalRevenue "1" manual, costOfRevenue absent; the second leaves updated_at unchanged
    test_data:
      input: as given
      expected: as then
  - id: TC-U-2620
    scenario: Limit
    given: 40 annual income dated periods
    when: POST a 41st dated, then a TTM
    then: 409 financial_period_limit limit 40; the TTM is 201 (not counted)
    test_data:
      input: as given
      expected: 409 then 201
  - id: TC-U-2621
    scenario: Delete and restore
    given: a period with 3 values, sourceNote and retrievedAt
    when: DELETE, then POST restore { entry: snapshot }
    then: 200 snapshot; restore 201 with the same id, times, sources and provenance
    test_data:
      input: snapshot
      expected: identical period
  - id: TC-U-2622
    scenario: Isolation and logs
    given: user B's stock and period; sentinels "777777777.1234" and label "SENTINELROW"
    when: user A calls each route with B's ids; B writes with the sentinels
    then: 404 every time for A; neither sentinel appears in the captured log
    test_data:
      input: as given
      expected: 404s, clean log
```

**Notes** — Build the columnar read in the repository with one query per table, never one per period. Check that the new `SECRET_KEYS` entries do not hide a field another log test reads.

### T-004 — Financials import API and templates

```yaml
- title: Financials import API and templates
- description: >
  Add financials-import.routes.ts and financials-import.service.ts: POST
  /stocks/{id}/financials/import/preview and /import (multipart, text fields before 1-3 file
  parts of 1 MB; a per-route files: 3 limit), and the authenticated GET
  /financials/template.json and template.csv (?statement=). CSV goes through csv-parse (UTF-8
  fatal, BOM stripped), then the domain readers. The preview reports per file and in total
  (design.md "Import preview"), with ticker_mismatch, duplicate_statement and the 5,000-value cap
  as errors. Confirm re-reads the files and writes in one transaction under lockFinancials:
  mergeTree, create periods, replace TTM, mergeValues(..., 'manual'), stamp provenance. 422
  import_has_errors or 409 limits write nothing. AppDeps.financialsRepo is the fault seam.
- agent: software-engineer-backend
- depends_on: [T-002, T-003]
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] The three ADBE files in one request preview and import with 31 periods, 2,096 values and 232 items, and the read gives back every value
- [ ] The preview's counts equal what confirm writes
- [ ] A re-import replaces changed values (marked `manual`), leaves values missing from the file alone, and replaces TTM as a whole
- [ ] An error, a limit breach or an injected repository failure leaves the database unchanged
- [ ] The stock import still refuses a second file
- [ ] The preview of the three ADBE files answers in under 1 s (logged in the quiet timing pass)

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2623
    scenario: Three files, one import
    given: stock ADBE with no financials
    when: preview, then confirm the three ADBE files
    then: preview totals { periodsAdded 31, valuesAdded 2096, valuesChanged 0, itemsAdded 232 }; confirm returns the same; GET income annual TTM totalRevenue "25970000000"
    test_data:
      input: three fixture files
      expected: totals as stated
  - id: TC-U-2624
    scenario: Re-import changes
    given: the ADBE income file imported; then a copy where annual 2024-11-30 totalOperatingProfitLoss is 6741000 and TTM totalRevenue is 26000000
    when: preview, then confirm the copy
    then: valuesChanged includes totalOperatingProfitLoss 2024-11-30 from "7741000000" to "6741000000"; TTM totalRevenue "26000000000"; all other values unchanged
    test_data:
      input: modified copy
      expected: as stated
  - id: TC-U-2625
    scenario: Wrong stock and duplicate statement
    given: stock MSFT
    when: preview the ADBE income file; then two income files for ADBE
    then: error ticker_mismatch naming ADBE and MSFT; error duplicate_statement; confirm gives 422 import_has_errors and writes nothing
    test_data:
      input: as given
      expected: errors as stated
  - id: TC-U-2626
    scenario: Atomic on failure
    given: financialsRepo throws on the 500th value insert
    when: confirm the three ADBE files
    then: a 500 problem; no item, period or value written
    test_data:
      input: injected fault
      expected: empty tables for the stock
  - id: TC-U-2627
    scenario: File problems
    given: four files; a 1 MB + 1 byte file; a Latin-1 CSV; an empty file
    when: preview
    then: 400 validation_failed (too many files); 413 file_too_large; 422 file_unreadable; 422 file_empty
    test_data:
      input: as given
      expected: as then
  - id: TC-U-2628
    scenario: Templates
    given: no token, then a token
    when: GET /financials/template.json?statement=balance
    then: 401; then a Yahoo-shaped file whose items are the balance starter tree with empty values, which readStatementJson reads with 0 errors
    test_data:
      input: statement balance
      expected: starter tree
```

**Notes** — Follow `imports.service.ts` for reading the multipart body. For CSV files the per-file options are `csv.<index>.statement` and `csv.<index>.frequency`.

### T-005 — Backup v10 export

```yaml
- title: Backup v10 export
- description: >
  In modules/exports add listFinancialsForUser (inside the existing repeatable-read,
  read-only transaction) and write BackupV10 from GET /exports/backup.json:
  financials.lineItems in tree order and financials.periods (TTM first, then newest) with
  values, sources and provenance, and no user id. The stock CSV is unchanged. Update the export
  tests that assert the version.
- agent: software-engineer-backend
- depends_on: [T-002, T-003]
- status: backlog
- size: S
```

#### Acceptance criteria

- [ ] The backup has `formatVersion: 10` and parses with `BackupV10`
- [ ] Line items and periods are in the stated order, with no `userId` anywhere
- [ ] The backup CSV is byte-identical to the one before this task for the same data

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2629
    scenario: Backup carries financials
    given: the ADBE files imported for one stock
    when: GET /exports/backup.json
    then: formatVersion 10; 232 line items; 31 periods; each value with source manual; BackupV10.parse passes
    test_data:
      input: imported ADBE
      expected: counts as stated
  - id: TC-U-2630
    scenario: Other users excluded
    given: user B has financials
    when: user A downloads the backup
    then: none of B's items or periods appear
    test_data:
      input: B's data
      expected: absent
```

### T-006 — Web: Financials tab, switches and tree table

```yaml
- title: Web: Financials tab, switches and tree table
- description: >
  Add apps/web/src/features/financials/ per ux-design.md "Financials tab": the stock detail
  loader returns financials (unawaited), FinancialsSection (Suspense + Await keyed per read,
  skeleton, load error with Retry), the statement and frequency ToggleGroups (fin and freq in
  the address with replace, readFinancialsView and financialsSearch, a note for bad values, no
  request on a switch), Expand all, FinancialsTable on the shared DataTable (pinned tree column
  with disclosure buttons, aria-level and aria-expanded; treeRows hides items with no value in
  the frequency; one memoised column per period with TTM first; margin rows; -- for absent; the
  provider marker; mixed-currency headers; the unit and source line), formatFigure, and the
  empty states. Add the financials catalogue in en and th (screen texts and starter-tree
  names). Financials is the fourth tab of the stock page (Stock Detail Tabs v1.0, built
  first): append `financials` to STOCK_TABS, add the tab label to the stocks catalogue (en,
  th), and render FinancialsSection in a forceMount panel like the others (design.md Web,
  Placement and Address). Change Stock Detail Tabs TC-U-2704, which uses tab=financials as the
  bad value, to another bad value.
- agent: react-vite-developer
- depends_on: [T-001]
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] With the ADBE data in the stub API, the income annual view shows the top-level rows collapsed, TTM first, in thousands, with the unit and source line and the margins
- [ ] Expanding a row shows its children indented; Expand all opens every row; the state survives a frequency switch
- [ ] `?tab=financials` opens the Financials tab; opening it from another tab sends no request
- [ ] A switch changes the address with `replace` and sends no request; a bad `fin` or `freq` shows the default with a note inside the Financials panel only
- [ ] Moving to another tab and back keeps `fin`, `freq` and the expanded rows
- [ ] A financials load failure shows the error with Retry in the Financials panel, and the other tabs render
- [ ] The literal scan passes; in Thai the screen texts are Thai and only file labels stay English

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2631
    scenario: Format figures
    given: money "25970000000", money "-2791000000", shares "406750000", perShare "16.7", ratio "0.22", money "499"
    when: formatFigure
    then: "25,970,000", "-2,791,000", "406,750", "16.70", "0.22", "0"
    test_data:
      input: as given
      expected: as then
  - id: TC-U-2632
    scenario: Tree rows
    given: the ADBE income tree and its annual block
    when: treeRows with nothing expanded, then with totalRevenue expanded
    then: first rows Total Revenue, Cost of Revenue, Gross Profit (depth 0); then Business Revenue appears at depth 1 under Total Revenue; otherInvestmentIncome (quarterly only) is not a row in annual
    test_data:
      input: ADBE income
      expected: as stated
  - id: TC-U-2633
    scenario: Switch sends no request
    given: the stock page on Overview with ADBE financials loaded
    when: press the Financials tab, then Balance sheet, then Quarterly, then Expand all, then the Overview tab and the Financials tab again
    then: the address has tab=financials&fin=balance&freq=quarterly; no new request; the 2026-08-31 column is first; Cash appears at depth 4; after the round trip the balance quarterly view is still expanded
    test_data:
      input: six presses
      expected: zero requests
  - id: TC-U-2634
    scenario: Margin row and TTM
    given: the ADBE income annual view
    when: rendered
    then: the columns are TTM, 2025-11-30, 2024-11-30, 2023-11-30, 2022-11-30; Gross margin TTM "89.3 %", Net margin 2024-11-30 "25.9 %"; the source line reads "Yahoo Finance, 11 Dec 2026"
    test_data:
      input: ADBE income
      expected: as stated
  - id: TC-U-2635
    scenario: Section failure is contained
    given: GET /stocks/:id/financials rejects with 500
    when: the stock page renders at ?tab=financials, then the Overview tab is pressed
    then: "Couldn't load the financials." with Retry in the Financials panel; the Overview tab shows the Thesis section
    test_data:
      input: 500
      expected: section alert only
```

**Notes** — Keep the column definitions stable (`useMemo`). Building the rows of 109 balance-sheet items must stay inside NFR-001; add the timing test to `TIMING_FILES`.

### T-007 — Web: period dialog, delete and Undo

```yaml
- title: Web: period dialog, delete and Undo
- description: >
  Per ux-design.md "Period dialog" and "Delete period": FinancialsPanel owns the dialogs,
  fetchers, Undo toast (5000 ms, restore-period with the snapshot), focus requests
  (data-period-menu, the heading) and onCount. Add PeriodDialog (add and edit; Ending or TTM,
  TTM disabled when taken; the tree or starter tree as indented inputs with label search and
  section headings; financials-form-model.ts with checkValues, createBody, and a patchBody that
  sends only changed values, null when cleared), PeriodDeleteDialog (SOLID_DESTRUCTIVE_LIGHT),
  the period header menu, and the stock detail action intents add-period, edit-period,
  delete-period and restore-period (financials-actions.ts, typed results for 400/404/409).
  DeleteStockDialog gains financialPeriodCount.
- agent: react-vite-developer
- depends_on: [T-006]
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] Add creates a dated or TTM period and focuses its menu button once the re-read shows it
- [ ] Edit sends only changed values, with an emptied field sent as `null`
- [ ] The search filters by label and keeps ancestors visible
- [ ] A taken period (dated or TTM) is refused before sending, and a 409 shows on the field
- [ ] Delete with Undo restores the period; focus moves to the neighbour or to the heading
- [ ] The Delete stock dialog names the financial period count, opened from any tab

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2636
    scenario: Patch body
    given: stored { totalRevenue "100", costOfRevenue "-40" }
    when: the user changes totalRevenue to "120" and empties costOfRevenue
    then: patchBody is { values: { totalRevenue: "120", costOfRevenue: null } }
    test_data:
      input: as given
      expected: as then
  - id: TC-U-2637
    scenario: Search keeps ancestors
    given: the ADBE balance tree in the Edit dialog
    when: search "Goodwill"
    then: Goodwill and Accumulated Amortization… rows show with their ancestors Total Assets, Total non-current assets, Net Intangible Assets…; unrelated rows hidden
    test_data:
      input: "Goodwill"
      expected: matches plus ancestors
  - id: TC-U-2638
    scenario: Taken TTM
    given: income annual already has TTM
    when: Add period
    then: the TTM option is disabled with "This statement already has a TTM column"
    test_data:
      input: existing TTM
      expected: option disabled
  - id: TC-U-2639
    scenario: Delete and Undo
    given: three periods
    when: delete the middle one, then press Undo within 5 s
    then: DELETE then restore with the snapshot; after the delete, focus went to the next period's menu
    test_data:
      input: middle period
      expected: two requests in order
```

### T-008 — Web: import dialog

```yaml
- title: Web: import dialog
- description: >
  Per ux-design.md "Import dialog": FinancialsImportDialog (files -> review -> done) takes the
  ApiClient and calls the preview and import routes with FormData (text fields before the
  files), accepts 1-3 JSON or CSV files (removable, a fourth refused), shows the per-CSV and
  unit/currency options only when a CSV is chosen, keeps the File objects and re-sends them on
  confirm, and offers template downloads (statement picker) through api.download + saveFile.
  The review shows totals, a collapsible block per file, errors first (file and place, capped
  at 50), changed values grouped per period in thousands (capped at 200 per file) and collapsed
  warnings; Import is aria-disabled while errors exist. After success: a toast, a revalidate, a
  switch to the first imported statement, and focus on the heading. Problem codes are worded
  through problemText.
- agent: react-vite-developer
- depends_on: [T-006]
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] The preview and confirm requests carry the same fields and the same `File` objects, in order
- [ ] Errors keep Import disabled with the reason; Back keeps the files and options
- [ ] Every API problem and preview error code of design.md has a message in en and th
- [ ] After import the table shows the imported view and focus is on the heading

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2640
    scenario: Three JSON files
    given: the three ADBE files chosen
    when: Preview, then Import
    then: both FormData bodies hold scale and currency, then three file parts in the chosen order (the same File objects); no CSV options shown
    test_data:
      input: three files
      expected: identical bodies
  - id: TC-U-2641
    scenario: Fourth file refused
    given: three files chosen
    when: the user adds a fourth
    then: "Choose up to 3 files"; the list keeps three
    test_data:
      input: four files
      expected: three kept
  - id: TC-U-2642
    scenario: Errors block import
    given: a preview answer with ticker_mismatch on ADBE_cash_flow.json
    when: the review renders
    then: "ADBE_cash_flow.json: this file is for MSFT, not ADBE." shown first; Import aria-disabled with its reason; pressing it sends nothing
    test_data:
      input: errors [{ file 2, ticker_mismatch }]
      expected: no POST /import
  - id: TC-U-2643
    scenario: Done
    given: a successful import whose first file is the balance sheet
    when: the import answers 200 with totals 9 periods, 890 values
    then: toast "Imported 9 periods · 890 values"; address tab=financials&fin=balance; focus on the Financials heading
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
  API, web component and E2E levels. Cover:
  - the import matrix: the three ADBE files alone and together, re-import, CSV with a tree and a
    Yahoo copy, units, ticker mismatch, duplicate statement, bad cells and paths, the caps;
  - the tree rules: merge order, cycles, items missing from the file, frequency-only items;
  - TTM (unique, replaced, not counted, margins) and manual-wins;
  - limits and races, privacy and log sentinels;
  - accessibility (light, dark, Thai light, Thai dark), 360 px and keyboard walkers (FIN_STATES
    from design.md Risks, entered at ?tab=financials), the Thai screen with English file labels;
  - the tab: deep link, a switch from and back to another tab (no request, fin and freq and
    the expanded rows kept), Undo after a tab switch, Delete stock counts from any tab, and the
    Thai tab list with four labels at 360 px;
  - the migration on populated data, timing (NFR-001), and the existing-test updates named in
    design.md Risks.
  Output docs/features/financials/v1.0/test-cases.md in the Thesis log's format.
- agent: software-tester-design
- depends_on: []
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] SUT definition documented
- [ ] TC-xxx cases cover happy path, boundaries (dates 1899/1900/today/tomorrow, 4 and 5 decimals, 40 and 41 annual, 80 and 81 quarterly, 400 and 401 items, 5,000 and 5,001 values, 3 and 4 files, 1 MB), error paths, business rules and privacy
- [ ] Every FR and NFR maps to at least one case
- [ ] Each TC includes Level, Input, Expected Output, Preconditions and Mock needed

**Notes** — Runs in parallel with the engineering tasks; depends only on the requirements and design.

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
  e2e/lib/fin.ts (seedFinA = the three ADBE files imported, FIN_STATES). Add the
  e2e/quick-map.json entry for features/financials/, the FIN_STATES enter at ?tab=financials
  (the st-* tab walkers of Stock Detail Tabs gain the Financials tab), a pnpm test:report:fin script and the test
  report. Run the full gate (.claude/rules/test-gate.md), never beside an E2E run.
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
