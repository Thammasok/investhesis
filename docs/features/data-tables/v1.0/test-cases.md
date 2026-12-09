---
version: 1.0
status: active
date: 2026-12-09
requires: requirements.md, design.md, ux-design.md
---

# Test Cases: Data Tables

Designed for T-006 and automated in T-007. The `TC-U-2100..2182` cases are the TDD contracts inside
[dev-plan.md](dev-plan.md) (T-001..T-005) and are already automated; they are not repeated here.
This file adds the `TC-C-` (web component, jsdom) and `TC-E-` (end-to-end, Playwright) cases of the
2100 range, the field specification, the decision tables, the test data, the screen states for the
walkers (`DT_STATES`), the retired-ids table and a traceability table for every FR and NFR. There
is no API or database change in this slice, so there are no `TC-A-` cases; the API and database
suites must stay green unchanged. Every test title starts with its id. Ids with the same number but
a different letter are different cases (`TC-C-2100` is not `TC-E-2100`).
Series used here: `TC-C-2100..2147`, `TC-E-2100..2133`.

## Step 0: System under test

| Part | What it is | Boundary |
|---|---|---|
| Shared table | `components/data-table/`: `DataTable`, `useDataTable`, `ColumnsMenu`, `DataTablePagination`, `SortHeader`, `pinning.ts`, `page-address.ts`, `data-table-store.ts` on `@tanstack/react-table` 9.3.1 | pure helpers (cases `TC-U-2100..2113`); here the assembled behaviour |
| Six tables | stock table (`/stocks`, `/lists/:id`), Lists (`/lists`), Portfolio holdings (`/portfolios/:id`), Transactions (`/stocks/:id`), Concentration groups (`/concentration`), Import preview (`/import-export`) | each with its pinned columns (D-4); extras only on three (D-2) |
| Address | `page` (stocks, list, holdings), `tpage`/`tsort`/`tdir` (Transactions), `sort`/`dir` | read, dropped with one note, written with `replace`; page 1 and default sort never written |
| Device store | `localStorage['investhesis.dataTable']` `{ v: 1, pageSize, hidden: { stocks, list, holdings, transactions } }` | try/caught; `storage` event from other tabs |
| Routing | `shouldRevalidate` (`revalidateOnSubmitOrPathChange`, `revalidateUnlessQueryOnly`) | a sort, page, size or column change sends no request; Retry and saves still do |
| Language and theme | `common:dataTable.*` and `shares:section.sortBy`, en and th; light and dark | literal scan, `lang` attribute |
| E2E | the same through a real browser, API and database | Playwright, Chromium, supabase-mode pair; geometry measured with `getBoundingClientRect` while scrolled |

Out of the SUT: the sort and filter rules themselves (`sortStocks`, `applyStockFilters`, their own
slices), the position arithmetic, export file content (kept green), Radix and sonner internals,
and everything in Out of Scope of `requirements.md` (resizing, reordering, user pinning, server
paging, account-saved column choices).

## Step 1: Business flow

1. **Scan** (UC-001): investor opens `/stocks` with 120 stocks on a 1024 px screen, scrolls the
   table sideways inside its box; Star, Ticker and Name stay put, the rest slides under them with
   an opaque background and a divider; the page itself never scrolls sideways.
2. **Hide columns** (UC-002): opens Columns, unticks Sector and Style, reloads: still hidden; a
   second tab sees it; Reset columns brings them back; the same on Holdings and Transactions
   with their own lists, independent per table id.
3. **Sort by more columns** (UC-003): sorts stocks by Size (Mega first), Style, Exchange, Lists;
   holdings by Name, Market, Average cost; trades by Date, Type, Shares, Price, Value; the address
   follows and a reload re-opens the same order.
4. **Page** (UC-004): with 312 stocks `1–50 of 312`; Next, Last (`Page 7 of 7`, 12 rows); Rows per
   page 25 goes to page 1; the address re-opens the same page; a page past the end shows the last
   page with a note; the size choice is shared by the three paged tables.
5. **Act on a row on a later page**: unstar on a favorites view empties page 3 → page 2 with no
   note; delete the only trade on the last page → previous page; add a trade whose date puts it on
   page 4 → the table moves to page 4 and focus lands on its menu.
6. **Phone**: at 360 px Holdings and Transactions are tables (no stacked cards) with Ticker or Date
   pinned; pinned columns follow D-4 at 639 and 640 px.
7. **Pinning only tables**: Lists, Concentration (expand a group while scrolled), Import preview
   (vertical scroll: corner cells above header and body; error row tint opaque).
8. **Language and theme**: everything above in Thai and in dark.

### Decision table: which pinned columns are shown (oracle for `TC-C-2101`, `TC-E-2102`)

Width rule is `min-width: 640px` (`useMinWidth(640)`). A pinned column that is hidden drops out and
the next one moves left (FR-003).

| # | Table | Width | Hidden columns | Pinned, in order | Offsets (px) |
|---|---|---|---|---|---|
| P1 | stocks | 640 | none | Star, Ticker, Name | 0, 56, 176 |
| P2 | stocks | 639 | none | Star, Ticker | 0, 56 |
| P3 | stocks | 1024 | Name | Star, Ticker | 0, 56 |
| P4 | list | 1280 | Name | Star, Ticker | 0, 56 |
| P5 | holdings | 640 | none | Ticker, Name | 0, ticker width |
| P6 | holdings | 639 | none | Ticker | 0 |
| P7 | holdings | 1024 | Name | Ticker | 0 |
| P8 | transactions | 360 | none | Date | 0 |
| P9 | lists | 360 | n/a | Name | 0 |
| P10 | concentration | 360 | n/a | Group | 0 |
| P11 | import preview | 360 | n/a | Row, Ticker | 0, 56 |

