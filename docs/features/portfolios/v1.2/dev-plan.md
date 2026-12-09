---
version: 1.2
status: active
date: 2026-12-09
requires: design.md
ux-design: ux-design.md
---

# Development Plan: Portfolio Weights Ring and Trade List

This plan builds [requirements.md](requirements.md) to the specs in [design.md](design.md) and
[ux-design.md](ux-design.md). Every engineering task follows `.claude/rules/test-gate.md`:

1. Develop the task, using `pnpm test:quick` along the way.
2. Run the full **Investhesis gate** from `CLAUDE.md`: `pnpm db:start && pnpm db:reset`,
   `pnpm test:supabase`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` and
   `pnpm test:e2e`.
3. Commit, and move the task to `review`.

**Test ids.** This slice uses the 2200 range:

- `TC-U-22xx` for the task contracts below;
- `TC-A-22xx`, `TC-C-22xx` and `TC-E-22xx` from
  [T-007](#t-007--design-test-cases--portfolio-weights-ring-and-trade-list).

Every test title starts with its id. E2E specs are named `pw-*` and the report command is
`pnpm test:report:pw`.

**Changed behaviour.** Nothing that existing tests assert changes:

- `readTxView` gains a column-list argument, and the stock page passes the old list, so
  `tsort=stock` stays a bad value there.
- `TransactionsSection` gains an anchor and an initial pick from router state. With no state it
  behaves as today.
- `TABLE_IDS` gains `portfolioTrades`.
- The light chart tokens are retuned; nothing renders them today.
- `TC-C-1983` (portfolio-detail timing) now also renders the panel. Its budget grows by the
  150 ms of [NFR-003](requirements.md#nfr-003), and the task that adds the panel updates it.

## Summary

- **Total tasks**: 8
- **Estimated effort**: 4.5 days
- **Critical path**: [T-003](#t-003--web-chart-foundation-recharts-shadcn-chart-tokens-and-the-import-fence) → [T-004](#t-004--web-ring-card-model-legend-centre-and-the-lazy-ring) → [T-006](#t-006--web-the-panel-on-the-portfolio-page) → [T-008](#t-008--automate-tests--portfolio-weights-ring-and-trade-list)

## Tasks

### T-001 — API: list a portfolio's trades

```yaml
- title: API GET /portfolios/{id}/transactions
- description: >
  In apps/api/src/modules/transactions per design.md §API Contracts:
  - transactions.repository.ts: add listEntriesForPortfolio(db, userId, portfolioId). It is one
    select of share_transactions joined to stocks on (stock_id, user_id), where user_id and
    portfolio_id match, ordered trade_date desc, trade_time desc nulls last, seq desc. It
    returns the row plus the stock's id, ticker, name and market. Add it to transactionsRepo so
    the AppDeps seam can fault it.
  - transactions.service.ts: add listForPortfolio. It answers 404 not_found unless the portfolio
    is the caller's (reuse the portfolios repository's owned-portfolio lookup), then maps the
    rows with the same mapper as the stock list, adding `stock`.
  - transactions.routes.ts: register GET /portfolios/:id/transactions with params
    { id: uuid }, response 200 { transactions: TransactionOut & { stock } }, errors as the
    other routes, tag transactions and bearerAuth in OpenAPI. Log no body.
  Add apps/api/test helpers if needed (seed a portfolio with trades over several stocks).
  Covers FR-009, NFR-003 (API part) and NFR-006.
