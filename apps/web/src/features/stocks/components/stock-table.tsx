import { useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { ColumnsMenu } from '@/components/data-table/columns-menu'
import { DataTable } from '@/components/data-table/data-table'
import { DataTablePagination } from '@/components/data-table/data-table-pagination'
import type { PageSize } from '@/components/data-table/data-table-store'
import { ariaSortOf } from '@/components/data-table/sort-state'
import { useDataTable, useDataTablePrefs } from '@/components/data-table/use-data-table'
import { sortStocks, type SortColumn, type SortState } from '../sort-stocks'
import type { ListSummary, Stock } from '../types'
import { stockColumns } from './stock-columns'
import { StockTableContext, type StockTableContextValue } from './stock-table-context'

type StockTableProps = {
  stocks: readonly Stock[]
  /** The sort the page keeps (in the address); the table only shows it and reports clicks. */
  sort: SortState
  onSort: (column: SortColumn) => void
  /** Every list of the user, to turn a stock's `listIds` into names. Needed with `showLists`. */
  lists?: readonly Pick<ListSummary, 'id' | 'name'>[]
  /** The Lists column; the list detail page leaves it out. Default true. */
  showLists?: boolean
  /** A trailing column with this control for each row (e.g. a remove button); a click in it never opens the stock. */
  renderRowAction?: (stock: Stock) => ReactNode
  caption?: string
  /** Called before a star request is sent; the page uses it to move focus when the row leaves the view. */
  onFavoritePress?: (stock: Stock, wanted: boolean) => void
  /** The page the address asks for (0-based, already checked against the rows). Absent: the table keeps its own. */
  pagination?: { pageIndex: number; pageSize: PageSize }
  /** 1-based, as the address writes it. */
  onPageChange?: (page: number) => void
  onPageSizeChange?: (size: PageSize) => void
}

const NO_LISTS: readonly Pick<ListSummary, 'id' | 'name'>[] = []
const PIN = { always: ['favorite', 'ticker'], fromSm: ['name'] } as const

/**
 * Sortable, paged table of stocks, shared by the Stocks page and the list detail page, on the shared data
 * table (data-tables v1.0): it scrolls sideways in its own box with the star, ticker and (from 640 px) name
 * pinned, and its columns can be hidden. Sorting is client-side but controlled by the page (it lives in the
 * address); a row opens the stock (the ticker link is the keyboard path).
 */
export function StockTable({
  stocks,
  sort,
  onSort,
  lists = NO_LISTS,
  showLists = true,
  renderRowAction,
  caption,
  onFavoritePress,
  pagination,
  onPageChange,
  onPageSizeChange,
}: StockTableProps) {
  const navigate = useNavigate()
  const { t, i18n } = useTranslation('stocks')
  const tableId = showLists ? 'stocks' : 'list'
  const prefs = useDataTablePrefs(tableId)
  const box = useRef<HTMLDivElement | null>(null)
  const sorted = useMemo(() => sortStocks(stocks, sort.column, sort.direction), [stocks, sort])
  const listNames = useMemo(() => new Map(lists.map((l) => [l.id, l.name])), [lists])
  const hasActions = renderRowAction !== undefined

  // Used on its own (no page asked for), the table keeps its page itself.
  const [ownPage, setOwnPage] = useState(0)
  const pageIndex = pagination?.pageIndex ?? ownPage
  const pageSize = pagination?.pageSize ?? prefs.pageSize
  const changePage = (index: number) => (onPageChange ? onPageChange(index + 1) : setOwnPage(index))
  const changeSize = (size: PageSize) => {
    if (onPageSizeChange) onPageSizeChange(size)
    else {
      prefs.setPageSize(size)
      setOwnPage(0)
    }
  }

  // Stable between renders: a new definition remounts every cell (see use-data-table.ts).
  const columns = useMemo(
    () =>
      stockColumns({
        names: {
          name: t('table.columns.name'),
          market: t('table.columns.market'),
          exchange: t('table.columns.exchange'),
          sector: t('table.columns.sector'),
          held: t('table.columns.held'),
          size: t('table.columns.size'),
          style: t('table.columns.style'),
          lists: t('table.columns.lists'),
        },
        showLists,
        hasActions,
      }),
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the names follow the language; `t` changes with it
    [i18n.language, showLists, hasActions],
  )
  const table = useDataTable({
    data: sorted,
    columns,
    getRowId: (stock) => stock.id,
    pin: PIN,
    tableId,
    pagination: { pageIndex, pageSize },
  })

  const context = useMemo<StockTableContextValue>(
    () => ({ sort, onSort, listNames, onFavoritePress, renderRowAction }),
    [sort, onSort, listNames, onFavoritePress, renderRowAction],
  )
  const captionText = t('table.sortedBy', {
    caption: caption ?? t('table.caption'),
    column: t(`table.columns.${sort.column}`),
    direction: sort.direction === 'asc' ? t('table.ascending') : t('table.descending'),
  })

  return (
    <StockTableContext.Provider value={context}>
      <div className="min-w-0 space-y-2">
        <div className="flex justify-end">
          <ColumnsMenu table={table} onReset={prefs.resetHidden} />
        </div>
        <DataTable
          table={table}
          caption={captionText}
          boxRef={box}
          ariaSort={(id) => (id === 'actions' ? undefined : ariaSortOf(sort.column === id, sort.direction))}
          rowProps={(row) => ({
            className: 'cursor-pointer hover:bg-muted/50',
            onClick: () => navigate(`/stocks/${row.original.id}`),
          })}
        />
        <DataTablePagination
          rowCount={sorted.length}
          pageIndex={pageIndex}
          pageSize={pageSize}
          onPageChange={changePage}
          onPageSizeChange={changeSize}
          countLabel={t('count', { count: sorted.length })}
          caption={captionText}
          focusTarget={box}
        />
      </div>
    </StockTableContext.Provider>
  )
}
