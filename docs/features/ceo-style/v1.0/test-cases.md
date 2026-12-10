---
version: 1.0
status: draft
date: 2026-12-10
requires: requirements.md, design.md, ux-design.md, dev-plan.md
task: T-006
---

# Test Cases: CEO Style

Test design for [requirements.md](requirements.md), [design.md](design.md) and
[ux-design.md](ux-design.md). It keeps the 26 `TC-U-24xx` cases already written into tasks T-001 to
T-005 of [dev-plan.md](dev-plan.md) (same ids, none renumbered; section 3 indexes them) and adds
three series: `TC-A-24xx` (API, database, backup, privacy), `TC-C-24xx` (web component and static)
and `TC-E-24xx` (end to end). `software-tester-automation` (T-007) turns every case into a test
whose title starts with its id.

**ID scheme.** This slice uses the 24xx range. The level letter is part of the id, so the three new
series start where the plan says (`TC-A-2450`, `TC-C-2460`, `TC-E-2470`) and run on without a gap
for the number; `TC-A-2460` and `TC-C-2460` are different cases. Data API exposure of
`app.ceo_years` is the existing `TC-A-106` extended in T-002 and is traced as such.

## 0. Inputs, assumptions and conventions

| Source | Used for |
|---|---|
| requirements.md | FR-001..FR-010, NFR-001..NFR-004, UC-001..UC-004 |
| design.md | data model, `ceoYearInput`/`ceoYearPatch`/`latestCeoYear`, API contracts, ADR-001..009, Risks |
| ux-design.md | copy, focus order, ARIA names, responsive rules, contrast points left to E2E |
| dev-plan.md T-001..T-005 | the 26 `TC-U-24xx` cases (extended, not duplicated) |
| CLAUDE.md | file naming (`modules/<name>/<name>.{routes,cases,...}.test.ts`, `scripts/*-integration.test.ts`, `e2e/<xx>-*.spec.ts`, `e2e/lib/<xx>.ts`, `stateTests` walkers), timing files, `StubApi` |

Levels: **Unit** (domain, existing in the plan), **API** (`app.inject` on the local database; also
script-level checks against the stack), **Component** (Testing Library, `StubApi`, jsdom),
**Static** (source scan, build), **E2E** (Playwright, web + API + local Supabase). Priority: P1
smoke, P2 regression, P3 edge. Technique: BVA, EP, DT (decision table), ST (state transition), EG
(error guessing), UC (use case).

**Behaviour taken from design.md that the cases rely on.**

- List order is `year` descending; one row per `(stock, year)`; the year upper bound is
  `latestCeoYear(deps.now())` = UTC year of now + 14 h, the lower bound is 1900 (DB CHECK 1900..2200).
- Bodies are validated in the service with the domain schemas (the bound depends on the clock);
  unknown keys fail with the key as path; restore errors are prefixed `entry.`.
- `409 ceo_year_exists` carries `existingId` on create, patch (new year taken) and restore.
- A patch writes, and moves `updated_at`, only when a value differs; `note: null` clears the note.
- `ceoStyle` on a stock is the style of its latest-year row (by `year`, never by `created_at`), or `null`.
- `BackupV9`: `formatVersion: 9`, `ceoYears` ordered by stock id then year descending, no user id.
  `backup.csv` gains `ceo_style` (27 columns). Import knows `ceo_style` and ignores it.
- Styles (canonical keys, `CEO_STYLES` order): `founder_led`, `professional_manager`,
  `turnaround`, `operator`, `visionary`, `financial_engineer`, `other`.

**Case anatomy.** Level, Priority, Technique, covers, Preconditions, Input, Expected Output, Mock
needed. Where the documents are silent the expected value is marked **(proposed)** and listed in
section 9.

**Test data sets.**

| Set | Content |
|---|---|
| CE-A | Users U and V (random ids per file). U: NVDA (US, USD), PTT (TH, THB), AAPL (US), no CEO rows. V: MSFT (US) with one CEO row (`SENTINEL-V-NAME`). |
| CE-B | U's NVDA with 2021 John Smith `founder_led` (note none), 2023 Jane Doe `turnaround`, 2024 Jane Doe `turnaround` with note "Cut costs.\nExited two segments."; PTT with 2022 `operator`; AAPL with none. Current styles: NVDA turnaround, PTT operator, AAPL null. |
| CE-C | U's NVDA with 40 rows (years 1985..2024), names 100 characters, notes 1,000 characters. |
| CE-D | The seven styles spread over seven stocks plus two with none (filter, Group by, export). |
| Clock | Fixed `now` where stated (API: `deps.now`; web: fake timers), else the real clock. |

## 1. SUT definition

**System under test.** The CEO Style slice: `app.ceo_years`; `modules/ceo` serving five routes under
`/stocks/{stockId}/ceo-years`; the derived `ceoStyle` on every stock read; the domain `ceoYearInput`,
`ceoYearPatch`, `latestCeoYear`, the `ceoStyle` lens (filter, Group by), `ceo_style` CSV column and
`BackupV9`; the CEO history section, year dialog and delete flow on `/stocks/:id`; the CEO style
filter section and Group by option.

| Part | Inputs | Outputs | Boundaries and invariants |
|---|---|---|---|
| Domain schema | `year`, `ceoName`, `style`, `note?`, `currentYear` | normalised row or issues with paths | year integer 1900..currentYear; name 1..100 code points after trim; style in 7; note 1..1,000 code points after trim, CRLF to LF, empty to `null`; unknown key fails with the key as path |
| API | bearer identity, `stockId`, `ceoYearId`, JSON body | `CeoYear`, `{ items }`, `{ snapshot }`, problem JSON | every query scoped by `userId`; another user's stock or row is 404; response never has `userId`; one row per stock and year |
| Database | rows | rows | CHECKs on year, name, style, note; unique `(stock_id, year)`; composite FK to the owner's stock with cascade; RLS on, no policy |
| Derived `ceoStyle` | stock rows | `string or null` on `Stock` | latest year wins; follows add, patch of year, delete, restore, cascade; not writable through `/stocks` |
| Lens | stocks | filter section, Group by option, `ceo_style` column | OR within a filter, "Not set" last; single-valued; canonical key in addresses and files |
| Backup / CSV / import | user | `BackupV9`, 27-column CSV, preview | every row of the user and none of another; no user id; import ignores `ceo_style` |
| Section | rows, lang | list, heading, states | newest first; text only; own loading and error state; current style in the heading |
| Dialog | field values | POST or PATCH | validates before send; taken year caught on screen and on 409; keeps values on failure; edit sends changed fields only |
| Delete | row | DELETE then restore | confirm, 5 s Undo restores the same row |

## 2. Business flow map

- **Happy path (UC-001, UC-002, UC-004).** Open a stock, the CEO history section streams in, Add year
  (year defaults), type the name, pick a style, save; the row shows first, the heading names the
  current style; the stock is now found by the CEO style filter and grouped by it.
- **Alternative flows.** Backfill older years (current style does not change); add a later year
  (it does); edit one field; edit with no change; clear the note; move a row to another free year;
  delete then Undo (UC-003); delete the latest year (current style falls back); Show more on a long
  note; first row from the empty state; export and backup; delete the stock with rows.