### Decision table: the page after a change (oracle for `TC-C-2110..2116`, `TC-E-2112`)

`rows` = rows in the view after the change, `size` = rows per page, `last` = `max(1, ceil(rows/size))`.

| # | Cause | Address `page` before | Result page | Note | Address rewritten |
|---|---|---|---|---|---|
| G1 | open with no `page` | none | 1 | no | no |
| G2 | open `page=2`, 120 rows, size 50 | 2 | 2 | no | no |
| G3 | open `page=9`, 120 rows, size 50 | 9 | 3 (last) | yes (past the end) | no |
| G4 | open `page=0`, `-1`, `1.5`, `abc`, `""`, `2e1` | bad | 1 | yes, one note | no |
| G5 | search, filter or sort changes | any | 1 | no | page dropped |
| G6 | Rows per page changes | any | 1 | no | page dropped, size stored |
| G7 | unstar/remove/delete empties the last page | `last` | `last - 1` | no | yes, silent |
| G8 | unstar/remove/delete leaves rows on the page | any | same | no | no |
| G9 | rows drop for any other reason (filter by another tab, data re-read) with page now past the end | any | `last` | yes | no |
| G10 | `page=1` typed in the address | 1 | 1 | no | no (not rewritten) |
| G11 | all rows removed | `last` | 1 | no | page dropped |

## Step 2: Field specification

| Field | Type | Rule | Valid | Invalid |
|---|---|---|---|---|
| `page` | positive integer text | 1-based; page 1 not written | `1`, `2`, `7`, `999` | `0`, `-1`, `1.5`, `1e1`, `+2`, `٣`, ` 2`, `abc`, empty, two `page` params |
| `tpage` | same | same, Transactions only | as `page` | as `page` |
| `tsort` | enum | `date`, `type`, `shares`, `price`, `value`; default `date` not written | the five | `fee`, `Date`, `""`, repeated |
| `tdir` | enum | `asc`, `desc`; default for the column not written | `asc`, `desc` | `up`, `DESC`, `""`, repeated |
| `sort` (stocks) | enum | `ticker`, `name`, `market`, `exchange`, `sector`, `held`, `size`, `style`, `lists`, `favorite` | the ten (`lists` on `/stocks` only) | `lists` on `/lists/:id`, `price`, `""` |
| `sort` (holdings) | enum | `ticker`, `name`, `market`, `shares`, `averageCost`, `costBasis`, `weight` | the seven | `exchange`, `""` |
| Rows per page | enum | 25, 50, 100, default 50, device | the three | stored `10`, `0`, `"50"`, `null`, `[]` → default 50 |
| Stored `hidden[tableId]` | string[] | ids of hideable columns only | `[]`, `['sector']`, all hideable ids | unknown id (ignored), a non-hideable id such as `ticker` (ignored), not an array, `{ v: 2 }`, invalid JSON, quota error on write |
| Columns menu item | checkbox | one per hideable column, then Reset columns | toggle on/off | n/a |

Boundaries with their own cases: 0 rows, 1 row, 25, 26, 50, 51, 100, 101, 1,000 rows (stocks and
trades), 300 holdings; page 0, 1, last, last + 1; hiding every hideable column (only pinned and
always-shown columns left); hiding the column that is the current sort; the longest Name (FR-005
bound); a 5-digit share count and a 12-character price (cell width).

## Step 3: Test data

| Dataset | Content | Used by |
|---|---|---|
| DT-A | 120 stocks `T001..T120` (60 US, 60 TH; exchanges NASDAQ, NYSE, SET, mai; Size cycling Mega..Micro, a quarter unset; Style cycling Growth, Value, Dividend, Quality, a quarter unset; stock `T0nn` in `n mod 4` lists; every 10th favorite; a Name of 64 characters on T007 and a Thai name on T008) | stock table pages, sorts, columns, a11y |
| DT-B | 312 stocks `S001..S312` (`1–50 of 312`, last page `Page 7 of 7`, 12 rows) | boundaries 51, 312, last page |
| DT-C | 120 holdings in one portfolio `Main` (THB, `H001..H120`; shares from `1` to `99999.9999`, average cost from `0.0001` to `123456.7890`, ten rows with unknown cost) plus a Name of 64 characters | holdings tests |
| DT-D | 120 trades for one stock over 120 dates (some same date with and without time, ten buys and sells interleaved, two portfolios, one entry with a 500-character note, ten with a fee) | transactions tests |
| DT-E | 3 lists `beta`, `Alpha`, `gamma`; concentration with group Technology (3 stocks); import file with 3 rows, one error, plus a 60-row file | pinning-only tables |
| DT-F | 1,000 stocks, 1,000 trades, 300 holdings (jsdom timing) | `TC-C-2146`, `TC-E-2125` |
| DT-G | the SL-A and SS-A seeds of earlier slices | no-regression runs |

Seeds are built through the API (`apiAs`) as in the earlier slices; DT-A, DT-B, DT-C and DT-D are
built by `e2e/lib/dt.ts` (T-007) with one user per test unless a test says it only reads.

## Step 4: Component cases (`TC-C-`, jsdom, StubApi, no network)

