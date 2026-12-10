---
version: 1.0
status: active
date: 2026-12-10
requires: design.md
ux-design: ux-design.md
---

# Development Plan: CEO Style

## Summary

- **Total tasks** — 7
- **Estimated effort** — about 5 days
- **Critical path** — [T-001](#t-001--domain-ceo-rules-lens-and-backup-v9) → [T-002](#t-002--migration-and-ceo-years-api) → [T-003](#t-003--stocks-read-ceostyle-exports-and-log-redaction) → [T-005](#t-005--web-ceo-history-section-and-dialogs) → [T-007](#t-007--automate-tests--ceo-style)

Test ids use `TC-U/A/C/E-24xx`. The existing system is known (Thesis log is the template), so no discovery task.

## Tasks

### T-001 — Domain: CEO rules, lens and backup v9

```yaml
- title: Domain: CEO rules, lens and backup v9
- description: >
  In packages/domain add ceo.ts (CEO_STYLES, CeoYear, ceoYearInput({ currentYear }),
  ceoYearPatch({ currentYear }), latestCeoYear(now)); add the ceoStyle single-valued lens to
  CONCENTRATION_LENSES (after the other single lenses) and GroupableStock.ceoStyle, so
  STOCK_FILTERS gains the CEO style filter; add ceo_style to EXPORT_ONLY_HEADERS; add BackupV9
  (BackupV8 + ceoYears, formatVersion 9) and make it the current Backup. Update the existing
  domain tests that count lenses, filters or CSV columns. See design.md Data Model and ADR-002..007.
- agent: software-engineer-backend
- depends_on: []
- status: test
- size: M
```

#### Acceptance criteria

- [ ] `ceoYearInput` accepts a valid year and refuses year 1899, a year after `currentYear`, a 101-character name, an unknown style, a 1,001-character note and unknown keys (path = the key)
- [ ] An empty note becomes `null`; CRLF is normalised; lengths count code points
- [ ] `latestCeoYear` returns the UTC year of now + 14 h
- [ ] `groupConcentration` with lens `ceoStyle` groups by style with a Not set group
- [ ] `applyStockFilters` filters by `ceoStyle` (OR within, "Not set" for null)
- [ ] `BackupV9` parses a valid backup and rejects an unknown key with the key as path
- [ ] Domain coverage stays at or above 95 %

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2400
    scenario: Year bounds
    given: currentYear 2026
    when: ceoYearInput parses year 1899, 1900, 2026, 2027
    then: 1899 and 2027 fail on path year; 1900 and 2026 pass
    test_data:
      input: { year: 2027, ceoName: "A", style: "operator" }
      expected: issue path year
  - id: TC-U-2401
    scenario: Unknown style and key
    given: a valid body
    when: style is "boss" or an extra key "age" is present
    then: issue on path style, issue on path age
    test_data:
      input: { year: 2024, ceoName: "A", style: "boss" }
      expected: path style
  - id: TC-U-2402
    scenario: Text normalisation
    given: note "  \r\nline  " and a name of 100 emoji
    when: parsed
    then: note keeps line breaks as \n and is trimmed; 100 code points pass, 101 fail
    test_data:
      input: { note: "", ceoName: "x" }
      expected: note null
  - id: TC-U-2403
    scenario: Current year near midnight
    given: now 2026-12-31T20:00:00Z
    when: latestCeoYear(now)
    then: 2027 (Bangkok already in the new year)
    test_data:
      input: 2026-12-31T20:00:00Z
      expected: 2027
  - id: TC-U-2404
    scenario: Lens and filter
    given: three stocks with ceoStyle turnaround, turnaround, null
    when: groupConcentration by ceoStyle and applyStockFilters with ceoStyle=[""]
    then: groups turnaround 2 and Not set 1; the filter returns the null stock
    test_data:
      input: ceoStyle values
      expected: counts 2 and 1
  - id: TC-U-2405
    scenario: Backup v9 and CSV header
    given: a backup with ceoYears
    when: BackupV9 parses it, and EXPORT_ONLY_HEADERS is read
    then: it parses; an extra key fails with the key as path; ceo_style is listed
    test_data:
      input: formatVersion 9
      expected: ok / issue path
```

**Notes** — Place `ceoStyle` last among the single-valued lenses; update the 16-lens, 19-filter and 26-column assertions.

### T-002 — Migration and CEO years API

```yaml
- title: Migration and CEO years API
- description: >
  Add supabase/migrations/*_ceo_years.sql (design.md Data Model), Drizzle typing in
  src/db/schema with the drift test, and apps/api/src/modules/ceo/ (routes, service, repository):
  GET list, POST, PATCH, DELETE (answers snapshot) and POST restore. Bodies are checked in the
  service with the domain schemas and latestCeoYear(deps.now()). 409 ceo_year_exists carries
  existingId. Register in app.ts. Add ceoName to the logger's secret keys. Another user's stock or
  row is 404. Coverage config includes src/modules/ceo/ at 85 %.
- agent: software-engineer-backend
- depends_on: [T-001]
- status: test
- size: L
```

#### Acceptance criteria

- [ ] The migration applies on a populated database and `db:reset`; RLS is on and the Data API refuses the table
- [ ] Create, list (newest year first), patch, delete and restore work as in design.md; a taken year is 409 with `existingId`
- [ ] PATCH writes and moves `updated_at` only when something changed
- [ ] Deleting a stock deletes its rows
- [ ] No name or note reaches a log line, including on a forced DB error
- [ ] 401 without a token; another user's stock or row is 404
- [ ] p95 of POST/PATCH/DELETE under 300 ms with 40 rows (quiet-pass timing test)

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2410
    scenario: Duplicate year on create
    given: a stock with a 2024 row
    when: POST year 2024
    then: 409 ceo_year_exists with existingId of the 2024 row
    test_data:
      input: { year: 2024, ceoName: "B", style: "operator" }
      expected: 409
  - id: TC-U-2411
    scenario: Patch moves year onto a taken year
    given: rows 2023 and 2024
    when: PATCH 2023 to year 2024
    then: 409 and nothing changes
    test_data:
      input: { year: 2024 }
      expected: 409
  - id: TC-U-2412
    scenario: Patch with no change
    given: a stored row
    when: PATCH with identical values
    then: 200 and updatedAt unchanged
    test_data:
      input: same body
      expected: updatedAt equal
  - id: TC-U-2413
    scenario: Delete then restore
    given: a row
    when: DELETE, then POST restore with the snapshot
    then: the row returns with the same id and times; restoring into a refilled year is 409
    test_data:
      input: snapshot
      expected: 201 / 409
  - id: TC-U-2414
    scenario: Another user's data
    given: user B's stock
    when: user A lists, posts, patches, deletes
    then: 404 not_found each time
    test_data:
      input: B's ids
      expected: 404
  - id: TC-U-2415
    scenario: Log redaction
    given: a forced repository failure with a sentinel name and note
    when: the request fails
    then: no log line contains either sentinel
    test_data:
      input: "SENTINEL-NAME"
      expected: absent
```

**Notes** — Mirror `theses.{routes,cases,privacy,logging,latency,supabase}.test.ts`; model the migration test on `scripts/theses-integration.test.ts`.

### T-003 — Stocks read ceoStyle, exports and log redaction

```yaml
- title: Stocks read ceoStyle, exports and log redaction
- description: >
  Add the latest-year sub-select to stocks.repository.ts so every Stock carries ceoStyle
  (null without a row); reject ceoStyle as an unknown key on POST and PATCH /stocks; strip it in
  the service's merge. Exports: listCeoYearsForUser feeds BackupV9 inside the existing repeatable
  read transaction; the CSV writes ceo_style; the import treats ceo_style as a known, unmapped,
  ignored header. Update the API tests that assert the backup version, CSV column count and Stock
  shape.
- agent: software-engineer-backend
- depends_on: [T-001, T-002]
- status: test
- size: M
```

#### Acceptance criteria

- [ ] `GET /stocks` and `GET /stocks/{id}` return `ceoStyle` equal to the latest year's style, or null
- [ ] Adding a later year, or deleting the latest, changes `ceoStyle` on the next read
- [ ] `POST` and `PATCH /stocks` with `ceoStyle` are 400 on path `ceoStyle`
- [ ] `backup.json` is `formatVersion: 9` with `ceoYears` (stock id, then year descending, no user id); `backup.csv` has the `ceo_style` column
- [ ] Importing a file with a `ceo_style` column gives no Unknown column warning, lists it in `ignoredColumns` and writes nothing
- [ ] `GET /stocks` p95 does not regress beyond the existing latency tests' limits

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2420
    scenario: Derived current style
    given: rows 2021 founder_led and 2024 turnaround
    when: GET /stocks/{id}
    then: ceoStyle turnaround; after deleting 2024 it is founder_led
    test_data:
      input: two rows
      expected: turnaround then founder_led
  - id: TC-U-2421
    scenario: Key refused on stock writes
    given: a stock
    when: PATCH { ceoStyle: "operator" }
    then: 400 validation_failed path ceoStyle
    test_data:
      input: { ceoStyle: "operator" }
      expected: 400
  - id: TC-U-2422
    scenario: Backup v9
    given: two stocks, one with two rows
    when: GET /exports/backup.json
    then: formatVersion 9, ceoYears sorted, no userId key
    test_data:
      input: seeded rows
      expected: ordered list
  - id: TC-U-2423
    scenario: CSV column and import header
    given: a stock with a row
    when: export CSV, then preview an import of it
    then: ceo_style shows the style; preview lists ceo_style in ignoredColumns with no warning
    test_data:
      input: CSV
      expected: ignored
```

**Notes** — Follows the `portfolios` sub-select pattern in `stocks.repository.ts`.

### T-004 — Web: CEO style lens, filter and Group by

```yaml
- title: Web: CEO style lens, filter and Group by
- description: >
  Make the web follow the domain lens: add the ceoStyle label and the seven style labels to the
  `lenses` catalogue (en, th) and `useLensLabels`; the filter sheet shows a CEO style section, the
  Group by select an option, the export and clipboard tables the ceo_style column; carry ceoStyle
  in StubApi/makeStock and the favorite overlay types. Update the tests that count sections,
  lenses and options and the literal-scan allowlist if needed. Address key `ceoStyle`, an empty
  value is Not set. See ux-design.md "Filters sheet and Group by".
- agent: react-vite-developer
- depends_on: [T-001]
- status: test
- size: M
```

#### Acceptance criteria

- [ ] The Filters sheet has a CEO style section with counts and Not set last; picking one filters `/stocks` with no request
- [ ] Group by offers CEO style on `/concentration` and groups correctly, Thai labels included
- [ ] The CSV export and copy include `ceo_style`
- [ ] `?ceoStyle=` in the address reads and writes canonically; a bad value is dropped with one note
- [ ] No English text in Thai (the leak scan passes); `literal-scan` passes

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2430
    scenario: Filter section
    given: stocks with two styles and one unset
    when: the Filters sheet opens
    then: section CEO style lists each value with a count, Not set last and italic
    test_data:
      input: three stocks
      expected: 3 options
  - id: TC-U-2431
    scenario: Address round trip
    given: ?ceoStyle=turnaround&ceoStyle=
    when: readFilters then filterSearch
    then: the same address; ?ceoStyle=boss is dropped with a note
    test_data:
      input: query
      expected: canonical
  - id: TC-U-2432
    scenario: Group by
    given: /concentration with the lens set to ceoStyle
    when: the page renders in English and Thai
    then: groups named by label, Not set group present
    test_data:
      input: lens=ceoStyle
      expected: labelled groups
  - id: TC-U-2433
    scenario: Export column
    given: rows on screen with styles
    when: csvOfRows
    then: header includes ceo_style with the canonical key values
    test_data:
      input: rows
      expected: column present
```

### T-005 — Web: CEO history section and dialogs

```yaml
- title: Web: CEO history section and dialogs
- description: >
  Build features/ceo/ per ux-design.md: CeoSection (Suspense + Await keyed per read, skeleton,
  load error with Retry), CeoPanel (dialogs, Undo 5000 ms, focus requests, announcer), CeoDialog
  (add and edit, ceo-form-model.ts with checkValues/createBody/patchBody over the domain schema,
  taken-year check against the list and on 409), CeoDeleteDialog (SOLID_DESTRUCTIVE_LIGHT). The
  stock detail loader returns ceoYears unawaited; the action routes add-ceo-year, edit-ceo-year,
  delete-ceo-year and restore-ceo-year to ceo-actions.ts (JSON in the payload field). The page
  header shows the current style in the section heading. Catalogue `ceo` in en and th. A save,
  delete or Undo re-reads the stock so ceoStyle updates. Text is rendered as text only
  (static scan like thesis-static).
- agent: react-vite-developer
- depends_on: [T-002, T-003, T-004]
- status: test
- size: L
```

#### Acceptance criteria

- [ ] The section appears between Relations and Thesis with the rows newest first and "Current: <style>, N years" in the heading
- [ ] Add, Edit and Delete work; a taken year shows the error naming the existing row; Undo restores for 5 s
- [ ] A CEO load failure shows the local alert with Retry and never reaches `RouteError`
- [ ] Focus: after a save on the row's Edit button, after a delete on the neighbour's Edit or the heading
- [ ] Everything reads in Thai; no English leak; keyboard-only works; 360 px does not overflow
- [ ] No `dangerouslySetInnerHTML`, `innerHTML` or markdown library in the folder

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2440
    scenario: Heading shows current style
    given: rows 2021 founder_led, 2024 turnaround
    when: the section renders
    then: heading text includes Turnaround and 2 years; first row is 2024
    test_data:
      input: two rows
      expected: order 2024, 2021
  - id: TC-U-2441
    scenario: Form validation
    given: the dialog open
    when: year 2099, empty name, no style are submitted
    then: three field errors and no request
    test_data:
      input: blanks
      expected: 3 errors
  - id: TC-U-2442
    scenario: Taken year
    given: a 2024 row and the dialog on Add
    when: year 2024 is typed
    then: error names the existing CEO and no request is sent; a server 409 shows the same error
    test_data:
      input: 2024
      expected: error text
  - id: TC-U-2443
    scenario: Patch body
    given: Edit on a row
    when: only the note is cleared
    then: the body is { note: null }
    test_data:
      input: cleared note
      expected: { note: null }
  - id: TC-U-2444
    scenario: Delete and Undo
    given: a row
    when: Delete is confirmed, then Undo within 5 s
    then: a restore request with the snapshot is sent and the row returns
    test_data:
      input: snapshot
      expected: restore called
  - id: TC-U-2445
    scenario: Load failure
    given: the list request rejects
    when: the page renders
    then: the alert with Retry shows; the rest of the page stays; Retry re-reads
    test_data:
      input: reject
      expected: alert
```

### T-006 — Design test cases — CEO style

```yaml
- title: Design test cases — CEO style
- description: >
  Using the software-tester-design skill, produce structured TC-xxx cases (TC-A/C/E-24xx) for
  every FR and NFR of requirements.md across API, database, web component and E2E levels,
  including the privacy, accessibility (light, dark, Thai), 360 px and keyboard walkers, the
  migration on populated data, and the existing-test updates named in design.md Risks. Output
  docs/features/ceo-style/v1.0/test-cases.md in the Thesis log's format.
- agent: software-tester-design
- depends_on: []
- status: done
- size: M
```

#### Acceptance criteria

- [ ] SUT definition documented
- [ ] TC-xxx cases cover happy path, boundaries (years 1899/1900/current/next, 100 and 101 characters), error paths, business rules and privacy
- [ ] Every FR and NFR maps to at least one case
- [ ] Each TC includes Level, Input, Expected Output, Preconditions and Mock needed

**Notes** — Runs in parallel with engineering tasks; depends only on requirements and design.

### T-007 — Automate tests — CEO style

```yaml
- title: Automate tests — CEO style
- description: >
  Using the software-tester-automation skill, convert the TC-xxx cases of T-006 into runnable
  tests at every level: API/database (ceo.{routes,cases,privacy,logging,latency,supabase}),
  scripts/ceo-integration.test.ts, web component tests, and E2E e2e/ce-{entries,filters,privacy,
  a11y,responsive,keyboard,thai}.spec.ts with e2e/lib/ce.ts (seed, CE_STATES). Add the
  e2e/quick-map.json entry for features/ceo/, a pnpm test:report:ce script, and the test report.
  Run the full gate (.claude/rules/test-gate.md); never beside an E2E run.
- agent: software-tester-automation
- depends_on: [T-001, T-002, T-003, T-004, T-005, T-006]
- status: blocked
- blocked_reason: full gate not green: TC-E-718 (thesis log, 200 entries within 1 s) measures about 1,005-1,056 ms on 10 runs; cause not isolated (CEO card ruled out)
- size: L
```

#### Acceptance criteria

- [ ] All TC-* from T-006 automated and passing; titles start with their TC id
- [ ] Full gate green: db:reset, test:supabase, lint, typecheck, test, build, test:e2e
- [ ] Coverage thresholds hold (domain 95 %, API ceo module 85 %, web features 70 %)
- [ ] `test-report.md` produced with pass/fail per TC id; findings pinned with `test.fail` are listed

**Notes** — Report "T-007 done" with the gate report in the format of `.claude/rules/test-gate.md`.

## Status Legend

| Status | Changed By | Meaning |
|--------|-----------|---------|
| `backlog` | Orchestrator | Ready, waiting to be picked up |
| `doing` | Orchestrator / Agent | Agent actively working |
| `blocked` | Agent | Stuck, needs human intervention |
| `test` | Agent | Dev done, needs testing |
| `review` | Agent / Tester | Human must review before advancing |
| `done` | Human | Approved and complete |
