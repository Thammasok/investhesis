---
version: 1.0
status: active
date: 2026-12-08
requires: design.md
ux-design: ux-design.md
---

# Development Plan: Data Tables

This plan builds [requirements.md](requirements.md) to the specs in [design.md](design.md) and
[ux-design.md](ux-design.md). It is web only: no API, database or domain-schema change.

Every engineering task follows `.claude/rules/test-gate.md`:

1. Develop the task, using `pnpm test:quick` along the way.
2. Run the full **Investhesis gate** from `CLAUDE.md`: `pnpm db:start && pnpm db:reset`,
   `pnpm test:supabase`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` and
   `pnpm test:e2e`.
3. Commit, and move the task to `review`.

**Test ids.** This slice uses the 2100 range:

- `TC-U-21xx` for the task contracts below;
- `TC-C-21xx` and `TC-E-21xx` from [T-006](#t-006--design-test-cases--data-tables).

Every test title starts with its id.

**Changed behaviour and existing tests.** Each task updates the existing tests its table breaks;
it never deletes them to get green.

- **Pagination:** tables are paged at 50 rows. Tests and E2E seeds with more than 50 rows either
  set `?page`, `?tpage` or a page size in device storage, or read across pages, and keep their
  ids. Known cases: TC-C-114 (stocks timing), the `sfe-*` and `sl-*` seeds over 50 stocks, and
  the 1,000-trade cases.
- **Stacked rows removed:** TC-C-1935 (Holdings) and the stacked-row checks of
  `transactions-*.test.tsx` and `e2e/ss-responsive.spec.ts` are **retired**. Each goes into a
  retired-ids table in `test-cases.md` with its replacement (T-003, T-004).
- **Stocks result line:** the "N stocks" line moves from the filter toolbar into the table bar.
  Tests that find it by text keep working; tests that scope it to the toolbar change their scope.

## Summary

- **Total tasks** — 7
- **Estimated effort** — 6 days
- **Critical path** — [T-001](#t-001--shared-data-table-foundation) → [T-002](#t-002--stock-table-on-the-data-table-with-columns-pages-and-new-sorts) → [T-007](#t-007--automate-tests--data-tables)

## Tasks

### T-001 — Shared data table foundation

```yaml
- title: Shared data table foundation
- description: >
  Add @tanstack/react-table 9.3.1 (exact) to apps/web. Build components/data-table/ per
  design.md §Components (Shared) and ux-design.md §Shared data table, §Table bar, §Pagination bar:
  dataTableFeatures (columnPinningFeature, columnVisibilityFeature, rowPaginationFeature,
  paginatedRowModel), DataTable<T> (own scroll box with role=region named by the caption,
  data-scrolled, scroll-padding-inline-start, --dt-box-width, stickyHeader, renderSubRow,
  rowProps), pinning.ts (usePinning, pinnedStyle), SortHeader, ColumnsMenu,
  DataTablePagination, data-table-store.ts (key investhesis.dataTable, v1, try/caught,
  storage listener), page-address.ts (readPage, pagePairs, clampPage) and hooks/use-min-width.ts.
  Add the common:dataTable.* texts in en and th. Nothing in the pages changes yet; the parts
  are proved with a small test table. Covers FR-001..FR-006, FR-008..FR-012 (the shared parts),
  FR-027, ADR-002, 004, 005, 006, 008.