Level for all of this section: Component. Mock needed: `StubApi`, `mediaAt(width)` for widths,
`vi.mock('sonner')`, `localStorage` (cleared after each test by `test/setup.ts`).

### Shared behaviour

### TC-C-2100
**Priority:** P1 · **Technique:** EP
**Given** `StockTable` with DT-A at 1024 px. **When** rendered. **Then** a `region` named by its caption holds one `table`; the
box has `data-slot="data-table"` and `overflow-x-auto`; every header has `scope="col"`; the
caption is sr-only; the box has `tabindex=-1` and can take programmatic focus (FR-001, FR-002).

### TC-C-2101
**Priority:** P1 · **Technique:** Decision table P1..P11
**Given** each row of the pinned-columns table, widths set by `mediaAt`. **When** rendered.
**Then** pinned headers and cells have `position: sticky` and the listed `inset-inline-start`;
unpinned ones have none; the offsets are the sum of the widths before (FR-003, D-4).

### TC-C-2102
**Priority:** P1 · **Technique:** State transition
**Given** stocks at 1024 px, Name hidden. **When** Columns is opened and Name unticked then ticked.
**Then** with Name hidden Ticker is the last pinned column and carries the divider class; with
Name shown Name carries it (FR-003, FR-004).

### TC-C-2103
**Priority:** P1 · **Technique:** Error guessing
**Given** a stock row and its hover and expanded tints. **When** classes of a pinned body cell are read in the default row,
the hovered row (`group-hover/row`) and an open menu (`group-has-aria-expanded/row`).
**Then** each has an opaque `color-mix` background and no translucent `/50` class on pinned cells (FR-004).

### TC-C-2104
**Priority:** P2 · **Technique:** BVA
**Given** T007 with a 64-character name and T008 with a Thai name at 640 px. **When** rendered.
**Then** the Name cell is bounded (`max-w`, `truncate`) with the full text in `title`; the pinned
width of Star + Ticker + Name does not exceed half of a 640 px box (FR-005).

### TC-C-2105
**Priority:** P2 · **Technique:** Use case
**Given** a stock row. **When** the row is clicked, Enter is pressed on its ticker link, and the Columns button, star or row menu is clicked.
**Then** the click opens `/stocks/<id>`; star, menu and Columns clicks do not navigate (`stopRowClick`) (FR-001, FR-007).

### TC-C-2106
**Priority:** P2 · **Technique:** EP
**Given** every one of the six tables. **When** the accessible names, `aria-sort` values, links and menus are queried.
**Then** they equal the pre-slice values (caption text, `Sort by X`, link names, row menu names) — the existing suites stay unchanged and green (FR-001, NFR-005).

### TC-C-2107
**Priority:** P2 · **Technique:** Error guessing
**Given** a column list built once. **When** the table re-renders for a sort change, a page change and a language switch.
**Then** the cells are not remounted on a sort or page change (a focused row menu keeps focus; the DOM node of a kept row is the same); a language switch re-words the headers (columns are rebuilt once per language) (FR-001, design ADR on stable columns).

### Columns menu

### TC-C-2110
**Priority:** P1 · **Technique:** EP
**Given** stocks (`/stocks`), list stocks, holdings, transactions (3 portfolios). **When** Columns is opened on each.
**Then** the checkbox items are exactly the hideable columns of FR-008 in column order (stocks: Name, Market, Exchange, Sector, Held, Size, Style, Lists; list: the same without Lists; holdings: Name, Market, Average cost, Cost basis, Weight; transactions: Portfolio, Price, Fee, Value, Note; Portfolio only for a stock traded in 2+ portfolios), then Reset columns; the menu stays open after each toggle.

### TC-C-2111
**Priority:** P1 · **Technique:** State transition
**Given** stocks with all columns. **When** Sector and Style are unticked, the component is unmounted and rendered again.
**Then** both stay hidden (header and cells gone); `localStorage` holds `hidden.stocks = ['sector','style']` and no other table's list changed; Reset columns brings both back and writes `[]`.

### TC-C-2112
**Priority:** P1 · **Technique:** EP (independence)
**Given** hidden choices saved for `stocks`, `list`, `holdings`, `transactions` with different ids. **When** each page is rendered.
**Then** each reads only its own list; hiding Name on `stocks` does not hide it on `list` or `holdings` (FR-009).

### TC-C-2113
**Priority:** P1 · **Technique:** Invariant
**Given** `/stocks?sort=sector&dir=desc&q=T&market=US&page=2`, then Sector is hidden. **When** the Columns menu changes.
**Then** the address is unchanged, the row count and order unchanged, the sort header state kept (sort stays `sector`), and the export menu still writes every matching row (FR-009, FR-016).

### TC-C-2114
**Priority:** P1 · **Technique:** Error guessing
**Given** stored `hidden.stocks = ['bogus','ticker','favorite','sector']`; also each of: invalid JSON, `{ v: 2 }`, `hidden: []`, `hidden.stocks = 'sector'`, a `setItem` that throws.
**When** the page renders and a column is toggled. **Then** unknown and non-hideable ids are ignored (Ticker and Star stay), the rest apply; bad storage falls back to all columns visible; a throwing `setItem` keeps the in-memory choice for the page and raises no error (FR-009).

### TC-C-2115
**Priority:** P2 · **Technique:** BVA
**Given** every hideable column hidden. **When** rendered. **Then** only the pinned and always-shown columns remain (Star, Ticker, actions), no empty header cell, the table still has one header row and the rows are intact.

