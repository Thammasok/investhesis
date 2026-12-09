import { useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { ColumnsMenu } from '@/components/data-table/columns-menu'
import { DataTable } from '@/components/data-table/data-table'
import { DataTablePagination } from '@/components/data-table/data-table-pagination'
import type { PageSize } from '@/components/data-table/data-table-store'
import { ariaSortOf } from '@/components/data-table/sort-state'
import { useDataTable, useDataTablePrefs } from '@/components/data-table/use-data-table'
import type { DetailSort, DetailSortState, HoldingRow } from '../portfolios-model'
import { holdingsColumns } from './holdings-columns'
import { HoldingsTableContext } from './holdings-table-context'

type Props = {
  name: string
  /** Every row in view, already filtered and in the order on screen. */
  rows: readonly HoldingRow[]
  sort: DetailSortState
  onSort: (column: DetailSort) => void
  /** The page asked for, checked against the rows (0-based). */
  pagination: { pageIndex: number; pageSize: PageSize }
  /** 1-based, as the address writes it. */
  onPageChange: (page: number) => void
  onPageSizeChange: (size: PageSize) => void
}

const PIN = { always: ['ticker'], fromSm: ['name'] } as const

/**
 * The stocks held in a portfolio on the shared data table (data-tables FR-020): one table at every width, scrolling in
 * its own box with the ticker (and from 640 px the name) pinned. Exact figures; the ticker opens the stock's position.
 */
export function PortfolioHoldingsTable({ name, rows, sort, onSort, pagination, onPageChange, onPageSizeChange }: Props) {
  const { t, i18n } = useTranslation('portfolios')
  const prefs = useDataTablePrefs('holdings')
  const box = useRef<HTMLDivElement | null>(null)
  const columns = useMemo(
    () =>
      holdingsColumns({
        name: t('detail.columns.name'),
        market: t('detail.columns.market'),
        shares: t('detail.columns.shares'),
        averageCost: t('detail.columns.averageCost'),
        costBasis: t('detail.columns.costBasis'),
        weight: t('detail.columns.weight'),
      }),
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the names follow the language; `t` changes with it
    [i18n.language],
  )
  const table = useDataTable({ data: rows, columns, getRowId: (row) => row.stock.id, pin: PIN, tableId: 'holdings', pagination })
  const context = useMemo(() => ({ sort, onSort }), [sort, onSort])
  const caption = t('detail.caption', { name })

  return (
    <HoldingsTableContext.Provider value={context}>
      <div className="min-w-0 space-y-2">
        <div className="flex justify-end">
          <ColumnsMenu table={table} onReset={prefs.resetHidden} />
        </div>
        <DataTable table={table} caption={caption} boxRef={box} ariaSort={(id) => ariaSortOf(sort.column === id, sort.direction)} />
        <DataTablePagination
          rowCount={rows.length}
          pageIndex={pagination.pageIndex}
          pageSize={pagination.pageSize}
          onPageChange={(index) => onPageChange(index + 1)}
          onPageSizeChange={onPageSizeChange}
          countLabel={t('card.held', { count: rows.length })}
          caption={caption}
          focusTarget={box}
        />
      </div>
    </HoldingsTableContext.Provider>
  )
}