- agent: react-vite-developer
- depends_on: []
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] `@tanstack/react-table` is `9.3.1` exactly in `apps/web/package.json`, and nothing in the entry chunk imports it (checked by a build test like TC-C-1142)
- [ ] `DataTable` renders shadcn table parts inside its own scroll box. Pinned cells get `position: sticky`, an `inset-inline-start` equal to the sum of earlier pinned sizes, and fixed widths
- [ ] The divider class applies only while `data-scrolled="true"`
- [ ] The store survives a missing, broken or foreign value and blocked storage; another tab's change reaches this tab
- [ ] No English literal outside `t()` (literal scan passes); Thai keys exist for every new English key
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2100
    scenario: pinned offsets follow the visible pinned columns
    given: columns favorite(40), ticker(120), name(224), market; pin { always [favorite, ticker], fromSm [name] }
    when: render at 1024 px, then at 360 px, then at 1024 px with name hidden
    then: offsets favorite 0, ticker 40, name 160; at 360 px name is not sticky; with name hidden only favorite and ticker are sticky, ticker is the last pinned
    test_data:
      input: { widths: [1024, 360, 1024], hidden: [[], [], [name]] }
      expected: [{ favorite: 0, ticker: 40, name: 160, last: name }, { favorite: 0, ticker: 40, last: ticker }, { favorite: 0, ticker: 40, last: ticker }]
  - id: TC-U-2101
    scenario: pinned columns get a fixed width
    given: pinnedStyle(ticker column of size 120)
    when: called
    then: width, minWidth and maxWidth are 120px and position is sticky
    test_data:
      input: { size: 120, pinned: start }
      expected: { position: sticky, width: 120px, minWidth: 120px, maxWidth: 120px }
  - id: TC-U-2102
    scenario: the box knows it is scrolled
    given: a DataTable
    when: the box fires scroll with scrollLeft 12, then 0
    then: data-scrolled is "true", then "false"
    test_data:
      input: [12, 0]
      expected: ["true", "false"]
  - id: TC-U-2103
    scenario: the scroll box is a named region with scroll padding for the pinned area
    given: a DataTable with caption "Stocks" and pinned widths 40 + 120
    when: rendered
    then: getByRole('region', { name: 'Stocks' }) exists, tabIndex -1, style scroll-padding-inline-start 160px
    test_data:
      input: { caption: Stocks, pinned: [40, 120] }
      expected: { role: region, tabIndex: -1, scrollPadding: 160px }
  - id: TC-U-2104
    scenario: readPage reads the page parameter
    given: readPage(params, 'page')
    when: called with none, "1", "3", "0", "-2", "2.5", "abc", two values
    then: 1, 1, 3, then 1 with note badPage for the bad ones, 1 with note pageTwice for two values
    test_data:
      input: ["", "page=1", "page=3", "page=0", "page=-2", "page=2.5", "page=abc", "page=2&page=3"]
      expected: [1, 1, 3, [1, badPage], [1, badPage], [1, badPage], [1, badPage], [1, pageTwice]]
  - id: TC-U-2105
    scenario: pagePairs writes nothing for page 1
    given: pagePairs(page, 'tpage')
    when: called with 1 and 4
    then: [] and [['tpage', '4']]
    test_data:
      input: [1, 4]
      expected: [[], [[tpage, "4"]]]
  - id: TC-U-2106
    scenario: clampPage notes an address problem but not a shrink
    given: clampPage(page, rows, size, shrank)
    when: (9, 120, 50, false), (3, 100, 50, true), (2, 0, 50, false)
    then: pageIndex 2 with note pagePastEnd { page 9, last 3 }; pageIndex 1 with rewrite 2 and no note; pageIndex 0 with no note
    test_data:
      input: [[9, 120, 50, false], [3, 100, 50, true], [2, 0, 50, false]]
      expected: [{ pageIndex: 2, note: pagePastEnd }, { pageIndex: 1, rewrite: 2 }, { pageIndex: 0 }]
  - id: TC-U-2107
    scenario: the store reads only what it understands
    given: localStorage investhesis.dataTable
    when: absent; "not json"; { v: 1, pageSize: 70, hidden: { stocks: ["size", 3] } }; { v: 2 }; storage throws
    then: defaults; defaults; pageSize 50 and hidden.stocks ["size"]; defaults; defaults and no throw
    test_data:
      input: [null, "not json", "{\"v\":1,\"pageSize\":70,\"hidden\":{\"stocks\":[\"size\",3]}}", "{\"v\":2}", throws]
      expected: [default, default, { pageSize: 50, hidden: { stocks: [size] } }, default, default]
  - id: TC-U-2108
    scenario: page size and hidden columns are saved and shared across tabs
    given: useDataTablePrefs('holdings')
    when: setPageSize(100); setHidden(['weight']); then a storage event from another tab sets pageSize 25
    then: storage holds pageSize 100 and hidden.holdings [weight]; the hook then reads pageSize 25
    test_data:
      input: { set: [100, [weight]], event: 25 }
      expected: { stored: { pageSize: 100, hidden: { holdings: [weight] } }, after: 25 }
  - id: TC-U-2109
    scenario: the Columns menu toggles columns and stays open
    given: a table with hideable market and size and always-shown ticker
    when: open Columns, click Market, click Reset columns
    then: ticker is not listed; Market is unchecked and its column is gone while the menu stays open; Reset shows every column again
    test_data:
      input: [open, click Market, click Reset columns]
      expected: { listed: [Market, Size], afterMarket: { menuOpen: true, marketHeader: absent }, afterReset: all visible }
  - id: TC-U-2110
    scenario: the pagination bar shows the range and moves pages
    given: 120 rows, pageSize 50, page 1, onPageChange spy
    when: render; click Next; render page 3
    then: "1–50 of 120", "Page 1 of 3", First and Previous disabled; Next calls onPageChange(2); on page 3 "101–120 of 120" with Next and Last disabled
    test_data:
      input: { rows: 120, size: 50 }
      expected: { page1: ["1–50 of 120", "Page 1 of 3"], next: 2, page3: "101–120 of 120" }
  - id: TC-U-2111
    scenario: one page shows only the count
    given: 12 rows, pageSize 50, countLabel "12 holdings"
    when: render
    then: the text "12 holdings" and no page buttons, no Rows per page select
    test_data:
      input: { rows: 12, size: 50 }
      expected: { text: "12 holdings", buttons: 0 }
  - id: TC-U-2112
    scenario: a page change focuses the box and announces the page
    given: 120 rows on page 1
    when: click Next page and render page 2
    then: document.activeElement is the region; the polite status says "Page 2 of 3"
    test_data:
      input: next
      expected: { focus: region, status: "Page 2 of 3" }
  - id: TC-U-2113
    scenario: the bar and the menu speak Thai
    given: renderInThai(the table with 120 rows)
    when: rendered
    then: "หน้า 1 จาก 3", "แถวต่อหน้า", "คอลัมน์"; digits stay Arabic
    test_data:
      input: th
      expected: ["หน้า 1 จาก 3", "แถวต่อหน้า", "คอลัมน์"]
