import { useId, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'

type Props = {
  portfolio: { id: string; name: string; currency: 'USD' | 'THB' | null }
  /** Opens Edit with the Currency group focused; `button` is where focus returns on Cancel. */
  onSetCurrency: (id: string, button: HTMLButtonElement, options: { focus: 'currency' }) => void
}

/** The portfolio's currency as an outline badge, or "Currency not set" with a Set currency button. */
export function CurrencyMark({ portfolio, onSetCurrency }: Props) {
  const { t } = useTranslation('portfolios')
  const textId = useId()
  const button = useRef<HTMLButtonElement>(null)
  if (portfolio.currency !== null) {
    return (
      <Badge variant="outline" className="tabular-nums" data-portfolio-currency={portfolio.id}>
        {portfolio.currency}
      </Badge>
    )
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-1" data-portfolio-currency={portfolio.id}>
      <span id={textId} className="text-sm text-muted-foreground italic">
        {t('currency.notSet')}
      </span>
      <Button
        ref={button}
        type="button"
        variant="ghost"
        size="sm"
        aria-describedby={textId}
        onClick={() => button.current && onSetCurrency(portfolio.id, button.current, { focus: 'currency' })}
      >
        {t('currency.set')}
        <span className="sr-only"> {portfolio.name}</span>
      </Button>
    </span>
  )
}