- agent: software-engineer-backend
- depends_on: []
- status: backlog
- size: S
```

#### Acceptance criteria

- [ ] `GET /portfolios/{id}/transactions` answers the documented shape and order, and appears in `/openapi.json`
- [ ] Another user's portfolio and an unknown id answer `404 not_found`; a bad id answers 400; no token answers 401
- [ ] A portfolio with no trades answers `{ "transactions": [] }`
- [ ] No ticker, name, note, share count, price or fee reaches a log line
- [ ] A timing test in the quiet pass (`*.timing.test.ts`) logs p95 under 300 ms for 5,000 trades over 100 stocks
- [ ] Coverage of `src/modules/transactions/` stays at or above 85 %
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2200
    scenario: every trade of the portfolio, across stocks, newest first
    given: portfolio P with NVDA buy 2026-11-01 (no time), AAPL buy 2026-11-01 10:30, NVDA sell 2026-11-20; portfolio Q with MSFT buy 2026-11-25
    when: GET /portfolios/P/transactions
    then: 200 with three trades in the order NVDA sell 11-20, AAPL 11-01 10:30, NVDA 11-01; MSFT is absent; each carries stock { id, ticker, name, market }
    test_data:
      input: "GET /portfolios/{P}/transactions"
      expected: ["NVDA sell 2026-11-20", "AAPL buy 2026-11-01 10:30", "NVDA buy 2026-11-01"]
  - id: TC-U-2201
    scenario: same date and time are ordered by seq, newest first, across stocks
    given: two trades on 2026-11-01 with no time, AAPL entered after NVDA
    when: GET the list
    then: AAPL comes before NVDA
    test_data:
      input: "NVDA seq 10, AAPL seq 11, both 2026-11-01, time null"
      expected: ["AAPL", "NVDA"]
  - id: TC-U-2202
    scenario: an empty portfolio
    given: portfolio E with no trades
    when: GET /portfolios/E/transactions
    then: 200 { transactions: [] }
    test_data:
      input: "GET /portfolios/{E}/transactions"
      expected: { "transactions": [] }
  - id: TC-U-2203
    scenario: another user's portfolio is not found
    given: user B owns portfolio PB with trades
    when: user A GETs /portfolios/PB/transactions
    then: 404 not_found with requestId; no trade of B in the body
    test_data:
      input: "as A: GET /portfolios/{PB}/transactions"
      expected: { "status": 404, "code": "not_found" }
  - id: TC-U-2204
    scenario: bad id and unknown id
    given: no portfolio with a random uuid
    when: GET /portfolios/not-a-uuid/transactions and GET /portfolios/<random uuid>/transactions
    then: 400 validation_failed and 404 not_found
    test_data:
      input: ["not-a-uuid", "random uuid v4"]
      expected: [400, 404]
  - id: TC-U-2205
    scenario: the shape keeps the decimals as strings
    given: a buy of 10.5 shares at 180.25 with fee 1.5 in USD and a note
    when: GET the list
    then: shares "10.5000", price "180.2500", fee "1.5000", currency "USD", note kept, openingBalance false
    test_data:
      input: { shares: "10.5", price: "180.25", fee: "1.5", note: "add on dip" }
      expected: { shares: "10.5000", price: "180.2500", fee: "1.5000" }
  - id: TC-U-2206
    scenario: no secret in the log
    given: a trade with note "SENTINEL-NOTE" and stock name "SENTINEL-NAME"
    when: GET the list with the log captured
    then: no log line contains either sentinel, 10.5000 or 180.2500
    test_data:
      input: "logStream capture"
      expected: "no sentinel in any line"
```

**Notes**: no lock is needed (read only). A portfolio deleted between the existence check and the
list is impossible with trades in it (delete requires empty), so the two reads need no
transaction.

### T-002 — Web: shared trade sort and the stock page landing

```yaml
- title: Web generalised trade sort and the #transactions landing
- description: >
  - features/transactions/transactions-sort.ts (design ADR-006):
    - sortTransactions becomes generic over T extends Transaction and accepts a 'stock' column
      that reads T['stock'].ticker (code-unit compare, ascending by default).
    - readTxView takes the allowed columns (default TX_SORT_COLUMNS, so the stock page is
      unchanged).
    - Export PORTFOLIO_TX_COLUMNS = ['date', 'stock', 'type', 'shares', 'price', 'value'].
    - defaultTxDirection gives 'stock' ascending.
  - features/transactions/components/transactions-section.tsx (OQ-3, design §Stock page
    landing):
    - The Card gets id="transactions".
    - On hash #transactions its heading is focused once and scrolled into view.
    - The initial pick reads location.state?.portfolioId when the stock spans 2+ portfolios and
      has a trade there.
  - components/data-table/data-table-store.ts: add 'portfolioTrades' to TABLE_IDS.
  Covers FR-011 (sort rules), OQ-3.
- agent: react-vite-developer
- depends_on: []
- status: backlog
- size: S
```

