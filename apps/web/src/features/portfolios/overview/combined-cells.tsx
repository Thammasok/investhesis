import { ChevronRightIcon } from 'lucide-react'
import { useContext } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { SortHeader } from '@/components/data-table/sort-header'
import { Button } from '@/components/ui/button'
import { formatExactMoney, formatMoney, formatShares } from '@/lib/number-format'
import { VALUE_SCALE } from '../portfolio-ring-model'
import { CombinedContext } from './combined-context'
import type { CombinedSort } from './combined-sort'
import { ownMoney } from './overview-format'
import type { CombinedRow } from './overview-model'

function useCombined() {
  const value = useContext(CombinedContext)
  if (!value) throw new Error('Combined holdings cells render inside CombinedHoldingsTable')
  return value
}

export function Head({ column }: { column: CombinedSort }) {
  const { t } = useTranslation('portfolios')
  const ctx = useCombined()
  const label = t(`overview.holdings.columns.${column}`)
  return (
    <SortHeader
      label={label}
      name={t('overview.holdings.sortBy', { column: label })}
      active={ctx.sort.column === column}
      direction={ctx.sort.direction}
      onSort={() => ctx.onSort(column)}
    />
  )
}

/** The ticker, with a disclosure for a stock held in 2+ portfolios, or the portfolio's name under it when it is one. */
export function TickerCell({ row }: { row: CombinedRow }) {
  const { t } = useTranslation('portfolios')
  const { open, toggle, subId } = useCombined()
  const id = row.stock.id
  const link = (
    // Each link of the stacked pair is 24 px high (WCAG 2.2 target size: two smaller links one over the other overlap their 24 px circles).
    <Link to={`/stocks/${id}`} className="inline-block min-h-6 leading-6 underline-offset-4 hover:underline">
      {row.stock.ticker}
    </Link>
  )
  if (row.lines.length < 2) {
    const only = row.lines[0]
    return (
      <div className="min-w-0">
        <div>{link}</div>
        {only ? (
          <Link to={`/portfolios/${only.portfolioId}`} className="block min-h-6 truncate text-xs leading-6 font-normal text-muted-foreground underline-offset-4 hover:underline">
            {only.portfolioName}
          </Link>
        ) : null}
      </div>
    )
  }
  const expanded = open.has(id)
  return (
    <div className="flex items-center gap-1">
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-expanded={expanded}
        aria-controls={subId(id)}
        aria-label={t(expanded ? 'overview.holdings.hide' : 'overview.holdings.show', { ticker: row.stock.ticker })}
        onClick={() => toggle(id)}
      >
        <ChevronRightIcon aria-hidden="true" data-state={expanded ? 'open' : 'closed'} className="transition-transform data-[state=open]:rotate-90 motion-reduce:transition-none" />
      </Button>
      {link}
    </div>
  )
}

export const NameCell = ({ row }: { row: CombinedRow }) => (
  <span className="block max-w-full truncate" title={row.stock.name}>
    {row.stock.name}
  </span>
)
export const SharesCell = ({ row }: { row: CombinedRow }) => <>{formatShares(row.shares)}</>
export const AverageCostCell = ({ row }: { row: CombinedRow }) => <>{formatExactMoney(row.averageCost, row.currency)}</>
export const CostOwnCell = ({ row }: { row: CombinedRow }) => <>{ownMoney(row.costOwn, row.currency)}</>

/** A figure that may be unknown (no USD to THB rate): "—" for the eye, words for a screen reader. */
function Maybe({ text }: { text: string | null }) {
  const { t } = useTranslation('portfolios')
  if (text !== null) return <>{text}</>
  return (
    <span className="text-muted-foreground">
      <span aria-hidden="true">—</span>
      <span className="sr-only">{t('overview.notCounted')}</span>
    </span>
  )
}
export const CostThbCell = ({ row }: { row: CombinedRow }) => <Maybe text={row.costThb === null ? null : formatMoney(row.costThb, VALUE_SCALE, 'THB')} />
export const WeightCell = ({ row }: { row: CombinedRow }) => <Maybe text={row.weight} />
