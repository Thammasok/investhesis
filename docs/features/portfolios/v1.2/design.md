---
version: 1.2
status: approved
date: 2026-12-09
requires: requirements.md
builds-on: ../v1.1/design.md
---

# System Design: Portfolio Weights Ring and Trade List

This slice adds one read endpoint and one panel on `/portfolios/:id`. No table changes and no
new write path. The ring works only from data the page already loads (`GET /stocks` +
`GET /settings`, through the existing `holdingRows`). The trade list comes from a new
`GET /portfolios/{id}/transactions`, which the route loader **streams** like the thesis log and
relations, so the page and the ring never wait for it. Recharts arrives through shadcn's
`chart` component in a **lazy chunk** behind one dynamic import. This is the same fence that
keeps React Flow out of the entry chunk ([value-chains v1.1](../../value-chains/v1.1/design.md)).

## Architecture Overview

```mermaid
flowchart LR
  subgraph Web["apps/web /portfolios/:id"]
    L["createPortfolioLoader<br/>awaited: portfolios, stocks, lists, settings<br/>streamed: trades"]
    RM["portfolio-ring-model.ts<br/>ringSlices() — exact, pure"]
    RC["PortfolioRingCard<br/>legend, centre readout, notes"]
    LR["load-ring.ts<br/>single dynamic import"]
    RG["portfolio-ring.tsx (lazy chunk)<br/>ui/chart.tsx + recharts"]
    TC["PortfolioTradesCard<br/>Suspense + Await, DataTable"]
    TS["transactions-sort.ts<br/>+ stock column, column set per page"]
  end
  subgraph API["apps/api"]
    R["GET /portfolios/{id}/transactions<br/>modules/transactions"]
    REPO["listEntriesForPortfolio<br/>join app.stocks"]
  end
  DB[("app.share_transactions<br/>app.stocks<br/>app.portfolios")]
  L -->|holdingRows| RM --> RC
  RC --> LR -.->|import()| RG
  L -->|"Promise"| TC --> TS
  L --> R --> REPO --> DB
```

## Components

