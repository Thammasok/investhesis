import { InfoIcon, TriangleAlertIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { formatRate } from '@/features/concentration/concentration-model'
import { formatMoney } from '@/lib/number-format'
import { ownMoney } from './overview-format'
import { VALUE_SCALE } from '../portfolio-ring-model'
import type { CurrencyKey, Overview } from './overview-model'

const OWN: { key: CurrencyKey; currency: 'USD' | 'THB' }[] = [
  { key: 'usStocks', currency: 'USD' },
  { key: 'thaiStocks', currency: 'THB' },
  { key: 'usdCash', currency: 'USD' },
  { key: 'thbCash', currency: 'THB' },
]

/** The total, how it is made, the own-currency figures and the notes (portfolio-overview FR-001..FR-003, FR-008). */
export function OverviewSummary({ overview }: { overview: Overview }) {
  const { t } = useTranslation('portfolios')
  const thb = (v: bigint) => formatMoney(v, VALUE_SCALE, 'THB')
  const { counts } = overview
  const left = (key: CurrencyKey) => overview.byCurrency.find((c) => c.key === key)?.value === null
  return (
    <Card>
      <CardContent className="space-y-3">
        <div>
          <p className="text-sm text-muted-foreground">{t('overview.total')}</p>
          <p className="text-3xl font-semibold tabular-nums">{thb(overview.total)}</p>
          {overview.rate !== null ? <p className="text-sm text-muted-foreground">{t('overview.rate', { rate: formatRate(overview.rate) })}</p> : null}
        </div>
        <p className="text-sm tabular-nums">{t('overview.parts', { invested: thb(overview.invested), cash: thb(overview.cash) })}</p>
        {overview.usdLeftOut ? (
          <Alert>
            <TriangleAlertIcon aria-hidden="true" />
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-foreground">{t('overview.noRate')}</p>
              {/* The rate is set in a dialog that lives on /concentration (local state there), so the link goes to that page (R-8). */}
              <Button asChild variant="link" size="sm">
                <Link to="/concentration">{t('overview.setRate')}</Link>
              </Button>
            </div>
          </Alert>
        ) : null}
        <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
          {OWN.map(({ key, currency }) => (
            <div key={key} className="flex items-baseline gap-2">
              <dt className="text-muted-foreground">{t(`overview.${key}`)}</dt>
              <dd className="font-medium tabular-nums">
                {ownMoney(overview.own[key], currency)}
                {left(key) ? <span className="font-normal text-muted-foreground"> ({t('overview.notCounted')})</span> : null}
              </dd>
            </div>
          ))}
        </dl>
        <p className="text-sm tabular-nums">
          {t('count', { count: counts.portfolios })} · {t('card.held', { count: counts.heldStocks })} · {t('card.trades', { count: counts.trades })}
        </p>
        {overview.heldUnknownCount > 0 ? (
          <p role="note" className="flex items-start gap-2 text-sm text-muted-foreground">
            <InfoIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            {t('overview.heldUnknown', { count: overview.heldUnknownCount })}
          </p>
        ) : null}
      </CardContent>
    </Card>
  )
}
