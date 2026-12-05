import type { Chain } from '@investhesis/domain'
import { useId, type ReactNode, type Ref } from 'react'
import { PlusIcon, UploadIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import type { Stock } from '@/features/stocks/types'
import { leftOutText } from '../chains-model'
import { ChainHeader } from './chain-header'
import { Lane } from './lane'
import type { StockActions } from './stock-actions'

type Props = {
  chain: Chain
  stocksById: ReadonlyMap<string, Stock>
  /** `/stocks` filtered to this chain (FR-008). */
  stocksHref: string
  menu?: ReactNode
  addSlot?: ReactNode
  /** No stock is saved at all: say so, with the ways to add one (FR-215). */
  needStocks?: boolean
  headingRef?: Ref<HTMLHeadingElement>
  /** Add, move and remove stocks (T-008); without it the lanes are read-only. */
  actions?: StockActions
  relationCounts?: Record<string, { suppliers: number; customers: number; competitors: number }> | undefined
}

/** One chain: title and actions, summary, the three lanes, then Integrated and No position when used. */
export function ChainSection({ chain, stocksById, stocksHref, menu, addSlot, needStocks = false, headingRef, actions, relationCounts }: Props) {
  const { t } = useTranslation('chains')
  const headingId = useId()
  const lanes = chain.areas.filter((a) => a.position === 'Upstream' || a.position === 'Midstream' || a.position === 'Downstream')
  const extra = chain.areas.filter((a) => a.position === 'Integrated' || a.position === 'NoPosition')
  const leftOut = leftOutText(chain.leftOut)
  const who = { id: chain.id, name: chain.title }
  return (
    <Card role="region" aria-labelledby={headingId}>
      <ChainHeader chain={chain} headingId={headingId} headingRef={headingRef} stocksHref={stocksHref} menu={menu} addSlot={addSlot} />
      <CardContent className="space-y-4">
        {needStocks ? (
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">{t('section.needStocks')}</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" asChild>
                <Link to="/stocks/new">
                  <PlusIcon aria-hidden="true" />
                  {t('empty.add')}
                </Link>
              </Button>
              <Button variant="outline" size="sm" asChild>
                <Link to="/import-export">
                  <UploadIcon aria-hidden="true" />
                  {t('empty.import')}
                </Link>
              </Button>
            </div>
          </div>
        ) : null}
        <div className="grid gap-4 md:grid-cols-3">
          {lanes.map((area, i) => (
            <div key={area.position} className="contents">
              {i > 0 ? <Separator className="md:hidden" /> : null}
              <Lane area={area} stocksById={stocksById} chain={who} actions={actions} relationCounts={relationCounts} />
            </div>
          ))}
        </div>
        {extra.map((area) => (
          <div key={area.position} className="space-y-4">
            <Separator className="md:hidden" />
            <Lane area={area} stocksById={stocksById} chain={who} actions={actions} relationCounts={relationCounts} />
          </div>
        ))}
        {leftOut ? <p className="text-sm text-muted-foreground">{leftOut}</p> : null}
      </CardContent>
    </Card>
  )
}
