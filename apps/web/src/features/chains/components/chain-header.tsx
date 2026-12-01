import type { Chain } from '@investhesis/domain'
import { ArrowRightIcon } from 'lucide-react'
import type { ReactNode, Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { CardDescription, CardHeader } from '@/components/ui/card'
import { countsText } from '../chains-model'
import { ChainDescriptionText } from './chain-description'

type Props = {
  chain: Chain
  headingId: string
  headingRef?: Ref<HTMLHeadingElement>
  /** `/stocks` filtered to this chain (FR-008). */
  stocksHref: string
  /** The Add stocks button (T-008 fills it); it comes before Stocks in the tab order. */
  addSlot?: ReactNode
  /** The chain menu (`ChainMenu`), last in the action group. */
  menu?: ReactNode
}

/** Title, actions, the totals line and the description: the head of a chain card in both views. */
export function ChainHeader({ chain, headingId, headingRef, stocksHref, addSlot, menu }: Props) {
  const { t } = useTranslation('chains')
  const valued = chain.areas.some((a) => a.stocks.some((s) => s.value !== null))
  return (
    <CardHeader className="flex flex-wrap items-start gap-x-2 gap-y-1">
      <h2
        id={headingId}
        ref={headingRef}
        data-chain-heading={chain.id}
        tabIndex={-1}
        className="min-w-0 flex-1 basis-40 font-heading text-base font-semibold break-words outline-none"
      >
        {chain.title}
      </h2>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {addSlot}
        <Button variant="ghost" size="sm" asChild>
          <Link to={stocksHref}>
            {t('section.stocks')}
            <ArrowRightIcon aria-hidden="true" />
          </Link>
        </Button>
        {menu}
      </div>
      <CardDescription className="basis-full tabular-nums">
        {chain.count === 0 ? t('section.noStocksYet') : countsText({ count: chain.count, held: chain.held, value: chain.value, valued })}
      </CardDescription>
      {chain.description ? <ChainDescriptionText text={chain.description} /> : null}
    </CardHeader>
  )
}