#### Acceptance criteria

- [ ] The stock page's existing transactions tests pass unchanged
- [ ] `sortTransactions` sorts by stock ticker, with ties newest first in both directions
- [ ] `readTxView(params, TX_SORT_COLUMNS)` treats `tsort=stock` as a bad value with one note; `readTxView(params, PORTFOLIO_TX_COLUMNS)` accepts it
- [ ] `/stocks/:id#transactions` focuses the Transactions heading once; router state `{ portfolioId }` picks that portfolio when it applies and is ignored otherwise
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2210
    scenario: sort by stock, ascending, ties newest first
    given: trades MSFT 11-02, AAPL 11-01, AAPL 11-05 (each with a stock)
    when: sortTransactions(entries, { column: 'stock', direction: 'asc' })
    then: AAPL 11-05, AAPL 11-01, MSFT 11-02
    test_data:
      input: [{ t: MSFT, d: 2026-11-02 }, { t: AAPL, d: 2026-11-01 }, { t: AAPL, d: 2026-11-05 }]
      expected: ["AAPL 11-05", "AAPL 11-01", "MSFT 11-02"]
  - id: TC-U-2211
    scenario: stock descending keeps ties newest first
    given: the same three trades
    when: direction 'desc'
    then: MSFT 11-02, AAPL 11-05, AAPL 11-01
    test_data:
      input: "same as TC-U-2210"
      expected: ["MSFT 11-02", "AAPL 11-05", "AAPL 11-01"]
  - id: TC-U-2212
    scenario: tsort=stock is accepted only where allowed
    given: params "tsort=stock"
    when: readTxView(params) and readTxView(params, PORTFOLIO_TX_COLUMNS)
    then: the first gives date desc plus one badSort note; the second gives stock asc and no note
    test_data:
      input: "?tsort=stock"
      expected: [{ column: date, direction: desc, notes: 1 }, { column: stock, direction: asc, notes: 0 }]
  - id: TC-U-2213
    scenario: txPairs writes the stock sort compactly
    given: sort { stock, asc } page 1, and { stock, desc } page 3
    when: txPairs
    then: [['tsort','stock']] and [['tsort','stock'],['tdir','desc'],['tpage','3']]
    test_data:
      input: [{ stock, asc, 1 }, { stock, desc, 3 }]
      expected: [[["tsort","stock"]], [["tsort","stock"],["tdir","desc"],["tpage","3"]]]
  - id: TC-U-2214
    scenario: landing on #transactions with a portfolio
    given: stock NVDA with trades in Main and Dime, opened at /stocks/NVDA#transactions with state { portfolioId: Dime }
    when: the log loads
    then: the Transactions heading has focus and the picker shows Dime with only Dime's trades
    test_data:
      input: "navigate('/stocks/nvda#transactions', { state: { portfolioId: dime } })"
      expected: "focus on Transactions h2; picker value Dime"
  - id: TC-U-2215
    scenario: the state is ignored when it does not apply
    given: a stock traded only in Main, opened with state { portfolioId: Main }; and a stock in Main and Dime opened with state { portfolioId: <unknown id> }
    when: the log loads
    then: no picker for the first; All portfolios for the second
    test_data:
      input: ["one portfolio", "unknown id"]
      expected: ["no picker", "All portfolios"]
```

### T-003 — Web: chart foundation (Recharts, shadcn chart, tokens and the import fence)

```yaml
- title: Web chart foundation and the Recharts import fence
- description: >
  In apps/web per design.md ADR-004 and ADR-008 and ux-design.md §Accessibility Audit:
  - Run `pnpm dlx shadcn@latest add chart` (re-run with --overwrite if it quits; re-apply the
    `cn` import fix).
  - Pin recharts to the exact version installed (no caret). Translate or drop any English
    sr-only text the component adds.
  - src/index.css: retune light --chart-1, --chart-4 and --chart-5, and add --chart-6..8 in
    light and dark (plus the @theme inline mappings). Every chart token must reach at least 3:1
    against --card in its scheme, with nine distinguishable hues.
  - Fence:
    - add oxlint no-restricted-imports for `recharts` and `@/components/ui/chart`, with an
      override that allows only features/portfolios/components/ring/portfolio-ring.tsx and
      components/ui/chart.tsx;
    - add features/portfolios/components/ring/load-ring.ts with the single dynamic import, and a
      placeholder portfolio-ring.tsx default export drawing a Pie from props, so the chunk
      exists for the static test.
  - Add a static test like TC-C-1142: a `vite build` into a temp folder, Recharts only in the
    ring chunk, the entry chunk not above the pre-slice size + 2 KB gzip.
  Covers NFR-002 and OQ-1.