```

**Notes** — The Context7 docs for `/tanstack/table` describe v9: features are passed in
`tableFeatures({...})`, row models sit beside them (`paginatedRowModel:
createPaginatedRowModel()`), and pinning is `start`/`end`. Do not copy v8 examples
(`getPaginationRowModel`, `left`/`right`). `test/setup.ts` already stubs `matchMedia`. Add a way
to set the width for `useMinWidth` in tests (`mediaFor` in `graph-cases-helpers.ts` is a model).
Document the shared component in `CLAUDE.md` (`apps/web`).

### T-002 — Stock table on the data table, with columns, pages and new sorts

```yaml
- title: Stock table on the data table, with columns, pages and new sorts
- description: >
  Rebuild StockTable (features/stocks/components/stock-table.tsx, stock-columns.tsx) on
  DataTable per design.md §Per table and ux-design.md §Table bar, §Pagination bar. Pinned
  favorite + ticker always and name from 640 px. Table bar = the result line (moved out of
  FilterToolbar) + ColumnsMenu (tableId stocks or list). Pagination with `page` in the
  address. useFilterState and readFilters read and write `page`: every existing setter drops it
  and setPage writes it. useStockFilters adds pagination, setPage, setPageSize and page notes,
  and takes sortColumns (LIST_SORT_COLUMNS on /lists/:id). sort-stocks.ts gains exchange, size,
  style and lists. Unstar on a favorites view and removal from a list follow FR-015 through
  useRemovalFocus. ExportMenu keeps getting every ordered row. Update the tests this breaks
  (see the plan's Changed behaviour). Covers FR-001..FR-018 for the stock table, NFR-001 for
  1,000 stocks.
- agent: react-vite-developer
- depends_on: [T-001]
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] `/stocks` and `/lists/:id` render through `DataTable`; the hard-coded `sticky left-*` classes are gone
- [ ] Sort, filters and page live in the address. Any filter, search or sort change drops `page`, and a page change sends no request
- [ ] The Columns menu lists exactly the [FR-008](requirements.md#fr-008) columns, and each table id remembers its own choice
- [ ] Export (CSV and copy) writes every matching row in table order, whatever page is shown
- [ ] Existing stocks, lists, favorites, filters and export tests pass (updated only where the plan says)
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2120
    scenario: size and style sort by lens order with nulls last
    given: stocks A(size Micro), B(size Mega), C(size null), D(size Mid)
    when: sortStocks(stocks, 'size', 'asc') and 'desc'
    then: B, D, A, C ascending; A, D, B, C descending
    test_data:
      input: [A:Micro, B:Mega, C:null, D:Mid]
      expected: { asc: [B, D, A, C], desc: [A, D, B, C] }
  - id: TC-U-2121
    scenario: lists sorts by number of lists, ties by ticker
    given: AAA in 2 lists, BBB in 0, CCC in 2, DDD in 1
    when: sortStocks(stocks, 'lists', 'asc')
    then: BBB, DDD, AAA, CCC
    test_data:
      input: { AAA: 2, BBB: 0, CCC: 2, DDD: 1 }
      expected: [BBB, DDD, AAA, CCC]
  - id: TC-U-2122
    scenario: exchange sorts case-insensitively
    given: exchanges "nyse", "NASDAQ", "SET", null
    when: sortStocks(stocks, 'exchange', 'asc')
    then: NASDAQ, nyse, SET, null
    test_data:
      input: [nyse, NASDAQ, SET, null]
      expected: [NASDAQ, nyse, SET, null]
  - id: TC-U-2123
    scenario: sort=lists is unknown on a list page
    given: readFilters(?sort=lists) with sortColumns LIST_SORT_COLUMNS, and with the default
    when: called
    then: list page → ticker ascending plus the badSort note; /stocks → lists ascending, no note
    test_data:
      input: "sort=lists"
      expected: { list: { sort: ticker, notes: 1 }, stocks: { sort: lists, notes: 0 } }
  - id: TC-U-2124
    scenario: a filter, search or sort change goes back to page 1
    given: /stocks?sector=Technology&page=3
    when: toggle a filter; type a search; press a sort header
    then: each resulting address has no page parameter
    test_data:
      input: "/stocks?sector=Technology&page=3"
      expected: ["no page", "no page", "no page"]
  - id: TC-U-2125
    scenario: paging 120 stocks
    given: 120 stocks, no stored page size
    when: open /stocks; click Next page
    then: 50 body rows and "1–50 of 120"; the address gets page=2, rows 51–100 show, and the stub API saw no new request
    test_data:
      input: { stocks: 120 }
      expected: { rows: 50, address: "page=2", requests: 0 }
  - id: TC-U-2126
    scenario: a page past the end
    given: 120 stocks
    when: open /stocks?page=9
    then: page 3 is shown, an address note "Page 9 does not exist. Showing page 3, the last.", and the address still says page=9
    test_data:
      input: "/stocks?page=9"
      expected: { shown: 3, note: pagePastEnd, address: "page=9" }
  - id: TC-U-2127
    scenario: unstarring the only row on the last page of a favorites view
    given: /stocks?favorite=yes&page=2 with 51 favorites (row 51 alone on page 2)
    when: unstar row 51
    then: the address becomes favorite=yes (page dropped) with no note; focus goes to the star of row 50
    test_data:
      input: { favorites: 51, page: 2 }
      expected: { address: "favorite=yes", notes: 0, focus: star of row 50 }
  - id: TC-U-2128
    scenario: export ignores the page
    given: 120 matching stocks on page 2
    when: export CSV
    then: the file has 120 data rows in table order
    test_data:
      input: { stocks: 120, page: 2 }
      expected: { csvRows: 120 }
  - id: TC-U-2129
    scenario: hidden columns are per table and do not touch the address
    given: /stocks with Exchange hidden
    when: open /lists/:id; return to /stocks
    then: the list table shows Exchange; /stocks still hides it; the address of /stocks is unchanged by hiding
    test_data:
      input: { hide: exchange, on: stocks }
      expected: { list: shown, stocks: hidden, addressChanged: false }
  - id: TC-U-2130
    scenario: pinned columns of the stock table
    given: /stocks at 1024 px and at 360 px
    when: rendered
    then: at 1024 px the Star, Ticker and Name headers are sticky at 0, 40, 160; at 360 px only Star and Ticker are sticky
    test_data:
      input: [1024, 360]
      expected: [[0, 40, 160], [0, 40]]
  - id: TC-U-2131
    scenario: performance with 1,000 stocks
    given: 1,000 stocks
    when: change sort, page and page size 20 times each
    then: p95 render under 200 ms (logged); 0 requests (web-timing project)
    test_data:
      input: { stocks: 1000, runs: 20 }
      expected: { p95Ms: "< 200", requests: 0 }
```

**Notes** — Keep `aria-sort`, the "Sort by" names and the sorted-by caption. The row click still
opens the stock, and clicks on the star, the ticker link and the row action still stop
propagation. Add a `quick-map.json` entry if a new spec folder appears. Update `CLAUDE.md` (the
Stocks and Search, filter and export bullets: `page`, the table bar, the new sort keys).

### T-003 — Portfolio holdings on the data table

```yaml
- title: Portfolio holdings on the data table
- description: >
  Rebuild PortfolioHoldingsTable on DataTable and remove the sm:hidden stacked list
  (FR-020). Ticker always pinned, Name from 640 px. DetailSort gains name, market and
  averageCost (FR-021; exact decimal compare via parseDecimal, unknown last both ways;
  text starts asc, numbers desc as today). `page` in the address with readPage/clampPage. The
  Columns menu has tableId holdings (Name, Market, Average cost, Cost basis, Weight). Retire
  TC-C-1935 with its replacement in the retired-ids table. Covers FR-001..FR-015 and FR-020,
  FR-021 for /portfolios/:id.
- agent: react-vite-developer
- depends_on: [T-001]
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] `/portfolios/:id` shows the table at every width, with no stacked list
- [ ] New sorts, the page and hidden columns behave as the cases below; existing sort addresses keep their meaning
- [ ] Existing portfolio tests pass; TC-C-1935 is retired with its replacement named
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2140
    scenario: average cost sorts exactly, unknown last
    given: rows with averageCost "10.0001", "10.0000", null, "9.9999"
    when: sortRows(rows, { column: averageCost, direction: desc }) and asc
    then: desc 10.0001, 10.0000, 9.9999, null; asc 9.9999, 10.0000, 10.0001, null
    test_data:
      input: ["10.0001", "10.0000", null, "9.9999"]
      expected: { desc: ["10.0001", "10.0000", "9.9999", null], asc: ["9.9999", "10.0000", "10.0001", null] }
  - id: TC-U-2141
    scenario: name and market start ascending, numbers keep starting descending
    given: nextDetailSort from the default
    when: press name; press market; press averageCost
    then: name asc; market asc; averageCost desc
    test_data:
      input: [name, market, averageCost]
      expected: [asc, asc, desc]
  - id: TC-U-2142
    scenario: readDetailSort accepts the new keys
    given: ?sort=averageCost&dir=asc and ?sort=bogus
    when: readDetailSort
    then: averageCost asc; the default ticker asc
    test_data:
      input: ["sort=averageCost&dir=asc", "sort=bogus"]
      expected: [{ averageCost: asc }, { ticker: asc }]
  - id: TC-U-2143
    scenario: a table, not stacked rows, at 360 px
    given: a portfolio with 3 holdings at 360 px
    when: open /portfolios/:id
    then: one table with 3 body rows; no listitem from the old stacked list; the Ticker cell is sticky at 0 and Name is not sticky
    test_data:
      input: { width: 360, holdings: 3 }
      expected: { tables: 1, rows: 3, listitems: 0, sticky: [ticker] }
  - id: TC-U-2144
    scenario: paging 120 holdings
    given: a portfolio with 120 holdings
    when: open, then click Last page
    then: 50 rows and "1–50 of 120"; the address gets page=3 and 20 rows show
    test_data:
      input: { holdings: 120 }
      expected: { first: 50, address: "page=3", last: 20 }
  - id: TC-U-2145
    scenario: hiding Weight
    given: /portfolios/:id
    when: Columns → untick Weight; reload
    then: the Weight column is gone before and after the reload; the sort and address are unchanged
    test_data:
      input: { hide: weight }
      expected: { weight: absent, addressChanged: false }
