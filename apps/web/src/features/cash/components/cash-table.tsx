import { useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { DataTable } from '@/components/data-table/data-table'
import type { DataTableInstance } from '@/components/data-table/data-table-features'
import { DataTablePagination } from '@/components/data-table/data-table-pagination'
import type { PageSize } from '@/components/data-table/data-table-store'
import type { CashLogRow } from '../cash-types'
import { CashTableContext, type CashTableContextValue } from './cash-table-context'

type Props = CashTableContextValue & {
  table: DataTableInstance<CashLogRow>
  name: string
  rowCount: number
  pagination: { pageIndex: number; pageSize: PageSize }
  /** 1-based, as the address writes it. */
  onPageChange: (page: number) => void
  onPageSizeChange: (size: PageSize) => void
}

/** The cash log on the shared data table: newest first, no sorting, Date pinned, in its own scroll box. */
export function CashTable({ table, name, rowCount, pagination, onPageChange, onPageSizeChange, onEdit, onDelete, neighbourOf }: Props) {
  const { t } = useTranslation('cash')
  const box = useRef<HTMLDivElement | null>(null)
  const context = useMemo(() => ({ onEdit, onDelete, neighbourOf }), [onEdit, onDelete, neighbourOf])
  const caption = t('caption', { name })
  return (
    <CashTableContext.Provider value={context}>
      <div className="min-w-0 space-y-2">
        <DataTable table={table} caption={caption} boxRef={box} />
        <DataTablePagination
          rowCount={rowCount}
          pageIndex={pagination.pageIndex}
          pageSize={pagination.pageSize}
          onPageChange={(index) => onPageChange(index + 1)}
          onPageSizeChange={onPageSizeChange}
          countLabel=""
          caption={caption}
          focusTarget={box}
        />
      </div>
    </CashTableContext.Provider>
  )
}