- **Exception flows.** Validation errors (client and server); taken year (client and 409); network,
  500, 400, 404 on save; Undo into a refilled year; Undo after the stock is gone; load failure and
  Retry; session expiry mid-save; another user's stock or row; unauthenticated.
- **Edge cases.** Years 1899, 1900, current, current+1; the Bangkok new year (UTC+14); name 100 and 101
  code points (emoji, Thai marks); note 1,000 and 1,001; CRLF; NUL; two parallel creates for one year;
  create racing a patch onto the same year; 40 rows; markup and long unbroken words in name and note;
  `?ceoStyle=boss`.

## 3. Existing coverage (TC-U-24xx in dev-plan.md, kept as written)

| Task | Ids | What they cover |
|---|---|---|
| T-001 domain | TC-U-2400..2405 | year bounds, unknown style and key, text normalisation, `latestCeoYear` near midnight, lens and filter, `BackupV9` and the CSV header |
| T-002 API | TC-U-2410..2415 | duplicate year on create, patch onto a taken year, no-op patch, delete and restore, another user's data, log redaction |
| T-003 stocks and exports | TC-U-2420..2423 | derived current style, key refused on stock writes, backup v9, CSV column and import header |
| T-004 web lens | TC-U-2430..2433 | filter section, address round trip, Group by, export column |
| T-005 web section | TC-U-2440..2445 | heading with current style, form validation, taken year, patch body, delete and Undo, load failure |

Also existing and reused: `TC-A-106` (Data API cannot read `app.ceo_years`, extended in T-002),
`TC-A-508` (backup snapshot, re-run with CEO rows), `TC-E-023` (API output has no token), the
`schema.drift` test with `app.ceo_years`.

**Existing tests that must change (design.md Risks; owned by T-001, T-003, T-004).** They are not
new cases; T-007 confirms each passes after the update (TC-C-2493 checks the list is complete).

| Existing assertion | Becomes |
|---|---|
| `STOCK_FILTERS` count 19 and order (`filters.test.ts`, `filter-sheet` tests, `filter-address.test.ts`) | 20, `ceoStyle` last |
| `CONCENTRATION_LENSES` length 16 and order; Group by option count (`concentration-*.test.tsx`, `concentration.test.ts`) | 17, `ceoStyle` last of the single-valued lenses |
| CSV 26 columns (stock-shares, `export.test.ts`, `exports.transactions.test.ts`) | 27, `ceo_style` after the existing export-only headers |
| `BackupV8` as current `Backup`, `formatVersion: 8` (`exports.*` tests, `export.test.ts`) | `BackupV9`, 9 |
| `Stock` shape in `makeStock`, `StubApi`, API stock fixtures (`toEqual` on whole stocks) | carries `ceoStyle` |
| `MESSAGES`/catalogue parity and the leak scan (`lenses`, `bundles` tests) | new keys in en and th |

## 4. API, database, backup and privacy cases (TC-A-24xx)

### TC-A-2450
**Level** API (script) · **P1** · EG · covers NFR-002, NFR-004.
**Pre** stack up, migration applied, one row inserted by `psql`. **Input** read `pg_class`,
`pg_policies` and the row as the owner role. **Expected** `relrowsecurity = t`; 0 policies on
`app.ceo_years`; owner reads the row. **Mock** none. *(`scripts/ceo-integration.test.ts`.)*

### TC-A-2451
**Level** API (script) · **P1** · EG · covers NFR-002.
Existing `TC-A-106`, extended: REST (`/rest/v1/ceo_years`, profile `app`) with the publishable key and
a signed-in token answers not-ok and never returns the sentinel name; `SET ROLE anon` and
`authenticated` then `select * from app.ceo_years` fail with `permission denied for schema app`.
**Mock** none.

### TC-A-2452
**Level** API (script) · **P2** · EP · covers FR-001.
**Input** `information_schema.columns` of `app.ceo_years`. **Expected** `year smallint` not null;
`ceo_name text` not null; `style text` not null; `note text` nullable; `created_at`/`updated_at`
timestamptz not null; `user_id`, `stock_id` uuid not null; index `ceo_years_user_stock_year` on
`(user_id, stock_id, year desc)`; unique `(stock_id, year)`. **Mock** none.

### TC-A-2453
**Level** API (script) · **P1** · BVA · covers FR-001, FR-002, NFR-004.
**Input** raw `insert` through `psql` bypassing the service: year 1899, 1900, 2200, 2201; name of 0,
1, 100, 101 characters; style `boss`; note of 0, 1, 1,000, 1,001 characters; a second row for the
same stock and year; a row with a `stock_id` of another user's stock. **Expected** rejected: 1899, 2201,
0 and 101 name, `boss`, 0 and 1,001 note, duplicate year (`ceo_years_stock_id_year_key`), foreign-key
violation (`23503`); accepted: 1900, 2200, 1 and 100 name, 1 and 1,000 note.

### TC-A-2454
**Level** API (script) · **P1** · EG · covers NFR-004 (migration leaves data unchanged).
**Pre** populated stocks, lists, holdings, theses, relations, transactions. **Input** run
`supabase db reset` to the migration before this one, load the data, apply `*_ceo_years.sql`; compare
`md5` of each pre-existing table before and after; also re-run the migration file in a rolled-back
transaction after dropping the new table. **Expected** every existing table identical; `count(ceo_years) = 0`;
`GET /stocks` returns every stock with `ceoStyle: null`; the re-run raises no error.

### TC-A-2455
**Level** API · **P1** · EP · covers FR-009.
**Pre** CE-B. **Input** `DELETE /stocks/{NVDA}`, then `select count(*) from app.ceo_years where
stock_id = NVDA`; delete the owning list or a thesis of the stock. **Expected** stock delete leaves 0
rows for NVDA and PTT's row untouched; deleting a list or thesis changes no CEO row. Deleting another
user's stock is 404 and leaves its rows.

### TC-A-2456
**Level** API · **P1** · EP · covers FR-001, FR-003.
**Pre** CE-A. **Input** `GET /stocks/{NVDA}/ceo-years` with no rows; then CE-B. **Expected** 200
`{ items: [] }`; then items in years 2024, 2023, 2021 regardless of insertion order (insert 2021 last);
no `userId` key; `createdAt`/`updatedAt` ISO strings.

### TC-A-2457
**Level** API · **P1** · EP · covers FR-001.
**Input** seven POSTs, one per style, years 2018..2024, name "A". **Expected** 201 each, `style`
echoed in canonical key, `note` `null`, `createdAt == updatedAt`, `id` UUID, `stockId` the path's, no
`userId`. A minimal body and a body with a note both pass; the note is echoed.

### TC-A-2458
**Level** API · **P1** · BVA · covers FR-001, FR-002.
**Pre** clock fixed at `2026-12-31T09:59:59Z`, then `2026-12-31T10:00:00Z` (UTC+14 rolls the year at
10:00 UTC). **Input** years 1899, 1900, 2026, 2027, 2028, `2024.5`, `"2024"` (string), `0`, `-1`,
`null`, missing. **Expected** at 09:59:59: 201 for 1900 and 2026 (each on a free year slot, one per
stock); 400 on `year` for 1899, 2027, 2028, the fraction, the string, 0, -1, null, missing. At
10:00:00: 2027 becomes 201 and 2028 stays 400. A second pair of runs with `now` at
`2026-01-01T00:00:00Z` shows 2026 allowed and 2027 refused (the clock is the only bound).

