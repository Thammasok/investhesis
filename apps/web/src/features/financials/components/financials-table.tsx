import { ChevronRightIcon } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { DataTable, type DataTableRowProps } from '@/components/data-table/data-table'
import { dataTableColumns, type DataTableColumn } from '@/components/data-table/data-table-features'
import { useDataTable } from '@/components/data-table/use-data-table'
import { Button } from '@/components/ui/button'
import { useMinWidth } from '@/hooks/use-min-width'
import { i18n } from '@/i18n/i18n'
import { loose } from '@/i18n/loose-t'
import { cn } from '@/lib/utils'
import { formatFigure, marginColumns, mixedCurrency, treeRows } from '../financials-model'
import type { FinancialRow } from '../financials-table-context'
import type { FinancialPeriodHeader, FrequencyBlock, StatementRead } from '../types'

const col = dataTableColumns<FinancialRow>()
const PIN = { always: ['label'] } as const
const FIGURE = 'text-right tabular-nums whitespace-nowrap'
const PERIOD_WIDTH = 128

function LabelCell({ row, toggle }: { row: Extract<FinancialRow, { type: 'item' }>; toggle: (key: string) => void }) {
  const indent = 'ps-[calc(var(--depth)*0.75rem)] sm:ps-[calc(var(--depth)*1rem)]'
  return (
    <div className={cn('flex min-w-0 items-center', indent)} style={{ '--depth': row.depth } as React.CSSProperties}>
      {row.hasChildren ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          title={row.label}
          className="-ml-2 h-auto min-h-8 min-w-0 justify-start px-2 text-left font-normal"
          aria-expanded={row.expanded}
          onClick={() => toggle(row.key)}
        >
          <ChevronRightIcon
            aria-hidden="true"
            data-state={row.expanded ? 'open' : 'closed'}
            className="shrink-0 transition-transform data-[state=open]:rotate-90 motion-reduce:transition-none"
          />
          <span className="truncate">{row.label}</span>
        </Button>
      ) : (
        <span title={row.label} className="min-w-0 truncate ps-6">
          {row.label}
        </span>
      )}
    </div>
  )
}

function Figure({ row, index }: { row: FinancialRow; index: number }) {
  const { t } = useTranslation('financials')
  if (row.type === 'margin') {
    const value = row.cells[index] ?? null
    return value === null ? <>{t('table.absent')}</> : <>{t('table.percent', { value })}</>
  }
  if (row.header) return null
  const value = row.cells[index] ?? null
  if (value === null) return <>{t('table.absent')}</>
  return (
    <>
      {row.provider.includes(index) ? (
        <>
          <span aria-hidden="true" className="me-1 inline-block size-1.5 rounded-full bg-muted-foreground align-middle" />
          <span className="sr-only">{t('table.fromProvider')}</span>
        </>
      ) : null}
      {formatFigure(value, row.kind)}
    </>
  )
}

/** The period's column head: its date (or TTM), its currency when the periods differ, and the menu slot (T-007). */
function PeriodHead({ period, showCurrency, menu }: { period: FinancialPeriodHeader; showCurrency: boolean; menu?: React.ReactNode }) {
  const { t } = useTranslation('financials')
  return (
    <div className="flex items-start justify-end gap-1">
      <div className="text-right">
        <div className="tabular-nums">{period.ttm ? t('table.ttm') : period.periodEnd}</div>
        {period.fiscalLabel ? <div className="text-xs font-normal text-muted-foreground">{period.fiscalLabel}</div> : null}
        {showCurrency ? <div className="text-xs font-normal text-muted-foreground">{period.currency}</div> : null}
      </div>
      {menu}
    </div>
  )
}

type Props = {
  statement: 'income' | 'balance' | 'cashflow'
  data: StatementRead
  block: FrequencyBlock
  expanded: ReadonlySet<string>
  caption: string
  onToggle: (key: string) => void
  /** The period header's menu (Edit, Delete), added by the period dialogs. */
  renderPeriodMenu?: (period: FinancialPeriodHeader) => React.ReactNode
}

/** The statement as a tree table on the shared DataTable: the tree column is pinned, one column per period, margins last. */
export function FinancialsTable({ statement, data, block, expanded, caption, onToggle, renderPeriodMenu }: Props) {
  const { t } = useTranslation('financials')
  const wide = useMinWidth(640)
  const language = i18n.language

  const rows = useMemo<FinancialRow[]>(() => {
    const items: FinancialRow[] = treeRows(data.items, block, expanded).map((row) => ({
      type: 'item',
      id: row.key,
      key: row.key,
      label: row.label,
      kind: row.kind,
      depth: row.depth,
      hasChildren: row.hasChildren,
      expanded: row.expanded,
      header: block.values[row.key] === undefined,
      cells: block.values[row.key] ?? [],
      provider: block.provider[row.key] ?? [],
    }))
    if (statement !== 'income') return items
    const margins = marginColumns(block)
    return [
      ...items,
      ...(['gross', 'operating', 'net'] as const).map((margin, i): FinancialRow => ({ type: 'margin', id: `margin:${margin}`, margin, first: i === 0, cells: margins[margin] })),
    ]
  }, [data.items, block, expanded, statement])

  // The columns depend on the periods, the language, the width and the toggle callback only (never on the rows or the
  // expanded set): v9 renders each `cell` as a component type, so a new column list would remount every cell.
  const periodIds = block.periods.map((p) => p.id).join('|')
  const columns = useMemo<DataTableColumn<FinancialRow>[]>(() => {
    const showCurrency = mixedCurrency(block.periods)
    const label = col.display({
      id: 'label',
      size: wide ? 288 : 144,
      enableHiding: false,
      header: () => <>{t('table.breakdown')}</>,
      cell: ({ row }) => (row.original.type === 'item' ? <LabelCell row={row.original} toggle={onToggle} /> : <span>{loose(t)(`margins.${row.original.margin}`)}</span>),
    })
    const periods = block.periods.map((period, index) =>
      col.display({
        id: `p:${period.id}`,
        size: PERIOD_WIDTH,
        header: () => <PeriodHead period={period} showCurrency={showCurrency} menu={renderPeriodMenu?.(period)} />,
        cell: ({ row }) => <Figure row={row.original} index={index} />,
        meta: { cellClassName: FIGURE, headClassName: FIGURE },
      }),
    )
    return [label, ...periods]
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- periodIds stands for the periods' contents
  }, [periodIds, language, wide, onToggle, renderPeriodMenu, t])

  const table = useDataTable({ data: rows, columns, getRowId: (row) => row.id, pin: PIN })
  return (
    <DataTable
      table={table}
      caption={caption}
      rowProps={(row): DataTableRowProps => {
        const original = row.original
        return original.type === 'item'
          ? { attrs: { 'data-depth': String(original.depth), 'aria-level': String(original.depth + 1) } }
          : { className: original.first ? 'border-t border-dashed' : '', attrs: { 'data-margin': original.margin } }
      }}
    />
  )
}
