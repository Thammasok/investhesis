import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { DataTable } from '@/components/data-table/data-table'
import { PINNED_ERROR } from '@/components/data-table/pinning'
import { useDataTable } from '@/components/data-table/use-data-table'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { cn } from '@/lib/utils'
import type { PreviewRow, PreviewStatus } from '../types'
import { previewColumns } from './preview-columns'

type Filter = 'all' | PreviewStatus

const FILTERS: Filter[] = ['all', 'new', 'duplicate', 'error']
const PIN = { always: ['row', 'ticker'] } as const

/** The status filter and the scrollable table; below `md` market, name and details sit under the ticker. */
export function PreviewTable({ fileName, rows }: { fileName: string; rows: readonly PreviewRow[] }) {
  const { t } = useTranslation('imports')
  const [filter, setFilter] = useState<Filter>('all')
  const shown = useMemo(() => (filter === 'all' ? rows : rows.filter((r) => r.status === filter)), [rows, filter])

  const table = useDataTable({ data: shown, columns: previewColumns, getRowId: (row) => String(row.rowNumber), pin: PIN })

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span aria-hidden="true" className="text-sm font-medium">
          {t('table.show')}
        </span>
        <RadioGroup
          aria-label={t('table.showLabel')}
          value={filter}
          onValueChange={(value) => setFilter(value as Filter)}
          className="flex w-auto flex-wrap gap-4"
        >
          {FILTERS.map((value) => (
            <div key={value} className="flex items-center gap-2">
              <RadioGroupItem id={`import-filter-${value}`} value={value} />
              <Label htmlFor={`import-filter-${value}`} className="font-normal">
                {t(`table.filters.${value}`)}
              </Label>
            </div>
          ))}
        </RadioGroup>
      </div>
      {shown.length === 0 ? (
        <p className="rounded-lg border p-4 text-sm">{filter === 'all' ? '' : t(`table.empty.${filter}`)}</p>
      ) : (
        <DataTable
          table={table}
          caption={t('table.caption', { fileName, shown: t(`table.shown.${filter}`) })}
          stickyHeader
          keyboardScroll
          boxClassName="max-h-[28rem] overflow-auto"
          rowProps={(row) => ({
            className: cn('align-top', row.original.status === 'error' && 'bg-destructive/5'),
            // The error tint is translucent, so the pinned cells get its opaque twin and nothing shows through them.
            pinnedClassName: row.original.status === 'error' ? PINNED_ERROR : undefined,
          })}
        />
      )}
    </div>
  )
}
