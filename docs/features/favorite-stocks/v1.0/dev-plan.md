---
version: 1.0
status: active
date: 2026-12-06
requires: design.md
ux-design: ux-design.md
---

# Development Plan: Favorite Stocks

This plan builds [requirements.md](requirements.md) to the specs in [design.md](design.md) and
[ux-design.md](ux-design.md). Every engineering task follows `.claude/rules/test-gate.md`:

1. develop the task, using `pnpm test:quick` along the way;
2. run the full **Investhesis gate** from `CLAUDE.md`;
3. commit;
4. move the task to `review`.

The gate commands are `pnpm db:start && pnpm db:reset`, `pnpm test:supabase`, `pnpm lint`,
`pnpm typecheck`, `pnpm test`, `pnpm build` and `pnpm test:e2e`.

**Test ids.** This slice uses the 1700 range:

- `TC-U-17xx` for the task contracts below;
- `TC-A-17xx`, `TC-C-17xx` and `TC-E-17xx` from
  [T-005](#t-005--design-test-cases--favorite-stocks).

Every test title starts with its id.

**Backup version.** `n` below is the backup format version that is current on `main` when
[T-001](#t-001--domain-favorite-input-filter-export-column-and-backup-version) starts. Today that
is 4. If Stock Shares v1.0 has shipped `BackupV5` by then, this slice adds `BackupV6`. If this slice ships
first, it takes `BackupV5`, and the Stock Shares plan moves to `BackupV6` (tell the owner when that
happens) ([ADR-006](design.md#key-decisions)).

**Existing tests that change.** Some current tests count things or list columns that this slice
adds to, and they change in the task that adds them, never by loosening an assertion:

- the 18-filter count;
- the `EXPORT_COLUMNS` list;
- the ignored-columns lists of `imports.exports.test.ts`;
- the backup `formatVersion`;
- `SORTABLE_COLUMNS`;
- the sidebar item list;
- the CSV export fixtures.

## Summary

- **Total tasks:** 6, of which 4 are engineering, 1 is test design and 1 is test automation.
- **Estimated effort:** about 5 days of agent work (S ≈ 0.4 day, M ≈ 0.75 day, L ≈ 1.5 days).
  That is about 3.5 days elapsed. After T-001, the API lane (T-002) and the web lane
  (T-003 → T-004) run in parallel, and T-005 runs beside them.
- **Critical path:** [T-001](#t-001--domain-favorite-input-filter-export-column-and-backup-version)
  → [T-003](#t-003--star-toggle-star-column-and-stock-page-header)
  → [T-004](#t-004--favorite-filter-favorites-scope-sidebar-entry-and-empty-states)
  → [T-006](#t-006--automate-tests--favorite-stocks).

## Tasks

### T-001 — Domain: favorite input, filter, export column and backup version

```yaml
- title: Domain favorite input, filter, export column and backup version
- description: >
  In packages/domain, per design.md §Components: add favorites.ts with the strict
  FavoriteInput (z.strictObject({ favorite: z.boolean() })) and export it from index.ts. In
  filters.ts add 'favorite' to FilterKey and a single-kind filter right after 'held'
  (vocabulary ['yes','no'], allowNotSet false, get = s.favorite ? 'yes' : 'no'); the filter
  helpers stay generic over the caller's stock type, which now needs `favorite: boolean`. In
  export.ts insert 'favorite' after 'held' in EXPORT_ONLY_HEADERS and write 'yes'/'no' in
  exportRow; add BackupV(n+1) whose stock row schema is the current strict row plus
  favorite: z.boolean(), formatVersion n+1, and point Backup at it. Update the tests that
  pin the filter count, the column list and the backup version. Covers FR-008 (rules),
  FR-014, FR-015 (header list), ADR-006, ADR-007.
- agent: software-engineer-backend
- depends_on: []
- status: backlog
- size: S
```

#### Acceptance criteria

- [ ] `STOCK_FILTERS` has 19 entries and `favorite` is at index 2, right after `held`
- [ ] `EXPORT_COLUMNS` ends with `lists, held, favorite, shares, average_cost, cost_currency`
- [ ] Every earlier backup version still parses its own fixtures unchanged
- [ ] `pnpm --filter @investhesis/domain test:coverage` stays at or above 95 % lines
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1700
    scenario: FavoriteInput accepts a boolean
    given: the schema
    when: parse { favorite: true } and { favorite: false }
    then: both parse to the same object
    test_data:
      input: [{ favorite: true }, { favorite: false }]
      expected: [{ favorite: true }, { favorite: false }]
  - id: TC-U-1701
    scenario: FavoriteInput refuses anything else
    given: the schema
    when: parse each body
    then: one issue on the named path
    test_data:
      input: [{}, { favorite: "true" }, { favorite: 1 }, { favorite: null }, { favorite: true, extra: 1 }]
      expected: [favorite, favorite, favorite, favorite, extra]
  - id: TC-U-1702
    scenario: the favorite filter keeps starred stocks
    given: stocks A(favorite), B(not), C(favorite)
    when: applyStockFilters with picks { favorite: ['yes'] }, then ['no'], then ['yes','no']
    then: [A, C]; [B]; [A, B, C]
    test_data:
      input: { picks: [["yes"], ["no"], ["yes", "no"]] }
      expected: [[A, C], [B], [A, B, C]]
  - id: TC-U-1703
    scenario: favorite ANDs with held
    given: A(favorite, held), B(favorite, not held), C(not favorite, held)
    when: picks { favorite: ['yes'], held: ['yes'] }
    then: [A]
    test_data:
      input: { favorite: ["yes"], held: ["yes"] }
      expected: [A]
  - id: TC-U-1704
    scenario: filter options count both values and no Not set
    given: 3 favorites among 5 stocks
    when: filterOptions for 'favorite'
    then: yes 3, no 2, no null entry
    test_data:
      input: 5 stocks, 3 favorite
      expected: [{ value: yes, count: 3 }, { value: no, count: 2 }]
  - id: TC-U-1705
    scenario: exportRow writes the favorite cell after held
    given: a held favorite stock and a not-held plain stock
    when: exportRow for each
    then: the cell at EXPORT_COLUMNS.indexOf('favorite') is yes / no and held keeps its place
    test_data:
      input: [{ favorite: true, holding: {} }, { favorite: false, holding: null }]
      expected: [{ held: yes, favorite: yes }, { held: no, favorite: no }]
  - id: TC-U-1706
    scenario: the new backup needs favorite on every stock
    given: a valid backup of the previous version with formatVersion raised to n+1
    when: Backup.parse without favorite, then with favorite true on each stock, then with favorite "yes"
    then: fails on stocks.0.favorite; parses; fails on stocks.0.favorite
    test_data:
      input: [no favorite, favorite true, favorite "yes"]
      expected: [error stocks.0.favorite, ok, error stocks.0.favorite]
  - id: TC-U-1707
    scenario: the old version still parses
    given: the BackupVn fixture
    when: BackupVn.parse
    then: ok, unchanged
    test_data:
      input: BackupVn fixture
      expected: ok
```

**Notes** — Unknown keys still fail with the key as the path, so a `BackupVn` file that carries
`favorite` stays invalid. That is right: older versions never had it.

### T-002 — Database and API: favorite column and PUT route

```yaml
- title: Database and API favorite column and PUT route
- description: >
  Add supabase/migrations/20261206000000_stock_favorite.sql (alter table app.stocks add
  column favorite boolean not null default false). Add favorite to the Drizzle typing in
  src/db/schema/stock-lists.ts (the drift test covers it). In modules/stocks:
  stocks.repository.ts setFavorite(db, userId, id, value) (one UPDATE ... RETURNING id,
  favorite, scoped by user_id, updated_at untouched); a PUT /stocks/{id}/favorite route with
  FavoriteInput as the body schema and { id, favorite } as the answer (OpenAPI, bearerAuth,
  404 not_found for a missing or foreign id); add favorite to toStockView so every stock
  answer carries it. POST and PATCH /stocks keep refusing `favorite` (strict StockInput and
  StockPatch). In modules/exports select favorite for both backups. No change to imports
  beyond the domain header list; add tests that an import with a favorite column ignores it
  and that an update import leaves the flag alone. Add the p95 check to a
  stocks.favorite.timing.test.ts in the timing pass. Covers FR-001..FR-004, FR-014, FR-015,
  NFR-001 (API), NFR-003, NFR-006, ADR-001, ADR-002.
- agent: software-engineer-backend
- depends_on: [T-001]
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] `pnpm db:reset` applies the migration; the drift test passes
- [ ] Every stock answer carries `favorite`; the OpenAPI spec lists the new route with `bearerAuth`
- [ ] p95 of 200 `PUT`s with 1,000 stocks for the user is under 300 ms (logged, timing pass)
- [ ] No ticker, name or stock id appears in a log line from the route (log sentinel test)
- [ ] Coverage of `src/modules/stocks/` stays at or above 85 %
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1710
    scenario: star a stock
    given: a stock S of user U with favorite false
    when: PUT /stocks/S/favorite { favorite: true } as U
    then: 200 { id: S, favorite: true }; GET /stocks/S has favorite true
    test_data:
      input: { favorite: true }
      expected: { status: 200, body: { id: S, favorite: true } }
  - id: TC-U-1711
    scenario: the same value twice is a no-op success
    given: S starred
    when: PUT { favorite: true } again, then PUT { favorite: false } twice
    then: 200 true; 200 false; 200 false
    test_data:
      input: [true, false, false]
      expected: [true, false, false]
  - id: TC-U-1712
    scenario: nothing else changes
    given: S with lens values, lens_sources, a holding, two lists, a chain, a thesis entry
    when: PUT { favorite: true }
    then: the stock row (all other columns including updated_at), holding, memberships, chains and theses equal their before-snapshot
    test_data:
      input: { favorite: true }
      expected: snapshot equal except favorite
  - id: TC-U-1713
    scenario: another user's stock is not found
    given: stock S of user U, caller V
    when: PUT /stocks/S/favorite { favorite: true } as V
    then: 404 not_found; S still false for U
    test_data:
      input: V token
      expected: { status: 404, code: not_found }
  - id: TC-U-1714
    scenario: a missing stock and a bad id
    given: a random uuid and the text "abc"
    when: PUT each
    then: 404 not_found; 400 validation_failed on path id
    test_data:
      input: [random uuid, "abc"]
      expected: [404, 400]
  - id: TC-U-1715
    scenario: bad bodies
    given: stock S
    when: PUT with {}, { favorite: "yes" }, { favorite: true, x: 1 }
    then: 400 validation_failed with errors[].path favorite, favorite, x
    test_data:
      input: [{}, { favorite: "yes" }, { favorite: true, x: 1 }]
      expected: [favorite, favorite, x]
  - id: TC-U-1716
    scenario: PATCH and POST refuse favorite
    given: stock S
    when: PATCH /stocks/S { favorite: true }; POST /stocks { ...valid, favorite: true }
    then: 400 validation_failed on path favorite; flag unchanged; no stock created
    test_data:
      input: { favorite: true }
      expected: { status: 400, path: favorite }
  - id: TC-U-1717
    scenario: new and migrated stocks start unstarred
    given: a stock created by POST and one created by import
    when: GET /stocks
    then: both have favorite false
    test_data:
      input: two new stocks
      expected: [false, false]
  - id: TC-U-1718
    scenario: no token
    given: no Authorization header
    when: PUT /stocks/S/favorite
    then: 401 unauthenticated with WWW-Authenticate Bearer
    test_data:
      input: none
      expected: 401
  - id: TC-U-1719
    scenario: backups carry the flag
    given: A starred, B not
    when: GET /exports/backup.json and /exports/backup.csv
    then: JSON formatVersion n+1, stocks A favorite true, B false, parses with Backup; CSV has a favorite column after held with yes / no
    test_data:
      input: [A favorite, B plain]
      expected: { json: [true, false], csv: [yes, no] }
  - id: TC-U-1720
    scenario: import ignores the column and keeps the flag
    given: A starred; a CSV with header ticker,market,exchange,name,favorite and row A,...,no
    when: POST /imports/preview, then POST /imports with duplicateMode update
    then: preview ignoredColumns includes favorite and has no unknown-column warning; after confirm A is still favorite true
    test_data:
      input: favorite cell "no"
      expected: { ignoredColumns: [favorite], favorite: true }
  - id: TC-U-1721
    scenario: deleting a stock removes its flag
    given: A starred
    when: DELETE /stocks/A, then PUT /stocks/A/favorite { favorite: true }
    then: 204; then 404
    test_data:
      input: A
      expected: [204, 404]
```

**Notes** — The repository writes only `favorite`; do not route it through `updateStock`, which
moves `updated_at`. Add `favorite` to the `apiAs` stock shape in `e2e/lib` only in T-006.

### T-003 — Star toggle, star column and stock page header

```yaml
- title: Star toggle, star column and stock page header
- description: >
  Implement per ux-design.md §Spec: FavoriteButton, §Spec: star column header and §Spec:
  Stock page header, and design.md §Web behaviour. Add `favorite: boolean` to the web
  Stock type, makeStock and StubApi (StubApi answers PUT /stocks/:id/favorite). New folder
  src/features/favorites/: favorite-route.ts (favoriteRoute(api): action-only route
  /stocks/:id/favorite under the app route, PUT through the api client, returns
  { ok: true, favorite } or { ok: false, message } by problemText; loader redirects to
  /stocks/:id), use-favorite.ts (keyed fetcher `favorite:<id>`, shown value = formData ??
  overlay ?? stock.favorite, submit with defaultShouldRevalidate: false, error toast with
  Retry, no toast on 401), use-favorite-overlay.ts (page-level overlay map dropped when the
  loader gives a new stocks array; returns stocks with pending and answered values applied),
  favorite-button.tsx. StockTable gets the leading sticky star column (Ticker moves to
  left-10) and sort column `favorite` (SORTABLE_COLUMNS, nextSort starts asc, favorites first
  then ticker). /stocks and /lists/:id pass their stocks through useFavoriteOverlay before
  filtering and sorting, and move focus (next star, else previous, else h1) with a polite
  status when a press removes a row from the view. PageHeader gains a `leading` slot; the
  stock page puts the star there. English and Thai text in the stocks catalogue
  (favorite.name, favorite.removed, favorite.saveFailed, table.columns.favorite). Covers
  FR-005, FR-006, FR-007, FR-009, FR-016 (these strings), NFR-001 (web), NFR-004, NFR-005,
  ADR-003, ADR-004.
- agent: react-vite-developer
- depends_on: [T-001]
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] A star press sends exactly one request (`PUT /stocks/:id/favorite`) and no `GET` afterwards (StubApi request log)
- [ ] The star shows the new state before the stubbed `PUT` resolves
- [ ] `literal-scan.test.ts` passes with no new allowlist entry; Thai screens have no English leak
- [ ] Every spinner rule and the `motion-reduce` test still pass (the button has no spinner)
- [ ] Web coverage of `src/features/` stays at or above 70 %
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1730
    scenario: the button reflects the stored flag
    given: stocks AAPL(favorite) and MSFT(not) on /stocks
    when: render
    then: button "Favorite AAPL" aria-pressed true with a filled icon; "Favorite MSFT" aria-pressed false with an outline icon
    test_data:
      input: [AAPL true, MSFT false]
      expected: [pressed, not pressed]
  - id: TC-U-1731
    scenario: optimistic press and no re-read
    given: MSFT not favorite; StubApi PUT held pending
    when: click "Favorite MSFT"
    then: aria-pressed true at once; one PUT /stocks/MSFT-id/favorite with { favorite: true }; after it resolves still true and no GET was sent
    test_data:
      input: click
      expected: { requests: ["PUT /stocks/:id/favorite"], pressed: true }
  - id: TC-U-1732
    scenario: failure reverts and offers Retry
    given: StubApi PUT answers 500
    when: click "Favorite MSFT"
    then: aria-pressed returns to false; toast.error "Couldn't save the star for MSFT." with action Retry; Retry sends PUT { favorite: true } again
    test_data:
      input: 500, then Retry with 200
      expected: [false + toast, true]
  - id: TC-U-1733
    scenario: a 401 raises no toast
    given: StubApi PUT answers 401 then refresh fails
    when: click
    then: toast.error not called; session-ended handler runs
    test_data:
      input: 401
      expected: no toast
  - id: TC-U-1734
    scenario: pressing the star does not open the stock
    given: /stocks
    when: click the star in AAPL's row; press Space on it
    then: the address stays /stocks
    test_data:
      input: click, Space
      expected: pathname /stocks
  - id: TC-U-1735
    scenario: row and header share one state
    given: /stocks/AAPL-id with AAPL not favorite
    when: click the header star, then go back to /stocks before the PUT resolves
    then: the AAPL row's star shows pressed (shared keyed fetcher)
    test_data:
      input: navigate while pending
      expected: pressed
  - id: TC-U-1736
    scenario: sort by the star column
    given: AAPL(fav), BBB(no), CPALL(fav), MSFT(no)
    when: click the Favorite header once, then again
    then: asc AAPL, CPALL, BBB, MSFT and the address has sort=favorite; desc BBB, MSFT, AAPL, CPALL with dir=desc
    test_data:
      input: two clicks
      expected: [[AAPL, CPALL, BBB, MSFT], [BBB, MSFT, AAPL, CPALL]]
  - id: TC-U-1737
    scenario: the sort follows a press at once
    given: sort=favorite asc
    when: star BBB
    then: BBB moves into the favorites group; focus stays on BBB's star
    test_data:
      input: star BBB
      expected: [AAPL, BBB, CPALL, MSFT], focus BBB star
  - id: TC-U-1738
    scenario: unstar in a favorites-only view moves focus
    given: /stocks?favorite=yes with AAPL, CPALL, NVDA starred
    when: unstar CPALL, then NVDA (last), then AAPL (only)
    then: focus on NVDA's star + status "CPALL removed from favorites"; focus on AAPL's star; focus on the h1
    test_data:
      input: three presses
      expected: [NVDA star, AAPL star, h1]
  - id: TC-U-1739
    scenario: a re-read drops the overlay
    given: AAPL starred by press (overlay true); then the loader re-reads with AAPL false (another tab unstarred it)
    when: revalidate
    then: the star shows false
    test_data:
      input: new stocks array with favorite false
      expected: not pressed
  - id: TC-U-1740
    scenario: stock page header
    given: /stocks/AAPL-id
    when: render, then Shift+Tab from the focused h1
    then: the h1 text is "AAPL Apple Inc." without the star; focus lands on "Favorite AAPL"
    test_data:
      input: Shift+Tab
      expected: focus Favorite AAPL
  - id: TC-U-1741
    scenario: the action-only route redirects a visit
    given: the router
    when: navigate to /stocks/AAPL-id/favorite
    then: the address becomes /stocks/AAPL-id
    test_data:
      input: /stocks/AAPL-id/favorite
      expected: /stocks/AAPL-id
  - id: TC-U-1742
    scenario: Thai names
    given: renderInThai /stocks
    when: read the star's accessible name
    then: "รายการโปรด AAPL"; the column header sr text is Thai
    test_data:
      input: th
      expected: รายการโปรด AAPL
```

**Notes** — Radix and sonner mocks as in the existing page tests (`vi.mock('sonner')`). Keep
`FavoriteButton` free of `@xyflow` and of route imports, so the chains graph never pulls it in.

### T-004 — Favorite filter, Favorites scope, sidebar entry and empty states

```yaml
- title: Favorite filter, Favorites scope, sidebar entry and empty states
- description: >
  Implement per ux-design.md §Filters sheet, §Scope select and empty card, §Sidebar and
  §/stocks?favorite=yes with no favorite. The Filters sheet shows the domain's new favorite
  section (filters catalogue: name and Yes/No values in en and th; address param `favorite`
  read and written by the existing filter-address code). scope.ts: readScope accepts
  'favorites', stocksInScope keeps s.favorite, scopeName; ScopeSelect adds "Favorites (N)"
  after Held. /concentration and /chains read their stocks through useFavoriteOverlay (from
  T-003) and show the Favorites-scope empty card (concentration:empty.noneFavorite,
  markFavorites, go-to-Stocks link; chains equivalent). /stocks shows "No favorites yet"
  with Clear filters when the favorite picks are exactly ['yes'] and no stock is starred.
  nav-items.ts adds Favorites (StarIcon, /stocks?favorite=yes, common:nav.favorites) after
  Stocks; nav-main.tsx makes Favorites active when pathname is /stocks and
  getAll('favorite') is ['yes'], and Stocks active otherwise on /stocks. Covers FR-008,
  FR-010..FR-013, FR-016 (these strings), NFR-002, ADR-005.
- agent: react-vite-developer
- depends_on: [T-001, T-003]
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] Changing the Favorite filter, the Favorites scope or the star sort sends no request (StubApi request log)
- [ ] An unknown `scope` or `favorite` value gives one note and leaves the address as typed
- [ ] `literal-scan.test.ts` passes with no new allowlist entry
- [ ] The sidebar tests for active items, phone sheet closing and tooltips still pass with the new entry
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1750
    scenario: Favorite section in the sheet
    given: 5 stocks, 2 favorite
    when: open Filters
    then: a Favorite fieldset right after Held with checkboxes "Yes, 2 stocks" and "No, 3 stocks", no Not set
    test_data:
      input: 5 stocks, 2 favorite
      expected: [Yes 2, No 3]
  - id: TC-U-1751
    scenario: ticking Yes writes the address and filters with no request
    given: /stocks
    when: tick Favorite Yes
    then: address ?favorite=yes (replace); the table holds the 2 favorites; the result line reads "2 of 5 stocks"; no request sent
    test_data:
      input: tick Yes
      expected: { search: "?favorite=yes", rows: 2, requests: 0 }
  - id: TC-U-1752
    scenario: a bad favorite value
    given: /stocks?favorite=maybe
    when: render
    then: one note names the dropped value; all 5 rows show; the address is unchanged
    test_data:
      input: favorite=maybe
      expected: { notes: 1, rows: 5 }
  - id: TC-U-1753
    scenario: Favorites scope on concentration
    given: /concentration?scope=favorites&lens=sector with 2 favorites (Tech, Energy) of 5
    when: render
    then: groups count only the 2 favorites; the Scope select shows "Favorites (2)" after "Held (n)" and before the lists group
    test_data:
      input: scope=favorites
      expected: { groups: { Tech: 1, Energy: 1 } }
  - id: TC-U-1754
    scenario: Favorites scope on chains, with no request
    given: /chains with 2 favorites, one in chain X
    when: choose Scope Favorites
    then: address scope=favorites; only that chain's favorite shows; no request
    test_data:
      input: pick Favorites
      expected: { requests: 0 }
  - id: TC-U-1755
    scenario: empty Favorites scope
    given: no favorite; /concentration?scope=favorites and /chains?scope=favorites
    when: render each
    then: "No stock is starred yet." with a "Go to Stocks" link to /stocks; the Scope control still shows
    test_data:
      input: 0 favorites
      expected: empty card + link /stocks
  - id: TC-U-1756
    scenario: stocks page with no favorites
    given: 5 stocks, none starred
    when: /stocks?favorite=yes, then /stocks?favorite=yes&market=TH with 1 starred US stock
    then: "No favorites yet" with Clear filters; then the generic no-match card
    test_data:
      input: [none starred, one starred US + TH filter]
      expected: [no-favorites card, no-match card]
  - id: TC-U-1757
    scenario: sidebar Favorites entry and active state
    given: the app layout
    when: at /stocks, at /stocks?favorite=yes, at /stocks?favorite=yes&favorite=no, at /stocks?favorite=yes&q=a, at /stocks/AAPL-id
    then: active item Stocks; Favorites; Stocks; Favorites; Stocks; exactly one active each time
    test_data:
      input: five addresses
      expected: [Stocks, Favorites, Stocks, Favorites, Stocks]
  - id: TC-U-1758
    scenario: entry order, link and phone close
    given: the sidebar, phone width
    when: read the Main nav links, then tap Favorites
    then: order Stocks, Favorites, Concentration, Chains, Lists, Import / Export; href /stocks?favorite=yes; the sheet closes
    test_data:
      input: tap
      expected: sheet closed
  - id: TC-U-1759
    scenario: a press in the Favorites scope regroups at once
    given: /concentration?scope=favorites with 2 favorites, a third stock is starred on the same page load via overlay
    when: the overlay gains the third stock
    then: the scope count is 3 without a request
    test_data:
      input: overlay adds one
      expected: Favorites (3)
  - id: TC-U-1760
    scenario: Thai labels
    given: renderInThai
    when: open the Filters sheet, the Scope select and the sidebar
    then: "รายการโปรด" for the section, scope and entry; values ใช่ / ไม่ใช่; no English leak
    test_data:
      input: th
      expected: no englishLeaks
```

**Notes** — `/concentration` and `/chains` show no star buttons, so TC-U-1759 drives the overlay
directly. `chainStocksHref` and `concentrationHref` pass `scope=favorites` through as they pass
`held`: the Stocks link of a chain in the Favorites scope opens `/stocks` with `favorite=yes`.

### T-005 — Design test cases — favorite stocks

```yaml
- title: Design test cases — favorite stocks
- description: >
  Using the software-tester-design skill, produce structured TC-xxx test cases covering
  all test levels: unit boundaries, API (happy path + error paths + auth), frontend
  component, and E2E flows. Run Steps 0–4 (SUT definition → business flow → field specs
  → scenarios → test data). Output must be in TC-xxx format for software-tester-automation.
  Inputs: requirements.md, design.md, ux-design.md of this slice. Ids in the 1700 range
  (TC-A-17xx API, TC-C-17xx component, TC-E-17xx E2E), after the TC-U ids used above. Must
  cover every FR and NFR; the toggle by state transition (off, pending on, on, pending off,
  failed); idempotence and concurrency (two tabs, double press, press during a filter
  change: the F-6/HF-8 cancel hazard must not show a stale star); the backup version and
  CSV column; import ignoring the column; two-user isolation and the Data API refusal;
  log privacy; the scope and filter interplay (favorites x held x lists x search);
  sidebar active state; focus after a row leaves the view; the 360 px, keyboard-only and
  Thai paths; and contrast of both star states over a plain and a hovered row in four
  variants. Save as docs/features/favorite-stocks/v1.0/test-cases.md.
- agent: software-tester-design
- depends_on: []
- status: backlog
- size: S
```

#### Acceptance criteria

- [ ] SUT definition documented
- [ ] TC-xxx cases cover happy path, boundaries, error paths, and business rules
- [ ] Each TC includes Level, Input, Expected Output, Preconditions, and Mock needed
- [ ] A traceability table maps every FR-001 to FR-016 and NFR-001 to NFR-006 to at least one TC

**Notes** — Runs in parallel with engineering tasks; depends only on requirements/design, not on code.

### T-006 — Automate tests — favorite stocks

```yaml
- title: Automate tests — favorite stocks
- description: >
  Using the software-tester-automation skill, convert the TC-xxx cases from T-005 into
  runnable scripts at the appropriate levels (Unit, API, Frontend Component, E2E).
  Run the full suite against the implementation.
  - API: modules/stocks/stocks.favorite.{routes,privacy,supabase}.test.ts and the timing
    file from T-002.
  - Data API refusal: scripts/favorites-integration.test.ts (runs under pnpm test:supabase).
  - Web: features/favorites/favorites-cases-*.test.tsx.
  - E2E: e2e/fs-{star,filter,scope,files,privacy,a11y,responsive,keyboard}.spec.ts with
    e2e/lib/fs.ts (seedFsA dataset, star locators; apiAs gains setFavorite and the
    favorite field), and FS_STATES in four variants (light, dark, Thai light, Thai dark);
    fresh: true for states that write.
  - Housekeeping:
    - an e2e/quick-map.json entry for apps/web/src/features/favorites/;
    - pnpm test:report:fs (scripts/favorite-stocks-report.mjs);
    - docs/features/favorite-stocks/v1.0/test-report.md;
    - update CLAUDE.md (column, route, web folder, filter count, sidebar, backup version,
      commands) and docs/todo.md.
- agent: software-tester-automation
- depends_on: [T-001, T-002, T-003, T-004, T-005]
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] All TC-* from T-005 automated and passing (findings pinned with `test.fail` and a finding id only with the owner's agreement)
- [ ] Coverage at or above 95 % lines for `packages/domain`, 85 % for `apps/api/src/modules/{stocks,exports}` and 70 % for `apps/web/src/features`
- [ ] A test report is produced with pass/fail per TC id
- [ ] The full Investhesis gate is green on HEAD

**Notes** — Report "T-006 done" with the full test report when all TCs pass. Any contrast or focus
failure found here goes back to the web task that owns it as a fix.

## Status Legend

| Status | Changed By | Meaning |
|--------|-----------|---------|
| `backlog` | Orchestrator | Ready, waiting to be picked up |
| `doing` | Orchestrator / Agent | Agent actively working |
| `blocked` | Agent | Stuck, needs human intervention |
| `test` | Agent | Dev done, needs testing |
| `review` | Agent / Tester | Human must review before advancing |
| `done` | Human | Approved and complete |