### TC-C-2116
**Priority:** P2 · **Technique:** Error guessing
**Given** a storage event from another tab with a new `hidden.stocks`. **When** the event fires. **Then** the table updates without a reload; an event for another key is ignored; an event with invalid JSON is ignored.

### Pagination

### TC-C-2120
**Priority:** P1 · **Technique:** BVA
**Given** stock counts 0, 1, 25, 26, 50, 51, 100, 101, 312 (DT-B) at size 50 (and 25 and 100 where meaningful). **When** rendered.
**Then** 0 rows: the empty state of the page, no bar; 1..50: only the count line, no Rows per page, no buttons; 51: `1–50 of 51`, `Page 1 of 2`; 312: `1–50 of 312`, `Page 1 of 7`; the last page shows `301–312 of 312`, 12 rows (FR-010).

### TC-C-2121
**Priority:** P1 · **Technique:** State transition
**Given** 312 stocks. **When** First, Previous, Next, Last are pressed from page 1, 4 and 7.
**Then** on page 1 First and Previous are disabled (`aria-disabled` or `disabled`, never removed); on page 7 Next and Last are disabled; each press goes to the expected page and writes `page` (page 1 removes it) with `replace` (history length unchanged) (FR-010, FR-012).

### TC-C-2122
**Priority:** P1 · **Technique:** EP
**Given** the Rows per page select. **When** 25 then 100 is picked. **Then** `1–25 of 312`, `Page 1 of 13`, then `1–100 of 312`, `Page 1 of 4`; the choice is stored in `pageSize`; other tables read it; the options are exactly 25, 50, 100 (FR-010, FR-011).

### TC-C-2123
**Priority:** P1 · **Technique:** Decision table G1..G11
**Given** each row of the page-after-a-change table. **When** performed. **Then** the page, note and address match the row (FR-012, FR-013, FR-015).

### TC-C-2124
**Priority:** P1 · **Technique:** EP
**Given** `page` values `0`, `-1`, `1.5`, `abc`, `""`, `1e1`, `+2`, `٣`, two `page` params. **When** the page opens.
**Then** page 1, one note per bad value naming the problem, the address not rewritten, no request (FR-012).

### TC-C-2125
**Priority:** P1 · **Technique:** Use case
**Given** 312 stocks. **When** Next is pressed. **Then** focus is on the table box (`data-slot="data-table"`), the bar announces the page in an `aria-live="polite"` region (`Page 2 of 7`), and the number of requests the StubApi saw is unchanged (FR-014, NFR-001).

### TC-C-2126
**Priority:** P1 · **Technique:** Use case (G7)
**Given** a favorites view, 51 favorites, on page 2 (one row). **When** that row is unstarred. **Then** the table shows page 1, the address drops `page` with no note, focus goes to the nearest row control, else the section's heading (FR-015, FR-025 focus rules).

### TC-C-2127
**Priority:** P1 · **Technique:** Use case
**Given** a list with 51 stocks on page 2. **When** the one stock is removed from the list. **Then** as `TC-C-2126`; and with 52 stocks removing one leaves page 2 in place (G8).

### TC-C-2128
**Priority:** P2 · **Technique:** Pairwise
**Given** size {25, 50, 100} × sort {default, size desc} × filter {none, `market=US`} × page {1, last}.
**When** rendered. **Then** the range, total and page line are right in every combination; a filter or sort change goes to page 1 (G5).

### TC-C-2129
**Priority:** P2 · **Technique:** EP
**Given** the same device size on `/stocks`, `/portfolios/:id` and a stock page. **When** the size is changed on one.
**Then** the other two show it; each carries its own page parameter (`page`, `page`, `tpage`) and does not read the other's (FR-011, FR-012).

### Stock table

### TC-C-2130
**Priority:** P1 · **Technique:** EP + BVA
**Given** DT-A. **When** sorted by `exchange`, `size`, `style`, `lists` ascending and descending. **Then**
exchange order is case-insensitive by code (`mai` before `NASDAQ`); size ascending is Mega, Large, Mid, Small, Micro, descending the reverse; style Growth, Value, Dividend, Quality; lists by count, fewest first; a stock with no value is last in both directions; ties by ticker then id (FR-017, FR-018).

### TC-C-2131
**Priority:** P1 · **Technique:** Error guessing
**Given** `/lists/<id>?sort=lists`, and `/stocks?sort=lists`. **When** opened. **Then** the list page uses the default sort with one note and does not rewrite the address; `/stocks` sorts by count; the Lists header is not sortable on the list page (FR-018).

### TC-C-2132
**Priority:** P2 · **Technique:** EP
**Given** each newly sortable header. **When** focused and activated with Enter and Space. **Then** the sort changes, `aria-sort` follows on that header only, the label is `Sort by <column>`, and a second press reverses it (FR-018, NFR-003).

### Portfolio holdings

### TC-C-2133
**Priority:** P1 · **Technique:** EP + BVA
**Given** DT-C (ten unknown costs). **When** sorted by Name, Market, Average cost, both directions.
**Then** Name and Market case-insensitive, ties by ticker; Average cost compares as an exact decimal (`0.0001` < `0.0002`; `99999.9999` < `100000.0000`; no float rounding), unknown cost last in both directions; first press on Name or Market is ascending, on Average cost descending (FR-021).

### TC-C-2134
**Priority:** P1 · **Technique:** Boundary (width)
**Given** `mediaAt(360)` and `mediaAt(640)`. **When** `/portfolios/:id` renders. **Then** a `table` at both (no stacked list, no `matchMedia` branch for cards); pinned Ticker at 360, Ticker and Name at 640 (FR-020, D-3).