```

### T-004 — Transactions on the data table

```yaml
- title: Transactions on the data table
- description: >
  Split transactions-table.tsx out of transactions-section.tsx and build it on DataTable.
  Remove the sm:hidden list (FR-022). Date is pinned. Add transactions-sort.ts:
  sortTransactions and readTxView over tsort, tdir and tpage, with the default date desc not
  written, and the FR-026 rules (time before no-time on the same date, then seq; decimals
  exact). The Columns button with tableId transactions goes in the card actions before the
  picker. A portfolio pick sets tpage to 1. After a save, write the tpage of the saved trade's
  page, then focus its menu (FocusRequest). A delete that empties the page follows FR-015.
  Retire the stacked-row checks (transactions-*.test.tsx, e2e/ss-responsive) with their
  replacements. Covers FR-001..FR-015 and FR-022..FR-026 for /stocks/:id.
- agent: react-vite-developer
- depends_on: [T-001]
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] The Transactions section shows the table at every width, with Date pinned
- [ ] The default order equals the API's order, and `tsort`, `tdir` and `tpage` behave as the cases below
- [ ] Add, edit, delete, Undo, the portfolio picker and the 1,000-trade limit keep working; focus after a save lands on the saved trade's menu on its page
- [ ] Existing transactions and portfolio-picker tests pass; the retired stacked-row checks are listed with their replacements
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2160
    scenario: the default order equals the API order
    given: the API log [t3(2026-12-08 10:30, seq 5), t2(2026-12-08 no time, seq 4), t1(2026-12-01, seq 1)]
    when: sortTransactions(log, { column: date, direction: desc })
    then: t3, t2, t1 (time sorts after no time on the same date)
    test_data:
      input: [t1, t2, t3]
      expected: [t3, t2, t1]
  - id: TC-U-2161
    scenario: same date and time fall back to the order of entry
    given: two trades on 2026-12-01 10:00 with seq 2 and 3
    when: sort by date desc and asc
    then: seq 3 then 2; ascending seq 2 then 3
    test_data:
      input: [{ seq: 2 }, { seq: 3 }]
      expected: { desc: [3, 2], asc: [2, 3] }
  - id: TC-U-2162
    scenario: value and price compare exactly
    given: values "100.0001", "100", "99.9999"
    when: sort by value desc
    then: 100.0001, 100, 99.9999
    test_data:
      input: ["100.0001", "100", "99.9999"]
      expected: ["100.0001", "100", "99.9999"]
  - id: TC-U-2163
    scenario: type starts ascending, buys first
    given: nextTxSort(default, type) and a log with sell, buy, sell
    when: press Type
    then: direction asc; order buy, sell, sell (ties in the default order)
    test_data:
      input: [sell, buy, sell]
      expected: { direction: asc, order: [buy, sell, sell] }
  - id: TC-U-2164
    scenario: readTxView reads its own parameters only
    given: ?tsort=price&tdir=asc&tpage=2&sort=name&page=5
    when: readTxView
    then: price asc page 2; sort and page are ignored; ?tsort=bogus gives the default and one note
    test_data:
      input: ["tsort=price&tdir=asc&tpage=2&sort=name&page=5", "tsort=bogus"]
      expected: [{ price: asc, page: 2, notes: 0 }, { date: desc, notes: 1 }]
  - id: TC-U-2165
    scenario: a table, not a stacked list, on a phone
    given: a stock with 3 trades at 360 px
    when: open /stocks/:id
    then: one table in the Transactions card with 3 rows; the Date header and cells are sticky at 0; no old list items
    test_data:
      input: { width: 360, trades: 3 }
      expected: { rows: 3, sticky: [date], listitems: 0 }
  - id: TC-U-2166
    scenario: picking a portfolio goes back to page 1
    given: 120 trades in 2 portfolios, ?tpage=2
    when: pick portfolio Main
    then: the address has no tpage; the range line starts at 1
    test_data:
      input: { trades: 120, tpage: 2, pick: Main }
      expected: { tpage: absent, range: "1–" }
  - id: TC-U-2167
    scenario: focus after a save that lands on another page
    given: 120 trades on page 1 (newest first)
    when: add a trade dated 2020-01-01 (it sorts to the last page)
    then: the address gets tpage=3; focus is on that trade's menu button (data-transaction-menu)
    test_data:
      input: { trades: 120, add: "2020-01-01" }
      expected: { tpage: 3, focus: menu of the new trade }
  - id: TC-U-2168
    scenario: deleting the only trade of the last page
    given: 51 trades, ?tpage=2
    when: delete trade 51
    then: tpage is dropped with no note; focus goes to the menu of the last row on page 1; the Undo toast is shown
    test_data:
      input: { trades: 51, tpage: 2 }
      expected: { tpage: absent, notes: 0, toast: Undo }
