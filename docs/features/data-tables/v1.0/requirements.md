---
version: 1.0
status: approved
date: 2026-12-08
source: owner requests 2026-12-08 ("adjust table to use data table (@tanstack/react-table) and can scroll horizontal and fix ticker or name"; "i want to change table all page")
---

# Requirements: Data Tables

Every table in the web app moves onto one shared **data table** built on
`@tanstack/react-table`. Each table scrolls sideways inside its own box, so a page never
scrolls sideways, and its identifying columns stay pinned on the left. The three tables
an investor reads row by row (stocks, portfolio holdings, a stock's transactions) also get a
**Columns** menu to show or hide columns, **more sortable columns**, and **pages of rows**.

## Decisions taken for this slice

Owner answers of 2026-12-08:

- **D-1 All six tables** use the shared data table: the stock table (`/stocks`, `/lists/:id`),
  Lists (`/lists`), Portfolio holdings (`/portfolios/:id`), Transactions (`/stocks/:id`),
  Concentration groups (`/concentration`) and the Import preview (`/import-export`).
- **D-2 Extras on three tables:** the stock table, Portfolio holdings and Transactions get the
  Columns menu, more sortable columns and pagination. Lists, Concentration groups and the Import
  preview get only the engine, the scroll box and pinning.
- **D-3 Table on phones too:** Portfolio holdings and Transactions drop their stacked cards
  below 640 px. Every width shows the scrolling table with its pinned columns.
- **D-4 Pinned columns** (table → pinned):

  | Table | Pinned from 640 px | Pinned below 640 px |
  |---|---|---|
  | Stocks / list stocks | Star, Ticker, Name | Star, Ticker |
  | Lists | Name | Name |
  | Portfolio holdings | Ticker, Name | Ticker |
  | Transactions | Date | Date |
  | Concentration groups | Group | Group |
  | Import preview | Row, Ticker | Row, Ticker |

- **D-5** Approved with the first draft: P-1 export writes every matching row; P-2 page sizes
  25/50/100, default 50, on the device; P-3 the new stock sort orders; P-4 hidden columns per
  device and per table.

Proposed here, **to confirm at this gate**:

- **P-5** Concentration groups and the Import preview keep their current choice of columns per
  width (some columns are hidden below 640 px or 768 px, with a summary line in the first cell).
  D-3 is about the two tables with stacked cards, and these two already have a compact phone form.
- **P-6** Transactions keep their sort and page in the address with their own parameter names
  (`tsort`, `tdir`, `tpage`), so they never clash with anything else on the stock page.
- **P-7** The new sortable columns of Holdings and Transactions follow [FR-021](#fr-021) and
  [FR-026](#fr-026).

## Actors

- **Investor (owner)** — the signed-in user reading their data on a laptop, a tablet or a phone.

## Use Cases

### UC-001

**Scan a wide table** — On any page with a table the investor scrolls it sideways and always sees
which row is which (the pinned columns).

### UC-002

**Show only the columns I use** — On the stock table, Holdings or Transactions the investor hides
columns; each table remembers its own choice on this device.

### UC-003

**Sort by more columns** — The investor sorts stocks by Size, Exchange, Style or Lists, holdings
by Name, Market or Average cost, and trades by Date, Type, Shares, Price or Value.

### UC-004

**Page through long tables** — With 300 stocks or 600 trades the investor reads them a page at a
time, picks 25, 50 or 100 per page, and an address re-opens the same page.

## Functional Requirements

### Shared data table

#### FR-001

Every table listed in D-1 SHALL be rendered by one shared data-table component on
`@tanstack/react-table`. It SHALL keep each table's cells, accessible names, captions,
`aria-sort` values, links, menus and row actions as they are today, except where this document
changes them.

#### FR-002

Each table SHALL scroll horizontally inside its own box when its columns are wider than the box.
No page SHALL scroll horizontally at any width from 360 px up, in English or Thai, in light or
dark theme.

#### FR-003

The columns of D-4 SHALL stay pinned to the left edge of the box while the other columns scroll
under them, at the widths given there. A pinned column that is hidden drops out, and the next
pinned column moves left into its place.

#### FR-004

Pinned cells (header, body, sub-rows) SHALL have an opaque background that follows the row's
state (default, hover, error tint in the Import preview) in both themes, so no scrolled text
shows through. When the box is scrolled away from its start, the last pinned column SHALL show a
visible divider on its right edge.

#### FR-005

A pinned text column that can be long (Name) SHALL have a bounded width (truncated with the full
text in `title`), so on a 640–1024 px screen the pinned area never takes more than half the box.

#### FR-006

Where a table's header already stays on screen during vertical scroll (the Import preview), the
pinned header cells SHALL stay on top of both the scrolled header and the pinned body cells.

#### FR-007

Rows that open or expand something keep doing so: a stock row opens the stock; a concentration
group still expands to its stocks, and the expanded part stays readable while the box is scrolled
(its content is pinned with the first column).

### Columns menu (stock table, Holdings, Transactions)

#### FR-008

A **Columns** menu beside each of these tables SHALL list its hideable columns as checkbox items
with their names, then **Reset columns**. Hideable columns:

- Stocks / list stocks: Name, Market, Exchange, Sector, Held, Size, Style, and Lists (`/stocks`
  only).
- Holdings: Name, Market, Average cost, Cost basis, Weight.
- Transactions: Portfolio (when shown), Price, Fee, Value, Note.

The always-shown columns are not listed. For the stock table these are Star, Ticker and the row
action; for Holdings, Ticker and Shares; for Transactions, Date, Type, Shares and the actions.

#### FR-009

Each table SHALL remember its hidden columns on the device under its own id (`stocks`, `list`,
`holdings`, `transactions`). Hiding a column SHALL NOT change the sort, filters, address, row
count or exported files. Hiding the current sort column keeps that sort. A stored id that names
an unknown column SHALL be ignored.

### Pagination (stock table, Holdings, Transactions)

#### FR-010

Below each of these tables a pagination bar SHALL show the range and the total (`51–100 of 312`),
a **Rows per page** select (25, 50, 100), the page line (`Page 2 of 7`) and **First / Previous /
Next / Last** buttons. A button that cannot move SHALL be disabled. When everything fits on one
page, the bar shows only the count line.

#### FR-011

Rows per page SHALL default to 50, be remembered on the device and be shared by all three tables.

#### FR-012

The current page SHALL be in the address, 1-based and written with `replace`. Page 1 is not
written. The parameter is `page` on `/stocks`, `/lists/:id` and `/portfolios/:id`, and `tpage` on
`/stocks/:id` (P-6). A value that is not a positive whole number SHALL be dropped with one note and
the address not rewritten. A page past the last SHALL show the last page with a note, unless the
rows dropped because of the investor's own action ([FR-015](#fr-015)).

#### FR-013

A change of search, filters, sort, rows per page or (Transactions) the portfolio picker SHALL go
back to page 1.

#### FR-014

Changing page SHALL move focus to the table box and SHALL send no request.

#### FR-015

When a row leaves the view through the investor's action (unstar on a favorites view, remove from
a list, delete a trade), the existing focus rules still apply within the page. If the page becomes
empty, the previous page is shown and the address follows it with no note; focus goes to the
nearest row control, else the heading of the table's section.

#### FR-016

Export and copy on the stock tables SHALL keep writing every row that matches the search and
filters, in table order, not only the current page.

### Stock table

#### FR-017

The stock table's sort SHALL stay in the address (`sort`, `dir`) and use the existing
`sortStocks` rules (exact held compare, ticker then id tie-break, rows with no value last in both
directions).

#### FR-018

Exchange, Size, Style and Lists SHALL become sortable:

- **Exchange** — by exchange code, case-insensitive.
- **Size** — by the lens order `Mega, Large, Mid, Small, Micro`; ascending is Mega first.
- **Style** — by the lens order `Growth, Value, Dividend, Quality`.
- **Lists** — by the number of lists; ascending is fewest first. On `/stocks` only.

`sort=lists` on `/lists/:id` is an unknown sort there: the default sort and one note.

### Lists table

#### FR-019

`/lists` SHALL keep its single order (name ascending) and its row menu; Name is pinned.

### Portfolio holdings

#### FR-020

Below 640 px `/portfolios/:id` SHALL show the table (no stacked cards). Ticker is pinned, and
Name is pinned from 640 px.

#### FR-021

Name, Market and Average cost SHALL become sortable through the existing `sort` / `dir`
parameters (P-7). Name and Market compare case-insensitively. Average cost compares exactly, as a
decimal, and an unknown average cost goes last in both directions. Ties go to ticker. A new text
column starts ascending and a new number column starts descending, as the existing columns do.

### Transactions

#### FR-022

Below 640 px the Transactions section SHALL show the table (no stacked list). Date is pinned.

#### FR-023

The default order SHALL stay the API's order: newest first, by date, then time, then the
order of entry.

#### FR-024

Date, Type, Shares, Price and Value SHALL become sortable through `tsort` / `tdir` (P-6, P-7). The
default sort (Date, newest first) is not written. A bad value is dropped with one note.

#### FR-025

The portfolio picker, the Add trade button, the row menus and the Undo toast keep working on the
paged, sorted table. After a save, focus goes to the saved trade's menu. If that trade is on
another page, the table moves to that page first.

#### FR-026

Sort rules for Transactions (P-7): Date by date, then time (no time sorts before any time on the
same date), then order of entry. Type is Buy before Sell ascending. Shares, Price and Value
compare exactly, as decimals. Ties use the default order. A new column starts descending, except
Type, which starts ascending.

### Language

#### FR-027

Every new text (Columns, Reset columns, Rows per page, range and page lines, button names, notes)
SHALL come from the catalogues in English and Thai and pass the literal scan. Numbers stay
`en-US` with Arabic digits.

## Non-Functional Requirements

### NFR-001

**Performance** — A sort, page or page-size change SHALL render in under 200 ms (p95, jsdom)
for 1,000 stocks, 1,000 trades and 300 holdings, and SHALL send no request.

### NFR-002

**Bundle** — `@tanstack/react-table` SHALL NOT be in the entry chunk. It loads with the route
chunks that use it, adds at most 15 KB gzip to them, and its version is pinned exactly.

### NFR-003

**Accessibility** — WCAG 2.2 AA in light and dark, English and Thai, on every table:

- axe passes on the scrolled and paged tables, the Columns menu and the pagination bar.
- Each scroll box can be reached by keyboard.
- Pinned cells never hide a focus ring.
- A row action that is scrolled out of view is scrolled into view when it gets focus.

### NFR-004

**Responsive** — At 360, 640, 768 and 1280 px: no page-level horizontal scroll; pinned columns
follow D-4; pagination bars and Columns menus wrap without clipping.

### NFR-005

**No regression** — Existing tests keep their meaning. A test that checks a behaviour this
slice removes on purpose is listed in a retired-ids table with its replacement: the stacked
cards of Holdings (TC-C-1935) and Transactions, and the hard-coded sticky classes.

## Constraints

- Stack as in `CLAUDE.md`: React 19, Vite, Tailwind v4, shadcn/ui, React Router data mode. No new
  state library.
- `@tanstack/react-table` 9.x (latest stable 9.3.1): the v9 feature API (`tableFeatures`,
  `columnPinningFeature`, `columnVisibilityFeature`, `rowPaginationFeature`, logical
  `start`/`end` pinning).
- Sort, filters and page live in the address; hidden columns and rows per page live on the device.
- No API or database change.

## Out of Scope

- Columns menu, pagination or new sorts on Lists, Concentration groups and the Import preview.
- Column resizing, reordering, user-chosen pinning, right-pinned columns.
- A header that stays on screen during vertical scroll on tables that do not have one today.
- Row selection, bulk actions, multi-column sort.
- Saving column or page-size choices to the account.
- Server-side pagination.