- agent: react-vite-developer
- depends_on: []
- status: backlog
- size: S
```

#### Acceptance criteria

- [ ] `recharts` is pinned exactly; `components/ui/chart.tsx` exists with the `@/lib/utils` import
- [ ] `pnpm lint` fails on a value import of `recharts` or `@/components/ui/chart` from any other file (tested)
- [ ] The build puts Recharts only in the ring chunk; the entry chunk grows by at most 2 KB gzip (measured against `HEAD` before the task)
- [ ] All nine slice colours (`--chart-1..8`, `--muted-foreground`) measure at least 3:1 against `--card` in light and dark (computed in a unit test from the oklch values)
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2220
    scenario: chart tokens meet 3:1 on the card
    given: src/index.css parsed for :root and .dark
    when: each --chart-1..8 and --muted-foreground is converted from oklch and compared with --card
    then: every ratio >= 3.0 in both schemes
    test_data:
      input: "index.css"
      expected: "18 ratios >= 3.0"
  - id: TC-U-2221
    scenario: the chart hues are distinguishable
    given: --chart-1..8 in each scheme
    when: pairwise OKLab distance
    then: every pair is at least 0.08 apart
    test_data:
      input: "index.css"
      expected: "28 pairs per scheme >= 0.08"
  - id: TC-U-2222
    scenario: recharts is fenced
    given: the web sources
    when: scanned for value imports of 'recharts' and '@/components/ui/chart'
    then: only ring/portfolio-ring.tsx and components/ui/chart.tsx import them; load-ring.ts is the only dynamic import of portfolio-ring
    test_data:
      input: "src/**/*.ts(x)"
      expected: ["src/components/ui/chart.tsx", "src/features/portfolios/components/ring/portfolio-ring.tsx"]
  - id: TC-U-2223
    scenario: the build keeps Recharts in the lazy chunk
    given: vite build with NODE_ENV=production into a temp folder
    when: chunks are scanned for a Recharts marker
    then: only the portfolio-ring chunk contains it; the entry chunk is at most baseline + 2048 B gzip
    test_data:
      input: "vite build"
      expected: "one chunk with recharts; entry delta <= 2048 B gzip"
```

### T-004 — Web: ring card (model, legend, centre and the lazy ring)

