---
version: 1.0
status: approved
date: 2026-12-13
source: owner request 2026-12-13; builds on Portfolios v1.0-v1.4 and Portfolio Cash v1.0
depends_on: ../../portfolio-cash/v1.0/requirements.md
---

# Requirements: Portfolio Overview

Today `/portfolios` shows one card per portfolio and a single header line, "Total ฿X across N
portfolios" (at cost, USD converted at the saved rate). This slice adds an **overview of every
portfolio together** at the top of that page:
- summary figures, with the headline total being invested at cost plus cash;
- the split of that total by portfolio and by currency or market;
- one **combined holdings** table that merges a stock held in several portfolios.

It is built after [Portfolio Cash v1.0](../../portfolio-cash/v1.0/requirements.md), whose balances
it adds up.

## Decisions taken for this slice

All by the owner on 2026-12-13:

- **Content:** summary figures, split by portfolio, split by currency/market, combined holdings.
- **Place:** a section at the top of `/portfolios`, above the cards; no new page or route.
- **Cash is included**, so this slice follows Portfolio Cash v1.0.
- **Headline total = invested at cost + cash**, in THB, with its parts shown under it. Both
  splits include cash as its own part.
- **Rate:** the saved USD→THB rate (the one in the concentration Settings that the page total
  uses today). USD amounts without a rate are left out of THB figures, with a note.
- **Combined holdings rows** link to the stock page; a stock held in two or more portfolios
  expands to show each portfolio's part.

## Actors

- **Investor (owner)** — the signed-in user; sees only their own portfolios, holdings and cash.

## Use Cases

### UC-001

**See the whole picture** — On `/portfolios` the investor sees the total of all their portfolios
(invested at cost plus cash), what it is made of, and the per-currency amounts, before the
per-portfolio cards.

### UC-002

**See where the money is** — The investor sees each portfolio's share of the total and the split
between US stocks, Thai stocks, USD cash and THB cash.

### UC-003

**See everything I hold, once** — The investor sees one row per held stock across all portfolios,
with total shares, average cost, cost and weight, and opens a row to see which portfolios hold it.

## Functional Requirements

### FR-001

The system SHALL show an **Overview** section at the top of `/portfolios`, above the portfolio
cards, whenever the investor has at least one portfolio. It replaces today's header total line.
With no portfolio, the page's empty state is unchanged and no overview shows.

### FR-002

The overview SHALL show these **summary figures**:
- the **Total** in THB (invested at cost + cash), with the parts *Invested at cost* and *Cash* in
  THB under it;
- the amounts in their own currency: US stocks at cost (USD), Thai stocks at cost (THB), USD
  cash and THB cash;
- the counts: portfolios, distinct held stocks and trades.

### FR-003

USD amounts SHALL be converted to THB with the investor's **saved USD→THB rate**, exactly, and
the rate used SHALL be named next to the total ("at ฿34.5281 per USD"). With no saved rate, every
THB figure counts THB amounts only. A note then says USD amounts are left out, with a link that
opens the rate setting. The per-currency figures of [FR-002](#fr-002) always show.

### FR-004

The overview SHALL show the **split by portfolio**: each portfolio's total (invested at cost +
cash, in THB) and its share of the overall Total. It is shown as a ring chart with a table next to
it holding the same figures: portfolio (a link to its page), invested, cash, total and share. A
portfolio whose total is zero is listed in the table at 0.0% and left out of the ring.

### FR-005

The overview SHALL show the **split by currency and market**, with four parts in THB and their
shares of the Total: US stocks, Thai stocks, USD cash and THB cash. It is a ring with a table, as
in [FR-004](#fr-004). With no saved rate, the USD parts show their USD amount and "not counted"
instead of a share.

### FR-006

The overview SHALL show a **combined holdings** table with one row per stock held in any
portfolio. Its columns are:
- ticker (a link to the stock page) and name;
- market;
- total shares;
- average cost (total cost ÷ total shares, in the stock's currency);
- cost in the stock's currency;
- cost in THB;
- **weight**, the row's share of *Invested at cost* in THB.

The rows are sorted by cost in THB, largest first. The columns can be sorted and the table is
paged like the app's other data tables. Each sort and page change is written to the address.

### FR-007

A combined holdings row held in **two or more portfolios** SHALL expand, by a disclosure button,
to one line per portfolio. Each line shows the portfolio's name (a link to the portfolio page),
its shares, its average cost and its cost. A row held in one portfolio names that portfolio and
does not expand.

### FR-008

A stock marked held with unknown amounts and no trades has no portfolio. It SHALL NOT appear in
combined holdings or any figure. When such stocks exist, a note SHALL say how many are not
counted.

### FR-009

Shares of a total SHALL be shown to one decimal place, rounded half up, from exact amounts, as on
the Weights ring and in concentration. The figures and the two splits SHALL agree with the cards:
a portfolio's invested and cash figures equal its card's.

### FR-010

Sorting, paging and expanding a row SHALL send **no request**. The page reads its data once per
visit (`GET /portfolios`, `GET /stocks`, `GET /settings`, all read together).

### FR-011

The two rings SHALL follow the Weights ring conventions of Portfolios v1.2:
- the chart is decorative (`aria-hidden`) and the table next to it carries the same figures;
- the legend and table are the keyboard path;
- the ring chunk loads lazily, and a failed load shows the tables with Try again.

### FR-012

Every new text SHALL be in the English and Thai catalogues. Amounts use the app's number formats
in both languages, and portfolio and stock names are shown as typed.

## Non-Functional Requirements

### NFR-001

**Performance** — The overview is computed and shown in the browser within 200 ms once the data is
loaded, with 50 portfolios, 500 held stocks and 1,000 positions. A sort, page change or expand
redraws within 100 ms.

### NFR-002

**Accuracy** — All sums, conversions and shares use exact decimal arithmetic (the domain BigInt
helpers), with no floats. Money is shown to 2 decimals and average cost to 4, both rounded half
up at display only.

### NFR-003

**Privacy and security** — The slice sends nothing new outside the app. It reads only the signed-in
investor's data through the existing scoped routes, and amounts never reach logs.

### NFR-004

**Accessibility** — WCAG 2.1 AA in light and dark themes, in Thai and English. Figures are text,
not only colour, and each ring has an equivalent table. The disclosure buttons carry
`aria-expanded` and the page is fully operable by keyboard.

### NFR-005

**Usability** — At 360 px the figures stack, the rings sit above their tables, and the holdings
table scrolls in its own box with the ticker pinned. The page never scrolls sideways.

### NFR-006

**Bundle** — The entry chunk stays within its budget (136,000 B gzip). The overview code is in the
`/portfolios` route chunk, and Recharts stays in the lazy ring chunk.

## Constraints

- No API or database change is expected. The overview is computed in the browser from data the API
  already serves, plus the `cash` balances that Portfolio Cash adds to `GET /portfolios`.
- Value is **at cost**; there are no live prices, so there is no market value, gain or loss.
- The existing portfolio cards, the detail pages, and the rate setting and its place are unchanged.

## Out of Scope

- Market value, gains or losses, and performance over time.
- Choosing which portfolios to include (filters or scope) and the search box on this page.
- Exporting the overview, and a CSV of combined holdings.
- Exchange-rate history and per-trade rates (a later exchange-rates slice).
- Splits by sector or other lenses (that is `/concentration`).

## Open Questions

### OQ-1

Resolved (owner, 2026-12-13): a holding's weight is its share of **Invested at cost**
([FR-006](#fr-006)).

### OQ-2

Resolved (owner, 2026-12-13): held-unknown stocks are not listed; a count note only
([FR-008](#fr-008)).