### TC-C-2135
**Priority:** P2 · **Technique:** State transition
**Given** holdings with Name hidden at 1024 px. **When** rendered. **Then** Ticker alone is pinned, Weight and the others are unaffected, and the hidden choice is stored under `holdings` (FR-003, FR-009).

### Transactions

### TC-C-2136
**Priority:** P1 · **Technique:** EP + decision table
**Given** DT-D. **When** sorted by Date, Type, Shares, Price, Value in both directions. **Then** Date by date, then time (an entry with no time before any time on that date), then entry order; Type Buy before Sell ascending; Shares, Price and Value exact decimals; ties keep the newest-first default; first press descending except Type ascending; the default (Date desc) is not written to the address (FR-023, FR-024, FR-026).

### TC-C-2137
**Priority:** P1 · **Technique:** Error guessing
**Given** `?tsort=fee`, `?tdir=up`, `?tsort=price&tsort=date`, `?tpage=0`. **When** opened. **Then** each bad part is dropped with one note, the address is not rewritten, the table shows the default order for a bad sort, other parts still apply (FR-024).

### TC-C-2138
**Priority:** P1 · **Technique:** State transition
**Given** DT-D (120 trades, size 50) with Add trade, the portfolio picker, row menus and Undo. **When** a trade is saved whose date puts it on page 3; a trade is deleted and Undo pressed; the picker switches portfolio.
**Then** the table moves to the saved trade's page first, then focuses `data-transaction-menu=<id>`; delete names the neighbour on the order on screen; Undo restores the entry and its place; the picker goes to page 1 (G5) (FR-025).

### TC-C-2139
**Priority:** P2 · **Technique:** Boundary
**Given** the last page holds one trade. **When** it is deleted. **Then** the previous page shows, the address follows silently (G7), focus goes to the nearest menu button, else the Transactions heading (FR-015).

### TC-C-2140
**Priority:** P2 · **Technique:** Error guessing
**Given** a stock traded in one portfolio, then in two. **When** the Columns menu is read. **Then** the Portfolio item and column appear only with two or more portfolios; a stored hidden `portfolio` is ignored while the column is not shown (FR-008).

### Pinning-only tables

### TC-C-2141
**Priority:** P2 · **Technique:** EP
**Given** `/lists`, `/concentration` and the import preview. **When** rendered. **Then** none has a Columns button or a pagination bar; Lists Name, Group and Row + Ticker are sticky as in D-4; their responsive column classes (`hidden sm:table-cell`, `hidden md:table-cell`) are unchanged (D-2, P-5, FR-019).

### TC-C-2142
**Priority:** P2 · **Technique:** State transition
**Given** a concentration group open, then another opened. **When** both are open and one is closed. **Then** the sub-rows are one cell spanning the visible columns with a sticky inner block; the disclosure button keeps `aria-expanded`, `aria-controls` and focus (FR-007).

### TC-C-2143
**Priority:** P2 · **Technique:** EP
**Given** the import preview with a status filter. **When** the filter changes. **Then** the table keeps its pinned columns and the box becomes a tab stop only while it overflows (`keyboardScroll`) (FR-006, NFR-003).

### Language, requests, speed

### TC-C-2144
**Priority:** P1 · **Technique:** EP
**Given** each of the three paged tables in Thai. **When** rendered. **Then** Columns, Reset columns, Rows per page, the range and page lines, First/Previous/Next/Last and every note come from the `th` catalogue (no `[A-Za-z]{3,}` outside the allowlist); numbers are Arabic digits `en-US` (`1–50 of 312` pattern in Thai wording with `1,234`) (FR-027).

### TC-C-2145
**Priority:** P1 · **Technique:** Invariant
**Given** each of the three tables on its route. **When** a sort, a page, a page-size change and a column toggle are made. **Then** the StubApi receives no new request; Retry (`revalidate()`) and a save still re-read (NFR-001, TC-E-507 family).

### TC-C-2146 (timing, in `TIMING_FILES`)
**Priority:** P2 · **Technique:** Performance
**Given** DT-F (1,000 stocks, 1,000 trades, 300 holdings). **When** a sort, a page and a page-size change are made 30 times each. **Then** the p95 of each is under 200 ms (jsdom) (NFR-001).

### TC-C-2147 (static)
**Priority:** P1 · **Technique:** Static scan
**Given** the built sources and `package.json`. **When** scanned. **Then** `@tanstack/react-table` is pinned to `9.3.1` exactly and imported only under `components/data-table/` and the feature `*-columns.tsx` / `use-*-table.ts` files; `vite build` puts it in route chunks only, not the entry chunk, and the chunks grow by at most 15 KB gzip (NFR-002); the hard-coded `sticky left-0` classes of the old tables are gone (NFR-005).

## Step 5: End-to-end cases (`TC-E-`, Playwright, Chromium, real API)

Level for all of this section: E2E. Preconditions: a fresh user per test (`apiAs`), the seed named in
each case. Device prefs written by a test live in its own browser context. Geometry is measured
with `getBoundingClientRect` after the scroll settles (a frame), never with fixed sleeps. Widths:
360, 640, 768, 1280 px. Contexts set `locale: 'en-US'`; Thai cases switch through `switchInPlace`.