### TC-A-2459
**Level** API · **P1** · BVA · covers FR-001.
**Input** `ceoName` of 1 character, 100 `a`, 100 emoji (200 UTF-16 units), 100 Thai code points with
combining marks, 101 `a`, 101 emoji, `"  x  "`, `"   "`, `""`, missing, number `5`. **Expected** 201 for
the first four (trimmed `"x"` for `"  x  "`); 400 on `ceoName` for 101 `a`, 101 emoji, whitespace
only, empty, missing, number. The stored name is exactly what is echoed.

### TC-A-2460
**Level** API · **P1** · BVA · covers FR-001.
**Input** `note` of 1 `a`, 1,000 `a`, 1,000 emoji, 1,001 `a`, `"   "`, `""`, `null`, absent,
`"  Cut\r\ncosts  "`, a number. **Expected** 201 for 1, 1,000, 1,000 emoji, `"Cut\ncosts"` (trimmed,
CRLF to LF); `"   "`, `""`, `null` and absent store `null`; 400 on `note` for 1,001 and the number.

### TC-A-2461
**Level** API · **P2** · EP · covers FR-001.
**Input** `style` of `"boss"`, `"Founder-led"`, `"FOUNDER_LED"`, `""`, `null`, `5`, missing.
**Expected** 400 on `style` each (labels and upper case are not keys); nothing written.

### TC-A-2462
**Level** API · **P2** · EG · covers FR-001, NFR-004.
**Input** body `null`, `[]`, `"text"`, `{}`, empty body, valid body plus `userId`, `id`, `stockId`,
`createdAt`, `age`. **Expected** 400 `validation_failed`; for the extra keys the path is the key;
problem JSON carries `requestId`; no row written; content type `application/problem+json`.

### TC-A-2463
**Level** API · **P2** · EG · covers FR-001, NFR-004.
**Input** `ceoName: "a\u0000b"`; `note: "x\u0000"`; patch with NUL; restore with NUL in `entry.note`.
**Expected** 400 `validation_failed` on that path (`ceoName`, `note`, `entry.note`); no 500; no row
written; no log line with the text.

### TC-A-2464
**Level** API · **P1** · DT · covers FR-002.
**Pre** CE-B. **Input** POST year 2024 on NVDA; POST 2024 on PTT (other stock); POST 2024 after
deleting NVDA's 2024 row; POST 2024 on U's NVDA as user V. **Expected** 409 `ceo_year_exists` with
`existingId` = the 2024 row's id and nothing written; 201 on PTT; 201 after the delete; 404 for V (not
409: no leak that the year exists).

### TC-A-2465
**Level** API · **P1** · ST · covers FR-002, NFR-004.
**Pre** CE-A, NVDA with no rows. **Input** two `POST year 2024` fired in parallel (`Promise.all`,
different names), repeated 20 times on fresh years. **Expected** exactly one 201 and one 409 each
time, never two 201 and never a 500; `count(*)` for the stock and year is 1; the 409 `existingId`
equals the 201's id.

### TC-A-2466
**Level** API · **P1** · EP · covers FR-004.
**Pre** CE-B. **Input** PATCH of `ceoName` only; `style` only; `note` only; `note: null`; `year` to a
free year (2022); `year` to a taken year (2021 onto 2023); several fields at once; `{}`; an invalid
value in one of two fields; unknown key. **Expected** 200 and only the sent fields change; `{}` and
identical values leave `updatedAt` equal; a real change moves `updatedAt` past `createdAt`; `note: null`
clears; year 2022 moves the row and the list reorders; the taken year is 409 with `existingId` and the
row is unchanged; invalid in one of two fields is 400 and neither is written; unknown key 400 on its path.

### TC-A-2467
**Level** API · **P2** · ST · covers FR-002, NFR-004.
**Input** PATCH row A to year 2025 and `POST year 2025` in parallel, 20 rounds. **Expected** exactly
one succeeds, the other is 409; the unique index is never violated into a 500; the final state has one
row for 2025.

### TC-A-2468
**Level** API · **P1** · EP · covers FR-004.
**Pre** CE-B. **Input** `DELETE .../{id}`; the same DELETE again; DELETE with a malformed id; DELETE of
a row id under another stock's path. **Expected** 200 `{ snapshot }` equal to the row as listed (id,
times, name, style, note); the repeat is 404; the malformed id is 400 or 404 **(proposed: same as
theses)**; the wrong stock path is 404 and the row is untouched.

### TC-A-2469
**Level** API · **P1** · EP · covers FR-004.
**Input** delete a row and `POST .../restore { entry: snapshot }`. **Expected** 201; the row returns
with the same id, `createdAt` and `updatedAt`; the list order is as before; `ceoStyle` is as before.

### TC-A-2470
**Level** API · **P1** · DT · covers FR-004, FR-002.
**Input** restore: (a) year refilled meanwhile; (b) id already present; (c) stock deleted meanwhile;
(d) `entry.stockId` differs from the path; (e) `updatedAt` before `createdAt`; (f) `updatedAt` in the
future; (g) unknown key in `entry`; (h) `entry` missing, `null`, an array; (i) year after the current
year; (j) style invalid. **Expected** (a) 409 `ceo_year_exists` with `existingId`; (b) 409
`ceo_year_exists` **(proposed: id and year clash share the code)**; (c) 404; (d)..(j) 400
`validation_failed` with paths `entry.stockId`, `entry.updatedAt`, `entry.updatedAt`, `entry.<key>`,
`entry`, `entry.year`, `entry.style`; nothing is written in any case.

### TC-A-2471
**Level** API · **P1** · EP · covers NFR-002.
**Pre** CE-A with V's MSFT row. **Input** as U: list, POST, PATCH, DELETE, restore against V's
stock, and PATCH, DELETE against V's row id under U's own stock path. **Expected** 404 `not_found`
every time, identical body shape to a missing stock; V's data unchanged; the response carries no V
field.

### TC-A-2472
**Level** API · **P1** · EP · covers NFR-002.
**Input** each of the five routes without a token, with a malformed token, with an expired token.
**Expected** 401 `unauthenticated` with `WWW-Authenticate: Bearer`; no row read or written.

### TC-A-2473
**Level** API · **P1** · EP · covers FR-005.
**Pre** CE-B. **Input** `GET /stocks` and `GET /stocks/{id}`. **Expected** NVDA `turnaround`, PTT
`operator`, AAPL `null`; `GET /stocks?listId=` the same; `ceoStyle` is a string or `null`, never
missing and never `undefined`.

### TC-A-2474
**Level** API · **P1** · ST · covers FR-005.
**Pre** NVDA with 2021 `founder_led`. **Input** in turn: POST 2024 `turnaround`; POST 2018 `operator`
(older); PATCH 2024 to year 2019; PATCH 2021 style to `visionary`; DELETE 2024 row; DELETE the
remaining rows; restore one. Read the stock after each step. **Expected** `ceoStyle` is `founder_led`,
`turnaround`, `turnaround` (older year does not win), then the style of the new latest (2021:
`founder_led` after the move), `visionary`, ... `null` when no row, the restored row's style after
restore.

### TC-A-2475
**Level** API · **P2** · EG · covers FR-005.
**Input** insert 2024 first and 2023 second (so `created_at` order is the reverse of year order); a row
`updated` last for the older year. **Expected** `ceoStyle` is the 2024 style: latest by year, not by
`created_at` or `updated_at`.

