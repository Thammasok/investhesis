import type { Chain } from '@investhesis/domain'
import { useId, type Ref } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import type { Stock } from '@/features/stocks/types'
import { leftOutText } from '../chains-model'
import { ChainHeader } from './chain-header'
import { Lane } from './lane'

type Props = {
  chain: Chain
  stocksById: ReadonlyMap<string, Stock>
  /** `/stocks` filtered to this chain (FR-008). */
  stocksHref: string
  /** Wired by the rename dialog (T-006); the button is present until then. */
  onRename?: (button: HTMLButtonElement) => void
  headingRef?: Ref<HTMLHeadingElement>
}

/** One chain: title and actions, summary, the three lanes, then Integrated and No position when used. */
export function ChainSection({ chain, stocksById, stocksHref, onRename, headingRef }: Props) {
  const headingId = useId()
  const lanes = chain.areas.filter((a) => a.position === 'Upstream' || a.position === 'Midstream' || a.position === 'Downstream')
  const extra = chain.areas.filter((a) => a.position === 'Integrated' || a.position === 'NoPosition')
  const leftOut = leftOutText(chain.leftOut)
  return (
    <Card role="region" aria-labelledby={headingId}>
      <ChainHeader chain={chain} headingId={headingId} headingRef={headingRef} stocksHref={stocksHref} onRename={onRename} />
      <CardContent className="space-y-4">
        <div className="grid gap-4 md:grid-cols-3">
          {lanes.map((area, i) => (
            <div key={area.position} className="contents">
              {i > 0 ? <Separator className="md:hidden" /> : null}
              <Lane area={area} stocksById={stocksById} />
            </div>
          ))}
        </div>
        {extra.map((area) => (
          <div key={area.position} className="space-y-4">
            <Separator className="md:hidden" />
            <Lane area={area} stocksById={stocksById} />
          </div>
        ))}
        {leftOut ? <p className="text-sm text-muted-foreground">{leftOut}</p> : null}
      </CardContent>
    </Card>
  )
}
