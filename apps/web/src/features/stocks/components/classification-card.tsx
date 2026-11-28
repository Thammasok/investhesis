import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useLensLabels } from '@/i18n/labels'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import type { Stock } from '../types'

/** An unset lens: a dash for the eye, "not set" for a screen reader. */
function Unset() {
  const { t } = useTranslation('stocks')
  return (
    <>
      <span aria-hidden="true">—</span>
      <span className="sr-only">{t('classification.notSet')}</span>
    </>
  )
}

/** Marks a value taken from the sector (`lensSources[field] === "default"`). */
function DefaultBadge() {
  const { t } = useTranslation('stocks')
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge variant="outline" tabIndex={0} className="ml-2">
          {t('classification.default')}
        </Badge>
      </TooltipTrigger>
      <TooltipContent>{t('classification.defaultHint')}</TooltipContent>
    </Tooltip>
  )
}

function Row({ label, children }: { label: string; children: ReactNode | undefined }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="break-words">{children ?? <Unset />}</dd>
    </>
  )
}


/** The 10 lenses of a stock as a description list (ux-design.md §Stock detail). */
export function ClassificationCard({ stock, className }: { stock: Stock; className?: string }) {
  const { t } = useTranslation('stocks')
  const labels = useLensLabels()
  const text = (lens: string, value: string | null): string | undefined => (value ? labels.lensValue(lens, value) : undefined)
  const joined = (lens: string, values: string[]): string | undefined =>
    values.length > 0 ? values.map((v) => labels.lensValue(lens, v)).join(', ') : undefined
  const isDefault = (field: string) => stock.lensSources[field] === 'default'
  const chain = stock.valueChain
    ? stock.valueChainPosition && stock.valueChainPosition !== 'None'
      ? `${stock.valueChain} · ${labels.lensValue('valueChainPosition', stock.valueChainPosition)}`
      : stock.valueChain
    : undefined

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle>
          <h2>{t('classification.title')}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-[minmax(8rem,auto)_1fr] gap-x-4 gap-y-2 text-sm">
          <Row label={t('fields.gicsSector')}>
            {stock.gicsSector ? (
              <>
                {labels.lensValue('gicsSector', stock.gicsSector)}
                {stock.market === 'TH' && stock.setIndustryGroup ? (
                  <span className="block text-muted-foreground">{labels.lensValue('setIndustryGroup', stock.setIndustryGroup)}</span>
                ) : null}
              </>
            ) : undefined}
          </Row>
          <Row label={t('fields.valueChain')}>{chain}</Row>
          <Row label={t('fields.economicCycle')}>
            {stock.economicCycle ? (
              <>
                {labels.lensValue('economicCycle', stock.economicCycle)}
                {isDefault('economicCycle') ? <DefaultBadge /> : null}
              </>
            ) : undefined}
          </Row>
          <Row label={t('fields.size')}>{text('size', stock.size)}</Row>
          <Row label={t('fields.style')}>{text('style', stock.style)}</Row>
          <Row label={t('classification.lynchType')}>{text('lynchType', stock.lynchType)}</Row>
          <Row label={t('fields.lifeCycle')}>{text('lifeCycle', stock.lifeCycle)}</Row>
          <Row label={t('fields.customers')}>{joined('customers', stock.customers)}</Row>
          <Row label={t('fields.revenueTypes')}>{joined('revenueTypes', stock.revenueTypes)}</Row>
          <Row label={t('fields.moat')}>{text('moat', stock.moat)}</Row>
          <Row label={t('fields.themes')}>
            {stock.themes.length > 0 ? (
              <span className="flex flex-wrap gap-1">
                {stock.themes.map((theme) => (
                  <Badge key={theme} variant="secondary">
                    {theme}
                  </Badge>
                ))}
              </span>
            ) : undefined}
          </Row>
          <Row label={t('fields.volatility')}>{text('volatility', stock.volatility)}</Row>
        </dl>
      </CardContent>
    </Card>
  )
}
