import type { PortfolioSummary } from '@investhesis/domain'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { moneyText } from '@/features/cash/cash-model'
import { formatRate } from '@/features/concentration/concentration-model'
import { formatMoney } from '@/lib/number-format'
import { cardFigures } from '../portfolios-model'
import { CurrencyMark } from './currency-mark'
import { PortfolioMenu, type PortfolioMenuActions } from './portfolio-menu'

type Props = PortfolioMenuActions & { onSetCurrency: (id: string, button: HTMLButtonElement, options: { focus: 'currency' }) => void } & { portfolio: PortfolioSummary; count: number; rate: string | null }

/** One portfolio: name, counts, cost per currency, the USD part converted when a rate is saved, View and the menu. */
export function PortfolioCard({ portfolio, count, rate, onEdit, onMove, onDelete, onSetCurrency }: Props) {
  const { t } = useTranslation('portfolios')
  const figures = cardFigures(portfolio, rate)
  const held = t('card.held', { count: portfolio.heldStocks })
  const trades = t('card.trades', { count: portfolio.transactions })
  const soldOut = portfolio.heldStocks === 0 && portfolio.transactions > 0
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 data-portfolio-heading={portfolio.id} tabIndex={-1} className="wrap-anywhere outline-none">
            {portfolio.name}
          </h2>
        </CardTitle>
        <CardAction className="flex items-center gap-1">
          {portfolio.currency !== null ? <CurrencyMark portfolio={portfolio} onSetCurrency={onSetCurrency} /> : null}
          <PortfolioMenu portfolio={portfolio} count={count} onEdit={onEdit} onMove={onMove} onDelete={onDelete} />
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-2">
        {portfolio.currency === null ? <CurrencyMark portfolio={portfolio} onSetCurrency={onSetCurrency} /> : null}
        {portfolio.description ? <p className="whitespace-pre-wrap text-sm text-muted-foreground wrap-anywhere">{portfolio.description}</p> : null}
        <p className="text-sm text-muted-foreground">{t(soldOut ? 'card.countsSoldOut' : 'card.counts', { held, trades })}</p>
        {figures.usd !== null || figures.thb !== null ? (
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 text-sm">
            {figures.usd !== null ? (
              <>
                <dt>{t('card.usd')}</dt>
                <dd className="text-right tabular-nums">{formatMoney(figures.usd, 2, 'USD')}</dd>
              </>
            ) : null}
            {figures.thb !== null ? (
              <>
                <dt>{t('card.thb')}</dt>
                <dd className="text-right tabular-nums">{formatMoney(figures.thb, 2, 'THB')}</dd>
              </>
            ) : null}
            {figures.converted !== null && rate !== null ? (
              <dd className="col-span-2 text-right text-muted-foreground tabular-nums">
                {t('card.converted', { amount: formatMoney(figures.converted, 2, 'THB'), rate: formatRate(rate) })}
              </dd>
            ) : null}
          </dl>
        ) : null}
        <p className="text-sm tabular-nums">
          <span className="text-muted-foreground">{t('card.cash')}</span> {moneyText(portfolio.cash.THB, 'THB')} · {moneyText(portfolio.cash.USD, 'USD')}
        </p>
        {figures.usdLeftOut ? (
          <p className="text-sm text-muted-foreground">
            {t('noRate.note')}{' '}
            <Link to="/concentration" className="underline underline-offset-4">
              {t('noRate.link')}
            </Link>
          </p>
        ) : null}
      </CardContent>
      <CardFooter className="justify-end">
        <Button asChild variant="outline" size="sm">
          <Link to={`/portfolios/${portfolio.id}`}>
            {t('card.view')}
            <span className="sr-only"> {portfolio.name}</span>
          </Link>
        </Button>
      </CardFooter>
    </Card>
  )
}