### TC-E-2100
**P1 · Flow 1.** DT-A, `/stocks` at 1024 px. Scroll the box right by 400 px. **Expect** Star, Ticker
and Name keep the same `left` as at scrollLeft 0 (±1 px); an unpinned header (Sector) moved left;
`document.documentElement.scrollWidth <= clientWidth`; the last pinned column shows its divider
(`data-scrolled="true"`); text under the pinned cells is not visible (a pixel sample at a pinned
cell equals the pinned background).

### TC-E-2101
**P1 · FR-002.** For each page (`/stocks`, `/lists`, `/lists/:id`, `/portfolios/:id`, `/stocks/:id`,
`/concentration`, `/import-export` with a preview) at 360, 640, 768, 1280 px, en and th, light and
dark: no page-level horizontal scroll; the table box scrolls only when its columns are wider; a
box with overflow is reachable by keyboard (focus lands on it with Tab or it holds a focusable
control).

### TC-E-2102
**P1 · FR-003, D-4.** Decision table P1..P11 in a real browser: measured pinned columns and offsets
at 639 and 640 px; hide Name → the next column moves left; `Resize` across 640 px re-pins without
a reload.

### TC-E-2103
**P1 · FR-004.** Hover a row, open its menu, scroll sideways; pinned cell background equals the row's
state colour computed in both themes (opaque, alpha 1); error tint of the import preview.

### TC-E-2104
**P2 · FR-005.** `/stocks` at 640 and 768 px with T007 (64-char name): the pinned area is at most half
of the box; the name is truncated with the full text in `title`.

### TC-E-2105
**P1 · UC-002.** Hide Sector and Style on `/stocks`; reload; still hidden; a second page in the same
context sees it; Holdings and Transactions are not affected; Reset columns restores; keyboard
only: Columns opens with Enter, items toggle with Space, Escape closes and returns focus to the
button.

### TC-E-2106
**P2 · Boundaries (storage).** Seed broken storage (`{`, `{"v":2}`, unknown ids, non-array) before
load: the page renders with all columns, no console error, then a toggle writes a valid object.

### TC-E-2107
**P1 · UC-004.** DT-B: `1–50 of 312`; Next to page 2 (address `?page=2`); Last (`Page 7 of 7`,
12 rows); `?page=2` loaded cold shows page 2; Rows per page 25 → page 1, `Page 1 of 13`, stored
`pageSize` 25; the stock page's Transactions section shows 25 too.

### TC-E-2108
**P1 · FR-010/012.** First and Previous disabled on page 1, Next and Last on the last page; history
length unchanged after paging (`replace`); Back leaves the table page.

### TC-E-2109
**P1 · FR-012.** `?page=0`, `?page=abc`, `?page=9` (past the end): page 1 with one note; page 1 with a
note; last page with a note; the address is not rewritten.

### TC-E-2110
**P1 · NFR-001.** Record requests (`page.on('request')`) on `/stocks`, `/portfolios/:id`, `/stocks/:id`
while sorting every sortable column, paging, changing size and toggling columns: zero API calls;
Retry on a forced failure and a save still call the API.

### TC-E-2111
**P1 · FR-018.** DT-A sorted by Size, Style, Exchange, Lists: the visible order in the browser equals
the expected order computed from the seed; a reload on the sorted address keeps it.

### TC-E-2112
**P1 · FR-015.** Favorites view with 51 favorites on page 2: unstar the one row → page 1, no note,
address without `page`, focus on the nearest star; delete the only trade on the last page of 51
trades → previous page, focus on a menu; with a list of 51 stocks remove one.

### TC-E-2113
**P1 · FR-016.** `/stocks` with a filter matching 120 of 312: Export CSV writes 120 data rows in table
order (not 50); Copy writes the same; with the sort changed the file follows it.

### TC-E-2114
**P1 · FR-021.** DT-C: sort by Name, Market, Average cost in the browser; the order equals the oracle
computed from the seeded values; unknown costs last in both directions.

### TC-E-2115
**P1 · FR-020, D-3.** DT-C at 360 px: `/portfolios/:id` shows a table (no stacked rows), Ticker pinned
and stays on scroll, Name scrolls; at 640 px Name is pinned too.

### TC-E-2116
**P1 · FR-022, FR-024.** DT-D at 360 px: Transactions is a table with Date pinned; sort by each of the
five columns; the address carries `tsort`/`tdir`; default sort writes nothing; reload keeps it.

### TC-E-2117
**P1 · FR-025.** DT-D: add a trade dated so it falls on page 3 of 3 → the table moves to its page and
focus is on its menu; Undo of a delete restores it; the picker returns to page 1.

### TC-E-2118
**P2 · FR-007.** `/concentration` at 360 px and 1024 px: expand a group, scroll sideways: the stock
links stay in view (the inner block is as wide as the box and at its start).

### TC-E-2119
**P2 · FR-006.** Import preview with 60 rows: scroll vertically and sideways; corner cells (Row,
Ticker) stay above header and body (`z-index` 30/20/10 verified through `elementFromPoint`);
error row pinned cells are opaque.

### TC-E-2120
**P1 · NFR-003 axe.** axe (`wcag2a`, `wcag2aa`, `wcag22aa`; the repo's `color-contrast` exemption of
2026-12-07 applies and is recorded) on each state of `DT_STATES` below, light and dark, en and th.