```yaml
- title: Web ring card with legend, Other and the lazy Recharts ring
- description: >
  In features/portfolios per design.md §Ring and ux-design.md §Spec: Ring card:
  - portfolio-ring-model.ts: ringSlices(rows), pure.
    - Use the HoldingRow weights as they are.
    - Order by exact value desc, then ticker.
    - Top 8, then Other = 100.0 minus the sum of the eight shown tenths, with its members.
    - colorIndex 1..8 and 0 for Other.
    - leftOut (weight null), heldCount, total.
  - components/portfolio-ring-card.tsx:
    - the card, the sr-only summary, the legend `ol` (Links to /stocks/:id#position), the Other
      Collapsible, the left-out note, and the no-weights and nothing-held texts;
    - activeKey state set by focus, blur and the pointer on entries and slices;
    - the centre readout with an aria-live sibling;
    - Suspense with a round Skeleton, and an error boundary with Try again that swaps in a fresh
      lazy (like GraphBoundary).
  - components/ring/portfolio-ring.tsx (default export): ChartContainer + PieChart + Pie as
    specified:
    - innerRadius 62 %, startAngle 90 / endAngle -270, paddingAngle 1, stroke var(--card);
    - the active slice raised through `shape`;
    - a ChartTooltip with pre-formatted strings;
    - isAnimationActive false under prefers-reduced-motion;
    - aria-hidden SVG and rootTabIndex -1.
  - Add the ring.* keys to locales/en and locales/th portfolios.ts.
  Covers FR-002 to FR-008, FR-014 (ring texts), NFR-001, NFR-002 (error and skeleton) and
  NFR-004.
- agent: react-vite-developer
- depends_on: [T-003]
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] `ringSlices` behaves as the cases below; displayed figures never pass through a float (the only `Number(...)` is the slice angle)
- [ ] The legend, Other, notes and centre render per ux-design.md in English and Thai; the literal scan passes
- [ ] Focus on a legend entry raises its slice and updates the centre and the live region; blur restores the total
- [ ] A failing `loadRing` shows the alert with Try again while the legend stays; Try again imports again
- [ ] The SVG has no tab stop and is `aria-hidden`; the `figure` has a name and a description
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2230
    scenario: eight or fewer stocks are their own slices, largest first
    given: rows NVDA 41.2, AAPL 22.0, MSFT 18.3, AMD 18.5 (values matching)
    when: ringSlices(rows)
    then: slices NVDA, AMD, AAPL... ordered by value desc; no Other; colorIndex 1..4
    test_data:
      input: "4 rows"
      expected: ["NVDA", "AMD", "AAPL", "MSFT"]
  - id: TC-U-2231
    scenario: more than eight stocks fold the rest into Other with an exact remainder
    given: 11 rows whose first eight weights sum to 93.9
    when: ringSlices(rows)
    then: 9 slices; the last is Other with weight "6.1", 3 members, colorIndex 0; the legend weights sum to 100.0
    test_data:
      input: "11 rows, top eight sum 93.9"
      expected: { other: "6.1", members: 3, sum: "100.0" }
  - id: TC-U-2232
    scenario: equal values are ordered by ticker in code-unit order
    given: rows "abc" and "ABD" with the same value
    when: ringSlices
    then: "ABD" before "abc"
    test_data:
      input: ["abc", "ABD"]
      expected: ["ABD", "abc"]
  - id: TC-U-2233
    scenario: USD stocks without a rate are left out
    given: rate null; rows PTT (THB, weight 100.0) and AAPL (USD, weight null)
    when: ringSlices
    then: one slice PTT; leftOut [AAPL]; heldCount 2
    test_data:
      input: "rate null"
      expected: { slices: ["PTT"], leftOut: ["AAPL"], heldCount: 2 }
  - id: TC-U-2234
    scenario: no weights at all
    given: rate null; only USD rows
    when: the ring card renders
    then: no figure; the no-weights note names every ticker
    test_data:
      input: "AAPL, MSFT USD, rate null"
      expected: "No weights: these USD stocks need a USD/THB rate: AAPL, MSFT"
  - id: TC-U-2235
    scenario: nothing held
    given: rows [] and the portfolio has 3 trades
    when: the ring card renders
    then: "Nothing held in this portfolio" and no legend
    test_data:
      input: "rows []"
      expected: "Nothing held in this portfolio"
  - id: TC-U-2236
    scenario: legend focus drives the active slice and the centre
    given: the ring card with NVDA and AAPL, loadRing resolved
    when: Tab to the NVDA link, then Tab to AAPL, then Tab away
    then: the centre reads NVDA 41.2 % ฿173,700.00, then AAPL, then the total; the live region speaks twice
    test_data:
      input: "keyboard Tab x3"
      expected: ["NVDA · 41.2 %", "AAPL · 22.0 %", "฿421,600.00"]
  - id: TC-U-2237
    scenario: Other opens its members
    given: 11 stocks
    when: press Enter on "Other, 3 stocks, 6.1 %"
    then: aria-expanded true; three member links with their own weights
    test_data:
      input: "Enter on Other"
      expected: "3 member links"
  - id: TC-U-2238
    scenario: the chunk fails and recovers
    given: loadRing mocked to reject once, then resolve
    when: the card renders, then Try again is pressed
    then: the alert shows with the legend still listed; after Try again the figure renders and loadRing was called twice
    test_data:
      input: "mock ./ring/load-ring"
      expected: { calls: 2, legendDuringError: true }
  - id: TC-U-2239
    scenario: reduced motion turns the animation off
    given: matchMedia prefers-reduced-motion reduce
    when: the ring renders
    then: Pie receives isAnimationActive false
    test_data:
      input: "mediaAt + reduce"
      expected: false
```