### TC-A-2476
**Level** API · **P1** · EG · covers FR-005, NFR-004.
**Input** `POST /stocks` and `PATCH /stocks/{id}` with `ceoStyle: "operator"`; `PATCH` with `ceoYears`;
`POST` with `ceoStyle: null`. **Expected** 400 `validation_failed` on path `ceoStyle` (or `ceoYears`);
no write; a PATCH merge of a stock read back (which carries `ceoStyle`) through the web's patch builder
sends no `ceoStyle`.

### TC-A-2477
**Level** API · **P1** · EP · covers FR-008, FR-005.
**Pre** CE-B plus V's rows. **Input** `GET /exports/backup.json`. **Expected** `formatVersion: 9`;
`ceoYears` for U only, ordered by stock id then year descending, each with `id, stockId, year,
ceoName, style, note, createdAt, updatedAt`, no `userId`; V's `SENTINEL-V-NAME` absent; the document
parses with the domain `BackupV9`; with no rows `ceoYears` is `[]`; `stocks` entries carry no
`ceoStyle` **(proposed: derived, so not duplicated)**.

### TC-A-2478
**Level** API · **P2** · ST · covers FR-008, NFR-004.
Existing `TC-A-508` re-run with CEO rows: `exports.ceo.snapshot.test.ts` mocks the repository to
commit a CEO row and a stock between the reads of `buildBackup`. **Expected** the backup shows either
both or neither (one `repeatable read` transaction); the CEO rows only name stocks in the same document.

### TC-A-2479
**Level** API · **P1** · EP · covers FR-008.
**Pre** CE-B. **Input** `GET /exports/backup.csv`. **Expected** 27 columns; `ceo_style` present once,
with the canonical key (`turnaround`, `operator`, empty for AAPL); BOM and CRLF as before; every other
column unchanged; a stock with a name containing a comma still quotes correctly.

### TC-A-2480
**Level** API · **P1** · EG · covers FR-008.
**Pre** a CSV and an XLSX with a `ceo_style` column holding `turnaround`, plus two valid rows.
**Input** `POST /imports/preview` and `POST /imports` (create and update modes) with each file.
**Expected** no "Unknown column" warning; `ignoredColumns` lists `ceo_style` once; no stock is given a
style, no CEO row is created, an update import leaves existing CEO rows alone; both rows import.

### TC-A-2481
**Level** API · **P1** · EG · covers NFR-002.
**Input** log stream of a quiet-logger app; run create, patch, delete, restore and an import with
sentinels `SENTINEL-CEO-NAME` and `SENTINEL-CEO-NOTE`; then a forced repository failure (23514 check
violation and a generic throw) on each write. **Expected** no log line contains either sentinel, the
body, or the pg `detail`; the problem body of the forced failure is a generic 500 with `requestId` and
no sentinel; `ceoName` and `note` are in `REDACT_PATHS`/`SECRET_KEYS` (the redaction unit test).

### TC-A-2482
**Level** API (script + supabase) · **P1** · EP · covers NFR-002.
**Input** real Supabase tokens for U and V against the real API process; U reads V's rows; token with
`role=anon`; token for a deleted user. **Expected** 404 for V's data, 401 for the others; the API
makes no outbound HTTP call during CEO writes (spy on `fetch` and sockets); no sentinel in the API's
captured log.

### TC-A-2483
**Level** API · **P2** · EG · covers NFR-004.
**Input** the `AppDeps.ceoRepo` seam throws after the existence check but before the write, and in the
middle of a restore; also a write while the DB is down. **Expected** 500 or 503 problem JSON, no
partial row, a following list shows the prior state; PATCH that fails leaves `updated_at` unchanged.

### TC-A-2484
**Level** API · **P2** · EP · covers FR-001, NFR-004.
**Input** `GET /openapi.json`; the schema drift test; `app.ceo_years` Drizzle typing against
`information_schema`. **Expected** the five routes are listed under `bearerAuth` with the 400, 401, 404
and 409 responses; no drift between Drizzle typing and the database; `Stock` documents `ceoStyle`
nullable.

### TC-A-2485
**Level** API (timing, quiet pass) · **P1** · EP · covers NFR-001.
**Pre** CE-C (40 rows on the stock). **Input** 100 sequential POST (fresh stock each, 39 rows
pre-seeded), PATCH and DELETE+restore; record each latency through `app.inject`. **Expected** p95
under 300 ms for each of POST, PATCH and DELETE; the figures are logged. File
`ceo.timing.test.ts` runs in the `*.timing.test.ts` pass, never beside other load.

### TC-A-2486
**Level** API (timing, quiet pass) · **P2** · EP · covers NFR-001, FR-005.
**Pre** 500 stocks, 2,000 CEO rows. **Input** 50 `GET /stocks`. **Expected** p95 within the existing
limit of `stocks.latency.test.ts` (no regression from the sub-select); `EXPLAIN` of the read shows an
index probe on `ceo_years_user_stock_year`, no sequential scan of `ceo_years` per stock **(proposed)**.

### TC-A-2487
**Level** API · **P3** · EG · covers FR-001, FR-002.
**Input** 1,000 rows requested over the years 1900..current for one stock (127 rows max by year);
`POST` for 128 years. **Expected** the 127th distinct year is accepted and the repeat is 409; there is
no row-count limit beyond the unique year **(proposed: no limit; the year range bounds it)**; list
returns all 127 rows in order, and the response stays under 1 s.

### TC-A-2488
**Level** API · **P3** · EG · covers FR-001, NFR-004.
**Input** names and notes with markup (`<img onerror=x>`), SQL (`'; drop table app.stocks;--`), 1,000
character unbroken word, Thai text with combining marks, right-to-left text, zero-width characters.
**Expected** stored and returned byte for byte (after trim and CRLF rule); `app.stocks` intact; no
interpretation.

## 5. Component and static cases (TC-C-24xx)

Web tests use `renderApp(path, stubApi)` with `StubApi` and `makeStock`; the stub answers
`/stocks/:id/ceo-years` routes and carries `ceoStyle` (`features/ceo/cases-helpers.tsx`: `ceoA`,
`ceoServer`). Files: `features/ceo/ceo-cases-{section,dialog,delete,load,thai,static}.test.tsx`,
`features/stock-filters/ceo-filters.test.tsx`, `features/concentration/ceo-concentration.test.tsx`,
`features/exports/ceo-export.test.tsx`; timing cases in a file listed in `TIMING_FILES`.

### TC-C-2460
**Level** Component · **P1** · EP · covers FR-003.
**Pre** CE-B on NVDA. **Input** render `/stocks/:id`. **Expected** the CEO history card is a sibling
between the Relations and Thesis sections in DOM order; `h2` "CEO history"; heading text "Current:
Turnaround · 3 years"; `ol` of three `article`s in 2024, 2023, 2021 order; each row shows the year in
`<time dateTime>`, the name, the style label as a badge, Edit and Delete named "Edit 2024 CEO entry" and
"Delete 2024 CEO entry"; the first note is clamped with Show more.

### TC-C-2461
**Level** Component · **P1** · EP · covers FR-003, FR-005.
**Input** a stock with no rows; a stock with one row ("1 year", singular); a stock whose rows are all
deleted in the stub. **Expected** the empty card "No CEO history yet" with Add year; heading "Current:
not set" with none; "1 year" with one; plural text from the catalogue (`_one`/`_other`).

