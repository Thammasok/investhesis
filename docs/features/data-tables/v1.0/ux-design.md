---
version: 1.0
status: approved
date: 2026-12-08
requires: design.md
---

# UX/UI Design: Data Tables

As in the earlier slices there are no mockups. The tables build on the theme tokens in
`apps/web/src/index.css` and the installed `ui/` components. **No new shadcn component, colour
token or radius.** This slice uses `table` (its parts), `button`, `dropdown-menu`, `select` and
`card`, plus the lucide icons `Columns3Icon`, `RotateCcwIcon`, `ChevronsLeftIcon`,
`ChevronLeftIcon`, `ChevronRightIcon` and `ChevronsRightIcon`.

Patterns that apply unchanged:

- the [Shared patterns](../../stock-lists/v1.0/ux-design.md#shared-patterns) of Stock Lists:
  page header and focus, toasts and the contrast rule;
- the toolbar, result line, address notes and Export menu of
  [Search, Filter and Export](../../search-filter-export/v1.0/ux-design.md);
- every cell, badge, menu and dialog that the six tables already show. This slice changes how
  they are laid out, not what they are.

## Screens in Scope

- **Shared data table** — the scroll box, pinned cells, divider and focus handling, on all six
  tables ([FR-001](requirements.md#fr-001)–[FR-007](requirements.md#fr-007)).
- **Table bar** with the **Columns** menu — stocks, holdings, transactions
  ([FR-008](requirements.md#fr-008), [FR-009](requirements.md#fr-009)).
- **Pagination bar** — stocks, holdings, transactions
  ([FR-010](requirements.md#fr-010)–[FR-015](requirements.md#fr-015)).
- **`/stocks`, `/lists/:id`** — new sortable headers ([FR-018](requirements.md#fr-018)).
- **`/portfolios/:id`** — table at every width, new sortable headers
  ([FR-020](requirements.md#fr-020), [FR-021](requirements.md#fr-021)).
- **`/stocks/:id` Transactions** — table at every width, sortable headers, bar and pages
  ([FR-022](requirements.md#fr-022)–[FR-026](requirements.md#fr-026)).
- **`/lists`, `/concentration`, `/import-export`** — scroll box and pinned columns only.

## Lo-fi Wireframes

### Shared data table: at rest and scrolled

<pre>
 at rest (scrollLeft = 0)                         scrolled (scrollLeft > 0)
┌────┬────────┬──────────────────┬────────┬───   ┌────┬────────┬──────────────────┃──────┬──────┬───
│ ★⇅ │ Ticker⇅│ Name ⇅           │ Market⇅│ Ex  │ ★⇅ │ Ticker⇅│ Name ⇅           ┃Held ⇅│ Size⇅│ St
├────┼────────┼──────────────────┼────────┼───   ├────┼────────┼──────────────────┃──────┼──────┼───
│[★] │ AAPL   │ Apple Inc.       │ US     │ NA  │[★] │ AAPL   │ Apple Inc.       ┃ Held │ Mega │ Gr
│[☆] │ CPALL  │ CP All Public Co…│ TH     │ SE  │[☆] │ CPALL  │ CP All Public Co…┃  —   │ Large│ Va
└────┴────────┴──────────────────┴────────┴───   └────┴────────┴──────────────────┃──────┴──────┴───
 └──────── pinned (opaque) ───────┘ scrolls →      divider + soft shadow ───────────┘ columns slide under
</pre>

- **Layout notes**
  - **The box:** a rounded, bordered box that scrolls sideways. The page itself never does.
  - **Pinned area:** the pinned columns are part of the same table rows. A row hover lights the
    pinned and scrolling cells alike.
  - **The divider:** it appears only once the box is scrolled, so the table at rest looks as it
    does today.
- **User flow**
  - **Mouse:** scroll with the trackpad, Shift + wheel or the scrollbar.
  - **Keyboard:** Tab moves through the links and buttons in the rows. When one is hidden under
    the pinned area or beyond the right edge, the box scrolls it into view clear of the pinned
    columns ([NFR-003](requirements.md#nfr-003)).
- **Annotations** — A long Name is cut with an ellipsis, and the full name is in `title` and in
  the link's accessible name.

### Phone, 360 px

<pre>
┌──────────────────────────────┐
│ Stocks                       │
│ [Search…        ] [Filters]  │
│ 37 stocks         [Columns ▾]│
│┌────┬────────┃──────────────┐│
││ ★⇅ │ Ticker⇅┃ Name ⇅       ││   Name scrolls on phones
│├────┼────────┃──────────────┤│   (Star + Ticker pinned)
││[★] │ AAPL   ┃ Apple Inc.   ││
││[☆] │ CPALL  ┃ CP All Publ… ││
│└────┴────────┃──────────────┘│
│ 1–25 of 37      Rows [25 ▾]  │
│ Page 1 of 2   [«][‹][›][»]   │
└──────────────────────────────┘
</pre>

- **Layout notes** — The pagination bar wraps onto two lines. Holdings pins only Ticker on a
  phone. Transactions pins Date at every width.

### Table bar and Columns menu

<pre>
 /stocks                                                    ┌──────────────────────────┐
 37 stocks · Favorite: Yes                   [▥ Columns ▾] ─▶│ Show columns             │
┌──────────────────────────────────────────────────────────┐ │ [✓] Name                 │
│ table box                                                │ │ [✓] Market               │
                                                             │ [ ] Exchange             │
                                                             │ [✓] Sector               │
                                                             │ [✓] Held                 │
                                                             │ [✓] Size                 │
                                                             │ [ ] Style                │
                                                             │ [✓] Lists                │
                                                             │ ─────────────────────    │
                                                             │ ↺ Reset columns          │
                                                             └──────────────────────────┘
</pre>

- **Layout notes**
  - **Where the bar sits:** directly above the box, right-aligned. On `/stocks` and `/lists/:id`
    the result line stays in the filter toolbar as it is today (decided in T-002: moving it would
    have changed the toolbar's tab order and its tests for no gain), so the bar holds the Columns
    button alone. On `/portfolios/:id` the bar sits above the table. On `/stocks/:id` the
    Columns button joins the Transactions card actions, before the portfolio picker and Add
    trade.
  - **Phones:** the result line and the button wrap, with the button kept at the end.
- **User flow**
  - **Ticking a column:** shows or hides it at once. The menu stays open, so several columns can
    change in one visit.
  - **Reset columns:** shows every column again and keeps the menu open.
  - **Closing:** Escape or a click outside. Focus returns to the Columns button.
- **Annotations** — Always-shown columns are not listed ([FR-008](requirements.md#fr-008)). If
  every listed column is hidden, the table shows the always-shown ones.

### Pagination bar

<pre>
 51–100 of 312                          Rows per page [50 ▾]   Page 2 of 7   [«] [‹] [›] [»]

 fits on one page:
 37 stocks                                (no controls)
</pre>

- **Layout notes**
  - **From 640 px:** one line, the count on the left and the controls on the right.
  - **Below 640 px:** the line wraps. The count and Rows per page go first, the page line and
    buttons second.
  - **Fits on one page:** only the count is shown, in the same words as the range line's total
    (`37 stocks`, `12 holdings`, `8 trades`).
- **User flow**
  - **Changing page:** focus moves to the table box, whose name is the table's caption. A polite
    status says `Page 2 of 7`.
  - **Rows per page:** a change goes to page 1. Focus stays on the select.
  - **Disabled buttons:** First and Previous on page 1, Next and Last on the last page.
- **Annotations** — The range uses an en dash and `en-US` digits in both languages
  ([FR-027](requirements.md#fr-027)).

### Address notes for the page

<pre>
 ⓘ "abc" is not a page number, so the first page is shown.
 ⓘ Page 9 does not exist. Showing page 3, the last.
</pre>

- **Annotations** — These use the existing `AddressNotes` block (stocks) or a status note in the
  same style (holdings, transactions). An empty last page after an unstar, a removal or a delete
  shows no note ([FR-015](requirements.md#fr-015)).

### `/stocks/:id` Transactions (every width)

<pre>
┌ Transactions · 128 trades ──────────────── [▥ Columns ▾] [All portfolios ▾] [+ Add trade] ┐
│┌────────────────┃──────┬─────────┬────────┬────────┬───────┬──────────┬────────┬────┐    │
││ Date ⇅ (↓)     ┃Type ⇅│Portfolio│Shares ⇅│Price ⇅ │ Fee   │ Value ⇅  │ Note   │    │    │
│├────────────────┃──────┼─────────┼────────┼────────┼───────┼──────────┼────────┼────┤    │
││ 8 Dec 2026 10:30┃ Buy  │ Main    │    100 │ 182.50 │  1.20 │18,251.20 │ add-on │ ⋯  │    │
││ 2 Dec 2026     ┃ Sell │ Main    │     20 │ 190.00 │     — │ 3,800.00 │        │ ⋯  │    │
│└────────────────┃──────┴─────────┴────────┴────────┴───────┴──────────┴────────┴────┘    │
│ 1–50 of 128                    Rows per page [50 ▾]   Page 1 of 3   [«] [‹] [›] [»]       │
└────────────────────────────────────────────────────────────────────────────────────────────┘
</pre>

- **User flow**
  - **After a save:** when the saved trade sorts onto another page, the table moves to that page
    (`tpage`) and then focuses the trade's menu ([FR-025](requirements.md#fr-025)).
  - **After a delete:** the existing Undo toast still applies.
  - **Portfolio picker:** a pick goes to page 1.

### `/concentration` expanded group (scrolled)

<pre>
┌───────────────────────┃───────────┬────────┬──────────┐
│ Group                 ┃ Value THB │ Share  │ Stocks   │
├───────────────────────┃───────────┼────────┼──────────┤
│ ▾ Technology          ┃ 1,234,000 │ 48.2 % │ 12       │
│   AAPL · MSFT · NVDA · … (inner block pinned at the box start, as wide as the box)
│ ▸ Financials          ┃   410,000 │ 16.0 % │  5       │
</pre>

### `/import-export` preview (vertical and horizontal scroll)

<pre>
┌─────┬────────┃────────┬──────────────┬─────────┬───────────────┐ ← header stays on top
│ Row │ Ticker ┃ Market │ Name         │ Status  │ Details       │
├─────┼────────┃────────┼──────────────┼─────────┼───────────────┤
│  2  │ AAPL   ┃ US     │ Apple Inc.   │ New     │               │
│  3  │ ???    ┃ —      │ …            │ Error   │ Ticker is …   │ ← error tint, opaque on Row/Ticker
</pre>

## Hi-fi Component Specs

### Shared data table

#### Layout

- **Wrapper** — `div[data-slot=data-table]`, `flex min-w-0 flex-col gap-2` (`min-w-0` lets it shrink
  inside flex and grid parents, so the page never scrolls sideways).
- **Scroll box** — `div`, `role="region"`, `aria-labelledby` the caption id, `tabIndex={-1}`,
  `data-scrolled={scrollLeft > 0}`, classes
  `group/box relative overflow-x-auto rounded-lg border outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50`.
  Inline style: `scrollPaddingInlineStart: <sum of pinned widths>px`, so the browser's focus
  scroll keeps a focused control clear of the pinned area. For the Import preview, `max-h-[60vh]
  overflow-y-auto` as today.
- **Table** — `table[data-slot=table]`, `w-full caption-bottom text-sm` (the shadcn `Table`
  classes, copied).
- **Caption** — `TableCaption` with `sr-only`, the same text as today (stocks: the "sorted by …"
  sentence).
- **Responsive** — Pinned sets change at 640 px through `useMinWidth(640)`. Column sizes are fixed
  for pinned columns only.

#### Components

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---|---|---|---|---|
| Header row | `TableHeader`, `TableRow` | — | as today | — |
| Header cell, not pinned | `TableHead` | — | `bg-background` | — |
| Header cell, pinned | `TableHead` | — | `sticky z-20 bg-background` + inline `insetInlineStart`, `width`/`minWidth`/`maxWidth` | divider when last pinned |
| Header cell, pinned + sticky header (Import) | `TableHead` | — | `sticky top-0 z-30 bg-background` | — |
| Body row | `TableRow` | — | `group/row` + the row's own classes (`cursor-pointer hover:bg-muted/50` for stocks) | default, hover, error tint |
| Body cell, pinned | `TableCell` | — | `sticky z-10 bg-background group-hover/row:bg-[color-mix(in_oklab,var(--color-muted)_50%,var(--color-background))]` | default, hover; Import error: `bg-[color-mix(in_oklab,var(--color-destructive)_5%,var(--color-background))]` |
| Divider (last pinned cell) | — | — | `group-data-[scrolled=true]/box:shadow-[1px_0_0_0_var(--color-border),6px_0_8px_-6px_rgb(0_0_0/0.25)] dark:group-data-[scrolled=true]/box:shadow-[1px_0_0_0_var(--color-border),6px_0_8px_-6px_rgb(0_0_0/0.6)]` | shown only when scrolled |
| Name cell | `TableCell` | — | inner `block max-w-56 truncate` + `title` | — |
| Concentration sub-row inner block | — | — | `sticky start-0 w-[var(--dt-box-width)] px-4` (`--dt-box-width` is set on the box from a `ResizeObserver`) | — |
| Sort header | `Button` | `ghost` / `sm` | `-ml-2 h-auto min-h-8 whitespace-normal text-left` (unchanged) | default, hover, focus, active arrow |

#### Accessibility

- **Contrast** — No new colour. The pinned cell's hover mix sits between `--background` and
  `bg-muted/50`, which are already measured. Cell text keeps `--foreground` or
  `--muted-foreground` over it, so the existing ratios hold. The divider is decorative.
- **ARIA roles** — The box is `role="region"` named by the caption (axe
  `scrollable-region-focusable`). Header cells keep `aria-sort` on sortable columns. Pinning
  changes no role.
- **Keyboard navigation** — Tab order is unchanged: row by row, start to end. The box is focusable
  only by script (`tabIndex=-1`), for the page change. `scroll-padding-inline-start` keeps the
  focus ring clear of the pinned area.

### Table bar: Columns menu

#### Layout

- **Wrapper** — `div`, `flex flex-wrap items-center justify-between gap-2`. On stocks pages the
  result line is first.
- **Responsive** — It wraps below 640 px, with the button kept at the end (`ms-auto`).

#### Components

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---|---|---|---|---|
| Columns button | `DropdownMenuTrigger asChild` + `Button` | `outline` / `sm` | icon `Columns3Icon` `aria-hidden`, text `Columns` | default, hover, focus, open (`aria-expanded`) |
| Menu | `DropdownMenuContent` | — | `align="end" className="w-52"` | — |
| Label | `DropdownMenuLabel` | — | — | — |
| Column item | `DropdownMenuCheckboxItem` | — | `checked={column.getIsVisible()}`, `onSelect={e => e.preventDefault()}` | checked, unchecked, highlighted |
| Separator | `DropdownMenuSeparator` | — | — | — |
| Reset | `DropdownMenuItem` | — | `RotateCcwIcon` + text, `onSelect` prevents close | highlighted |

#### Accessibility

- **ARIA roles** — `menu` with `menuitemcheckbox` items (Radix). The button's name is its visible
  text.
- **Keyboard navigation** — Enter, Space or ArrowDown opens the menu. Arrow keys move through the
  items, Space toggles one, Escape closes and returns focus to the button.

### Pagination bar

#### Layout

- **Wrapper** — `nav` with `aria-label` "Pages of <caption>". Classes:
  `flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm`.
- **Responsive** — One line from 640 px. Below it the content wraps into count + rows, then page
  line + buttons.

#### Components

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---|---|---|---|---|
| Range line | — | — | `tabular-nums text-muted-foreground` | — |
| Rows per page label | `Label` | — | `text-muted-foreground`, `htmlFor` the trigger | — |
| Rows per page | `Select`, `SelectTrigger` | `size="sm"` | `w-20` | default, open, focus |
| Page line | — | — | `tabular-nums` | — |
| Status (sr-only) | — | — | `sr-only`, `aria-live="polite"` | — |
| First / Previous / Next / Last | `Button` | `outline` / `icon-sm` | `aria-label` from the catalogue, chevron icons `aria-hidden` | default, hover, focus, `disabled` |

#### Accessibility

- **Contrast** — Existing button and select tokens. Disabled buttons use the shadcn
  `disabled:opacity-50`; disabled controls are exempt from WCAG 1.4.3.
- **ARIA roles** — `nav` landmark per table, named after it, so two tables on one page are told
  apart.
- **Keyboard navigation** — The bar comes after the table in Tab order. After a page change focus
  is on the box, and one Shift+Tab returns to the bar.

### Texts (catalogues)

The shared texts and the page notes go in `common` under `dataTable.*` and `dataTable.notes.*`,
so all three paged tables word them the same way.

| Key | English | Thai |
|---|---|---|
| `dataTable.columns` | Columns | คอลัมน์ |
| `dataTable.showColumns` | Show columns | แสดงคอลัมน์ |
| `dataTable.resetColumns` | Reset columns | คืนค่าคอลัมน์ |
| `dataTable.rowsPerPage` | Rows per page | แถวต่อหน้า |
| `dataTable.range` | {{from}}–{{to}} of {{total}} | {{from}}–{{to}} จาก {{total}} |
| `dataTable.page` | Page {{page}} of {{pages}} | หน้า {{page}} จาก {{pages}} |
| `dataTable.firstPage` / `previousPage` / `nextPage` / `lastPage` | First page / Previous page / Next page / Last page | หน้าแรก / หน้าก่อน / หน้าถัดไป / หน้าสุดท้าย |
| `dataTable.pages` | Pages of {{caption}} | หน้าของ{{caption}} |
| `dataTable.notes.badPage` | "{{raw}}" is not a page number, so the first page is shown. | "{{raw}}" ไม่ใช่เลขหน้า จึงแสดงหน้าแรก |
| `dataTable.notes.pageTwice` | The page is given twice, so the first page is shown. | ระบุหน้ามากกว่าหนึ่งครั้ง จึงแสดงหน้าแรก |
| `dataTable.notes.pagePastEnd` | Page {{page}} does not exist. Showing page {{last}}, the last. | ไม่มีหน้า {{page}} จึงแสดงหน้า {{last}} ซึ่งเป็นหน้าสุดท้าย |

New column and sort names reuse each feature's existing `columns.*` keys. Where one is missing it
is added (for example `stocks:table.sortBy` for Exchange, Size, Style and Lists).

## Design Review

### Heuristics (Nielsen)

| # | Heuristic | Issues Found | Score (1–4) | Resolution |
|---|-----------|--------------|-------------|------------|
| 1 | Visibility of system status | A page change without feedback | 2 | Range line, page line, polite status |
| 3 | User control and freedom | Hidden columns could feel lost | 2 | Reset columns; the count of listed columns shows what is hidden |
| 4 | Consistency and standards | Three places for the Columns button | 1 | Always right-aligned next to the table; the card header on Transactions follows the card-action pattern |
| 6 | Recognition rather than recall | Which row am I on while scrolled? | 3 | Pinned identifying columns (D-4) and the divider |
| 8 | Aesthetic and minimalist design | A pagination bar on short tables | 1 | Only the count when everything fits |

No score-4 issue. The score-3 issue is resolved by the pinning itself.

### Accessibility Audit

- **WCAG AA** — Pass: no new colour; the pinned hover mix stays within the already-measured
  range. To be confirmed by axe in E2E, in light and dark, English and Thai
  ([NFR-003](requirements.md#nfr-003)).
- **Keyboard flow** — Confirmed: Tab order unchanged, the Columns menu is Radix, the pagination
  buttons are native, and the focus scroll respects the pinned area.