| Component | Responsibility |
|-----------|----------------|
| `modules/transactions/transactions.routes.ts` (API) | New `GET /portfolios/:id/transactions`; reuses `TransactionOut`, adds `stock`. |
| `transactions.service.ts` `listForPortfolio` | 404 unless the portfolio is the caller's; returns trades newest first. |
| `transactions.repository.ts` `listEntriesForPortfolio` | One query: `share_transactions` joined to `stocks` on `(stock_id, user_id)`, filtered by `user_id` and `portfolio_id` (index `share_transactions_portfolio`). |
| `features/portfolios/portfolios-data.ts` | `PortfolioPageData` gains `trades: Promise<PortfolioTrade[]>`, unawaited. |
| `features/portfolios/portfolio-ring-model.ts` | `ringSlices(rows)`: top 8 + Other, exact remainder, left-out list, totals. Pure, no React, no Recharts. |
| `components/portfolio-panel.tsx` | The two-card grid ([FR-001](requirements.md#fr-001)); decides which cards show. |
| `components/portfolio-ring-card.tsx` | Card, legend list, Other disclosure, notes, active-slice state, the lazy ring with its skeleton and its local error boundary. |
| `components/ring/load-ring.ts` | `loadRing = () => import('./portfolio-ring')`, the only dynamic import of the chunk. |
| `components/ring/portfolio-ring.tsx` (default export) | The only value importer of `recharts` and `@/components/ui/chart`: `ChartContainer`, `PieChart`, `Pie`, `ChartTooltip`, centre `Label`. |
| `components/ui/chart.tsx` | shadcn `chart` (added by the CLI, `cn` import fixed). |
| `components/portfolio-trades-card.tsx` | Card, `Suspense` + `Await` (keyed per read), skeleton, load error with Retry, Columns menu, `DataTable`, `DataTablePagination`. |
| `components/trade-columns.tsx`, `trade-cells.tsx`, `trade-table-context.ts` | Column definitions (ids `date stock name type shares price fee value note`), cells, sort through context. |
| `features/transactions/transactions-sort.ts` | Generalised: `sortTransactions<T>` takes a `stock` key; `readTxView(params, columns)`. |
| `features/transactions/components/transactions-section.tsx` | Reads `location.state.portfolioId` once as the initial pick; gets `id="transactions"` and focus on `#transactions` ([OQ-3](requirements.md#oq-3)). |
| `components/data-table/data-table-store.ts` | `TABLE_IDS` gains `portfolioTrades`. |
| `src/index.css` | `--chart-1..5` retuned in light, `--chart-6..8` added in light and dark ([OQ-1](requirements.md#oq-1)). |

## Data Model

No migration. The endpoint reads:

```
app.share_transactions  (user_id, portfolio_id) index share_transactions_portfolio
   ├─ stock_id, user_id ──► app.stocks (id, user_id): ticker, name, market
   └─ portfolio_id ──────► app.portfolios (id, user_id): checked for existence
```

`seq` is a table-wide identity, so it breaks ties across stocks as well as within one.

### Web types

```ts
// features/portfolios/types (new)
type PortfolioTrade = Transaction & {
  stock: { id: string; ticker: string; name: string; market: 'US' | 'TH' }
}

// portfolio-ring-model.ts
type RingSlice = {
  key: string            // stock id, or 'other'
  stockId: string | null // null for Other
  ticker: string | null
  name: string | null
  weight: string         // "31.4", exact, one decimal
  value: bigint          // THB value at cost, the HoldingRow value
  members: HoldingRow[]  // Other only; [] for a stock
  colorIndex: number     // 1..8, 0 = Other (muted)
}
type RingModel = {
  slices: RingSlice[]    // ≤ 9, weight desc then ticker, Other last
  leftOut: Stock[]       // weight null (USD without a rate)
  heldCount: number
  total: bigint          // sum of known values (the centre figure)
}
```

`ringSlices` uses the `weight` strings `holdingRows` already computes. It does not compute them
again, so the legend and the Weight column always agree. Other's weight is
`1000n − Σ(tenths of the eight shown)`, formatted to one decimal. The legend adds up to exactly
100.0 % whenever Other exists ([FR-003](requirements.md#fr-003)). With eight or fewer slices the
legend shows the weights as they are, and their sum can be 99.9 % or 100.1 %, as in the table.

## API Contracts

### List a portfolio's trades

- **Method / Path**: `GET /portfolios/{id}/transactions` (bearer auth; OpenAPI tag
  `transactions`)
- **Request**: path `id` (UUID; anything else is `400 validation_failed`).

```json
{
  "transactions": [
    {
      "id": "…", "portfolioId": "…", "type": "buy", "date": "2026-12-01", "time": "10:30",
      "shares": "10.0000", "price": "180.0000", "fee": "1.5000", "currency": "USD",
      "note": null, "openingBalance": false, "seq": 812,
      "createdAt": "…", "updatedAt": "…",
      "stock": { "id": "…", "ticker": "NVDA", "name": "NVIDIA Corporation", "market": "US" }
    }
  ]
}
```

- **Order**: `trade_date desc, trade_time desc nulls last, seq desc`. This is the newest-first
  default of [FR-011](requirements.md#fr-011), so the web's default sort leaves the array as
  it is.
- **Errors**: `401 unauthenticated`; `404 not_found` for an unknown or another user's portfolio;
  `503 db_unavailable` / `auth_unavailable` as everywhere. Problem bodies carry `requestId`.
- **Logging**: nothing from the body. The route has no `log` of its own, and the redact paths
  already cover `shares`, `averageCost`, `note`, names and tickers
  ([NFR-006](requirements.md#nfr-006)).
- **Size**: unbounded by design (a portfolio is capped by 1,000 trades × stocks). The timing
  test uses 5,000 trades ([NFR-003](requirements.md#nfr-003)). Paging stays in the browser like
  every other table (data-tables ADR-001).

## Web Design

### Loader and revalidation

`createPortfolioLoader` keeps its awaited `Promise.all` and adds
`trades: api.get('/portfolios/:id/transactions').then(b => b.transactions)` **unawaited**. Its
rejection is caught by `Await` in the trades card, never by `RouteError` (thesis-log ADR-004).
The route keeps `shouldRevalidate: revalidateOnSubmitOrPathChange`, so a `tsort`, `tdir`,
`tpage`, holdings sort, search or filter change reads nothing
([FR-013](requirements.md#fr-013)). Retry calls `revalidator.revalidate()`, as on the stock
page.

The panel shows when `rows.length > 0 || portfolio.transactions > 0`. The count comes from
`GET /portfolios`, which the loader already awaits, so whether the panel shows is decided
without waiting for the trades ([FR-008](requirements.md#fr-008)).

### Layout

```
section.space-y-6
  PageHeader
  PortfolioPanel   grid gap-6 lg:grid-cols-5
    PortfolioRingCard    lg:col-span-2
    PortfolioTradesCard  lg:col-span-3 min-w-0
  AddressNotes / FilterToolbar / holdings table  (unchanged)
```

### Ring

- `PortfolioRingCard` renders the legend (an `<ol>`), the notes and the Other disclosure itself,
  outside the lazy chunk. If the chunk fails, the figures stay on screen and only the drawing is
  replaced by an inline alert with **Try again**. `reloadRing` swaps in a fresh `lazy`, as
  `GraphBoundary` does ([NFR-002](requirements.md#nfr-002)).
- The lazy component gets `slices`, `activeKey`, `onActiveChange`, `centre` (the texts, already
  worded) and `reducedMotion`. It draws `ChartContainer` (config built from the slices,
  `color: var(--chart-N)`, Other `var(--muted-foreground)`) → `PieChart` → `Pie` with
  `dataKey="angle"` (the `Number` of the exact value, used only for geometry,
  [NFR-001](requirements.md#nfr-001)), `innerRadius="62%"`, `startAngle={90}`,
  `endAngle={-270}` (clockwise from 12 o'clock), `paddingAngle` 1 and `stroke="var(--card)"`
  for the gap. The active slice is drawn through the `shape` function with a larger outer
  radius. `isAnimationActive` is `false` under reduced motion, otherwise `'auto'`.
- **Pointer**: `onMouseEnter` / `onMouseLeave` on the sectors set `activeKey`, and a
  `ChartTooltip` with a custom content shows ticker, name, weight and THB cost (pre-formatted
  strings passed in the slice payload, never Recharts' own number formatting).
- **Keyboard and screen readers**: the legend entries are the tab stops. A stock entry is a
  `Link` to `/stocks/:id#position`. Other is a `button` with `aria-expanded` controlling a nested
  list. `focus`, `blur`, `mouseenter` and `mouseleave` on an entry set `activeKey`. The centre
  readout is in an `aria-live="polite"` region that speaks only when the active slice changes. The
  SVG is `aria-hidden`; the wrapping `figure` has `aria-labelledby` the card title and
  `aria-describedby` an sr-only summary ([NFR-004](requirements.md#nfr-004)).
- The ring box has a fixed size (`size-56` at 360 px, `size-64` from `sm`), so the skeleton,
  the ring and the error alert take the same space ([NFR-005](requirements.md#nfr-005)).
- Order of slices: weight desc (exact compare of the HoldingRow value), then ticker by code
  unit.

### Trades

- `PortfolioTradesCard` renders `CardHeader` (title "Trades (N)", or "Trades" while loading),
  the `ColumnsMenu` in the card actions, and `Suspense` + `Await` keyed per read with
  `TradesSkeleton` and `TradesLoadError`.
- `useDataTable({ tableId: 'portfolioTrades', pin: { always: ['date'], fromSm: ['stock'] } })`.
  Date and Stock are `enableHiding: false`. Columns are built once per language (`useMemo` on
  `i18n.language`), so cells are not remounted (data-tables note on v9).
- Cells reuse `useRowText` (`when`, `value`) and `formatUnitMoney`, so dates, values and money
  read exactly as on the stock page. The stock cell is a `Link` to `/stocks/:id#transactions`
  with `state: { portfolioId }`.
- Sort and page: `readTxView(params, PORTFOLIO_TX_COLUMNS)` and `txPairs(sort, page)`, written
  with `replace` through `setSearchParams` merging with the holdings parameters. A write that
  gives the same address is skipped. A sort goes to page 1. A page past the end shows the last
  page with a note.

### Stock page landing ([OQ-3](requirements.md#oq-3))

`TransactionsSection` gets `id="transactions"` on its card and `tabIndex={-1}`. On a
`#transactions` hash it focuses and scrolls the card once, as `PositionCard` does for
`#position`. Its `useState` initialiser reads `location.state?.portfolioId`. That portfolio
becomes the first pick only if the stock spans 2+ portfolios and has a trade in it. Otherwise
the section shows All portfolios, as today.

### Colour tokens ([OQ-1](requirements.md#oq-1))

The `--chart-*` tokens are used nowhere yet, so retuning them changes no existing screen. Light
`--chart-1` (L 0.83), `--chart-4` (L 0.77) and `--chart-5` (L 0.70) measure under 3:1 on the
white card and are darkened. `--chart-6..8` are added in both schemes. The target is ≥ 3:1 for
every slice colour against `--card` in its scheme, measured by the existing computed-contrast
helper. Hues stay spread so no two of the nine are confusable, and the legend text carries every
figure, so colour alone never carries meaning.

### i18n

New keys in `locales/{en,th}/portfolios.ts`: `ring.title`, `ring.summary` (sr-only),
`ring.centreTotal`, `ring.centreStocks_one/_other`, `ring.other_one/_other`, `ring.otherShow`,
`ring.leftOut`, `ring.noWeights`, `ring.nothingHeld`, `ring.loadFailed`, `ring.retry`,
`trades.title`, `trades.titleCount`, `trades.loadFailed`, `trades.retry`, `trades.caption`,
`trades.columns.*`. Thai has `_other` only. The literal scan covers the new files.

## Key Decisions

| Decision | Options Considered | Chosen | Rationale |
|----------|-------------------|--------|-----------|
| ADR-001: Where the trades come from | (a) N calls of `/stocks/{id}/transactions`; (b) new `GET /portfolios/{id}/transactions`; (c) add trades to `GET /portfolios` | (b) | One request and one indexed query. (a) is N round trips; (c) bloats the list page. The route lives in `modules/transactions`, which owns `TransactionOut` and the trade reads. |
| ADR-002: Loading the trades | Awaited in the loader; streamed (`Await`) | Streamed | The ring and holdings table show without waiting. A failure stays inside the card (thesis-log ADR-004). Meets the page budget of [NFR-003](requirements.md#nfr-003). |
| ADR-003: Weights | Recompute in the ring; reuse `holdingRows` | Reuse | The ring and the Weight column can never disagree. Other is an exact remainder of the shown tenths. |
| ADR-004: Recharts fence | Static import; lazy chunk behind `load-ring.ts` | Lazy chunk | Keeps the entry and route chunks within [NFR-002](requirements.md#nfr-002). `recharts` and `@/components/ui/chart` are imported by value only from `portfolio-ring.tsx` (oxlint `no-restricted-imports` with an override for that file and `ui/chart.tsx`, plus a static test like TC-C-1142). |
| ADR-005: Keyboard access to slices | Recharts `accessibilityLayer` / tabbable sectors; legend as the keyboard path | Legend | Recharts' keyboard layer targets Cartesian charts and its pie focus behaviour is not something we can test as text. The legend already holds every figure as text and links. Focusing an entry raises the slice and updates the centre readout, which meets [FR-006](requirements.md#fr-006) without an SVG tab stop. |
| ADR-006: Sort of the portfolio trades | A second sorter; generalise `transactions-sort.ts` | Generalise | One set of tie rules for both pages. The column list is passed in, so `tsort=stock` stays a bad value on the stock page. |
| ADR-007: Carrying the portfolio to the stock page | `?portfolio=` in the address; router `state` | Router `state` | The stock page has no portfolio parameter today. State changes no shareable address and needs no new address rules. A reload or a pasted link falls back to All portfolios, which is harmless. |
| ADR-008: Chart colours | Reuse 5 tokens with repeats; add 3 and retune | Add `--chart-6..8`, retune light 1/4/5 | Nine distinct colours at ≥ 3:1 on the card ([OQ-1](requirements.md#oq-1)). The tokens had no consumer, so nothing else moves. |

## Dependencies

- **recharts** (v3, as required by shadcn's current `chart` component). Pinned to an exact
  version at install, and loaded only in the ring chunk.
- **shadcn `chart`** (`pnpm dlx shadcn@latest add chart` in `apps/web`; re-apply the `cn` import
  fix and the i18n of any sr-only text).
- Existing: `@tanstack/react-table` 9.3.1 (shared data table), react-i18next, the domain decimal
  helpers.