### TC-C-2462
**Level** Component · **P1** · EP · covers FR-003, NFR-003.
**Input** the CEO read is a pending promise while the stock card and other sections are ready.
**Expected** the stock details render at once; the CEO card shows three skeleton lines with
`aria-busy="true"` and an `sr-only` text; no layout jump when rows arrive; a second read keeps the
last resolved rows on screen (no skeleton flash).

### TC-C-2463
**Level** Component · **P2** · EP · covers FR-003.
**Input** rows 1985, 2003, 2024 (gaps); 40 rows (CE-C); a note of exactly two lines and one of five;
a 100-character name. **Expected** only real years are rows (no filler for the gaps); 40 rows render;
Show more appears only when the note is longer than two lines (`aria-expanded`, `aria-controls`) and
toggles; the name wraps (`wrap-anywhere`), no horizontal overflow of the card.

### TC-C-2464
**Level** Component · **P1** · EG · covers NFR-004.
**Input** name `<img src=x onerror=alert(1)>`, note `<script>alert(1)</script> **bold** [l](javascript:x)`,
5,000-character word, `&amp;`. **Expected** shown as literal text; no `img` or `script` element in the
card; no `a` with `javascript:`; no markdown rendering; `document.body.innerHTML` has no injected node.

### TC-C-2465
**Level** Static · **P1** · EG · covers NFR-004.
**Input** scan `features/ceo/**` (non-test). **Expected** no `dangerouslySetInnerHTML`, `innerHTML`,
`insertAdjacentHTML`, markdown library import (`ceo-static.test.ts`, as `thesis-static`); no network
call outside the API client (`fetch(`, `XMLHttpRequest`).

### TC-C-2466
**Level** Component · **P1** · BVA · covers FR-001, FR-002.
**Pre** fake timers at `2026-12-10`. **Input** open Add year, type years `1899`, `1900`, `2026`, `2027`,
`""`, `abc`, `20 24`, `02024`. **Expected** default year 2026 on an empty stock (latest + 1 capped at the
current year with rows: with a 2024 row it is 2025; with 2026 it is 2026 and the taken-year error shows
at once); the field keeps digits only and `maxLength=4` (letters and spaces never appear); 1899 and 2027
and empty show the year error and send nothing; 1900 and 2026 pass; the error is on the Year field
(`aria-invalid`, `aria-describedby`).

### TC-C-2467
**Level** Component · **P1** · BVA · covers FR-001.
**Input** name of 100 code points (ASCII, emoji, Thai with marks), 101, `"   "`, empty. **Expected**
100 passes; 101 shows the error and sends nothing; the counter counts code points and is
`aria-live="off"`; whitespace only and empty show the required error; the typed value is trimmed in
the body.

### TC-C-2468
**Level** Component · **P1** · BVA · covers FR-001.
**Input** note of 1,000 and 1,001 code points, `""`, `"  "`, CRLF text. **Expected** 1,001 errors;
1,000 passes; empty and whitespace are sent as omitted (create) or `null` (edit of a stored note); the
counter is correct; line breaks are kept.

### TC-C-2469
**Level** Component · **P1** · EP · covers FR-001, FR-010.
**Input** open the Style select. **Expected** seven options in `CEO_STYLES` order with English labels
Founder-led, Professional manager, Turnaround, Operator, Visionary, Financial engineer, Other; the
placeholder "Select a style" while unset; submitting with none shows the Style error; the option values
sent in the body are the canonical keys.

### TC-C-2470
**Level** Component · **P1** · DT · covers FR-002.
**Pre** a 2024 row by Jane Doe. **Input** type 2024 on Add; Edit a different row onto 2024; Edit the row
2024 itself and keep 2024; then a server 409 for a year the list did not show. **Expected** Add: the
error "2024 already has an entry (Jane Doe). Edit it instead." appears on the Year field before
sending and no request is sent; Edit onto 2024: same error; Edit keeping its own year: no error; the
server 409 shows the same error on Year (from `existingId` the name is looked up, or the message falls
back to the generic taken-year text) and the dialog stays open with values kept.

### TC-C-2471
**Level** Component · **P1** · EP · covers FR-004.
**Pre** CE-B. **Input** Edit 2023 and change only the name; only the style; clear the note; change the
year; change nothing and Save. **Expected** the body has only changed fields (`{ ceoName }`, `{ style }`,
`{ note: null }`, `{ year }`); with no change nothing is sent and a "No changes to save" toast shows;
Edit opens with focus on CEO name; Add opens with focus on Year.

### TC-C-2472
**Level** Component · **P1** · DT · covers FR-001, NFR-004.
**Input** Save fails with: network error (status 0), 500, 400 `validation_failed` with paths `year`
and `ceoName`, 404 (stock gone), 409; then retry succeeds. **Expected** the dialog stays open, every
typed value is kept; network and 500 show the form `Alert`; 400 puts messages on the named fields; 404
shows "This stock no longer exists." **(proposed text)**; 409 as TC-C-2470; the Save button is
`aria-disabled` while busy and its spinner has `motion-reduce:animate-none`.

### TC-C-2473
**Level** Component · **P1** · ST · covers FR-004.
**Input** Delete 2024 -> AlertDialog "Delete the 2024 CEO entry?" with Cancel focused; Cancel; Delete
again and confirm; Undo within 5 s; let a second delete's toast lapse at 5,000 ms (fake timers); Undo
when restore answers 409 (year refilled), 404 (stock gone), network error. **Expected** Cancel changes
nothing; confirm sends DELETE and the row leaves; the sonner toast has Undo for exactly 5000 ms; Undo
sends `restore-ceo-year` with the snapshot DELETE returned and the row returns in order; after the
toast lapses no restore is possible; restore failures show a toast with the reason (taken year names
the existing row) and the row stays deleted.

### TC-C-2474
**Level** Component · **P1** · EP · covers FR-004, NFR-003.
**Input** after a save, after a delete with a neighbour, after deleting the only row, after Undo.
**Expected** focus: save -> that row's Edit button (found by `data-ceo-edit` after the re-read); delete
-> the neighbour row's Edit button, else the card heading (`tabIndex=-1`); only row -> heading; Undo ->
the restored row's Edit button; focus is never on `body` after the dialog closes.

### TC-C-2475
**Level** Component · **P1** · ST · covers FR-005, FR-003.
**Input** the stock detail with the stub's `ceoStyle`; add a later year, add an older year, edit the
latest style, delete the latest, Undo. **Expected** after each write the stock is re-read and the
heading shows the new current style at once; an older year leaves it; `ceoStyle` on the stock list page
(back navigation) is updated.

### TC-C-2476
**Level** Component · **P1** · ST · covers FR-003, NFR-004.
**Input** the CEO list request rejects (500, network), then Retry resolves; a 404 for the list.
**Expected** a local `role="alert"` "Couldn't load the CEO history." with Retry in the card; the rest of
the page stays; `RouteError` is never shown; Retry revalidates and shows rows; the Add year button is
not offered while failed **(proposed)**; the Thesis and Relations sections are unaffected.

