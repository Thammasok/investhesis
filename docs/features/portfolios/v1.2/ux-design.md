---
version: 1.2
status: approved
date: 2026-12-09
requires: design.md
builds-on: ../v1.1/ux-design.md
---

# UX/UI Design: Portfolio Weights Ring and Trade List

As in the earlier slices, there are no mockups (`.claude/design/` does not exist in this repo).
This slice adds one panel to the portfolio page and draws only that. **One new shadcn
component**, `chart` (Recharts, lazy chunk, [design ADR-004](design.md#key-decisions)). Everything
else is installed already: `card`, `button`, `skeleton`, `alert`, `collapsible`, `table` and the
shared data table. The only new colours are the chart tokens `--chart-6..8`; `--chart-1`, `-4` and
`-5` are retuned in light ([OQ-1](requirements.md#oq-1)).

Patterns that apply unchanged:

- the [Shared patterns](../../stock-lists/v1.0/ux-design.md#shared-patterns) of Stock Lists
  (focus, contrast rule, `motion-reduce:animate-none` on every spinner and skeleton);
- the **Money** pattern of Holdings and Concentration (`formatMoney` / `formatUnitMoney`, 4
  decimals for prices, `$` / `฿`);
- the **streamed section** pattern of the thesis log and the stock page's Transactions card
  (skeleton of three bars, an `Alert` with Retry, the last list kept while a re-read runs);
- the **data table** of Data Tables v1.0 (`ColumnsMenu` in the card actions, `DataTable` in its own
  scroll box, `DataTablePagination`, pinned columns, `aria-sort`).

## Screens in Scope

- **Portfolio page `/portfolios/:id`**: a new **Weights and trades panel** between the page header
  and the filter toolbar ([FR-001](requirements.md#fr-001)). It has two cards:
  - **Ring card**: the donut, the centre readout, the legend, Other, the notes
    ([FR-002](requirements.md#fr-002) to [FR-008](requirements.md#fr-008)).
  - **Trades card**: every trade of the portfolio on the data table
    ([FR-009](requirements.md#fr-009) to [FR-012](requirements.md#fr-012)).
- **Stock page `/stocks/:id#transactions`**: the landing from a trade row. The Transactions card
  takes focus and starts with the portfolio picked ([OQ-3](requirements.md#oq-3)). No visual
  change.

## Lo-fi Wireframes

### Portfolio page, 1024 px and wider

<pre>
┌ Sidebar ┬─────────────────────────────────────────────────────────────────────────┐
│         │ Portfolios › Dime USD                                                    │
│         │ Dime USD                                           [✎ Edit] [⋯]         │
│         │ USD · 5 stocks held · Cost $12,400.00 ≈ ฿421,600.00                      │
│         │                                                                          │
│         │ ┌ Weights ──────────────────────┐ ┌ Trades  42 ───────── [Columns ▾] ┐  │
│         │ │        ╭───────────╮          │ │ Date ▾      │Stock│Type│Shares│…│  │
│         │ │      ╱   ฿421,600   ╲         │ │─────────────┼─────┼────┼──────┼─│  │
│         │ │     │   5 stocks     │        │ │ 1 Dec 2026  │NVDA │Buy │  10  │…│  │
│         │ │      ╲             ╱          │ │ 10:30       │     │    │      │ │  │
│         │ │        ╰───────────╯          │ │ 28 Nov 2026 │AAPL │Sell│   5  │…│  │
│         │ │ ■ NVDA  NVIDIA Corp    41.2 % │ │ …                                │  │
│         │ │ ■ AAPL  Apple Inc.     22.0 % │ │                                  │  │
│         │ │ ■ MSFT  Microsoft      18.3 % │ │ 1–25 of 42   Rows [25▾]  ‹ 1/2 › │  │
│         │ │ ■ …                           │ └──────────────────────────────────┘  │
│         │ │ ▸ Other (4 stocks)      6.1 % │                                       │
│         │ │ Left out: no USD/THB rate: …  │                                       │
│         │ └───────────────────────────────┘                                       │
│         │ [ Search…        ] [Filters] 5 stocks              [See concentration]  │
│         │ ┌ Holdings table (unchanged) ─────────────────────────────────────────┐ │
</pre>

- **Layout notes**: `grid gap-6 lg:grid-cols-5`. The ring card takes `lg:col-span-2` and the
  trades card `lg:col-span-3`. The cards are as tall as their content (`items-start`), so a long
  legend does not stretch the trades card and a full page of trades does not stretch the ring
  card.
- **Annotations**:
  - The ring is 256 px across, centred, with the legend under it (not beside it), because at
    1024 px with the sidebar open the card is about 300 px wide.
  - The centre shows the total, or the active slice.
  - The legend is an ordered list in slice order. Each stock row is a link with a colour swatch,
    the ticker in medium weight, the name truncated, and the weight right-aligned in
    `tabular-nums`.

### Portfolio page, 640–1023 px

<pre>
│ ┌ Weights ──────────────────────────────────────────────┐ │
│ │   ╭─────────╮     ■ NVDA  NVIDIA Corp          41.2 % │ │
│ │  │ ฿421,600 │     ■ AAPL  Apple Inc.           22.0 % │ │
│ │  │ 5 stocks │     ■ MSFT  Microsoft            18.3 % │ │
│ │   ╰─────────╯     ▸ Other (4 stocks)            6.1 % │ │
│ └───────────────────────────────────────────────────────┘ │
│ ┌ Trades  42 ───────────────────────────── [Columns ▾] ─┐ │
│ │ (data table, sideways scroll in its own box)          │ │
│ └───────────────────────────────────────────────────────┘ │
</pre>

- **Layout notes**: the cards stack. The full-width ring card puts the legend **beside** the ring
  (`sm:flex-row`, ring 224 px, legend `flex-1 min-w-0`).

### Portfolio page, 360 px

<pre>
┌ Weights ─────────────────┐
│       ╭─────────╮        │
│      │ ฿421,600 │        │
│      │ 5 stocks │        │
│       ╰─────────╯        │
│ ■ NVDA  NVIDIA…   41.2 % │
│ ■ AAPL  Apple…    22.0 % │
│ ▸ Other (4)        6.1 % │
└──────────────────────────┘
┌ Trades  42  [Columns ▾] ─┐
│ Date ▾  │Stock│ ⇢ scroll │
│ …                         │
│ 1–25 of 42   ‹ 1/2 ›      │
└──────────────────────────┘
</pre>

- **Layout notes**: the ring is 224 px (`size-56`) and the legend sits under it. Only Date is
  pinned below 640 px (Stock is pinned from `sm`). The page itself never scrolls sideways
  ([NFR-005](requirements.md#nfr-005)).

### Ring card states

<pre>
 Active slice (pointer on NVDA, or focus on its legend row)
 ┌ Weights ─────────────────────┐
 │        ╭───────────╮         │   the NVDA slice is drawn 6 px further out
 │      ╱    NVDA     ╲         │   centre: ticker / weight / cost in THB
 │     │    41.2 %     │        │
 │      ╲  ฿173,700   ╱         │
 │ ■ NVDA  NVIDIA Corp   41.2 % │◀ row tinted bg-muted
 └──────────────────────────────┘

 Other open                          Loading the ring chunk       Chunk failed
 │ ▾ Other (4 stocks)     6.1 %  │   │   ╭ ─ ─ ─ ─ ╮   │          │ ⚠ The chart could not load.│
 │     AMD    2.4 %              │   │  (skeleton disc) │          │   [Try again]              │
 │     INTC   1.6 %              │   │   ╰ ─ ─ ─ ─ ╯   │          │ ■ NVDA … 41.2 %  (legend   │
 │     QCOM   1.2 %              │   │ ■ NVDA … 41.2 %  │          │   stays)                   │
 │     TXN    0.9 %              │                                  

 No weights (all USD, no rate)       Nothing held (all sold)
 │ ⓘ No weights: these USD stocks │   │ Nothing held in this        │
 │   need a USD/THB rate:         │   │ portfolio.                  │
 │   AAPL, MSFT                   │   │ Its trades are listed        │
 │   (no ring, no legend)         │   │ alongside.                  │
</pre>

### Trades card states

<pre>
 Loading                              Failed                               Empty list
 ┌ Trades ──────────────┐            ┌ Trades ─────────────────────────┐   (not reachable: the card
 │ ▬▬▬▬▬                │            │ ⚠ Trades could not load. [Retry]│    shows only when the
 │ ▬▬▬▬▬▬▬▬▬▬▬▬▬▬       │            └─────────────────────────────────┘    portfolio has trades; a
 │ ▬▬▬▬▬▬▬▬             │                                                   race to 0 shows "No trades
 └──────────────────────┘                                                   in this portfolio.")
</pre>

- **User flow**:
  1. The page opens with the header, the ring, the holdings table and the trades skeleton.
  2. The trades arrive in place.
  3. Sort a column, then page through. The address gains `tsort`/`tdir`/`tpage`.
  4. Click a stock in the list. The stock page opens with its Transactions card focused, filtered
     to this portfolio.
  5. Press Back to return, with the same sort and page.
- **Error flow**: the trades fail to load and the card shows an alert. Retry re-reads, and the
  skeleton does not flash, because the alert stays until the new answer arrives.

## Hi-fi Component Specs

### Spec: Panel

#### Layout

- **Wrapper**: `<div className="grid items-start gap-6 lg:grid-cols-5">` directly in the page's
  `section.space-y-6`, after `PageHeader`.
- **Responsive**: one column below `lg`, 2 + 3 fifths from `lg` (1024 px).

### Spec: Ring card

#### Layout

- **Wrapper**: `Card` with `aria-labelledby={titleId}` and `lg:col-span-2`. `CardHeader` holds a
  `CardTitle` wrapping an `h2` "Weights" (`tabIndex={-1}`) and a `CardDescription` "At cost, in
  THB".
- **Body**: `CardContent className="flex flex-col items-center gap-4 sm:flex-row sm:items-start lg:flex-col lg:items-stretch"`.
- **Figure**: `<figure aria-labelledby={titleId} aria-describedby={summaryId} className="relative size-56 shrink-0 sm:size-56 lg:size-64 lg:self-center">`.
  It holds the lazy ring, which fills it, and the centre readout, absolutely centred
  (`pointer-events-none absolute inset-0 grid place-content-center text-center`).

#### Components

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Ring | `ChartContainer` + Recharts `PieChart`/`Pie` | n/a | `aspect-square size-full`; `innerRadius="62%"`, `outerRadius="90%"`, active `+6px`, `paddingAngle={1}`, `stroke="var(--card)"`, `strokeWidth={2}` | default; active (raised); reduced motion = no animation |
| Slice colours | n/a | n/a | slices 1–8 `var(--chart-1)`…`var(--chart-8)`, Other `var(--muted-foreground)` | n/a |
| Centre total | n/a (text) | n/a | first line `font-heading text-lg font-semibold tabular-nums`, second line `text-xs text-muted-foreground` | total; active slice (ticker / weight / THB cost) |
| Centre live region | n/a | n/a | `sr-only` `aria-live="polite"` sibling, written only on an active change | n/a |
| Summary | n/a | n/a | `sr-only` `<p id={summaryId}>` "Weights of 5 stocks at cost. Largest: NVDA 41.2 %." | n/a |
| Legend | `<ol>` | n/a | `w-full min-w-0 space-y-0.5 text-sm` | n/a |
| Legend stock row | `Link` (react-router) | n/a | `flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-muted focus-visible:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 outline-none data-[active=true]:bg-muted` | default, hover, focus, active |
| Swatch | `<span aria-hidden>` | n/a | `size-3 shrink-0 rounded-sm` + `style={{ background: 'var(--chart-N)' }}`; Other `bg-muted-foreground` | n/a |
| Ticker / name / weight | n/a | n/a | ticker `font-medium`; name `truncate text-muted-foreground`; weight `ms-auto tabular-nums` | n/a |
| Other row | `Collapsible` + `CollapsibleTrigger asChild` → `Button` | `ghost` / `sm` | `h-auto w-full justify-start gap-2 px-2 py-1.5 font-normal`, chevron `transition-transform data-[state=open]:rotate-90 motion-reduce:transition-none` | closed, open, hover, focus, active |
| Other members | `CollapsibleContent` → `<ul>` | n/a | `ms-7 space-y-0.5 text-sm`; each `Link` as a stock row without a swatch | n/a |
| Left-out note | `<p role="note">` | n/a | `text-sm text-muted-foreground` with `InfoIcon` `size-4` | n/a |
| No weights / nothing held | `<p>` in place of the figure | n/a | `py-8 text-center text-sm text-muted-foreground` | n/a |
| Ring skeleton | `Skeleton` | n/a | `size-full rounded-full motion-reduce:animate-none`, `aria-hidden`; the figure carries `aria-busy="true"` | loading |
| Chunk error | `Alert` | default | `TriangleAlertIcon`; `AlertDescription className="flex flex-wrap items-center gap-2"`; `Button variant="outline" size="sm"` "Try again" | error |
| Tooltip (pointer only) | `ChartTooltip` with custom content | n/a | the shadcn tooltip box (`rounded-lg border bg-background px-2.5 py-1.5 text-xs shadow-xl`): ticker + name, weight, THB cost | hover |

#### Accessibility

- **Contrast**:
  - Slice colours are ≥ 3:1 against `--card` in each scheme (the target of the
    retuned/added tokens, measured by the E2E contrast helper). Other uses `--muted-foreground`
    (≥ 4.5:1 already).
  - Legend text is `foreground` / `muted-foreground` on `card` or `muted` (measured AA in the
    earlier suites).
  - The 2 px `--card` stroke separates neighbouring slices, so slice-to-slice contrast is not
    relied on.
- **ARIA roles**:
  - `figure` named by the card title and described by the summary. The Recharts SVG is
    `aria-hidden="true"` (`ChartContainer` wrapper) and has no tab stop (`rootTabIndex={-1}`).
  - The legend is an `ol` with links. Other is a `button` with `aria-expanded` and
    `aria-controls`, named "Other, 4 stocks, 6.1 %".
  - A stock link's accessible name is "NVDA, NVIDIA Corporation, 41.2 %".
- **Keyboard navigation**:
  - Tab moves through the legend links in slice order, then Other, then its open members.
  - Focus on an entry makes its slice active, and the centre readout and live region follow. Blur
    returns the centre to the total.
  - Enter on a link opens the stock page (`#position`). Enter or Space on Other toggles it.
  - No focus trap.

### Spec: Trades card

#### Layout

- **Wrapper**: `Card` with `aria-labelledby={titleId}`, `lg:col-span-3` and `min-w-0` (so the
  table box can scroll inside a grid cell).
- **Header**: like the stock page's Transactions card. `CardTitle` has the `h2` "Trades" and a
  muted count "42 trades" once loaded. `CardAction` has the `ColumnsMenu`, only when loaded and
  non-empty.
- **Body**: `CardContent className="space-y-3"`, then `DataTable` (`tableId: 'portfolioTrades'`,
  caption sr-only "Trades of Dime USD"), then `DataTablePagination`.

#### Components

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Date column (pinned, not hideable) | `SortHeader` + cell | n/a | `whitespace-nowrap`; time on a second line `text-xs text-muted-foreground` | sorted asc/desc (`aria-sort`) |
| Stock column (pinned from `sm`, not hideable) | `SortHeader` + `Link` | n/a | `font-medium underline-offset-4 hover:underline`; 104 px | hover, focus |
| Name | plain head | n/a | `max-w-48 truncate text-muted-foreground` with `title` | n/a |
| Type | `SortHeader` + `Badge` | `outline` (Buy), `secondary` (Sell) | the stock page's type cell | n/a |
| Shares, Price, Value | `SortHeader` | n/a | `text-end tabular-nums` | sorted |
| Fee, Note | plain head | n/a | Fee `text-end tabular-nums`, "—" when empty; Note `max-w-56 truncate` with `title` | n/a |
| Columns menu | `ColumnsMenu` | `outline` / `sm` | as in Data Tables | open, closed |
| Pagination | `DataTablePagination` | n/a | as in Data Tables; count only when everything fits | n/a |
| Skeleton | `Skeleton` ×3 | n/a | `h-4 w-[30%]`, `w-[90%]`, `w-[60%]`, `motion-reduce:animate-none`; wrapper `aria-busy="true"` + sr-only "Loading trades" | loading |
| Load error | `Alert` | default | same as the stock page: message + `Button outline sm` Retry, `aria-disabled` + spinner while re-reading | error, retrying |

#### Accessibility

- **ARIA roles**: the table box is the data table's `role="region"` named by its caption. Sort
  headers are buttons inside `th` with `aria-sort` on the `th`. The Stock link is named by its
  ticker. The row is not clickable as a whole.
- **Keyboard navigation**: the card header (Columns), then the sort buttons in column order,
  then each Stock link row by row, then the pagination controls. After a page change focus goes
  to the table box and the page is announced (the shared pagination behaviour).
- **Landing on the stock page**: the Transactions card's `h2` gets focus once on `#transactions`.
  Its picker shows the carried portfolio when the stock spans 2+ portfolios.

## Responsive summary

| Width | Panel | Ring | Legend | Trades |
|---|---|---|---|---|
| < 640 px | stacked | 224 px, centred | under the ring | Date pinned, sideways scroll in its box |
| 640–1023 px | stacked | 224 px, left | beside the ring | Date + Stock pinned |
| ≥ 1024 px | 2/5 + 3/5 | 256 px, centred | under the ring | Date + Stock pinned |

## Thai

- New keys in `portfolios`:
  - `ring.title` "สัดส่วน"
  - `ring.description` "ตามต้นทุน เป็นบาท"
  - `ring.summary` "สัดส่วนของ {{count}} หุ้นตามต้นทุน มากที่สุด: {{ticker}} {{weight}}"
  - `ring.centreStocks_other` "{{count}} หุ้น"
  - `ring.other_other` "อื่น ๆ ({{count}} หุ้น)"
  - `ring.leftOut` "ไม่รวม (ไม่มีอัตรา USD/THB): {{tickers}}"
  - `ring.noWeights`, `ring.nothingHeld` "พอร์ตนี้ไม่มีหุ้นที่ถืออยู่"
  - `ring.loadFailed`, `ring.retry`
  - `trades.title` "รายการซื้อขาย"
  - `trades.count_other` "{{count}} รายการ"
  - `trades.caption`, `trades.loading`, `trades.loadFailed`, `trades.empty`
  - `trades.columns.{date,stock,name,type,shares,price,fee,value,note}`
- English has `_one`/`_other`, Thai `_other` only. Final wording goes through the
  `translator-en-th` pass in the web task.
- Tickers, `USD`/`THB` and `%` stay as they are in both languages. Numbers stay `en-US`. Dates use
  `formatDay` (Thai month names, CE years).
- In Thai the legend names may be longer. The name column truncates, and the ticker and weight
  never wrap.

## Design Review

### Heuristics (Nielsen)

| # | Heuristic | Issues Found | Score (1–4) | Resolution |
|---|-----------|--------------|-------------|------------|
| 1 | Visibility of system status | The trades stream in after the page; an empty-looking card could read as "no trades" | 2 | The skeleton with a busy state and sr-only text, and the "Trades" title without a count until loaded |
| 2 | Match with the real world | "Weight" could be read as market weight | 3 | "At cost, in THB" sits under the card title, and the summary says "at cost" |
| 4 | Consistency and standards | The trade list could drift from the stock page's | 2 | Same cells (`useRowText`), same sort rules, same `tsort/tdir/tpage` names, same Columns menu and pages |
| 6 | Recognition rather than recall | Colour-only slices are hard to map | 3 | The legend carries ticker, name and % as text; the active state links legend and slice both ways |
| 7 | Flexibility and efficiency | Reaching a trade's edit means finding it again on the stock page | 2 | The link opens `#transactions` with the portfolio picked |
| 8 | Aesthetic and minimalist design | Up to N slices is noise | 2 | Top 8 + Other, and Other's members are behind a disclosure |
| 9 | Help users recover from errors | A chunk failure could blank the card | 2 | The legend stays; Try again reloads only the drawing |
| 10 | Help and documentation | Why some USD stocks are missing | 1 | The left-out note names them and the reason |

No unresolved issue at score 3 or 4: each score-3 issue has its resolution in the specs above.

### Accessibility Audit

- **WCAG AA**:
  - Text uses only existing tokens (pass).
  - Slice colours must reach ≥ 3:1 on `--card` (1.4.11). Today's light `--chart-1/4/5` fail and
    are retuned in the web task, and the E2E contrast check measures all nine in both schemes.
  - Colour is never the only carrier (1.4.1): every figure is in the legend text.
- **Keyboard flow**: confirmed in the specs above. The SVG has no tab stop and the legend is the
  path ([design ADR-005](design.md#key-decisions)). The Other disclosure is a native button.
- **Reduced motion**: Recharts `isAnimationActive={false}`, the chevron has no transition, and
  the skeletons have no pulse.
- **axe**: new states join an a11y walker in light, dark, Thai light and Thai dark:
  - ring with Other open;
  - a slice active through the legend;
  - no weights;
  - nothing held;
  - chunk failed;
  - trades loading;
  - trades failed;
  - trades on page 2 with a column hidden.
