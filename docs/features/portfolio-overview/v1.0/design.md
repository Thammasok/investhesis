---
version: 1.0
status: approved
date: 2026-12-13
requires: requirements.md
---

# System Design: Portfolio Overview

Implements [requirements.md](requirements.md). It is a **web-only slice**: everything is computed
in the browser from routes the API already serves. Portfolio Cash v1.0 adds `cash: { THB, USD }`
to every `GET /portfolios` summary. The overview reuses the Weights-ring pieces of Portfolios
v1.2, the shared `DataTable` of Data Tables v1.0 and the exact decimal helpers of
`@investhesis/domain`.

## Architecture Overview

```mermaid
flowchart LR
  L[/portfolios loader/] -->|GET /portfolios| P[(PortfolioSummary + cash)]
  L -->|GET /stocks| S[(Stock + portfolios held rows)]
  L -->|GET /settings| R[(usdThbRate)]
  P & S & R --> M[overview-model.ts\noverviewOf - pure]
  M --> SUM[OverviewSummary]
  M --> SP[SplitCard by portfolio]
  M --> SC[SplitCard by currency]
  M --> CH[CombinedHoldingsTable]
  SP & SC --> RING[[lazy PortfolioRing chunk]]
  CH --> DT[shared DataTable]
  L --> CARDS[existing PortfolioCard grid]
```

## Components

| Component | Responsibility |
|-----------|----------------|
| `features/portfolios/overview/overview-model.ts` | Pure, exact: `overviewOf({ portfolios, stocks, rate })` returns the summary figures, `byPortfolio` and `byCurrency` parts with shares, `holdings` (merged rows with per-portfolio lines), `heldUnknownCount` and `usdLeftOut`. It reuses `cardFigures` for each portfolio's invested figure (FR-009 agreement), `parseDecimal`, `formatDecimal` and `percentOneDecimal`. It never uses `Number`. |
| `overview/fold-slices.ts` | A generic fold to ring slices: the 8 largest by exact value, then the key, then Other as the exact remainder of the shown tenths. It is extracted from `ringSlices`, which now calls it, so both rings and the Weights ring share one rule. |
| `overview/overview-section.tsx` | The section at the top of `/portfolios`: its heading, the summary, the two split cards and the holdings card, plus the rate and the left-out notes. |
| `overview/overview-summary.tsx` | The figures as a `dl`. |
| `overview/split-card.tsx` | A ring (lazy `PortfolioRing` through `loadRing`, with `GraphBoundary`-style Try again) beside a table of the same figures. Used twice. |
| `overview/combined-holdings-table.tsx`, `holdings-overview-columns.tsx`, `-cells.tsx` | A `DataTable` with `tableId` `overview`, Ticker pinned, the Columns menu and pagination. A sub-row per portfolio comes through `renderSubRow` with a disclosure button. |
| `portfolios-data.ts` (changed) | `createPortfoliosLoader` also reads `GET /stocks`, so it makes three reads together. |
| `views/portfolios.tsx` (changed) | The header total line is replaced by `OverviewSection`; the cards stay below it. |
| `components/data-table/data-table-store.ts` (changed) | Adds `overview` to the `hidden` table ids. |

## Data Model

No database or API change. The model's types (web, `overview-model.ts`):

```ts
type Money = bigint                       // THB at VALUE_SCALE (14), exact
type Overview = {
  total: Money | null                     // invested + cash in THB (null only when nothing counted)
  invested: Money; cash: Money            // THB, USD converted when a rate exists
  own: { usStocks: string | null; thaiStocks: string | null; usdCash: string; thbCash: string } // own currency, 2 places
  counts: { portfolios: number; heldStocks: number; trades: number }
  rate: string | null
  usdLeftOut: boolean                     // a USD amount exists and there is no rate
  byPortfolio: { id; name; invested: Money; cash: Money; total: Money; share: string | null }[] // share 1 dp
  byCurrency: { key: 'usStocks'|'thaiStocks'|'usdCash'|'thbCash'; value: Money | null; own: string; share: string | null }[]
  holdings: CombinedRow[]
  heldUnknownCount: number                // held, no amounts, no portfolio (FR-008)
}
type CombinedRow = {
  stock: Stock
  shares: string                          // sum, 4 places
  averageCost: string                     // costOwn / shares, half up, 4 places
  costOwn: string                         // sum of shares x averageCost per portfolio, 2 places
  costThb: Money | null                   // null for USD without a rate
  weight: string | null                   // share of invested (FR-006), 1 dp
  lines: { portfolioId; portfolioName; shares; averageCost; cost }[]   // portfolio name order
}
```