### TC-C-2477
**Level** Component · **P1** · EP · covers FR-010.
**Input** `renderInThai` for every state: rows, empty, loading, error, Add dialog, Edit dialog with
errors, delete dialog, toasts, Show more; plus a language switch with the dialog open. **Expected**
every text, `aria-label`, placeholder and the plural count in Thai (`_other` only); the seven style
labels in Thai; `expectNoEnglish` passes; Thai tone marks are not clipped in the badge (`h-auto
leading-normal` under `:lang(th)`); a switch re-words the open dialog and its errors in place; dates are
digits, years in CE.

### TC-C-2478
**Level** Component · **P1** · EP · covers FR-006.
**Pre** CE-D. **Input** open Filters on `/stocks`. **Expected** 20 sections in `STOCK_FILTERS` order with
CEO style last; its checkboxes named `<label>, <N> stocks` in `CEO_STYLES` order with only used values
listed (or all seven with 0 **(proposed: only values present in the stocks plus any unknown stored value,
as other lenses)**); "Not set" last and italic; picking one filters the table, writes `ceoStyle=<key>`
with `replace` and sends no request; OR within the section; AND with another filter; the Filters
button shows "Filters 1 active".

### TC-C-2479
**Level** Component · **P1** · EP · covers FR-007.
**Input** `/concentration?lens=ceoStyle` with CE-D, measure count and value, English and Thai. **Expected**
Group by offers 17 options with CEO style after the other single-valued lenses; groups named by the
label, ordered as other lenses (size, then label), a "Not set" group for stocks with none; a stock is
counted in one group only (single-valued, no multi-value note); a regroup sends no request (TC-E-406
style assertion on the stub's call log); the Over N% badge applies as for other lenses.

### TC-C-2480
**Level** Component · **P1** · EP · covers FR-006, FR-007.
**Input** addresses `?ceoStyle=turnaround`, `?ceoStyle=turnaround&ceoStyle=`, `?ceoStyle=boss`,
`?ceoStyle=Turnaround`, `?lens=ceoStyle`, `?ceoStyle=` on `/stocks`, `/lists/:id`, `/concentration`,
`/chains` and `/portfolios/:id`. **Expected** valid values filter and survive a reload; `boss` and
`Turnaround` (wrong case) are dropped with one note each and the address is not rewritten; an empty
value is Not set; unrelated `utm_*` is ignored silently; every page applies the same filter to its own
stocks; the See concentration and chain links keep the pick.

### TC-C-2481
**Level** Component · **P2** · EP · covers FR-006.
**Input** a favorite star pressed, a portfolio scope and a list scope with a CEO style filter on.
**Expected** the favorite overlay and scope keep `ceoStyle` on each stock (the overlay merges, never
drops the field); the filter and the stars agree; `/portfolios/:id` holdings table filters by the style.

### TC-C-2482
**Level** Component · **P1** · EP · covers FR-008, FR-010.
**Input** export CSV and copy-as-table from `/stocks` (English and Thai) with a style filter on.
**Expected** the header has `ceo_style`; the cells are canonical keys (`turnaround`) in both languages;
rows and order are those on screen; the file name is unchanged; the clipboard text uses tabs and no BOM.

### TC-C-2483
**Level** Component · **P2** · EP · covers FR-005.
**Input** `makeStock`, `StubApi` and the API client types. **Expected** `ceoStyle` defaults to `null`;
`StubApi` derives it from its CEO rows after a write; no stock form (create or edit) shows a CEO style
field and no body built by `createBody`/`patchBody` contains `ceoStyle`.

### TC-C-2484
**Level** Component · **P1** · EP · covers NFR-003.
**Input** keyboard only (`userEvent`): Tab through the section, open Add with Enter, fill, Ctrl/Cmd+Enter
submits, Esc closes, Tab order Year -> CEO name -> Style (arrow keys and Enter on the select) -> Note ->
Cancel -> Save; Delete with Enter then Esc. **Expected** order as specified; Esc returns focus to the
opener found by `data-ceo-edit` or the Add ref; Radix returning focus to a removed node is handled; no
keyboard trap; each control has an accessible name.

### TC-C-2485
**Level** Component · **P2** · EP · covers FR-010.
**Input** catalogue parity and `literal-scan`. **Expected** every key of `locales/en/ceo.ts` and the new
`lenses` keys exists in `th`; typed keys compile (`pnpm typecheck`); the literal scan passes with the
allowlist unchanged (ceiling 30); plurals `_one`/`_other` in English, `_other` in Thai; no `localeCompare`
with a Thai locale; no hard-coded style label outside the catalogue.

### TC-C-2486
**Level** Component (timing file) · **P2** · EP · covers NFR-001.
**Input** 1,000 stocks; toggle a CEO style filter and the Group by lens 20 times. **Expected** zero
requests in the stub call log for each; the median regroup time is logged and under 200 ms in jsdom
**(proposed, as TC-C-917)**. The file is in `TIMING_FILES`.

### TC-C-2487
**Level** Component · **P2** · EG · covers FR-004, NFR-004.
**Input** a 401 on a save, on a delete and on the list read. **Expected** the API client refreshes once
and retries; after a failed refresh the session-ended path takes over and no "could not save" toast
is raised.

### TC-C-2488
**Level** Component · **P2** · EG · covers FR-001, NFR-003.
**Input** the dialog at 360 px (`mediaAt(360)`) with errors on all fields and a 100-character name;
the section with CE-C. **Expected** the dialog has `max-h-[90svh] overflow-y-auto`; Add year keeps its
text; the actions stay on the first line (class contract); no element wider than the card (class and
`wrap-anywhere` checks; the pixel proof is E2E TC-E-2485).

### TC-C-2489
**Level** Component · **P2** · EG · covers FR-002, NFR-004.
**Input** two Add dialogs saved quickly (double click Save; Enter twice). **Expected** one POST only
(the button is `aria-disabled` while busy and the second submit is ignored); no duplicate row; no
focus loss.

### TC-C-2490
**Level** Component · **P2** · EP · covers FR-009.
**Pre** a stock with CEO rows. **Input** open Delete stock. **Expected** the dialog still works and
the stock page reload after delete lands on `/stocks` without a CEO request; the stock-delete sentence
is unchanged **(proposed: the plan adds no CEO count to it)**.

### TC-C-2491
**Level** Component · **P2** · EP · covers FR-003, FR-006.
**Input** `/stocks` table with the style data. **Expected** no CEO column is added to the stock table
(out of scope: the style is filter and Group by only) **(proposed)**; the Columns menu is unchanged.

### TC-C-2492
**Level** Static (build) · **P2** · EP · covers NFR-001.
**Input** `vite build` into a temp folder. **Expected** the `features/ceo` code is in the stock-detail
chunk, not the entry chunk; the entry chunk grows by at most 2 KB gzip; no new dependency in
`package.json`.

### TC-C-2493
**Level** Static · **P2** · EP · covers FR-006, FR-007, FR-008.
**Input** run the existing suites named in section 3's update table. **Expected** every one asserts
the new counts (20 filters, 17 lenses, 27 CSV columns, `formatVersion` 9, `ceoStyle` on `Stock`)
and none still asserts the old numbers (grep for `toHaveLength(16)`, `26`, `formatVersion).toBe(8)`
in those files finds none).

## 6. End-to-end cases (TC-E-24xx)

Specs `e2e/ce-{entries,filters,export,privacy,a11y,responsive,keyboard,thai}.spec.ts` with
`e2e/lib/ce.ts` (`seedCeA` = dataset CE-B plus CE-D, `CE_STATES`, locators, `apiAs` helpers
`ceoYears`, `addCeoYear`, `patchCeoYear`, `deleteCeoYear`, `restoreCeoYear`). Every test signs in
its own fresh admin-created user. Waits: after a click, wait for the real signal (the row, the toast, the
dialog leaving the page), never a fixed sleep. Mock-mode pair is not used.

**`CE_STATES`** (12, each in four variants: light, dark, Thai light, Thai dark): `section-rows` (3
rows), `section-empty`, `section-loading` (route delayed), `section-error` (list aborted),
`dialog-add` (empty), `dialog-add-errors`, `dialog-edit`, `dialog-delete`, `toast-undo`,
`long-content` (100-character name, 1,000-character note expanded), `filters-ceo-section`,
`concentration-ceo` (Group by CEO style). States that write (`toast-undo`, a delete) are `fresh: true`.

### TC-E-2470
**Level** E2E · **P1** · UC · covers FR-001, FR-003, FR-005, UC-001, UC-002.
**Pre** user with NVDA, no rows. **Input** open the stock, Add year (default current year), name "Jane
Doe", style Turnaround, note, Add year; add 2021 "John Smith" Founder-led. **Expected** the row appears
at once and focus is on its Edit button; the heading reads "Current: Turnaround · 1 year" then "2
years"; the older year does not change the current style; rows newest first; `GET` via `apiAs` agrees
with the screen.

### TC-E-2471
**Level** E2E · **P1** · UC · covers FR-004, UC-003.
**Pre** CE-B. **Input** Edit 2023 (change name), save; clear the note of 2024; Delete 2024, wait for the
toast, press Undo within 5 s; Delete 2024 again, let the toast go. **Expected** each change shows after the
re-read and persists after a page reload; Undo restores id, time and note; after the toast lapses the
row is gone and the API list agrees; current style falls back to the 2023 row's.

### TC-E-2472
**Level** E2E · **P1** · ST · covers FR-002.
**Pre** CE-B. **Input** Add year 2024 on the UI; then in two browser pages of the same user add the same
free year 2025 at the same moment; Undo of a delete after another tab refilled that year. **Expected**
the taken-year error naming the existing row; for the race exactly one row exists and the loser sees the
error without losing typed values; the Undo conflict shows a message and the refilled row is untouched.

### TC-E-2473
**Level** E2E · **P1** · EP · covers FR-009.
**Pre** CE-B. **Input** delete NVDA through the UI; then read `backup.json` and the stock URL.
**Expected** the stock page is the not-found view; `ceoYears` of the backup has no NVDA row and still
has PTT's; no orphan.

### TC-E-2474
**Level** E2E · **P1** · UC · covers FR-006, FR-007, UC-004.
**Pre** CE-D (seven styles plus two unset) in a list `Core`. **Input** on `/stocks` filter CEO style
Turnaround, then Turnaround + Operator, then Not set; the same on `/lists/<Core>`; open `/concentration`
Group by CEO style, measures count and value; the See concentration and chain links with the filter.
**Expected** rows match `apiAs` and the style data; counts in the sheet equal the rows; the filter and the
regroup send no `/api` request (network log); the groups sum to the stock count; "Not set" group has the
two; the address carries `ceoStyle`; reload keeps it; the page for `/chains` and a portfolio applies
the filter too.

### TC-E-2475
**Level** E2E · **P1** · ST · covers FR-005, FR-006.
**Input** add a later year with another style to a stock; delete the latest year; edit the latest
year's style. After each, open `/stocks?ceoStyle=<key>`. **Expected** the stock moves between filter
results exactly as the current style changes; the stock appears under "Not set" when its last row is
deleted.

### TC-E-2476
**Level** E2E · **P1** · EP · covers FR-008.
**Pre** CE-B. **Input** download the stock CSV (Bangkok timezone), copy the table, download
`backup.json` and `backup.csv` on `/import-export`; switch to Thai and repeat the CSV. **Expected** the
CSV header has `ceo_style` with canonical values in both languages; the backup is `formatVersion: 9`
with all rows, no user id, no other user's rows; `backup.csv` has 27 columns; the file names are
unchanged.

### TC-E-2477
**Level** E2E · **P2** · EP · covers FR-008.
**Input** the import wizard with a CSV that has a `ceo_style` column; confirm. **Expected** the preview
shows `ceo_style` in the ignored-columns note with no warning; the stocks import; no CEO row is created;
re-importing the exported CSV (round trip) restores the stocks and leaves CEO history as it was.

### TC-E-2478
**Level** E2E · **P1** · EP · covers NFR-004.
**Input** an `apiAs` seed on a database reset to the migration before `*_ceo_years.sql`, then migrated
(the stack helper), then sign in and open the stocks. **Expected** every pre-existing stock, list,
holding and thesis shows unchanged; every CEO section shows the empty state; adding a row works. (The
data proof is TC-A-2454; this case proves the UI path.)

### TC-E-2479
**Level** E2E · **P1** · EP · covers NFR-002.
**Input** user B opens user A's stock URL; calls A's CEO routes through `apiAs(B)`; B's own sections
show no A row; B's `backup.json` has none; A signs out and the page is not reachable without sign-in.
**Expected** 404 not-found page and 404 responses; B sees only B's rows; the sentinel name of A is
absent from every B response.

### TC-E-2480
**Level** E2E · **P1** · EG · covers NFR-002.
**Input** type sentinels `SENTINEL-CEO-NAME-E2E` and `SENTINEL-CEO-NOTE-E2E` in the dialog, save, edit,
delete, restore, filter, export. **Expected** `zz-api-logs` (the whole-log scan) and `dev-server.log`
(without the `[vite]` lines) contain neither sentinel; no `console` message contains them; the address
bar never contains them (the filter uses keys only).

### TC-E-2481
**Level** E2E · **P1** · EP · covers NFR-003, FR-010.
**Input** axe walker (`stateTests`, wcag2a, wcag2aa, wcag21aa, best practice) over `CE_STATES` x four
variants; the measured contrast of the style badge, the heading's muted text, Edit and Delete icons,
the error text and the solid destructive Delete in light and dark. **Expected** 0 violations per state
(`color-contrast` follows the owner decision of 2026-12-07 in `e2e/lib/axe.ts`: left out of axe, measured
blocks skip until tokens are retuned); `aria-busy` skeleton, `role="alert"` and `ol` named by the
heading are present; the toast Undo is reachable; modal states disable `aria-hidden-focus` as the other
specs do.

### TC-E-2482
**Level** E2E · **P1** · EP · covers NFR-003.
**Input** at 360 px: the section with CE-C (40 rows, long names), the dialogs with all errors, the
filter sheet as a bottom sheet, Group by. **Expected** `scrollWidth <= clientWidth` for the page (the
data-table boxes are skipped by the helper), the dialog fits in 90 svh and scrolls inside, Add year
keeps its text, targets are at least 24 px, the row actions stay on the first line.

### TC-E-2483
**Level** E2E · **P1** · EP · covers NFR-003.
**Input** keyboard only (`trackPointer` shows no pointer event): add a year, edit, delete with Undo
(Undo reachable with Tab within the 5 s toast), filter by CEO style in the sheet, Group by. **Expected**
every step done without a pointer; focus order as in ux-design; after a save focus is on the row's Edit;
after a delete on the neighbour or the heading; Esc closes and focus returns to the opener; the style
select works with arrows and Enter.

### TC-E-2484
**Level** E2E · **P1** · EP · covers FR-010.
**Input** `userWithLanguage('th')`: add, edit, taken-year error, delete, Undo, filter, Group by,
export; then `switchInPlace` between languages with a dialog open. **Expected** every text in Thai
(`englishLeaks` empty), the style labels in Thai, request bodies, addresses, the CSV and the clipboard
identical to English; a switch makes no CEO request; the language `PATCH /settings` is the only extra
request.

### TC-E-2485
**Level** E2E · **P2** · ST · covers FR-003.
**Input** abort the list request (`page.route`) on first load, press Retry with the route restored;
abort a save and press Save again; make the save return 500 once. **Expected** a local alert with Retry,
the rest of the stock page fully usable, no `RouteError`; Retry shows the rows; the failed save keeps the
dialog and its values; the retry saves exactly one row.

### TC-E-2486
**Level** E2E · **P1** · EG · covers NFR-004.
**Input** save name `<img src=x onerror="window.__x=1">` and note `<script>window.__x=1</script>`,
reload, open filters, export. **Expected** shown as text; `window.__x` undefined; the CSV keeps no CEO
text (only the style key); the backup JSON escapes them as strings.

### TC-E-2487
**Level** E2E · **P1** · EP · covers NFR-001.
**Input** record the network log while toggling CEO style filters and Group by 20 times on 1,000 seeded
stocks. **Expected** zero `/api` requests from the filter and regroup; the browser interaction p95
is logged and below 200 ms **(proposed, same figure as TC-E-2125)**. The API p95 figures are TC-A-2485.
Placed in a `FINAL_SPECS` timing spec (`ce-perf.spec.ts`).

### TC-E-2488
**Level** E2E · **P2** · EG · covers FR-004, NFR-002.
**Input** session expires (token cleared on the server side) while the dialog is open, then Save.
**Expected** the client refreshes once; on a failed refresh the user lands on sign-in with `next` set to
the stock page and no "could not save" toast; after signing in again the typed row is not saved
(nothing half-written).

### TC-E-2489
**Level** E2E · **P2** · EP · covers FR-003, FR-005.
**Input** the sidebar Favorites entry and `/stocks?favorite=yes&ceoStyle=turnaround` together; a
portfolio page filtered by the style; the list page with the style filter and Export. **Expected**
filters combine by AND across keys; the result line counts match; the starred stocks keep their
CEO-derived result after a star press (no re-read, overlay keeps `ceoStyle`).

## 7. Traceability

| Requirement | Cases |
|---|---|
| FR-001 store one row per stock and year (year, name 1-100, style, note 1-1,000) | TC-U-2400..2402, TC-U-2410; TC-A-2452, 2453, 2457, 2458..2463, 2487, 2488; TC-C-2466..2469, 2472, 2488; TC-E-2470 |
| FR-002 year 1900..current, one per year, 409 naming the row | TC-U-2400, 2403, 2410, 2411, 2413; TC-A-2453, 2458, 2464, 2465, 2466, 2467, 2470; TC-C-2466, 2470, 2489; TC-E-2472 |
| FR-003 section newest first, current style in heading | TC-U-2440, 2445; TC-A-2456; TC-C-2460..2463, 2475, 2476, 2491; TC-E-2470, 2485, 2489 |
| FR-004 add, edit, delete, Undo 5 s | TC-U-2412, 2413, 2443, 2444; TC-A-2466, 2468, 2469, 2470, 2483; TC-C-2471, 2472, 2473, 2474, 2487; TC-E-2471, 2488 |
| FR-005 derived `ceoStyle` | TC-U-2420; TC-A-2473..2476, 2486; TC-C-2475, 2483; TC-E-2470, 2475, 2489 |
| FR-006 CEO style filter | TC-U-2404, 2430, 2431; TC-C-2478, 2480, 2481, 2493; TC-E-2474, 2475, 2487, 2489 |
| FR-007 Group by lens | TC-U-2404, 2432; TC-C-2479, 2480, 2493; TC-E-2474 |
| FR-008 CSV column, BackupV9, import ignores | TC-U-2405, 2422, 2423, 2433; TC-A-2477, 2478, 2479, 2480; TC-C-2482, 2493; TC-E-2476, 2477 |
| FR-009 delete stock deletes rows | TC-A-2455; TC-C-2490; TC-E-2473 |
| FR-010 Thai and English | TC-U-2432; TC-C-2469, 2477, 2482, 2485; TC-E-2481, 2484 |
| NFR-001 performance | TC-A-2485, 2486; TC-C-2486, 2492; TC-E-2487 |
| NFR-002 privacy | TC-U-2414, 2415; TC-A-2450, 2451, 2471, 2472, 2481, 2482; TC-E-2479, 2480, 2488 |
| NFR-003 accessibility | TC-C-2462, 2474, 2484, 2488; TC-E-2481, 2482, 2483 |
| NFR-004 integrity | TC-U-2415; TC-A-2450, 2453, 2454, 2462, 2463, 2465, 2467, 2476, 2478, 2483, 2488; TC-C-2464, 2465, 2472, 2476, 2489; TC-E-2478, 2486 |

## 8. Coverage matrix

| Level | Ids | Count |
|---|---|---|
| Unit (existing) | TC-U-2400..2405, 2410..2415, 2420..2423, 2430..2433, 2440..2445 | 26 |
| API, database, backup, privacy, timing | TC-A-2450..2488 | 39 |
| Component and static | TC-C-2460..2493 | 34 |
| End to end | TC-E-2470..2489 | 20 |

Techniques: BVA (years 1899/1900/current/current+1, name 100/101, note 1,000/1,001, DB limits), EP,
DT (taken year, restore, save failures), ST (derived style, races, Undo), EG (NUL, markup, logs,
migration).

## 9. Gaps, risks and decisions for the owner

Items marked **(proposed)** above; all eleven accepted by the owner on 2026-12-10:

1. **Restore of an id already present** answers `409 ceo_year_exists` (TC-A-2470); the design names only the year clash.
2. **Malformed id** on DELETE is 400 or 404, as the Thesis routes do (TC-A-2468).
3. **Row limit:** none beyond the year range (127 rows) (TC-A-2487).
4. **Backup `stocks` entries** carry no `ceoStyle`, since it is derived from `ceoYears` (TC-A-2477).
5. **No CEO column** in the stock table or Columns menu (TC-C-2491).
6. **Filter options** list only values present, like other lenses (TC-C-2478).
7. **Stock-delete sentence** gets no CEO count (TC-C-2490).
8. **404 text on save** "This stock no longer exists." (TC-C-2472).
9. **Retry state** hides Add year (TC-C-2476).
10. **Browser regroup budget** 200 ms, as the other lens pages (TC-C-2486, TC-E-2487).
11. **Colour contrast** stays measured-and-skipped per the 2026-12-07 owner decision; E2E reports the figures only.

Risks: the filter and lens count updates (section 3) touch many existing tests; if one is missed the
full gate fails in an unrelated place, so TC-C-2493 greps for old numbers. The 14-hour clock rule
makes TC-A-2458 sensitive to the fixed clock; the test must inject `deps.now`, never use the real date.