```

### T-005 — Lists, concentration groups and import preview on the data table

```yaml
- title: Lists, concentration groups and import preview on the data table
- description: >
  Move ListsTable (/lists), GroupTable (/concentration) and the import PreviewTable
  (/import-export) onto DataTable with pinning only (D-2, P-5). Lists: Name pinned. Group:
  Group pinned, and the expanded sub-row goes through renderSubRow with its inner block sticky
  at the box start, as wide as the box (ADR-009). Import: Row and Ticker pinned under the
  existing sticky header (stickyHeader, z layering of FR-006), and the error tint is opaque on
  pinned cells. Each table keeps its order, cells, responsive columns and focus rules. Covers
  FR-001..FR-007 and FR-019 for these tables.
- agent: react-vite-developer
- depends_on: [T-001]
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] The three tables render through `DataTable` with the pinned columns of D-4, and none shows a Columns menu or a pagination bar
- [ ] The concentration disclosure (expand, collapse, focus) and the import status filter work as before
- [ ] Existing lists, concentration and import tests pass unchanged
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2180
    scenario: lists table pins Name and keeps its order
    given: lists "beta", "Alpha", "gamma"
    when: open /lists
    then: rows Alpha, beta, gamma; the Name header is sticky at 0; no Columns button and no pagination nav
    test_data:
      input: [beta, Alpha, gamma]
      expected: { order: [Alpha, beta, gamma], sticky: [name], columnsButton: 0, nav: 0 }
  - id: TC-U-2181
    scenario: an expanded group stays pinned
    given: /concentration with group Technology of 3 stocks
    when: expand Technology
    then: the sub-row is one cell spanning every column; its inner block is position sticky at inset-inline-start 0 with width var(--dt-box-width); focus rules of the disclosure are unchanged
    test_data:
      input: { group: Technology, stocks: 3 }
      expected: { colSpan: all, sticky: true }
  - id: TC-U-2182
    scenario: import preview corner cells sit above the rest
    given: a preview with 3 rows, one with an error
    when: rendered
    then: the Row and Ticker header cells are sticky with z-30, the other header cells z-20, the pinned body cells z-10; the error row's pinned cells have the opaque error mix class
    test_data:
      input: { rows: 3, errors: 1 }
      expected: { cornerZ: 30, headerZ: 20, bodyZ: 10, errorMix: true }
