---
version: 1.2
status: approved
date: 2026-12-09
source: owner request 2026-12-09 "add chart in portfolios detail that show stock weighting percent ring chart on left and transaction lists on right"
builds-on: ../v1.1/requirements.md
---

# Requirements: Portfolio Weights Ring and Trade List

The portfolio page (`/portfolios/:id`, [Portfolios v1.0 FR-013](../v1.0/requirements.md#fr-013))
shows a header, the filter toolbar and the holdings table. You can see each stock's weight there
only as a number in the Weight column, and the portfolio's trades only one stock at a time on
each stock page. This slice adds a panel above the holdings table: **a ring chart of stock
weights on the left and every trade of the portfolio on the right**.

## Decisions taken for this slice

These are owner decisions of 2026-12-09.

- **Weights are at cost.** There are no live prices, so the ring shows the same weight as the
  holdings table's Weight column: the stock's cost basis converted to THB ÷ the portfolio's
  converted total ([Portfolios v1.0 FR-013](../v1.0/requirements.md#fr-013)).
- **Top 8 + Other.** The eight largest weights each get a slice. The rest share one "Other"
  slice.
- **Whole portfolio.** The ring and the trade list always show the whole portfolio. The page's
  search and filters keep acting only on the holdings table.
- **Every trade, read-only and in pages.** The trade list shows every trade of the portfolio on
  the shared data table, with sort, pages and a Columns menu. You edit or delete a trade on its
  stock page, which each row links to.
- **shadcn Chart (Recharts)** draws the ring. It loads in a lazy chunk.

## Actors

- **Investor (owner)**: the signed-in user. Portfolios and trades are private to their account.

## Use Cases

### UC-001

**See how a portfolio is spread**: The investor opens a portfolio. The ring shows which stocks
carry most of its cost, with each slice's percentage in the legend.

### UC-002

**Review a portfolio's trading history**: Beside the ring, the investor reads every buy and sell
of the portfolio across all its stocks, newest first. They can re-sort it and page through it.

### UC-003

**Go from a trade to its stock**: The investor follows a trade's stock link to the stock page
to edit or delete the trade there.

## Functional Requirements

### FR-001

The portfolio page SHALL show a **Weights and trades panel** between the page header and the
filter toolbar whenever the portfolio holds at least one stock or has at least one trade. From
1024 px wide the ring card sits on the left, about two fifths of the width, and the trades card
on the right. Below 1024 px the ring card stacks above the trades card.

### FR-002

The **ring card** SHALL draw a donut chart with one slice per stock held in the portfolio whose
weight is known. Each slice's size is the stock's weight from
[Portfolios v1.0 FR-013](../v1.0/requirements.md#fr-013). Slices are ordered by weight, largest
first, clockwise from 12 o'clock. Equal weights are ordered by ticker.

### FR-003

When more than **eight** stocks have a known weight, the ring SHALL show the eight largest as
their own slices. The rest go into one **Other** slice, drawn last. The Other weight is 100 %
minus the sum of the eight shown percentages, computed exactly, so the legend adds up to
100.0 %. It is named "Other (N stocks)".

### FR-004

The ring card SHALL show a **legend** beside or under the ring, as a list in slice order. Each
entry has the slice's colour, its ticker and name (or "Other (N stocks)"), and its weight with
one decimal, exactly as the Weight column shows it. Each stock entry links to that stock's page.

### FR-005

The centre of the ring SHALL show the portfolio's converted total cost in THB, as in the page
summary ([Portfolios v1.0 FR-013](../v1.0/requirements.md#fr-013)), and the number of stocks
held.

### FR-006

Pointing at a slice, or pointing at or focusing its legend entry, SHALL make that slice
**active**: the slice is drawn raised, its legend entry is highlighted, and the centre of the
ring shows its ticker, weight and cost basis in THB in place of the total. Pointing at a slice
also shows a tooltip with the same figures. The Other legend entry is a button that opens a
list of the stocks inside Other with their weights. The keyboard path is the legend: the slices
themselves are not tab stops (design ADR-005).

### FR-007

USD stocks without a saved USD/THB rate have no weight. They SHALL be left out of the ring and
named under the legend ("Left out: no USD/THB rate: AAPL, MSFT"). When no stock has a weight
(every held stock is USD and there is no rate), the ring card shows that note in place of the
ring.

### FR-008

When the portfolio has trades but holds no stock (everything is sold), the ring card SHALL show
"Nothing held in this portfolio" in place of the ring. The trades card still lists the trades.
When the portfolio has neither holdings nor trades, the panel is not shown and the existing
empty card stays ([Portfolios v1.0 FR-013](../v1.0/requirements.md#fr-013)).

### FR-009

The system SHALL serve **every trade of one portfolio** in one request, across all its stocks.
Each trade carries its stock's id, ticker, name and market. Another user's portfolio is not
found, and a portfolio of the investor with no trades answers an empty list.

### FR-010

The **trades card** SHALL list the portfolio's trades on the shared data table
([Data Tables v1.0](../../data-tables/v1.0/requirements.md)) with these columns: Date (pinned,
not hideable), Stock (ticker, linking to `/stocks/:id#transactions`, not hideable), Name, Type
(Buy or Sell), Shares, Price, Fee, Value (shares × price, fee not included, as on the stock
page), and Note. Prices, fees and values are shown in the trade's own currency. The
title is "Trades (N)".

### FR-011

The trades table SHALL sort by Date, Stock, Type, Shares, Price and Value, using the same rules
as the stock page's trade log ([Data Tables v1.0](../../data-tables/v1.0/requirements.md)).
Values in different currencies sort by their number alone. The default is newest first: date,
then time (no time before any time), then the order the trades were entered. The sort and page
live in the address (`tsort`, `tdir`, `tpage`, written with `replace`). The default sort and
page 1 are not written. A bad value is ignored with one note, as on the stock page.

### FR-012

The trades table SHALL use pages (25 / 50 / 100 rows, the device's saved size) and a Columns
menu with its own saved hidden columns. Changing the sort goes back to page 1.

### FR-013

The ring and the trade list SHALL NOT change with the page's search, filters or holdings sort.
Changing any of these sends no request and does not redraw the ring.

### FR-014

Every text of the panel SHALL come from the `portfolios` catalogue in English and Thai,
including the chart's accessible names and the tooltip. Dates follow `formatDay`. Numbers stay
`en-US` with Arabic digits.

## Non-Functional Requirements

### NFR-001

**Accuracy**: Every number on screen (weights, Other, centre total, tooltip cost, trade values)
comes from exact decimal strings using the domain helpers. Recharts gets numbers only to draw
the slice angles. No displayed figure passes through a float.

### NFR-002

**Bundle**: Recharts is imported only from the ring component's lazy chunk. The entry chunk
grows by at most 2 KB gzip, and the `portfolio-detail` route chunk by at most 5 KB gzip. While
the chunk loads, the ring area shows a skeleton of the same size, so the layout does not move.
If the chunk fails to load, the legend stays and a "Try again" button replaces the ring.

### NFR-003

**Performance**: `GET /portfolios/{id}/transactions` answers in under 300 ms p95 for a
portfolio with 5,000 trades over 100 stocks (local database, API timing pass). The page with
the panel is interactive within the existing portfolio-detail timing budget plus 150 ms
(TC-C-1983). A sort or page change of the trades table takes under 200 ms on 5,000 trades.

### NFR-004

**Accessibility**: The ring is a `figure` with an accessible name that sums up the chart (for
example "Weights of 12 stocks, largest NVDA 31.4 %"). The legend list carries every figure, so
colour is never the only way to tell slices apart. Slices are drawn with a gap in the card's
background colour. Tooltips open on keyboard focus as well as on pointer hover. The panel
passes axe (WCAG AA, `color-contrast` included if the existing walkers include it) in light and
dark, English and Thai. Under `prefers-reduced-motion` the ring is drawn without animation.

### NFR-005

**Responsive**: At 360 px the panel stacks, the ring keeps at least 200 px across, and the page
does not scroll sideways (the trades table scrolls in its own box).

### NFR-006

**Privacy**: The new endpoint logs no ticker, name, note, share count, price or fee. It is
scoped by the signed-in user's id.

## Constraints

- Builds on Portfolios v1.0/v1.1, Stock Shares v1.0 and Data Tables v1.0. The stack is
  unchanged except for the one new web dependency (Recharts through shadcn's `chart` component,
  pinned to an exact version).
- No schema change: the endpoint reads `app.share_transactions` and `app.stocks`.
- Weights and the Other remainder use the existing domain helpers (`parseDecimal`,
  `percentOneDecimal`). They are not computed again a different way.
- Chart colours come from theme tokens (`--chart-*`). Any new token is defined for both light
  and dark.

## Out of Scope

- Market value, unrealised gain or any price-based weight.
- Editing, deleting or adding trades from the portfolio page.
- Charts on other pages (`/portfolios`, `/concentration`, the stock page).
- Weights by sector, market or another lens on this page (that is `/concentration`).
- A date-range filter or trade-type filter on the trade list.
- Exporting the portfolio's trade list (the backup already carries every trade).

## Open Questions

### OQ-1

**Colours for nine slices.** The theme has five chart tokens (`--chart-1..5`). Eight stock slices
plus Other need nine colours. **Proposed:** add `--chart-6..8` in light and dark, tuned so each
slice is at least 3:1 against the card background, and draw Other in `--muted-foreground`. With
nine or fewer slices no colour repeats.
**Resolved 2026-12-09 (owner):** approved as proposed.

### OQ-2

**Which time does the trade list show?** **Proposed:** the Date column shows the date and, when
the trade has one, its time, as on the stock page. No separate Time column.
**Resolved 2026-12-09 (owner):** approved as proposed.

### OQ-3

**Where does the trade's stock link go?** **Proposed:** `/stocks/:id#transactions`, the stock
page scrolled to its Transactions section with this portfolio picked in its portfolio picker
(when the stock is traded in two or more portfolios).
**Resolved 2026-12-09 (owner):** approved as proposed. The portfolio travels in router state,
not the address (design ADR-007).