- **Source of each figure:**
  - *invested* per portfolio is `cardFigures(p, rate).counted`, so it equals the card.
  - *cash* comes from `p.cash` (THB as is, USD × rate).
  - *trades* is the sum of `p.transactions`.
  - *held stocks* counts the distinct stock ids with at least one `stock.portfolios` row.
  - *held-unknown* counts stocks with `holding` not null and no `portfolios` rows.
- **Shares:** each part's share of the Total, and each holding's share of Invested, use
  `percentOneDecimal` on exact values. Rows without a value are left out of the base.
- **Precision:**
  - a row's cost is shares × average cost at 8 places, summed exactly;
  - its THB value is at `VALUE_SCALE` (8 + 6 rate places);
  - display rounds half up (2 places for money, 4 for average cost).

## API Contracts

No new or changed route. It reads:

| Route | Used for |
|---|---|
| `GET /portfolios` | `name`, `costBasis`, `transactions`, `cash` (Portfolio Cash v1.0) |
| `GET /stocks` | `holding`, `portfolios` (held rows: `portfolioId`, `shares`, `averageCost`, `costCurrency`), ticker, name, market |
| `GET /settings` | `usdThbRate` |

The `/portfolios` route keeps `revalidateUnlessQueryOnly`, so a sort, page or expand sends nothing
(FR-010). The new address parameters are `sort`, `dir` and `page`, read and written with the
`page-address.ts` helpers using `replace`. The default sort (cost THB, descending) and page 1 are
not written. Expanded rows are component state, not part of the address.

## Key Decisions

| Decision | Options Considered | Chosen | Rationale |
|----------|-------------------|--------|-----------|
| ADR-001: Where to compute | (a) in the browser from existing reads; (b) a new `GET /portfolios/overview` | (a) | The data is already served and small (NFR-001 limits). It needs no API, migration or privacy surface, and stays consistent with the cards, which also compute in the browser. |
| ADR-002: Extra read on `/portfolios` | (a) add `GET /stocks` to the loader; (b) read it unawaited after first paint | (a) | The overview is the top of the page; a skeleton for most of it would flash on every visit. `/portfolios/:id` already reads `/stocks` the same way. |
| ADR-003: Rings | (a) reuse `PortfolioRing` and `loadRing` with pre-worded data; (b) a new chart | (a) | It keeps one Recharts importer (the fence test), one lazy chunk and the accessibility pattern that already passes axe. Only the data and the legend texts differ. |
| ADR-004: Slice folding | Up to 50 portfolios in a ring | `foldSlices`: 8 + Other, shared with `ringSlices` | It is the same rule and the same colour tokens (`--chart-1..8`, Other `muted-foreground`). The table always lists every portfolio. |
| ADR-005: Merging a stock | Sum by stock id across `stock.portfolios` | Shares and cost summed exactly; average = cost ÷ shares | A stock trades in one currency (Portfolios v1.1), so the rows of one stock never mix currencies. |
| ADR-006: Table | Shared `DataTable` with sorting done by the feature | Columns `ticker name market shares averageCost costOwn costThb weight`, Ticker pinned `always`, Name `fromSm` | Same as the holdings table of one portfolio (T-003 of Data Tables). Sorting stays the feature's own (Data Tables ADR-001). Numbers default descending and text ascending; unknown THB cost sorts last both ways. |
| ADR-007: Currency split with no rate | Hide the USD parts, or show them unweighted | Shown with their USD amount and "not counted", with no share and not in the ring | The investor still sees the money; the shares stay honest. |

## Dependencies

- **Portfolio Cash v1.0** — the `cash` balances on `GET /portfolios`. This slice starts after its
  T-004.
- Existing: Recharts 3.8.0 (lazy ring chunk), `@tanstack/react-table` 9.3.1 through `DataTable`,
  domain decimal helpers.

## Risks

- **Bundle:** the overview adds code to the `portfolios` route chunk and texts to the catalogues,
  which load in the entry chunk. The entry budget (136,000 B) and catalogue ceiling (72 kB) are
  shared with Portfolio Cash's new texts. The web task measures and reports both and never raises
  them without the owner.
- **Load time on `/portfolios`:** one more read, of `/stocks`. It runs in parallel and is measured
  by the timing test (NFR-001 counts only from loaded data).
