---
version: 1.2
status: active
date: 2026-12-10
requires: requirements.md, design.md, ux-design.md
---

# Test Cases: Portfolio Weights Ring and Trade List

Designed for T-007 and automated in T-008. The `TC-U-2200..2253` cases are the TDD contracts inside
[dev-plan.md](dev-plan.md) (T-001..T-006) and are already automated; they are not repeated here, only
mapped in the traceability table. This file adds the `TC-A-` (API), `TC-C-` (web component, static and
build) and `TC-E-` (end-to-end) cases of the 2200 range. Every test title starts with its id. Ids with
the same number but a different letter are different cases. Series used here: `TC-A-2200..2203`,
`TC-C-2200..2209`, `TC-E-2200..2213`.

Findings of the TDD tasks that shaped these cases:

- The plan's `TC-U-2230` lists AMD before AAPL although AAPL has the larger weight; the rule (exact value
  descending) gives NVDA, AAPL, AMD, MSFT and the test asserts that order.
- Recharts' `Pie` has its own `rootTabIndex` (default 0); the ring sets `-1`, and the `PieChart` has no such
  prop. `TC-E-2208` (axe) is the case that catches a regression.
- Found by `TC-E-2204` in a real browser (fixed in T-008): the stock page's `#transactions` landing ran once
  against the skeleton heading and was lost when the streamed log remounted the section; it now waits for the
  loaded state (`TC-U-2214`, `transactions-landing-streamed.test.tsx`; jsdom cannot tell the two apart, only the
  browser spec can).
- Found by `TC-E-2203`: a write made within milliseconds of a sort click can start from the address the router has
  already changed but React has not rendered (the known no-queue behaviour of `setSearchParams`, see
  `use-filter-state.ts`). A person cannot type that fast; the spec waits for the rendered `aria-sort`.
- The portfolio route uses `revalidateUnlessQueryOnly`, because `revalidateOnSubmitOrPathChange` also
  blocks a Retry button's `revalidate()` (`TC-U-2241`, `TC-E-2206`).

## Change 2026-12-10: the Trades card was removed