### T-005 — Web: trades card, loader and table

```yaml
- title: Web trades card on the data table, streamed from the loader
- description: >
  - features/portfolios/portfolios-data.ts: PortfolioPageData gains
    trades: Promise<PortfolioTrade[]>, unawaited:
    api.get('/portfolios/:id/transactions').then((b) => b.transactions).
  - components/portfolio-trades-card.tsx per ux-design.md §Spec: Trades card:
    - Suspense + Await keyed per read, with a skeleton and a load error with Retry
      (revalidator);
    - the last list stays during a re-read;
    - the title and count, and the ColumnsMenu in CardAction.
  - trade-columns.tsx, trade-cells.tsx and trade-table-context.ts:
    - ids date, stock, name, type, shares, price, fee, value, note; Date and Stock
      enableHiding false;
    - pin { always: ['date'], fromSm: ['stock'] };
    - columns memoised per language;
    - cells reuse useRowText and formatUnitMoney;
    - the Stock cell is a Link to /stocks/:id#transactions with state { portfolioId }.
  - Sort and page through readTxView(params, PORTFOLIO_TX_COLUMNS) and txPairs, written with
    replace and merged with the other parameters. Skip a write that would give the same address;
    a sort goes to page 1; clampPage and a note when the page is past the end.
  - Add the trades.* keys in en and th.
  Covers FR-009 (web), FR-010 to FR-013, FR-014 (trade texts) and NFR-003 (sort/page).
- agent: react-vite-developer
- depends_on: [T-002]
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] The trades card shows every trade of the stub API's answer, newest first, 50 per page by default, with Columns and pages per Data Tables
- [ ] Sort and page live in `tsort`/`tdir`/`tpage` and change nothing else in the address; a query change sends no request
- [ ] A failed read shows the alert inside the card (never `RouteError`); Retry re-reads
- [ ] The Stock link carries `state.portfolioId`
- [ ] A sort or page change on 5,000 trades completes under 200 ms (jsdom timing file in `TIMING_FILES`)
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2240
    scenario: the list loads after the page
    given: a stub whose GET /portfolios/P/transactions resolves after the other reads
    when: /portfolios/P opens
    then: the header and ring render first; the trades card shows the skeleton (aria-busy), then "Trades" with "3 trades" and three rows
    test_data:
      input: "deferred stub"
      expected: "skeleton, then 3 rows"
  - id: TC-U-2241
    scenario: a failed read stays in the card
    given: GET /portfolios/P/transactions answers 500 once, then 200
    when: the page opens, then Retry is pressed
    then: the alert shows with Retry and the rest of the page works; after Retry the rows show
    test_data:
      input: "500 then 200"
      expected: "alert, then rows"
  - id: TC-U-2242
    scenario: sorting by stock writes the address and reads nothing
    given: the loaded trades card
    when: press the Stock header
    then: the address has tsort=stock and no tpage; rows are by ticker; the stub saw no extra request
    test_data:
      input: "click Stock"
      expected: { search: "?tsort=stock", requests: 0 }
  - id: TC-U-2243
    scenario: the holdings parameters are kept
    given: /portfolios/P?sort=weight&q=nv
    when: go to page 2 of trades (60 trades, 50 per page)
    then: the address is ?sort=weight&q=nv&tpage=2
    test_data:
      input: "?sort=weight&q=nv"
      expected: "?sort=weight&q=nv&tpage=2"
  - id: TC-U-2244
    scenario: the stock link carries the portfolio
    given: a trade of NVDA in P
    when: click NVDA in the trades table
    then: the location is /stocks/nvda#transactions with state { portfolioId: P }
    test_data:
      input: "click NVDA"
      expected: { pathname: "/stocks/nvda", hash: "#transactions", state: { portfolioId: "P" } }
  - id: TC-U-2245
    scenario: columns can be hidden except Date and Stock
    given: the Columns menu opened
    when: untick Note and Fee
    then: the columns go, the choice is stored under hidden.portfolioTrades, and Date and Stock have no checkbox
    test_data:
      input: "untick note, fee"
      expected: { hidden: { portfolioTrades: ["fee", "note"] } }
  - id: TC-U-2246
    scenario: a page past the end
    given: ?tpage=9 with 60 trades
    when: the card loads
    then: page 2 shows and one page note appears; the address is not rewritten
    test_data:
      input: "?tpage=9"
      expected: "page 2, one note"
  - id: TC-U-2247
    scenario: value is shares x price in the trade's currency
    given: USD buy 10 at 180.25 fee 1.5, THB sell 100 at 35.5
    when: rows render
    then: Value $1,802.50 and ฿3,550.00; Fee $1.50 and —
    test_data:
      input: "two trades"
      expected: ["$1,802.50", "฿3,550.00"]
```