```

### T-006 — Design test cases — data tables

```yaml
- title: Design test cases — data tables
- description: >
  Using the software-tester-design skill, write docs/features/data-tables/v1.0/test-cases.md:
  the SUT (six tables, shared DataTable, device store, address parameters), business flows
  (scan, hide columns, sort, page, act on a row on a later page), field specs (page,
  tpage, tsort, tdir, sort keys, stored prefs) and TC-C-21xx (component, jsdom) and TC-E-21xx
  (Playwright: real pinning geometry while scrolled, no page-level horizontal scroll at 360,
  640, 768 and 1280 px in en and th, light and dark; axe on the scrolled and paged states of
  all six tables, the Columns menu and the pagination bar; keyboard focus never hidden under
  pinned cells; device prefs across reload and tabs; no request on sort or page; the entry chunk
  without the library). Include the retired-ids table (TC-C-1935, the stacked-row
  transactions checks, ss-responsive parts) with replacements, and the new screen states for
  the a11y and responsive walkers (DT_STATES).
- agent: software-tester-design
- depends_on: []
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] SUT definition documented
- [ ] TC-C and TC-E cases cover every FR and NFR: happy paths, boundaries (page 0, 1, last, past the end; 25, 50, 100; 50 and 51 rows), error paths (bad parameters, broken storage) and the business rules
- [ ] Each TC states Level, Input, Expected Output, Preconditions and Mock needed
- [ ] The retired-ids table maps every retired id to its replacement

