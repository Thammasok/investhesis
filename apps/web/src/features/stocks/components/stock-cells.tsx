import { StarIcon } from 'lucide-react'
import { useContext } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { SortHeader } from '@/components/data-table/sort-header'
import { Badge } from '@/components/ui/badge'
import { FavoriteButton } from '@/features/favorites/favorite-button'
import { useLensLabels } from '@/i18n/labels'
import { formatShares } from '@/lib/number-format'
import type { SortColumn } from '../sort-stocks'
import type { Stock } from '../types'
import { StockTableContext } from './stock-table-context'

function useTable() {
  const value = useContext(StockTableContext)
  if (!value) throw new Error('StockTable cells render inside StockTable')
  return value
}

/** The Lists cell: up to two list badges, then `+N`; a dash with a screen-reader label when none. */
export function ListBadges({ names }: { names: string[] }) {
  const { t } = useTranslation('stocks')
  if (names.length === 0) {
    return (
      <>
        <span aria-hidden="true">—</span>
        <span className="sr-only">{t('table.noLists')}</span>
      </>
    )
  }
  return (
    <span className="flex flex-wrap items-center gap-1">
      {names.slice(0, 2).map((name, i) => (
        <Badge key={`${name}-${i}`} variant="secondary" className="max-w-32 truncate" title={name}>
          {name}
        </Badge>
      ))}
      {names.length > 2 ? <span className="text-xs">+{names.length - 2}</span> : null}
    </span>
  )
}

/** The Held cell: a badge and the shares when known; a dash with a screen-reader label when not held. */
export function HeldCell({ stock }: { stock: Stock }) {
  const labels = useLensLabels()
  if (!stock.holding) {
    return (
      <span className="text-muted-foreground">
        <span aria-hidden="true">—</span>
        <span className="sr-only">{labels.holdingState('notHeld')}</span>
      </span>
    )
  }
  const shares = formatShares(stock.holding.shares)
  return (
    <span className="flex items-center gap-1.5">
      <Badge variant="secondary">{labels.holdingState('held')}</Badge>
      {shares ? <span className="tabular-nums text-muted-foreground">{shares}</span> : null}
    </span>
  )
}

/** A sortable header: the button and its sort arrow; the cell's `aria-sort` is set by the table. */
export function Head({ column, iconOnly = false }: { column: SortColumn; iconOnly?: boolean }) {
  const { t } = useTranslation('stocks')
  const { sort, onSort } = useTable()
  const label = t(`table.columns.${column}`)
  return (
    <SortHeader
      label={label}
      name={t('table.sortBy', { column: label })}
      active={sort.column === column}
      direction={sort.direction}
      onSort={() => onSort(column)}
      icon={iconOnly ? <StarIcon className="size-3.5" aria-hidden="true" /> : undefined}
    />
  )
}

export function ActionsHead() {
  const { t } = useTranslation('stocks')
  return <span className="sr-only">{t('table.columns.actions')}</span>
}

export function FavoriteCell({ stock }: { stock: Stock }) {
  const { onFavoritePress } = useTable()
  return <FavoriteButton stock={stock} onPress={() => onFavoritePress?.(stock, !stock.favorite)} />
}

export function TickerCell({ stock }: { stock: Stock }) {
  return (
    <Link
      to={`/stocks/${stock.id}`}
      className="underline-offset-4 hover:underline focus-visible:underline"
      onClick={(event) => event.stopPropagation()}
    >
      {stock.ticker}
    </Link>
  )
}

export function SectorCell({ stock }: { stock: Stock }) {
  const labels = useLensLabels()
  return (
    <>
      {stock.gicsSector ? labels.lensValue('gicsSector', stock.gicsSector) : '—'}
      {stock.market === 'TH' && stock.setIndustryGroup ? (
        <span className="block text-muted-foreground">{labels.lensValue('setIndustryGroup', stock.setIndustryGroup)}</span>
      ) : null}
    </>
  )
}

export function LensCell({ stock, lens }: { stock: Stock; lens: 'size' | 'style' }) {
  const labels = useLensLabels()
  const value = stock[lens]
  return <>{value ? labels.lensValue(lens, value) : '—'}</>
}

export function ListsCell({ stock }: { stock: Stock }) {
  const { listNames } = useTable()
  return <ListBadges names={stock.listIds.flatMap((id) => listNames.get(id) ?? [])} />
}

export function ActionCell({ stock }: { stock: Stock }) {
  return <>{useTable().renderRowAction?.(stock)}</>
}

