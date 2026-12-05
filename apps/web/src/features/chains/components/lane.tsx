import type { ChainAreaGroup } from '@investhesis/domain'
import { PlusIcon } from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import type { Stock } from '@/features/stocks/types'
import { countsText } from '../chains-model'
import { ChainStockEntry } from './chain-stock-entry'
import type { StockActions } from './stock-actions'
import { StockEntryMenu } from './stock-entry-menu'

type Props = {
  area: ChainAreaGroup
  stocksById: ReadonlyMap<string, Stock>
  /** The chain the lane belongs to; with `actions`, the lane gets its [+] and entry menus. */
  chain?: { id: string; name: string }
  actions?: StockActions
  /** Per stock id, its relations with other stocks in view in this chain. */
  relationCounts?: Record<string, { suppliers: number; customers: number; competitors: number }> | undefined
}

/** One area of a chain: heading (with its [+]), counts line, then its stocks as a list (or "No stocks"). */
export function Lane({ area, stocksById, chain, actions, relationCounts }: Props) {
  const { t } = useTranslation('chains')
  const headingId = useId()
  const valued = area.stocks.some((s) => s.value !== null)
  return (
    <section aria-labelledby={headingId} className="space-y-1 md:rounded-lg md:border md:p-3">
      <div className="flex items-center justify-between gap-2">
        <h3
          id={headingId}
          tabIndex={-1}
          data-area-heading={chain ? `${chain.id}:${area.position}` : undefined}
          className="min-w-0 text-sm font-medium break-words outline-none"
        >
          {t(`lane.${area.position}`)}
        </h3>
        {chain && actions ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            disabled={!actions.canAdd}
            aria-label={t('add.areaButton', { area: t(`area.${area.position}`) })}
            data-area-add={`${chain.id}:${area.position}`}
            onClick={(event) => actions.onAdd(chain, area.position, event.currentTarget)}
          >
            <PlusIcon aria-hidden="true" />
          </Button>
        ) : null}
      </div>
      {area.count === 0 ? (
        <p className="text-sm text-muted-foreground">{t('lane.noStocks')}</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground tabular-nums">
            {countsText({ count: area.count, held: area.held, value: area.value, valued, share: area.valueShare })}
          </p>
          <ul className="space-y-0.5">
            {area.stocks.map((entry) => {
              const stock = stocksById.get(entry.id)
              if (!stock) return null
              const who = { id: stock.id, ticker: stock.ticker }
              return (
                <ChainStockEntry
                  key={entry.id}
                  stock={stock}
                  held={entry.held}
                  value={entry.value}
                  entryKey={chain ? `${chain.id}:${stock.id}` : undefined}
                  relationCounts={relationCounts?.[stock.id]}
                  menu={
                    chain && actions ? (
                      <StockEntryMenu
                        ticker={stock.ticker}
                        area={area.position}
                        onMove={(to) => actions.onMove(chain, who, area.position, to)}
                        onRemove={() => actions.onRemove(chain, who, area.position)}
                      />
                    ) : null
                  }
                />
              )
            })}
          </ul>
        </>
      )}
    </section>
  )
}