**Notes** — Runs in parallel with the engineering tasks; it depends only on the requirements
and design.

### T-007 — Automate tests — data tables

```yaml
- title: Automate tests — data tables
- description: >
  Using the software-tester-automation skill, automate the TC-C-21xx and TC-E-21xx cases from
  T-006. Component cases go in features/*/…-cases.test.tsx and components/data-table/*.test.tsx
  (timing files in TIMING_FILES). E2E goes in e2e/dt-{scroll,columns,pages,a11y,responsive,keyboard,perf}.spec.ts
  with e2e/lib/dt.ts (a seed with 120 stocks, 120 holdings and 120 trades; geometry helpers that
  measure sticky cells while scrolled) and DT_STATES in e2e/lib/states.ts. dt-perf goes in
  FINAL_SPECS. Add e2e/quick-map.json entries (components/data-table/, the six feature folders →
  dt-*), the report script scripts/data-tables-report.mjs and `pnpm test:report:dt`, and
  write test-report.md. Run the full gate.
- agent: software-tester-automation
- depends_on: [T-001, T-002, T-003, T-004, T-005, T-006]
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] Every TC-* from T-006 is automated and passing, or pinned with `test.fail` and a finding id listed in `test-report.md`
- [ ] Web coverage stays at or above the thresholds in `CLAUDE.md` (`src/features/` 70 %); `components/data-table/` is at or above 85 % lines
- [ ] `pnpm test:report:dt` prints pass/fail per TC id, and `test-report.md` records it
- [ ] The full Investhesis gate is green on the final sha

**Notes** — Report "T-007 done" with the full test report when every TC passes. A test that writes
device prefs uses its own browser context, so no other state sees them.

## Status Legend

| Status | Changed By | Meaning |
|--------|-----------|---------|
| `backlog` | Orchestrator | Ready, waiting to be picked up |
| `doing` | Orchestrator / Agent | Agent actively working |
| `blocked` | Agent | Stuck, needs human intervention |
| `test` | Agent | Dev done, needs testing |
| `review` | Agent / Tester | Human must review before advancing |
| `done` | Human | Approved and complete |
