import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatExactMoney, formatMoney, formatShares } from '@/lib/number-format'
import { cn } from '@/lib/utils'
import type { DetailSort, DetailSortState, HoldingRow } from '../portfolios-model'

type Props = {
  name: string
  rows: readonly HoldingRow[]
  sort: DetailSortState
  onSort: (column: DetailSort) => void
}

const weightText = (row: HoldingRow) => (row.weight === null ? null : `${row.weight}%`)

function Head({ column, sort, onSort, className }: { column: DetailSort; sort: DetailSortState; onSort: (c: DetailSort) => void; className?: string }) {
  const { t } = useTranslation('portfolios')
  const active = sort.column === column
  const label = t(`detail.columns.${column}`)
  const Icon = !active ? ArrowUpDownIcon : sort.direction === 'asc' ? ArrowUpIcon : ArrowDownIcon
  return (
    <TableHead aria-sort={active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'} className={cn('bg-background', className)}>
      <Button type="button" variant="ghost" size="sm" className="-ml-2 h-auto min-h-8 whitespace-normal" aria-label={t('detail.sortBy', { column: label })} onClick={() => onSort(column)}>
        {label}
        <Icon className="size-3.5" aria-hidden="true" />
      </Button>
    </TableHead>
  )
}

function Weight({ row }: { row: HoldingRow }) {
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

/** The stocks held in a portfolio: a table from `sm`, stacked rows below. Exact figures; the ticker opens the stock's position. */
export function PortfolioHoldingsTable({ name, rows, sort, onSort }: Props) {
  const { t } = useTranslation('portfolios')
  return (
    <>
      <div className="hidden overflow-x-auto rounded-lg border sm:block">
        <Table>
          <TableCaption className="sr-only">{t('detail.caption', { name })}</TableCaption>
          <TableHeader>
            <TableRow>
              <Head column="ticker" sort={sort} onSort={onSort} />
              <TableHead>{t('detail.columns.name')}</TableHead>
              <TableHead>{t('detail.columns.market')}</TableHead>
              <Head column="shares" sort={sort} onSort={onSort} className="text-right" />
              <TableHead className="text-right">{t('detail.columns.averageCost')}</TableHead>
              <Head column="costBasis" sort={sort} onSort={onSort} className="text-right" />
              <Head column="weight" sort={sort} onSort={onSort} className="text-right" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.stock.id}>
                <TableCell className="font-medium">
                  <Link to={`/stocks/${row.stock.id}#position`} className="underline-offset-4 hover:underline">
                    {row.stock.ticker}
                  </Link>
                </TableCell>
                <TableCell className="max-w-64 wrap-anywhere">{row.stock.name}</TableCell>
                <TableCell>{row.stock.market}</TableCell>
                <TableCell className="text-right tabular-nums">{formatShares(row.shares)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatExactMoney(row.averageCost, row.currency)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatMoney(row.basis, 8, row.currency)}</TableCell>
                <TableCell className="text-right tabular-nums">
                  <Weight row={row} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <ul className="flex flex-col sm:hidden">
        {rows.map((row) => (
          <li
            key={row.stock.id}
            className="flex flex-col gap-1 border-b py-3"
            aria-label={t('detail.row', {
              ticker: row.stock.ticker,
              name: row.stock.name,
              shares: formatShares(row.shares) ?? '',
              cost: formatExactMoney(row.averageCost, row.currency) ?? '',
              basis: formatMoney(row.basis, 8, row.currency),
              weight: weightText(row) ?? t('detail.noWeight'),
            })}
          >
            <div className="flex items-baseline justify-between gap-3">
              <span className="wrap-anywhere">
                <Link to={`/stocks/${row.stock.id}#position`} className="font-medium underline-offset-4 hover:underline">
                  {row.stock.ticker}
                </Link>
                {' · '}
                {row.stock.name}
              </span>
              <span className="tabular-nums">
                <Weight row={row} />
              </span>
            </div>
            <p className="text-sm text-muted-foreground tabular-nums">
              {t('detail.rowFigures', {
                shares: formatShares(row.shares) ?? '',
                cost: formatExactMoney(row.averageCost, row.currency) ?? '',
                basis: formatMoney(row.basis, 8, row.currency),
              })}
            </p>
          </li>
        ))}
      </ul>
    </>
  )
}
