---
version: 1.0
status: approved
date: 2026-12-13
requires: design.md
builds-on: ../../portfolios/v1.4/ux-design.md
---

# UX/UI Design: Portfolio Overview

As in the earlier slices there are no mockups; this file draws the new Overview section of
`/portfolios`. It adds **no new shadcn component, colour or radius**. It uses `card`, `badge`,
`button`, `collapsible`, `skeleton`, `alert`, `tooltip`, the shared `DataTable` (with
`ColumnsMenu`, `DataTablePagination`, `SortHeader`) and the Weights ring (`PortfolioRing`,
`--chart-1..8`, Other in `muted-foreground`).

Patterns that apply unchanged:

- the [Shared patterns](../../stock-lists/v1.0/ux-design.md#shared-patterns) of Stock Lists;
- the **Money** pattern (`formatMoney`, `$` and `฿`, `tabular-nums`; average cost with 4 places);
- the Weights ring card of Portfolios v1.2 and v1.4:
  - the legend is the keyboard path, and focusing or hovering an entry makes it active with a
    centre readout;
  - the chart is `aria-hidden` inside a `figure`;
  - Other is a Collapsible;
  - the side-by-side layout starts at a 36rem container width (`@container`, `@xl:flex-row`);
  - a failed chunk shows the legend and Try again;
- the portfolio holdings table of Data Tables T-003 (pinned Ticker, sort headers, pages of 50).

## Screens in Scope

- **`/portfolios`, Overview section** — summary, split by portfolio, split by currency/market,
  combined holdings ([FR-001](requirements.md#fr-001)..[FR-011](requirements.md#fr-011)).
  The cards below are unchanged; the header total line is removed.

## Lo-fi Wireframes

### `/portfolios` — page order

<pre>
Portfolios                                        [+ New portfolio]
┌ Overview ───────────────────────────────────────────────────────┐   ← h2, section card
│ Total                                                           │
│ ฿1,284,350.20                    at ฿34.5281 per USD            │   ← text-3xl
│ Invested at cost ฿1,150,000.00 · Cash ฿134,350.20               │
│                                                                 │
│ US stocks $28,400.00   Thai stocks ฿170,560.00                  │   ← own-currency figures (dl)
│ USD cash $310.25       THB cash ฿123,640.00                     │
│ 3 portfolios · 18 held stocks · 142 trades                      │
└─────────────────────────────────────────────────────────────────┘
┌ By portfolio ──────────────────┐ ┌ By currency and market ────────┐  ← two cards side by side
│  (ring)   Dime       52.3 %    │ │  (ring)   US stocks   76.4 %   │     from lg; stacked below
│           Main       31.0 %    │ │           Thai stocks 13.3 %   │
│           Dime THB   16.7 %    │ │           THB cash     9.6 %   │
│                                │ │           USD cash     0.7 %   │
│ Portfolio  Invested  Cash  Total  Share │  Part  Amount  THB  Share │
│ Dime       …         …     …      52.3  │  …                        │
└────────────────────────────────┘ └────────────────────────────────┘
┌ Combined holdings (18) ─────────────────────────── [Columns ▾] ─┐
│ Ticker   Name          Mkt  Shares  Avg cost   Cost      Cost ฿     Weight ↓ │
│ ▸ ADBE   Adobe Inc.    US   15      $506.0000  $7,590.00 ฿262,068.28  22.8 │ ← ▸ = 2+ portfolios
│     Dime     10   $500.0000   $5,000.00                               │ ← expanded lines
│     Main      5   $518.0000   $2,590.00                               │
│   PTT    PTT PCL       TH   1,000   ฿34.5000   ฿34,500.00 ฿34,500.00   3.0 │ ← one portfolio:
│          (Main)                                                       │    name under the ticker
│ …                                                                     │
│ 1–18 of 18                                                            │
└───────────────────────────────────────────────────────────────────────┘
[ portfolio cards grid, unchanged ]
</pre>

- **Layout notes** — The page reads from the whole to the parts: first the total, then where it
  sits, then what it holds, and last the per-portfolio cards. The section is one `<section
  aria-labelledby>` with an h2 "Overview"; each card has its own h3.
- **User flow** — Sort a column: the address gets `sort`/`dir` (`replace`), and the table goes back
  to page 1. Page: `page`. Expand a row: the per-portfolio lines appear under it, and the
  disclosure gets `aria-expanded="true"`. Portfolio names link to `/portfolios/:id`, tickers to
  `/stocks/:id`.
- **Annotations** — Shares, weights and amounts are text in every place. The rings only repeat
  them.

### States

<pre>
No saved rate:
│ Total  ฿304,200.00                                              │
│ ⚠ USD amounts are left out (no USD→THB rate). [Set the rate]    │   ← Alert, links to
│ US stocks $28,400.00 (not counted)   USD cash $310.25 (not counted) │  /concentration with the
By currency: US stocks and USD cash rows show "$… · not counted", with no share and no slice. │  settings dialog opened
Combined holdings: Cost ฿ shows "—" and Weight "—" for US rows, which sort last.

Held-unknown stocks exist:
│ 2 held stocks without amounts are not counted.                  │   ← muted note under the counts

One portfolio only:     "By portfolio" shows one 100.0 % slice and its row (kept, so the layout is stable).
Nothing held, cash only: Combined holdings shows "No stocks held yet." in the card; rings show cash parts.
Total zero (no cash, nothing held): the summary shows ฿0.00, both rings show their empty text
                         "Nothing to split yet", tables are not drawn.
Loading:   the route's HydrateFallback (PageSkeleton), as today.
Ring chunk fails: the tables stay; the ring box shows "The chart couldn't load. [Try again]".
</pre>

## Hi-fi Component Specs

### Overview section

#### Layout

- **Wrapper** — `section aria-labelledby="overview-title"` with `grid gap-4`. The summary is a
  `Card`. The two split cards are a `grid gap-4 lg:grid-cols-2`. The holdings table is a `Card`.
- **Responsive**:
  - 360 px: summary figures in one column, splits stacked, and inside each split card the ring
    above the table (the v1.4 `@xl` rule);
  - `sm`: the own-currency figures in two columns;
  - `lg`: the split cards side by side;
  - holdings: the table scrolls in its own box at every width, with Ticker pinned and Name from
    `sm`.

#### Components

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Section title | `h2` | — | `font-heading text-lg font-semibold` | — |
| Total figure | `p` in `CardContent` | — | `text-3xl font-semibold tabular-nums` | — |
| Rate text | `p` | — | `text-sm text-muted-foreground` | absent with no rate |
| Parts line | `p` | — | `text-sm tabular-nums` | — |
| Own-currency figures | `dl` (`dt` muted, `dd` `tabular-nums font-medium`) | — | `grid gap-x-6 gap-y-1 sm:grid-cols-2` | "(not counted)" suffix in `text-muted-foreground` |
| No-rate note | `Alert` | `default` | — | link `Button variant="link" size="sm"` |
| Split card | `Card` + `CardHeader` (`h3`) + `CardContent @container` | — | `@xl:flex-row` row of ring + legend table | loading ring `Skeleton`, failed ring alert + Try again |
| Split legend table | `table` with caption (sr-only), rows with a swatch `span` (`aria-hidden`) | — | `tabular-nums text-end` on figures | active row `bg-muted` (hover or focus) |
| Portfolio link | `Link` | — | `underline-offset-4 hover:underline` | focus ring |
| Holdings | `DataTable` `tableId="overview"` + `ColumnsMenu` + `DataTablePagination` | — | as the portfolio holdings table | sorted (`aria-sort`), page |
| Disclosure | `Button` | `ghost` / `icon-sm` with `ChevronRight` rotating 90° | `motion-reduce:transition-none` | `aria-expanded`, `aria-controls` the sub-row id, name "Show portfolios of ADBE" |
| Sub-row | `renderSubRow` block (`sticky start-0 w-(--dt-box-width)`) | — | `text-sm text-muted-foreground` grid | — |

#### Accessibility

- **Contrast** — It uses only existing tokens: `foreground`, `muted-foreground` and the chart
  tokens, which are already measured at 3:1 against `--card` (`chart-tokens.test.ts`) and are
  never the only carrier of meaning. It is measured in light, dark, Thai light and Thai dark.
- **ARIA**:
  - each `figure` holds the `aria-hidden` ring and a `figcaption` naming the card;
  - the legend table has a caption;
  - the centre readout speaks once through `aria-live="polite"` (as v1.2);
  - the holdings region is named by its caption "Combined holdings of all portfolios";
  - the disclosure uses `aria-expanded` with `aria-controls`.
- **Keyboard** — Tab moves through the summary link (when shown), then each portfolio link of By
  portfolio (focus makes its slice active), then Columns, the table box, sort headers,
  disclosures and links in row order, and pagination. By currency has no links and no tab stop: its
  table is read in order, and a screen reader finds the same figures there. Enter or Space toggles
  a disclosure, and focus stays on it.

## Thai

- New keys in `portfolios` under `overview.*`:
  - "ภาพรวม", "รวมทั้งหมด", "ลงทุนตามต้นทุน", "เงินสด";
  - "หุ้นสหรัฐ", "หุ้นไทย", "เงินสด USD", "เงินสด THB";
  - "ตามพอร์ต", "ตามสกุลเงินและตลาด", "หุ้นที่ถือรวมทุกพอร์ต", "ไม่ได้นับ";
  - "ที่อัตรา ฿{{rate}} ต่อ USD", the held-unknown note and the empty texts.
- Final wording goes through the `translator-en-th` pass. `USD`, `THB`, tickers and numbers stay
  as they are.

## Design Review

### Heuristics (Nielsen)

| # | Heuristic | Issues Found | Score (1–4) | Resolution |
|---|-----------|--------------|-------------|------------|
| 1 | Visibility of system status | A THB total without a rate silently drops USD | 3 | Alert above the figures, and "not counted" on each USD figure and row |
| 2 | Match with the real world | "Total" could be read as market value | 2 | Parts line says "Invested at cost"; no market wording anywhere |
| 4 | Consistency | Three rings now share one rule | 1 | `foldSlices` shared; same colours and Other behaviour |
| 6 | Recognition over recall | Which portfolios hold a merged stock | 2 | Disclosure per row; one-portfolio rows name it under the ticker |
| 8 | Aesthetic and minimalist design | Overview pushes the cards below the fold | 2 | Order whole → parts; the cards keep their own grid; owner chose top placement |

No unresolved issue at score 3 or 4.

### Accessibility Audit

- **WCAG AA** — only existing tokens; to be measured in the walker states below.
- **Keyboard flow** — as above; disclosure keeps focus; no trap.
- **axe states** — the Overview with all parts; with no rate; held-unknown note; one portfolio;
  cash only; total zero; ring chunk failed; a row expanded; at 360 px. Each in light, dark, Thai
  light and Thai dark.
