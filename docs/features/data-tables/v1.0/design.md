---
version: 1.0
status: approved
date: 2026-12-08
requires: requirements.md
---

# System Design: Data Tables

A web-only slice with no API, database or domain-schema change. One shared, headless
**`DataTable`** in `apps/web/src/components/data-table/` renders all six tables on
`@tanstack/react-table` v9 ([FR-001](requirements.md#fr-001)). Each feature keeps its own column
definitions, cells, row order and address handling. The shared part owns:

- the scroll box and the pinned cells with their divider;
- the Columns menu and the pagination bar;
- the device store for hidden columns and rows per page.

The library is only the column and page engine. **Row order always comes from the feature's own
sort function** (`sortStocks`, `sortRows`, a new `sortTransactions`), so exact decimal compares
and the address stay as they are ([ADR-001](#key-decisions)).

## Architecture Overview

```mermaid
flowchart TB
  subgraph Shared["components/data-table/ (new)"]
    DT["DataTable&lt;T&gt;<br/>scroll box, header, body, pinned cells, divider"]
    PIN["pinning.ts<br/>usePinning(spec), pinnedStyle(column)"]
    CM["ColumnsMenu"]
    PG["DataTablePagination"]
    SH["SortHeader"]
    ST["data-table-store.ts<br/>pageSize + hidden[tableId]"]
    PA["page-address.ts<br/>readPage, pagePairs, clampPage"]
  end
  subgraph Features
    S["stocks/stock-table<br/>/stocks, /lists/:id<br/>extras"]
    H["portfolios/holdings-table<br/>/portfolios/:id<br/>extras"]
    X["transactions/transactions-table<br/>/stocks/:id<br/>extras"]
    L["lists/lists-table<br/>/lists"]
    C["concentration/group-table<br/>/concentration"]
    I["imports/preview-table<br/>/import-export"]
  end
  S & H & X --> DT
  L & C & I --> DT
  S & H & X --> CM & PG & SH
  CM & PG <--> ST
  S & H & X --> PA
  DT --> PIN
  DT --> LIB[["@tanstack/react-table 9.3.1"]]
```

## Components

### Shared (`components/data-table/`)

| Unit | Responsibility |
|---|---|
| `DataTable<T>` (`data-table.tsx`) | Takes a TanStack `table` instance plus `caption`, `pin` spec, optional `renderSubRow(row)` (Concentration), `rowProps(row)` (click, tint, `data-*`) and `stickyHeader` (Import preview). It renders its own scroll `div` (`overflow-x-auto`, `tabIndex={-1}`, `role="region"` named by the caption) around a bare `<table data-slot="table">` built from the shadcn `TableHeader/Row/Head/Cell` parts ([ADR-008](#key-decisions)). It sets `data-scrolled` when `scrollLeft > 0`, which turns on the divider ([FR-004](requirements.md#fr-004)), and scrolls a focused cell into view past the pinned area ([NFR-003](requirements.md#nfr-003)). |
| `pinning.ts` | `usePinning({ always: string[], fromSm: string[] })` gives `{ start: [...] }` through `useMinWidth(640)` ([FR-003](requirements.md#fr-003)). `pinnedStyle(column)` gives `position: sticky`, `insetInlineStart: column.getStart('start')` and `width = minWidth = maxWidth = getSize()`, and marks the last pinned column. Pure functions, unit-tested. |
| `SortHeader` | Today's `SortHead` button made generic: `aria-sort`, a "Sort by …" name, an arrow icon, icon-only mode for the Star column. The feature passes the label and the state. |
| `ColumnsMenu` | shadcn `DropdownMenu` with a `DropdownMenuCheckboxItem` for each column where `getCanHide()`, then **Reset columns**. Items `preventDefault` on select so the menu stays open ([FR-008](requirements.md#fr-008)). |
| `DataTablePagination` | Range line, Rows per page `Select`, page line, and First/Previous/Next/Last icon buttons with names. On a page change it focuses the scroll box ([FR-010](requirements.md#fr-010), [FR-014](requirements.md#fr-014)). |
| `data-table-store.ts` | External store in the style of `theme.ts` with one versioned key (`v: 1`). `useDataTablePrefs(tableId)` gives `{ pageSize, hidden, setPageSize, setHidden, resetHidden }` through `useSyncExternalStore`, and a `storage` listener keeps other tabs in step ([FR-009](requirements.md#fr-009), [FR-011](requirements.md#fr-011)). |
| `page-address.ts` | `readPage(params, name)` gives `{ page, note? }`. `pagePairs(page, name)` writes nothing for page 1. `clampPage(page, rows, size, shrank)` gives `{ pageIndex, note?, rewrite? }` ([ADR-006](#key-decisions)). |
| `hooks/use-min-width.ts` | `useSyncExternalStore` over `matchMedia('(min-width: Npx)')`. `use-mobile.ts` is left alone ([ADR-005](#key-decisions)). |

### Per table

| Table | File(s) | Engine features | Order and address | Changes |
|---|---|---|---|---|
| Stocks / list stocks | `features/stocks/components/stock-table.tsx`, `stock-columns.tsx` | pinning, visibility, pagination | `sortStocks`; `useFilterState` reads and writes `page` too: every existing setter leaves it out, so it falls back to 1 ([FR-013](requirements.md#fr-013)), and the new `setPage` writes it. `readFilters` takes `sortColumns` (`LIST_SORT_COLUMNS` on `/lists/:id`). | `SORTABLE_COLUMNS` gains `exchange`, `size`, `style`, `lists` ([FR-018](requirements.md#fr-018)). The page still passes all `ordered` rows to `ExportMenu` ([FR-016](requirements.md#fr-016)). |
| Lists | `features/lists/components/lists-table.tsx` | pinning | name ascending (unchanged) | Name pinned. |
| Portfolio holdings | `features/portfolios/components/portfolio-holdings-table.tsx` | pinning, visibility, pagination | `sortRows` and `readDetailSort` (`sort`, `dir`), plus `page` | `DetailSort` gains `name`, `market`, `averageCost` ([FR-021](requirements.md#fr-021)). The `sm:hidden` card list is removed ([FR-020](requirements.md#fr-020)). |
| Transactions | `features/transactions/components/transactions-table.tsx` (split out of `transactions-section.tsx`), `transactions-sort.ts` | pinning, visibility, pagination | new `sortTransactions` and `readTxView(params)` over `tsort`, `tdir`, `tpage`, written with `replace` ([FR-024](requirements.md#fr-024), [FR-026](requirements.md#fr-026)) | The `sm:hidden` list is removed ([FR-022](requirements.md#fr-022)). A portfolio pick sets `tpage` to 1. After a save, focus goes to the trade's page, then to its menu ([FR-025](requirements.md#fr-025)). |
| Concentration groups | `features/concentration/components/group-table.tsx` | pinning | `groupConcentration` order (unchanged) | Group pinned. The expanded sub-row is one full-width cell whose inner block is `sticky` at the start of the box ([FR-007](requirements.md#fr-007)). The current `hidden sm:table-cell` columns stay (P-5). |
| Import preview | `features/imports/components/preview-table.tsx` | pinning | file row order (unchanged) | Row and Ticker pinned under the existing sticky header. The corner cells get `z-30`, other header cells `z-20`, pinned body cells `z-10` ([FR-006](requirements.md#fr-006)). The `md:` columns stay (P-5). The error tint becomes opaque on pinned cells. |

## Data Model

No database change. One device-storage key:

```ts
// localStorage['investhesis.dataTable'] — JSON; each part validated on read, a bad part ignored
type DataTablePrefs = {
  v: 1
  pageSize: 25 | 50 | 100                         // default 50, shared (FR-011)
  hidden: Partial<Record<TableId, string[]>>      // column ids; unknown ids ignored (FR-009)
}
type TableId = 'stocks' | 'list' | 'holdings' | 'transactions'
```

Address parameters (new ones in **bold**):

| Page | Sort | Direction | Page | Bad value |
|---|---|---|---|---|
| `/stocks`, `/lists/:id` | `sort` (+ **`exchange size style lists`**) | `dir` | **`page`** | default + note (filters notes) |
| `/portfolios/:id` | `sort` (+ **`name market averageCost`**) | `dir` | **`page`** | sort: default, ignored silently (existing behaviour); page: note |
| `/stocks/:id` | **`tsort`** (`date type shares price value`) | **`tdir`** | **`tpage`** | default + note |

Column sizes of pinned columns (px, fixed so offsets are exact, [ADR-002](#key-decisions)):

| Column | Size |
|---|---|
| Star | 56 (T-002: the header's star and sort arrow need about 54 px; 40 clipped it in Thai) |
| Ticker (stocks, holdings, import) | 120 (12-character `TICKER_PATTERN`) |
| Name (stocks, holdings, lists) | 224, truncated, `title` |
| Row (import) | 64 |
| Date (transactions) | 128 (date and optional time) |
| Group (concentration) | 224, wraps |

## API Contracts

No HTTP change. Component contract:

### `DataTable<T>`

```ts
type DataTableProps<T> = {
  table: Table<typeof dataTableFeatures, T>    // built by the feature with useTable
  caption: string                              // sr-only caption; also names the scroll region
  rowProps?: (row: Row<T>) => { className?: string; onClick?: () => void; 'data-row-id'?: string }
  renderSubRow?: (row: Row<T>) => ReactNode | null   // full-width row after `row`
  stickyHeader?: boolean
  boxRef?: Ref<HTMLDivElement>                 // the pagination bar focuses it
}

// one feature set for every table, so DataTable is typed once. columnSizingFeature is needed
// because column.getStart() and getSize() (the pinned offsets) belong to it in v9, not to pinning.
export const dataTableFeatures = tableFeatures({
  columnPinningFeature,
  columnSizingFeature,
  columnVisibilityFeature,
  rowPaginationFeature,
  paginatedRowModel: createPaginatedRowModel(),
  columnMeta: {} as DataTableColumnMeta, // label, ariaSort, head/cell classes, stopRowClick
})
```

The pinning spec (`{ always, fromSm }`, D-4), the hidden columns (`tableId`) and the controlled
page go to `useDataTable({ data, columns, getRowId, pin, tableId?, pagination?,
onPaginationChange? })`, which builds the table that `DataTable` renders. Page notes are data
(`PageNote`) worded by `pageNoteText` from `common:dataTable.notes.*`.

Tables without extras still use the same features. They set no hideable columns, and their page
size equals their row count, so the pagination bar is not rendered.

### As built in T-002 (differences from the sketch above)

- `DataTable` takes `ariaSort(columnId)` as a prop; the column meta has no `ariaSort`, so a sort
  change never makes new column definitions (they would remount every cell).
- `StockTable` keeps sorting its rows itself (`sortStocks`, as before), so it still works when
  rendered alone; the pages also compute `ordered` for Export and the removal focus. Cells and
  headers read the sort, list names and callbacks from `StockTableContext`; the cell components
  are in `stock-cells.tsx`, the column list in `stock-columns.tsx`.
- `useStockFilters` clamps the page on every render (`pagination.pageIndex`), so the table shows
  the last page at once when rows shrank, and an effect writes the address afterwards. It writes
  `page=1` first and then the stored size on a rows-per-page change.
- `StockTable` has no `tableId` prop: `showLists` picks `stocks` or `list`.

### Feature hooks (additions)

```ts
useStockFilters(stocks, { portfolios, sortColumns? })
  // + pagination: { pageIndex, pageSize }, setPage(page), setPageSize(size), notes (+ page notes)
useHoldingsView(rows)      // views/portfolio-detail: sort, page, setters, notes
useTransactionsView(log)   // transactions: sort, page, setters, notes (tsort/tdir/tpage)
```

## Key Decisions

| Decision | Options Considered | Chosen | Rationale |
|---|---|---|---|
| ADR-001: What the library owns | (a) sort, filter and page; (b) columns, pinning, visibility and page only; (c) hand-rolled | **(b)** `@tanstack/react-table` **9.3.1**, exact. Features: column pinning, column sizing (for the offsets), column visibility, row pagination. No `rowSortingFeature` and no filtering feature. | The feature sorts are exact (BigInt decimals, nulls last, stable tie-breaks) and live in the address. Moving them into the library would duplicate the rules and change the export order. The owner asked for the library, which rules out (c). |
| ADR-002: Pinned columns | (a) one table, `position: sticky` and `inset-inline-start` from `getStart('start')`, fixed pinned widths; (b) TanStack's split tables; (c) hard-coded `left-*` classes | **(a)** | One `<table>` keeps one row for screen readers, row hover, the row click and expanding sub-rows. Fixed widths make the offsets exact. (c) breaks when a column is hidden or the breakpoint changes. |
| ADR-003: Where the page lives | (a) the address; (b) component state; (c) the device | **(a)** with `replace`; `tpage` on the stock page | [FR-012](requirements.md#fr-012) asks for it. On the stock tables every existing write rebuilds the query from `filterPairs`, so the reset to page 1 needs no extra code. The prefix stops any clash with the other sections of `/stocks/:id` (P-6). |
| ADR-004: Hidden columns and page size | (a) one versioned `localStorage` key in an external store; (b) account settings; (c) the address | **(a)** | Device-only was approved (P-2, P-4). Every storage call is try/caught, as in `theme.ts`. |
| ADR-005: The 640 px breakpoint | (a) new `useMinWidth(640)`; (b) `useIsMobile` (768); (c) CSS `sm:sticky` | **(a)** | The approved split is 640 px. CSS alone cannot move the offsets of later pinned columns. `use-mobile.ts` is overwritten by `shadcn add`. |
| ADR-006: A page past the last | (a) always clamp with a note; (b) clamp silently and rewrite when the rows shrank since the last render, note otherwise; (c) always rewrite | **(b)** | An address like `?page=9` with 3 pages is an address problem, like a bad filter. An empty last page after the investor's own unstar, removal or delete is not, so there is no note ([FR-015](requirements.md#fr-015)). |
| ADR-007: Phone layout of Holdings and Transactions | (a) keep the cards below 640 px; (b) the table at every width | **(b)**, owner D-3 | One layout to test. The pinned Ticker or Date keeps rows identifiable on a 360 px screen. |
| ADR-008: Scroll box | (a) the inner container of the shadcn `Table`; (b) our own `div` around a bare `<table data-slot="table">` | **(b)** | The divider needs `scrollLeft`, the pagination bar needs to focus the box, and pinned cells need focus handling. `components/ui/table.tsx` gives no ref and is overwritten by `shadcn add`. |
| ADR-009: Expanded concentration rows | (a) `rowExpandingFeature`; (b) keep today's disclosure state and pass `renderSubRow` | **(b)** | The disclosure and its focus rules exist and are tested. The sub-row is a single `colSpan` cell, so the only new part is its sticky inner block. |

## Risks

- **jsdom has no layout.** Pinning is checked through the inline `style` (offsets from sizes) in
  Vitest, and through `getBoundingClientRect` while scrolled in Playwright.
- **Existing tests:** at 50 per page, tables with more than 50 rows get cut. That covers some E2E
  seeds and the TC-C-114 timing case of `/stocks`. The phone-card tests of Holdings (TC-C-1935)
  and Transactions (`ss-responsive`) are retired, and each is mapped to its replacement
  ([NFR-005](requirements.md#nfr-005)).
- **Hover on sticky cells:** `hover:bg-muted/50` is see-through. Pinned cells stack an opaque
  `bg-background` under the tint. The exact classes are in `ux-design.md`.
- **Focus after a save on another page** (Transactions): the page is written first, and focus is
  placed once the row is mounted (the existing `FocusRequest` pattern).

## Dependencies

- **`@tanstack/react-table` 9.3.1** (exact; peer `react >= 18`) — column model, pinning offsets,
  visibility, page slicing. It lives in the route chunks that render a table, never the entry
  chunk ([NFR-002](requirements.md#nfr-002)).
- Existing: shadcn `dropdown-menu`, `select`, `button`, `table` parts; `lucide-react`;
  `react-i18next` (`common` for the shared texts, the feature catalogues for notes).