The owner removed the Trades card from `/portfolios/:id`. These cases are **retired** with it (their automation was deleted):
`TC-U-2210..2213` (the stock column's sort), `TC-U-2240..2248` (the card, its streaming, its failure and timing),
`TC-C-2205`, `TC-C-2206`, `TC-E-2203`, `TC-E-2204` and `TC-E-2212`. The page now shows the Weights card alone: a portfolio with
nothing held (sold out or empty) shows only the empty card (`TC-U-2252`, `TC-C-1906`, `TC-E-2205` follow that). The API endpoint
`GET /portfolios/{id}/transactions` and its cases (`TC-A-2200..2203`) stay; `TC-E-2213` also asserts the page no longer reads it.
Everything above that mentions the Trades card is the history of this slice.

## Step 0: System under test

| Part | What it is | Boundary |
|---|---|---|
| Domain | `Transaction`, `parseDecimal`, `formatDecimal`, `percentOneDecimal` (unchanged) | no new code |
| API | `GET /portfolios/{id}/transactions` (`transactions.routes.ts` -> `listForPortfolio` -> `listEntriesForPortfolio`), reading `app.share_transactions` joined to `app.stocks` | Fastify `app.inject` on the real local database; supabase-mode token checks; `/openapi.json` |
| Web model | `ringSlices` (`portfolio-ring-model.ts`), `sortTransactions` / `readTxView` / `txPairs` with `PORTFOLIO_TX_COLUMNS` | pure functions (cases `TC-U-2210..2233`) |
| Web UI | `PortfolioPanel`, `PortfolioRingCard`, the lazy `ring/portfolio-ring.tsx` (Recharts), `PortfolioTradesCard` on the data table, the stock page's `#transactions` landing, chart tokens in `index.css` | Vitest + Testing Library with `StubApi`; Recharts mocked only where a case says so |
| Build | `vite build`: the ring chunk, the entry chunk, the `portfolio-detail` route chunk | spawned build into a temp folder |
| E2E | the same through a real browser, API and database | Playwright, Chromium, supabase-mode pair, `apiAs` and SQL to seed and read back |

Out of the SUT: Recharts internals (we test what we pass to it and what it draws), Supabase Auth itself,
the weights arithmetic (`holdingRows`, Portfolios v1.0 `TC-A-1902..1908`, kept green), the position and
negative-position rules, and everything under Out of Scope in `requirements.md`.

## Step 1: Business flow

1. The investor opens a portfolio. The header and the Weights card appear first; the trades load after
   them (skeleton), then the Trades card shows the count and the first page.
2. The investor reads the ring: the centre is the converted total and the number of stocks; the legend
   lists the eight largest and Other; a USD stock with no rate is named in the note.
3. The investor focuses a legend entry (or points at a slice): the slice is raised, the centre shows
   ticker, weight and THB cost, the live region speaks once.
4. The investor searches or filters the holdings: the table narrows; the ring and the trades do not
   change and no request is sent.
5. The investor sorts the trades (Stock, Value, ...) and pages: the address carries `tsort`, `tdir` and
   `tpage` next to the holdings parameters; Back and Forward step through them.
6. The investor follows a trade's stock link: the stock page opens on the Transactions card, its heading
   focused and the portfolio picked.
7. Failure paths: the ring chunk fails (Try again); the trades read fails (card alert, Retry); no rate;
   everything sold; nothing at all.

## Step 2: Decision table — what the ring shows

Rate is the saved USD/THB rate. "Held" means shares are still held; "sold out" has trades only.

| # | Rate | Held stocks | Result | Cases |
|---|---|---|---|---|
| D1 | set | THB only | all slices, no note | `TC-C-2203`, `TC-E-2200` |
| D2 | set | THB + USD | all slices (USD converted), no note | `TC-C-2203`, `TC-E-2200` |
| D3 | null | THB + USD | THB slices; the USD stocks in the left-out note | `TC-U-2233`, `TC-C-2203`, `TC-E-2205` |
| D4 | null | USD only | no ring, no legend; the no-weights note names every ticker | `TC-U-2234`, `TC-C-2203`, `TC-E-2205` |
| D5 | any | none, trades > 0 | "Nothing held in this portfolio"; the trades card is listed | `TC-U-2235`, `TC-U-2252`, `TC-E-2205` |
| D6 | any | none, trades = 0 | no panel; the old empty card | `TC-U-2253`, `TC-E-2205` |

## Step 3: Boundary analysis

Weighted stocks in the ring (`RING_STOCKS = 8`), with equal weights unless a case says otherwise:

| Weighted stocks | Slices | Other | Case |
|---|---|---|---|
| 0 | 0 | none | `TC-C-2201` |
| 1 | 1 (100.0) | none | `TC-C-2201` |
| 8 | 8 | none | `TC-C-2201` |
| 9 | 9 | Other (1 stock) with the exact remainder | `TC-C-2201` |
| 50 | 9 | Other (42 stocks) | `TC-C-2201` |

Legend sum (one-decimal weights from `holdingRows`):

| Case | Weights shown | Sum | Rule |
|---|---|---|---|
| no Other, rounds down | 33.3 + 33.3 + 33.3 | 99.9 | shown as they are (FR-003) |
| no Other, exact | 50.0 + 50.0 | 100.0 | as they are |
| no Other, rounds up | 66.7 + 33.4 ... as `holdingRows` gives | 100.1 | as they are |
| with Other | eight shown + Other | exactly 100.0 | Other = 1000 tenths - shown tenths (`TC-C-2202`) |

Trades page size: the default is 50 rows per page, so 53 trades make two pages (`TC-E-2203`); `tpage` 0, 1, 2, 9, `x`,
two values (`TC-U-2246`, `TC-C-2205`).

## Step 4: Field specification (what is on the screen)

| Element | Source | Format | Rule |
|---|---|---|---|
| Legend weight | `HoldingRow.weight` | `41.2 %` | never recomputed |
| Other weight | `1000n - sum(tenths of the eight)` | one decimal | clamped at 0 |
| Centre total | sum of known `value` | `฿421,600.00`, scale 14 | `formatMoney`, BigInt |
| Active centre | ticker / weight / THB cost | three lines | cost = slice `value` |
| Slice angle | `Number(value)` | number | the only float (geometry only) |
| Trade date | `formatDay` (+ time) | `1 Dec 2026 10:30` | no `Date` zone shift |
| Trade value | shares x price | trade's currency, 2 places | exact |
| Trade fee | `fee` | currency or `—` | |

## Step 5: Test data

| Id | Data set | Used by |
|---|---|---|
| PW-A | portfolio "Dime" (USD): 11 held stocks (4 USD; 7 THB bought in a THB portfolio and moved in), three of them in Other, a sold-out stock, 53 trades (some with time, fee or note, one note a log sentinel); a sold-out portfolio "Sold"; a USD-only portfolio "Greenbacks"; an empty "Empty"; rate 35. At cost: total 4,940.50 THB, NVDA 28.3 %, Other (3 stocks) 3.8 % | `TC-E-2200..2213` |
| PW-B | PW-A seeded with `rate: false` (no USD/THB rate) | `TC-E-2205`, state `ring-no-weights` |
| PW-C | one portfolio, 1,000 trades over 100 stocks through the API | `TC-E-2212` |
| UI-1 | stubbed stocks: 0, 1, 8, 9 and 50 THB holdings of equal cost | `TC-C-2201` |
| UI-2 | stubbed stocks with costs that give weights summing to 99.9, 100.0 and 100.1 | `TC-C-2202` |
| UI-3 | one holding of `9007199254740993.0000` x `1.0000` (above 2^53) | `TC-C-2204` |

## Test cases

### API

```yaml
- id: TC-A-2200
  level: API
  title: 401 without a valid bearer token, in supabase mode
  preconditions: app built with a Supabase-mode identity resolver and local keys
  input: GET /portfolios/{id}/transactions with no header, a malformed token, an expired token, a token signed by another key, a token with the wrong audience
  expected: 401 unauthenticated with WWW-Authenticate Bearer and a requestId; no trade or stock text in the body
  mock: signed test tokens (test/auth.ts)
  covers: FR-009, NFR-006
- id: TC-A-2201
  level: API
  title: 503 db_unavailable when the app has no database handle
  preconditions: buildApp without a db
  input: GET /portfolios/{uuid}/transactions with a valid mock identity
  expected: 503 db_unavailable problem body with requestId
  mock: none
  covers: FR-009
- id: TC-A-2202
  level: API
  title: another portfolio of the same user is not mixed in
  preconditions: user has portfolios A and B, each with trades in two shared stocks
  input: GET for A, then for B
  expected: each list holds only its own trades; the counts add up to the total; no trade of B in A
  mock: none
  covers: FR-009
- id: TC-A-2203
  level: API
  title: 5,000 trades over 100 stocks answer under 300 ms p95
  preconditions: local database; the quiet timing pass
  input: 20 reads after a warm-up
  expected: p95 < 300 ms (already measured by the timing file under TC-U-2200; this id records the limit)
  mock: none
  covers: NFR-003
```

### Web component, static and build

```yaml
- id: TC-C-2200
  level: component
  title: the panel in Thai has no English text
  preconditions: Thai language; PW-style stub with 11 holdings and 3 trades
  input: render /portfolios/:id; open the Other row; open the Columns menu
  expected: englishLeaks() finds nothing outside the names of stocks and portfolios; tone marks not clipped is E2E
  mock: StubApi
  covers: FR-014
- id: TC-C-2201
  level: component
  title: ring size by number of weighted stocks (0, 1, 8, 9, 50)
  preconditions: data UI-1
  input: render the ring card for each size
  expected: figure/legend rows 0 (no ring), 1, 8, 8 + Other(1), 8 + Other(42); Other absent for 0, 1 and 8
  mock: load-ring resolved
  covers: FR-002, FR-003
- id: TC-C-2202
  level: component
  title: legend weights sum to 100.0 with Other, and are shown as they are without it
  preconditions: data UI-2
  input: render with weights 33.3x3 (99.9), 50.0x2 (100.0), and nine stocks (Other)
  expected: legend tenths sum 999, 1000; with Other the sum is exactly 1000
  mock: none
  covers: FR-003, FR-004, NFR-001
- id: TC-C-2203
  level: component
  title: decision table D1..D6
  preconditions: the six rows of Step 2
  input: render the page per row
  expected: the result column of Step 2
  mock: StubApi
  covers: FR-007, FR-008
- id: TC-C-2204
  level: component
  title: figures beyond 2^53 stay exact
  preconditions: data UI-3
  input: render the ring card and focus the entry
  expected: centre total and active cost show the exact digits; no "e+" and no rounding
  mock: none
  covers: NFR-001
- id: TC-C-2205
  level: component
  title: trades sort and page in the address, written with replace, no request
  preconditions: 60 trades, /portfolios/P?sort=weight&q=nv
  input: sort by Stock, then Next page
  expected: the address follows (`tsort`, `tpage` merged with the holdings parameters) with `replace` (the history does not grow); rows follow; the stub saw no request after the first load (TC-U-2241 covers Retry)
  mock: StubApi call log
  covers: FR-011, FR-012, FR-013
- id: TC-C-2206
  level: component
  title: a trade's stock link opens the stock page on Transactions with the portfolio picked
  preconditions: stock spans 2 portfolios; trades of the stock in both
  input: click the ticker in the trades table
  expected: stock page; picker shows the portfolio; Transactions heading focused; only that portfolio's trades
  mock: StubApi
  covers: FR-010, OQ-3
- id: TC-C-2207
  level: static
  title: no float formatting of displayed figures in the ring and the trades files
  preconditions: sources under features/portfolios
  input: scan portfolio-ring*, portfolio-trades*, trade-* for toFixed, toLocaleString, Intl.NumberFormat, parseFloat and Number(
  expected: the only Number( is the slice angle in portfolio-ring-card.tsx
  mock: none
  covers: NFR-001
- id: TC-C-2208
  level: static
  title: all new text comes from the catalogue
  preconditions: the literal scan
  input: run the literal scan over features/portfolios
  expected: no JSX text or text attribute outside t(); en and th have the same ring.* and trades.* keys
  mock: none
  covers: FR-014
- id: TC-C-2209
  level: build
  title: the portfolio-detail route chunk grows by at most 5 KB gzip
  preconditions: baseline of the parent commit of T-001
  input: vite build; gzip the portfolio-detail chunk
  expected: <= baseline + 5120 B; the entry grew by at most 2048 B (TC-U-2223)
  mock: none
  covers: NFR-002
```

### End to end

```yaml
- id: TC-E-2200
  level: E2E
  title: the ring and legend show the exact figures of PW-A
  preconditions: PW-A signed in
  input: open /portfolios/{Dime}
  expected: centre total and "11 stocks"; legend = eight stocks + "Other (3 stocks)"; weights as the holdings table; Other opens its members; Left-out note names the USD stocks only when there is no rate
  mock: none
  covers: FR-002..FR-005, FR-007
- id: TC-E-2201
  level: E2E
  title: legend focus and hover drive the active slice and the centre
  preconditions: PW-A
  input: Tab to the first legend entry, then the next, then away; hover an entry
  expected: centre shows ticker, weight, cost, then the total again; the live region has the sentence; the SVG has no tab stop
  mock: none
  covers: FR-006, NFR-004
- id: TC-E-2202
  level: E2E
  title: search and filters leave the ring and the trades alone
  preconditions: PW-A
  input: type a ticker in the search; apply a Filters option; sort holdings
  expected: the holdings table narrows; legend and trade rows unchanged; no /api request after the typing
  mock: request log
  covers: FR-013
- id: TC-E-2203
  level: E2E
  title: trades order, sort and pages in a real browser
  preconditions: PW-A (53 trades), default page size
  input: read the default order; sort by Stock twice (ascending is the default direction and is not written); Next page; sort by Value (goes back to page 1); search; hide Note and Fee; a bad `tsort` address
  expected: default newest first, exactly as the API serves it; address `tsort`, `tdir`, `tpage` next to `q=`; hidden columns saved under portfolioTrades; Date and Stock cannot be hidden; a bad value is ignored with a note and the address is not rewritten
  mock: none
  covers: FR-010..FR-012
- id: TC-E-2204
  level: E2E
  title: the stock link lands on Transactions with the portfolio picked
  preconditions: a stock traded in two portfolios
  input: click its ticker in a trade row
  expected: /stocks/:id#transactions; Transactions heading focused once; picker shows the portfolio
  mock: none
  covers: FR-010, OQ-3
- id: TC-E-2205
  level: E2E
  title: no rate, sold-out and empty portfolios
  preconditions: PW-B, "Sold", "Greenbacks", an empty portfolio
  input: open each
  expected: Step 2 rows D3 to D6 on screen; the empty portfolio has no Weights or Trades heading
  mock: none
  covers: FR-007, FR-008, FR-001
- id: TC-E-2206
  level: E2E
  title: ring chunk failure and Try again; trades failure and Retry
  preconditions: PW-A
  input: abort the ring chunk request, open the page; press Try again after unrouting; separately fail GET /portfolios/{id}/transactions once, press Retry
  expected: the legend stays and an alert with Try again shows; after it the ring draws; a trades failure shows the card's alert (not the route error page) and Retry shows the rows
  mock: page.route
  covers: NFR-002
- id: TC-E-2207
  level: E2E
  title: slice colours reach 3:1 against the card in both schemes
  preconditions: PW-A with all eight colours and Other
  input: measure each legend swatch against the card background, light and dark
  expected: every ratio >= 3.0
  mock: none
  covers: NFR-004
- id: TC-E-2208
  level: E2E
  title: no axe violation on the panel states (4 variants)
  preconditions: PW_STATES: default, active slice, Other open, no-rate, sold-out, chunk failed, trades loading skeleton, trades failed, columns menu open, hidden columns
  input: axe wcag2a, wcag2aa, wcag21a, wcag21aa on each state in light, dark, Thai light, Thai dark
  expected: no serious or critical violation (color-contrast is left out as in the other walkers, owner decision 2026-12-07)
  mock: page.route for the failed states
  covers: NFR-004
- id: TC-E-2209
  level: E2E
  title: layouts at 360, 768 and 1280 px
  preconditions: PW-A
  input: open the page at each width
  expected: 360: stacked, ring >= 200 px, no page-level sideways scroll, the trades table scrolls in its own box; 768: stacked, legend beside the ring; 1280: two columns, ring about two fifths
  mock: none
  covers: FR-001, NFR-005
- id: TC-E-2210
  level: E2E
  title: keyboard only
  preconditions: PW-A, no pointer
  input: Tab through the panel: legend links, Other (Enter), Columns, sort buttons, stock links, pagination
  expected: a visible focus at every stop, no stop on the chart, Other toggles with Enter/Space, a page change moves focus to the table box
  mock: none
  covers: FR-006, NFR-004
- id: TC-E-2211
  level: E2E
  title: Thai path
  preconditions: PW-A in Thai
  input: open the page; read the figure's name and description; sort; open Other
  expected: texts in Thai; numbers keep Arabic digits; dates use Thai month names with CE years; no clipped tone marks
  mock: none
  covers: FR-014
- id: TC-E-2212
  level: E2E
  title: the panel stays quick with 1,000 trades
  preconditions: PW-C (final project, one worker)
  input: open the page; press a sort and a page button 5 times
  expected: median sort/page under 200 ms; the page interactive within the existing budget plus 150 ms
  mock: none
  covers: NFR-003
- id: TC-E-2213
  level: E2E
  title: the new endpoint logs no trade text
  preconditions: PW-A with sentinel text in a note and in a stock name
  input: open the page; read the API log
  expected: no sentinel, ticker of the sentinel stock, price or share text in any log line of that request
  mock: none
  covers: NFR-006
```

## Traceability

| Requirement | Cases |
|---|---|
| FR-001 | `TC-U-2250`, `TC-U-2252`, `TC-U-2253`, `TC-E-2205`, `TC-E-2209` |
| FR-002 | `TC-U-2230..2233`, `TC-C-2201`, `TC-E-2200` |
| FR-003 | `TC-U-2231`, `TC-C-2201`, `TC-C-2202`, `TC-E-2200` |
| FR-004 | `TC-U-2236`, `TC-U-2237`, `TC-C-2202`, `TC-E-2200` |
| FR-005 | `TC-U-2236`, `TC-E-2200` |
| FR-006 | `TC-U-2236`, `TC-U-2237`, `TC-E-2201`, `TC-E-2210` |
| FR-007 | `TC-U-2233`, `TC-U-2234`, `TC-C-2203`, `TC-E-2205` |
| FR-008 | `TC-U-2235`, `TC-U-2252`, `TC-C-2203`, `TC-E-2205` |
| FR-009 | `TC-U-2200..2205`, `TC-A-2200..2202`, `TC-U-2240` |
| FR-010 | `TC-U-2244`, `TC-U-2245`, `TC-U-2247`, `TC-C-2206`, `TC-E-2203`, `TC-E-2204` |
| FR-011 | `TC-U-2210..2213`, `TC-U-2242`, `TC-U-2243`, `TC-U-2246`, `TC-C-2205`, `TC-E-2203` |
| FR-012 | `TC-U-2245`, `TC-U-2246`, `TC-C-2205`, `TC-E-2203` |
| FR-013 | `TC-U-2251`, `TC-C-2205`, `TC-E-2202` |
| FR-014 | `TC-C-2200`, `TC-C-2208`, `TC-E-2211` |
| NFR-001 | `TC-U-2230..2233`, `TC-U-2247`, `TC-C-2202`, `TC-C-2204`, `TC-C-2207` |
| NFR-002 | `TC-U-2222`, `TC-U-2223`, `TC-U-2238`, `TC-U-2241`, `TC-C-2209`, `TC-E-2206` |
| NFR-003 | `TC-A-2203`, `TC-U-2200` (timing), `TC-U-2248`, `TC-E-2212` |
| NFR-004 | `TC-U-2220`, `TC-U-2221`, `TC-U-2236`, `TC-U-2239`, `TC-E-2201`, `TC-E-2207`, `TC-E-2208`, `TC-E-2210` |
| NFR-005 | `TC-E-2209` |
| NFR-006 | `TC-U-2206`, `TC-A-2200`, `TC-E-2213` |