### T-006 — Web: the panel on the portfolio page

```yaml
- title: Web Weights and trades panel on /portfolios/:id
- description: >
  - components/portfolio-panel.tsx and views/portfolio-detail.tsx per ux-design.md §Spec: Panel:
    - the grid (items-start gap-6 lg:grid-cols-5) between PageHeader and the filter toolbar;
    - the ring card gets holdingRows of the whole portfolio (not filters.shown);
    - the trades card gets the loader promise;
    - show the panel when rows.length > 0 or portfolio.transactions > 0, and keep the empty card
      otherwise;
    - the empty card now shows only when there are neither holdings nor trades.
  - Run the translator-en-th pass over the new ring.* and trades.* keys.
  - Update TC-C-1983's budget by 150 ms (NFR-003) and keep it in TIMING_FILES.
  - Check 360 px for no page-level sideways scroll.
  Covers FR-001, FR-008 (panel rules), FR-013 and NFR-005.
- agent: react-vite-developer
- depends_on: [T-004, T-005]
- status: backlog
- size: S
```

#### Acceptance criteria

- [ ] The panel renders between the header and the toolbar with the specified grid; the cards stack below 1024 px
- [ ] Search, filters and the holdings sort leave the ring and the trades unchanged and send no request
- [ ] A sold-out portfolio shows the panel (nothing held, plus trades); an empty one shows only the existing empty card
- [ ] The portfolio-detail timing test passes within its new budget
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2250
    scenario: the panel sits between the header and the toolbar
    given: a portfolio with holdings and trades
    when: the page renders
    then: in document order h1, Weights h2, Trades h2, the search box, the holdings table
    test_data:
      input: "/portfolios/P"
      expected: ["h1", "Weights", "Trades", "search", "table"]
  - id: TC-U-2251
    scenario: filters do not touch the ring
    given: 5 held stocks, NVDA the largest
    when: type "aapl" in the search
    then: the holdings table shows AAPL only; the legend still lists 5 stocks with the same weights; no request is sent
    test_data:
      input: "q=aapl"
      expected: { legendRows: 5, requests: 0 }
  - id: TC-U-2252
    scenario: sold-out portfolio
    given: rows [] and portfolio.transactions 4
    when: the page renders
    then: the panel shows "Nothing held in this portfolio" and the trades card; no "empty portfolio" card
    test_data:
      input: "transactions 4, held 0"
      expected: "panel with nothing-held"
  - id: TC-U-2253
    scenario: empty portfolio
    given: rows [] and portfolio.transactions 0
    when: the page renders
    then: only the existing empty card; no Weights or Trades heading; no transactions request is awaited for the decision
    test_data:
      input: "transactions 0"
      expected: "empty card only"