### TC-E-2121
**P1 · NFR-003 keyboard.** For each of the six tables: Tab reaches the scroll box or a control in it;
focusing a row action that is scrolled out of view scrolls it into view clear of the pinned area
(`scroll-padding-inline-start`); a focus ring is never covered by a pinned cell (the ring's box is
not inside a pinned cell's box); the pagination buttons and Rows per page are reachable and
operable by keyboard only.

### TC-E-2122
**P2 · NFR-004.** At 360, 640, 768, 1280 px the pagination bar and the Columns menu wrap without clipping
(each control's box inside the viewport), in en and th.

### TC-E-2123
**P2 · FR-027.** Thai: every new text is Thai (no English leak by `englishLeaks`), the tone marks of
headers are not clipped (header height ≥ text height), numbers use Arabic digits.

### TC-E-2124
**P2 · UC-002 cross-tab.** Two pages in one context: hiding a column in one is applied in the other
without reload (storage event).

### TC-E-2125
**P1 · NFR-001 (browser, final project).** `dt-perf` with DT-F in a real browser: p95 of sort, page and
size change under 200 ms measured with `performance.now` around the interaction and the next frame;
runs alone after the other projects (`FINAL_SPECS`).

### TC-E-2126
**P2 · NFR-002.** The entry chunk does not request the table library: the first paint of `/auth/sign-in`
loads no `react-table` chunk; opening `/stocks` loads exactly one route chunk with it.

### TC-E-2127
**P2 · Privacy.** Device prefs hold only `{ v, pageSize, hidden }`: no stock, holding or user data in
`localStorage`; sign-out keeps them (device, not account); the server log scan (`zz-api-logs`)
finds no new line type.

### TC-E-2128
**P2 · Error path.** Storage quota full (`setItem` throws) and a private window: the table works for
the page and nothing breaks; a banner is not shown.

### TC-E-2129
**P2 · Resize.** Rotate 360↔640 and 1024↔639 with the table open: pinned columns follow, focus and
scroll position of the row stay, no layout shift larger than the column change.

### TC-E-2130
**P3 · Stress.** DT-F in the browser: scroll to the last page of each table; no console error, no
"ResizeObserver loop" message (regression of T-005).

### TC-E-2131
**P2 · Existing slices.** The responsive and a11y walkers of the earlier slices (`sl`, `hc`, `sfe`, `ss`,
`pf`, `sr`, `vc*`, `i18n`) pass unchanged except the retired cases below.

### TC-E-2132
**P3 · Theme.** Light and dark: the divider, the Columns menu, the pagination bar and the disabled
buttons meet the contrast the repo measures for its other tokens (the measured-contrast blocks that
the 2026-12-07 decision skips stay skipped and are listed in the report).

### TC-E-2133
**P3 · Concurrency.** Two tabs paging and hiding columns at once: neither resets the other's page; the
stored object is valid JSON after both.

## Step 6: Screen states for the walkers (`DT_STATES` in `e2e/lib/states.ts`)

The a11y walker (`TC-E-2120`, one test per state and variant) and the responsive walker (`TC-E-2101`,
`TC-E-2122`) call `stateTests` with this list. States that write data are `fresh: true`. Variants:
light, dark, Thai light, Thai dark (a11y); 360, 640, 768, 1280 px (responsive).

| State name | How it is entered | Fresh |
|---|---|---|
| `dt-stocks-scrolled` | DT-A `/stocks`, box scrolled 400 px | no |
| `dt-stocks-page-2` | DT-B `/stocks?page=2` | no |
| `dt-stocks-last-page` | DT-B Last | no |
| `dt-stocks-columns-menu` | Columns open | no |
| `dt-stocks-columns-hidden` | Sector and Style hidden | yes (writes prefs; own context) |
| `dt-stocks-sort-size` | `?sort=size` | no |
| `dt-stocks-size-100` | Rows per page 100 | yes |
| `dt-list-page` | `/lists/:id` with 60 stocks | no |
| `dt-lists-scrolled` | `/lists` at 360 px scrolled | no |
| `dt-holdings-scrolled` | DT-C `/portfolios/:id` scrolled | no |
| `dt-holdings-sort-cost` | `?sort=averageCost` | no |
| `dt-holdings-columns-menu` | Columns open | no |
| `dt-holdings-phone` | 360 px | no |
| `dt-transactions-scrolled` | DT-D stock page scrolled | no |
| `dt-transactions-page-3` | `?tpage=3` | no |
| `dt-transactions-sort-value` | `?tsort=value` | no |
| `dt-transactions-columns-menu` | Columns open | no |
| `dt-concentration-expanded` | a group open, scrolled | no |
| `dt-import-preview-scrolled` | 60-row preview scrolled both ways | no |
| `dt-import-preview-errors` | preview with error rows | no |
| `dt-pagination-bar-thai` | any paged table in Thai | no |

## Step 7: Retired ids

Behaviour removed on purpose (NFR-005). Each retired case is mapped to its replacement; the retired
test is deleted (or its assertion rewritten) in the same commit as its replacement, never skipped.

| Retired id | Slice | What it checked | Replacement |
|---|---|---|---|
| TC-C-1935 | portfolios v1.0 | holdings are stacked rows below `sm`, fixed widths above 360 | `TC-U-2143` (done), `TC-C-2134` |
| TC-E-1922 (stacked part) | portfolios v1.0 | detail table is stacked rows at 360 px | rewritten in `pf-responsive.spec.ts` (done: a table in its own box); `TC-E-2115` |
| TC-C-1605 | stock-shares v1.0 | table from `sm`, a stacked `ul` of rows below it with a summing `aria-label` | `TC-U-2165` (done), `TC-C-2136`, `TC-E-2116` |
| TC-E-1652 (row layout part) | stock-shares v1.0 | stock page fits 360 px (kept); its stacked-list assertions | the overflow helper skips `[data-slot="data-table"]` (done); `TC-E-2101` |
| TC-C-180 (hard-coded `bg-background` header) | stock-lists v1.0 | the old table classes | rewritten to read the shared table and `pinning.ts` (done); `TC-C-2103` |
| `table.region` text "Rows of the file" (import preview) | stock-lists v1.0 | the scrolling box's own label | the region is named by the caption; `TC-C-2143` |
| hard-coded `sticky left-0` classes in the old stock table | stock-lists v1.0 | class names | `TC-C-2101`, `TC-C-2147` |

## Step 8: Coverage matrix

| Test area | Unit (dev plan) | Component | E2E | Covered |
|---|---|---|---|---|
| Happy path (scan, hide, sort, page) | ✓ | ✓ | ✓ | ✓ |
| Pinning geometry | ✓ | ✓ (classes) | ✓ (measured) | ✓ |
| Validation (bad address, bad storage) | ✓ | ✓ | ✓ | ✓ |
| Boundaries (page 0, 1, last, +1; 25/50/100; 50/51 rows) | ✓ | ✓ | ✓ | ✓ |
| State transitions (columns, pages, resize) | ✓ | ✓ | ✓ | ✓ |
| Business rules (sort orders, exact decimals) | ✓ | ✓ | ✓ | ✓ |
| Error paths (storage throws, broken JSON) | ✓ | ✓ | ✓ | ✓ |
| Accessibility | | | ✓ | ✓ |
| Responsive | | ✓ | ✓ | ✓ |
| Language (th) | | ✓ | ✓ | ✓ |
| Performance | ✓ | ✓ (jsdom) | ✓ (browser) | ✓ |
| Bundle | | ✓ (static build) | ✓ | ✓ |
| Security / privacy | | | ✓ | ✓ (no data in prefs) |
| API and database | n/a | n/a | n/a | no change; suites stay green |

## Step 9: Traceability

| Requirement | Cases |
|---|---|
| FR-001 | TC-U-2100..2103, TC-C-2100, 2105, 2106, 2107 |
| FR-002 | TC-C-2100, TC-E-2101 |
| FR-003 | TC-U-2102, TC-C-2101, 2102, 2135, TC-E-2102 |
| FR-004 | TC-C-2102, 2103, TC-E-2100, 2103, 2119 |
| FR-005 | TC-C-2104, TC-E-2104 |
| FR-006 | TC-U-2182, TC-C-2143, TC-E-2119 |
| FR-007 | TC-U-2181, TC-C-2105, 2142, TC-E-2118 |
| FR-008 | TC-U-2104, TC-C-2110, 2140 |
| FR-009 | TC-U-2105, TC-C-2111..2116, 2135, TC-E-2105, 2106, 2124, 2133 |
| FR-010 | TC-U-2107, TC-C-2120..2122, TC-E-2107, 2108 |
| FR-011 | TC-C-2122, 2129, TC-E-2107 |
| FR-012 | TC-U-2108, TC-C-2121, 2123, 2124, 2129, TC-E-2108, 2109 |
| FR-013 | TC-C-2123, 2128 |
| FR-014 | TC-C-2125 |
| FR-015 | TC-C-2126, 2127, 2139, TC-E-2112 |
| FR-016 | TC-C-2113, TC-E-2113 |
| FR-017 | TC-U-2120..2123, TC-C-2130 |
| FR-018 | TC-U-2120..2123, TC-C-2130..2132, TC-E-2111 |
| FR-019 | TC-U-2180, TC-C-2141 |
| FR-020 | TC-U-2143, TC-C-2134, TC-E-2115 |
| FR-021 | TC-U-2140..2142, TC-C-2133, TC-E-2114 |
| FR-022 | TC-U-2165, TC-E-2116 |
| FR-023 | TC-U-2160, TC-C-2136 |
| FR-024 | TC-U-2160..2164, TC-C-2136, 2137, TC-E-2116 |
| FR-025 | TC-U-2129, TC-C-2138, TC-E-2117 |
| FR-026 | TC-U-2160..2164, TC-C-2136 |
| FR-027 | TC-C-2144, TC-E-2123, literal scan |
| NFR-001 | TC-U-2131, TC-C-2145, 2146, TC-E-2110, 2125 |
| NFR-002 | TC-C-2147, TC-E-2126 |
| NFR-003 | TC-C-2132, 2143, TC-E-2120, 2121 |
| NFR-004 | TC-E-2101, 2122, 2129 |
| NFR-005 | Step 7, TC-C-2106, 2147, TC-E-2131 |

## Step 10: Gaps and risks

- **Contrast**: axe's `color-contrast` is left out of the E2E walkers by the owner's decision of
  2026-12-07 (`e2e/lib/axe.ts`); `TC-E-2120` inherits it and the report lists it, so the new divider
  and disabled buttons are checked by `TC-E-2132` only where the repo already measures.
- **jsdom has no layout**: pinned offsets and "no text shows through" are proved in the browser
  (`TC-E-2100`, `2103`), the classes in jsdom (`TC-C-2101`, `2103`).
- **Wall-clock**: `TC-C-2146` and `TC-E-2125` are timing tests: they run alone, after the other
  files (`TIMING_FILES`, `FINAL_SPECS`).
- **Not tested here**: server-side paging, column resizing, user-chosen pinning (Out of Scope);
  Safari and Firefox (the repo tests Chromium only).
- **Known risk**: `ResizeObserver loop` console errors (found and fixed in T-005): `TC-E-2130` guards it.
