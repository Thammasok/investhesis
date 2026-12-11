import { useContext } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { SortHeader } from '@/components/data-table/sort-header'
import { formatExactMoney, formatMoney, formatShares } from '@/lib/number-format'
import type { DetailSort, HoldingRow } from '../portfolios-model'
import { HoldingsTableContext } from './holdings-table-context'

export function Head({ column }: { column: DetailSort }) {
  const { t } = useTranslation('portfolios')
  const ctx = useContext(HoldingsTableContext)
  if (!ctx) throw new Error('Holdings headers render inside PortfolioHoldingsTable')
  const label = t(`detail.columns.${column}`)
  return (
    <SortHeader
      label={label}
      name={t('detail.sortBy', { column: label })}
      active={ctx.sort.column === column}
      direction={ctx.sort.direction}
      onSort={() => ctx.onSort(column)}
    />
  )
}

const weightText = (row: HoldingRow) => (row.weight === null ? null : `${row.weight}%`)

export function WeightCell({ row }: { row: HoldingRow }) {
  const { t } = useTranslation('portfolios')
  const text = weightText(row)
  if (text !== null) return <>{text}</>
  return (
    <span className="text-muted-foreground">
      <span aria-hidden="true">—</span>
      <span className="sr-only">{t('detail.noWeight')}</span>
    </span>
  )
}

export function TickerCell({ row }: { row: HoldingRow }) {
  return (
    <Link to={`/stocks/${row.stock.id}?tab=transactions#position`} className="underline-offset-4 hover:underline">
      {row.stock.ticker}
    </Link>
  )
}

export const NameCell = ({ row }: { row: HoldingRow }) => <span className="block max-w-full truncate" title={row.stock.name}>
    {row.stock.name}
  </span>
export const SharesCell = ({ row }: { row: HoldingRow }) => <>{formatShares(row.shares)}</>
export const AverageCostCell = ({ row }: { row: HoldingRow }) => <>{formatExactMoney(row.averageCost, row.currency)}</>
export const CostBasisCell = ({ row }: { row: HoldingRow }) => <>{formatMoney(row.basis, 8, row.currency)}</>
