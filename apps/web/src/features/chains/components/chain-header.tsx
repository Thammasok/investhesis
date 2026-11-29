import type { Chain } from '@investhesis/domain'
import { ArrowRightIcon, PencilIcon } from 'lucide-react'
import type { Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { CardAction, CardDescription, CardHeader } from '@/components/ui/card'
import { countsText } from '../chains-model'

type Props = {
  chain: Chain
  headingId: string
  headingRef?: Ref<HTMLHeadingElement>
  /** `/stocks` filtered to this chain (FR-008). */
  stocksHref: string
  onRename?: (button: HTMLButtonElement) => void
}

/** Title, Stocks and Rename, the totals line and the other spellings: the head of a chain card in both views (FR-110). */
export function ChainHeader({ chain, headingId, headingRef, stocksHref, onRename }: Props) {
  const { t } = useTranslation('chains')
  const valued = chain.areas.some((a) => a.stocks.some((s) => s.value !== null))
  const others = chain.spellings.slice(1)
  return (
    <CardHeader>
      <h2 id={headingId} ref={headingRef} tabIndex={-1} className="font-heading text-base font-semibold break-words outline-none">
        {chain.title}
      </h2>
      <CardAction className="flex flex-wrap gap-2">
        <Button variant="ghost" size="sm" asChild>
          <Link to={stocksHref}>
            {t('section.stocks')}
            <ArrowRightIcon aria-hidden="true" />
          </Link>
        </Button>
        <Button type="button" variant="outline" size="sm" data-chain-rename={chain.key} onClick={(e) => onRename?.(e.currentTarget)}>
          <PencilIcon aria-hidden="true" />
          {t('section.rename')}
        </Button>
      </CardAction>
      <CardDescription className="tabular-nums">
        {countsText({ count: chain.count, held: chain.held, value: chain.value, valued })}
      </CardDescription>
      {others.length > 0 ? (
        <p className="text-xs text-muted-foreground break-words">{t('section.alsoSpelled', { names: others.join(', ') })}</p>
      ) : null}
    </CardHeader>
  )
}
