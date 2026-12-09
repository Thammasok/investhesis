import { useContext } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { SortHeader } from '@/components/data-table/sort-header'
import { Badge } from '@/components/ui/badge'
import { TypeBadge } from '@/features/transactions/components/transaction-cells'
import type { TxSortColumn } from '@/features/transactions/transactions-sort'
import { useRowText } from '@/features/transactions/use-row-text'
import { formatShares, formatUnitMoney } from '@/lib/number-format'
import type { PortfolioTrade } from '../portfolios-data'
import { TradeTableContext } from './trade-table-context'

function useTable() {
  const value = useContext(TradeTableContext)
  if (!value) throw new Error('Trade cells render inside PortfolioTradesCard')
  return value
}

/** A sortable header (Date, Stock, Type, Shares, Price, Value); the cell's `aria-sort` is set by the table. */
export function Head({ column }: { column: TxSortColumn }) {
  const { t } = useTranslation('portfolios')
  const { sort, onSort } = useTable()
  const label = t(`trades.columns.${column}`)
  return <SortHeader label={label} name={t('trades.sortBy', { column: label })} active={sort.column === column} direction={sort.direction} onSort={() => onSort(column)} />
}

export function PlainHead({ column }: { column: 'name' | 'fee' | 'note' }) {
  const { t } = useTranslation('portfolios')
  return <span className="px-2">{t(`trades.columns.${column}`)}</span>
}

export const DateCell = ({ entry }: { entry: PortfolioTrade }) => <>{useRowText().when(entry)}</>

/** The ticker links to the stock's trades, with this portfolio picked there (design §Stock page landing). */
export function StockCell({ entry }: { entry: PortfolioTrade }) {
  const { portfolioId } = useTable()
  return (
    <Link to={`/stocks/${entry.stock.id}#transactions`} state={{ portfolioId }} className="font-medium underline-offset-4 hover:underline">
      {entry.stock.ticker}
    </Link>
  )
}

export const NameCell = ({ entry }: { entry: PortfolioTrade }) => (
  <span className="block max-w-48 truncate text-muted-foreground" title={entry.stock.name}>
    {entry.stock.name}
  </span>
)

export function TypeCell({ entry }: { entry: PortfolioTrade }) {
  const { t } = useTranslation('shares')
  return (
    <span className="flex flex-wrap items-center gap-1">
      <TypeBadge type={entry.type} />
      {entry.openingBalance ? (
        <Badge variant="outline" className="border-muted-foreground">
          {t('section.openingBalance')}
        </Badge>
      ) : null}
    </span>
  )
}

export const SharesCell = ({ entry }: { entry: PortfolioTrade }) => <>{formatShares(entry.shares)}</>
export const PriceCell = ({ entry }: { entry: PortfolioTrade }) => <>{formatUnitMoney(entry.price, entry.currency)}</>
export const FeeCell = ({ entry }: { entry: PortfolioTrade }) => <>{entry.fee ? formatUnitMoney(entry.fee, entry.currency) : '—'}</>
export const ValueCell = ({ entry }: { entry: PortfolioTrade }) => <>{useRowText().value(entry)}</>
export const NoteCell = ({ entry }: { entry: PortfolioTrade }) => (
  <span className="block max-w-56 truncate" title={entry.note ?? undefined}>
    {entry.note ?? '—'}
  </span>
)