```

### T-007 — Design test cases — portfolio weights ring and trade list

```yaml
- title: Design test cases — portfolio weights ring and trade list
- description: >
  Using the software-tester-design skill, produce structured TC-xxx test cases covering all test
  levels: unit boundaries, API (happy path + error paths + auth), frontend component, and E2E
  flows. Run Steps 0–4 (SUT definition → business flow → field specs → scenarios → test data).
  Output must be in TC-xxx format for software-tester-automation.
  - Inputs: requirements.md, design.md and ux-design.md of this slice.
  - Ids: the 2200 range (TC-A-22xx API, TC-C-22xx component, TC-E-22xx E2E), after the TC-U
    ids used above.
  - Must cover:
    - every FR and NFR;
    - the slice split by boundary values (0, 1, 8, 9, 50 weighted stocks; weights summing to
      99.9 / 100.0 / 100.1 with and without Other);
    - weights by decision table (rate set or null x USD/THB mix x held or sold-out);
    - the endpoint's order across stocks (date, time null, seq), two-user isolation, 401 and 503;
    - log privacy;
    - p95 with 5,000 trades;
    - the trades table sort and page in the address next to the holdings parameters (no request
      on a query change, Back and Forward);
    - the landing on the stock page with the portfolio picked;
    - the chunk failure and Try again;
    - the bundle limits;
    - slice colour contrast measured in a real browser in both schemes;
    - 360 px, 768 px and 1280 px layouts;
    - keyboard-only and Thai paths;
    - the axe states listed in ux-design.md §Accessibility Audit.
  Save as docs/features/portfolios/v1.2/test-cases.md.
- agent: software-tester-design
- depends_on: []
- status: backlog
- size: S
```

#### Acceptance criteria

- [ ] SUT definition documented
- [ ] TC-xxx cases cover happy path, boundaries, error paths, and business rules
- [ ] Each TC includes Level, Input, Expected Output, Preconditions, and Mock needed
- [ ] A traceability table maps every FR-001 to FR-014 and NFR-001 to NFR-006 to at least one TC

**Notes**: runs in parallel with the engineering tasks. It depends only on the requirements and
design, not on code.

### T-008 — Automate tests — portfolio weights ring and trade list

```yaml
- title: Automate tests — portfolio weights ring and trade list
- description: >
  Using the software-tester-automation skill, convert the TC-xxx cases from T-007 into runnable
  scripts at the appropriate levels (Unit, API, Frontend Component, E2E). Run the full suite
  against the implementation.
  - E2E:
    - specs are e2e/pw-*.spec.ts (pw-ring, pw-trades, pw-a11y, pw-responsive, pw-keyboard,
      pw-perf) with e2e/lib/pw.ts;
    - seedPwA: a portfolio with 11 held stocks in USD and THB, a sold-out stock and about 60
      trades; plus a sold-out portfolio and a USD-only portfolio for the no-rate state;
    - an apiAs helper portfolioTransactions;
    - PW_STATES in four variants (light, dark, Thai light, Thai dark);
    - pw-perf goes in FINAL_SPECS.
  - Add e2e/quick-map.json entries so features/portfolios/ also selects pw-* and
    features/transactions/ selects pw-trades.
  - Add pnpm test:report:pw (scripts/portfolio-weights-report.mjs) and write
    docs/features/portfolios/v1.2/test-report.md.
  - Update CLAUDE.md (the endpoint, the panel, the Recharts fence, the chart tokens, the new table
    id, the commands) and docs/todo.md.
- agent: software-tester-automation
- depends_on: [T-001, T-002, T-003, T-004, T-005, T-006, T-007]
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] All TC-* from T-007 automated and passing (findings pinned with `test.fail` and a finding id only with the owner's agreement)
- [ ] Coverage at or above 85 % for `apps/api/src/modules/transactions` and 70 % for `apps/web/src/features`
- [ ] A test report is produced with pass/fail per TC id
- [ ] The full Investhesis gate is green on HEAD

**Notes**: report "T-008 done" with the full test report when all TCs pass. Any contrast or
focus failure found here goes back to the web task that owns it as a fix.

## Status Legend

| Status | Changed By | Meaning |
|--------|-----------|---------|
| `backlog` | Orchestrator | Ready, waiting to be picked up |
| `doing` | Orchestrator / Agent | Agent actively working |
| `blocked` | Agent | Stuck, needs human intervention |
| `test` | Agent | Dev done, needs testing |
| `review` | Agent / Tester | Human must review before advancing |
| `done` | Human | Approved and complete |
