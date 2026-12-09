import { ChevronLeftIcon, ChevronRightIcon, ChevronsLeftIcon, ChevronsRightIcon } from 'lucide-react'
import { useId, useState, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { isPageSize, PAGE_SIZES, type PageSize } from './data-table-store'
import { pageCountOf } from './page-address'

type DataTablePaginationProps = {
  /** Rows across every page. */
  rowCount: number
  /** 0-based. */
  pageIndex: number
  pageSize: PageSize
  onPageChange: (pageIndex: number) => void
  onPageSizeChange: (size: PageSize) => void
  /** Shown alone when every row fits on one page ("12 holdings"). */
  countLabel: string
  /** The table's caption, to name this nav when a page has two tables. */
  caption: string
  /** Focused after a page change (the table's scroll box), FR-014. */
  focusTarget?: RefObject<HTMLElement | null>
}

const nf = new Intl.NumberFormat('en-US')

/** Range, rows per page, page line and First/Previous/Next/Last (data-tables FR-010). */
export function DataTablePagination({ rowCount, pageIndex, pageSize, onPageChange, onPageSizeChange, countLabel, caption, focusTarget }: DataTablePaginationProps) {
  const { t } = useTranslation('common')
  const selectId = useId()
  const [status, setStatus] = useState('')
  const pageCount = pageCountOf(rowCount, pageSize)

  // An empty label (a card that already shows its count in the title) leaves nothing to draw for one page.
  if (pageCount <= 1) return countLabel === '' ? null : <p className="text-sm tabular-nums text-muted-foreground">{countLabel}</p>

  const from = pageIndex * pageSize + 1
  const to = Math.min(rowCount, (pageIndex + 1) * pageSize)
  const pageLine = (index: number) => t('dataTable.page', { page: nf.format(index + 1), pages: nf.format(pageCount) })
  const go = (index: number) => {
    onPageChange(index)
    focusTarget?.current?.focus()
    setStatus(pageLine(index))
  }
  const first = pageIndex === 0
  const lastPage = pageIndex >= pageCount - 1

  return (
    <nav aria-label={t('dataTable.pages', { caption })} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
      <p className="tabular-nums text-muted-foreground">{t('dataTable.range', { from: nf.format(from), to: nf.format(to), total: nf.format(rowCount) })}</p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex items-center gap-2">
          <Label htmlFor={selectId} className="font-normal text-muted-foreground">
            {t('dataTable.rowsPerPage')}
          </Label>
          <Select
            value={String(pageSize)}
            onValueChange={(value) => {
              const size = Number(value)
              if (isPageSize(size)) onPageSizeChange(size)
            }}
          >
            <SelectTrigger id={selectId} size="sm" className="w-20">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PAGE_SIZES.map((size) => (
                <SelectItem key={size} value={String(size)}>
                  {size}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <p className="tabular-nums">{pageLine(pageIndex)}</p>
        <span role="status" className="sr-only">
          {status}
        </span>
        <div className="flex items-center gap-1">
          <Button type="button" variant="outline" size="icon-sm" aria-label={t('dataTable.firstPage')} disabled={first} onClick={() => go(0)}>
            <ChevronsLeftIcon aria-hidden="true" />
          </Button>
          <Button type="button" variant="outline" size="icon-sm" aria-label={t('dataTable.previousPage')} disabled={first} onClick={() => go(pageIndex - 1)}>
            <ChevronLeftIcon aria-hidden="true" />
          </Button>
          <Button type="button" variant="outline" size="icon-sm" aria-label={t('dataTable.nextPage')} disabled={lastPage} onClick={() => go(pageIndex + 1)}>
            <ChevronRightIcon aria-hidden="true" />
          </Button>
          <Button type="button" variant="outline" size="icon-sm" aria-label={t('dataTable.lastPage')} disabled={lastPage} onClick={() => go(pageCount - 1)}>
            <ChevronsRightIcon aria-hidden="true" />
          </Button>
        </div>
      </div>
    </nav>
  )
}
