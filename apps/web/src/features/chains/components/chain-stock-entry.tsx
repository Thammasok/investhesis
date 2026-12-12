import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Badge } from '@/components/ui/badge'
import { thb } from '@/features/concentration/concentration-model'
import type { Stock } from '@/features/stocks/types'

type Props = {
  stock: Stock
  held: boolean
  /** THB at cost, two decimals; `null` when the stock is not held or cannot be valued. */
  value: string | null
  /** `<chainId>:<stockId>`: the page finds the link again after a re-read to place focus. */
  entryKey?: string
  /** The entry menu: a second focus stop, outside the link. */
  menu?: ReactNode
  /** Relations with other stocks in view in this chain, drawn as a line only when one is non-zero (FR-312). */
  relationCounts?: { suppliers: number; customers: number; competitors: number } | undefined
}

/** One stock of a lane: a link to its page (ticker, Held, name and market, value), then its menu. */
export function ChainStockEntry({ stock, held, value, entryKey, menu, relationCounts }: Props) {
  const { t } = useTranslation('chains')
  const { t: tr } = useTranslation('relations')
  const line = relationCounts
    ? ([
        relationCounts.suppliers > 0 ? tr('chain.suppliers', { count: relationCounts.suppliers }) : '',
        relationCounts.customers > 0 ? tr('chain.customers', { count: relationCounts.customers }) : '',
        relationCounts.competitors > 0 ? tr('chain.competitors', { count: relationCounts.competitors }) : '',
      ]
        .filter(Boolean)
        .join(' · '))
    : ''
  return (
    <li className="flex items-start gap-1">
      <Link
        to={`/stocks/${stock.id}`}
        data-stock-entry={entryKey}
        className="group block min-w-0 flex-1 rounded-md px-2 py-1.5 outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="font-medium break-words">{stock.ticker}</span>
        {held ? (
          <Badge variant="secondary" className="ml-2">
            {t('entry.held')}
          </Badge>
        ) : null}
        <span className="block text-sm text-muted-foreground group-hover:text-accent-foreground break-words">{`${stock.name} · ${stock.market}`}</span>
        {value !== null ? <span className="block text-sm tabular-nums">{thb(value)}</span> : null}
        {line ? <span className="block text-xs text-muted-foreground group-hover:text-accent-foreground">{`${line} ${tr('chain.inChain')}`}</span> : null}
      </Link>
      {menu}
    </li>
  )
}
