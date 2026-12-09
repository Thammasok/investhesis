import { useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import type { Transaction } from '@investhesis/domain'
import { DataTable } from '@/components/data-table/data-table'
import type { DataTableInstance } from '@/components/data-table/data-table-features'
import { DataTablePagination } from '@/components/data-table/data-table-pagination'
import type { PageSize } from '@/components/data-table/data-table-store'
import { ariaSortOf } from '@/components/data-table/sort-state'
import type { TxSortColumn, TxSortState } from '../transactions-sort'
import { TransactionsTableContext } from './transactions-table-context'

type Props = {
  table: DataTableInstance<Transaction>
  ticker: string
  /** How many trades are in view across every page. */
  rowCount: number
  sort: TxSortState
  onSort: (column: TxSortColumn) => void
  names: ReadonlyMap<string, string>
  neighbourOf: (id: string) => string | null
  pagination: { pageIndex: number; pageSize: PageSize }
  /** 1-based, as the address writes it. */
  onPageChange: (page: number) => void
  onPageSizeChange: (size: PageSize) => void
  /** "12 trades", shown alone when everything fits on one page. */
  countLabel: string
  boxRef?: React.RefObject<HTMLDivElement | null>
}

/**
 * The trade log on the shared data table (data-tables FR-022): one table at every width, scrolling in its own box with
 * the date pinned. The section sorts the rows and owns the instance; this draws it and the page bar.
 */
export function TransactionsTable({ table, ticker, rowCount, sort, onSort, names, neighbourOf, pagination, onPageChange, onPageSizeChange, countLabel, boxRef }: Props) {
  const { t } = useTranslation('shares')
  const ownBox = useRef<HTMLDivElement | null>(null)
  const box = boxRef ?? ownBox
  const context = useMemo(() => ({ sort, onSort, names, neighbourOf }), [sort, onSort, names, neighbourOf])
  const caption = t('section.caption', { ticker })
  return (
    <TransactionsTableContext.Provider value={context}>
      <div className="min-w-0 space-y-2">
        <DataTable table={table} caption={caption} boxRef={box} ariaSort={(id) => (id === 'actions' ? undefined : ariaSortOf(sort.column === id, sort.direction))} />
        <DataTablePagination
          rowCount={rowCount}
          pageIndex={pagination.pageIndex}
          pageSize={pagination.pageSize}
          onPageChange={(index) => onPageChange(index + 1)}
          onPageSizeChange={onPageSizeChange}
          countLabel={countLabel}
          caption={caption}
          focusTarget={box}
        />
      </div>
    </TransactionsTableContext.Provider>
  )
}
