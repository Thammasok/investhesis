import { MAX_PORTFOLIOS } from '@investhesis/domain'
import { BriefcaseIcon, PlusIcon } from 'lucide-react'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLoaderData } from 'react-router'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { PortfolioCard } from '@/features/portfolios/components/portfolio-card'
import type { PortfoliosPageData } from '@/features/portfolios/portfolios-data'
import { cardFigures, pageTotal } from '@/features/portfolios/portfolios-model'
import { usePortfolioActions } from '@/features/portfolios/use-portfolio-actions'
import { formatMoney } from '@/lib/number-format'

export function Component() {
  const { t } = useTranslation('portfolios')
  const { portfolios, settings } = useLoaderData() as PortfoliosPageData
  const rate = settings.usdThbRate
  const actions = usePortfolioActions({ portfolios })
  const newRef = useRef<HTMLButtonElement>(null)
  const full = portfolios.length >= MAX_PORTFOLIOS

  const newButton = (
    <Button
      ref={newRef}
      type="button"
      className="w-full sm:w-auto"
      aria-disabled={full ? true : undefined}
      aria-describedby={full ? 'portfolio-limit' : undefined}
      onClick={() => {
        if (!full) actions.openCreate(newRef.current)
      }}
    >
      <PlusIcon aria-hidden="true" />
      {t('newPortfolio')}
    </Button>
  )
  const newWithLimit = full ? (
    <>
      <span id="portfolio-limit" className="sr-only">
        {t('limit', { max: MAX_PORTFOLIOS })}
      </span>
      <Tooltip>
        <TooltipTrigger asChild>{newButton}</TooltipTrigger>
        <TooltipContent>{t('limit', { max: MAX_PORTFOLIOS })}</TooltipContent>
      </Tooltip>
    </>
  ) : (
    newButton
  )

  if (portfolios.length === 0) {
    return (
      <section className="space-y-6">
        <PageHeader title={t('title')} />
        <Card className="items-center gap-3 py-12 text-center">
          <BriefcaseIcon className="size-8 text-muted-foreground" aria-hidden="true" />
          <h2 className="font-heading text-lg font-semibold">{t('empty.title')}</h2>
          <p className="text-sm text-muted-foreground">{t('empty.body')}</p>
          {newWithLimit}
          <p className="text-sm text-muted-foreground">{t('empty.hint')}</p>
        </Card>
        {actions.dialogs}
      </section>
    )
  }

  const { total, usdLeftOut } = pageTotal(portfolios, rate)
  const anyCost = portfolios.some((p) => cardFigures(p, rate).counted > 0n || cardFigures(p, rate).usdLeftOut)
  const count = t('count', { count: portfolios.length })
  return (
    <section className="space-y-6">
      <PageHeader
        title={t('title')}
        description={
          <>
            {anyCost ? t('total', { amount: formatMoney(total, 2, 'THB'), portfolios: count }) : t('totalNone', { portfolios: count })}
            {usdLeftOut ? (
              <>
                {' · '}
                {t('noRate.note')}{' '}
                <Link to="/concentration" className="underline underline-offset-4">
                  {t('noRate.link')}
                </Link>
              </>
            ) : null}
          </>
        }
        actions={newWithLimit}
      />
      <ul aria-label={t('title')} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {portfolios.map((p) => (
          <li key={p.id}>
            <PortfolioCard portfolio={p} count={portfolios.length} rate={rate} onEdit={actions.openEdit} onSetCurrency={actions.openEdit} onMove={actions.openMove} onDelete={actions.openDelete} />
          </li>
        ))}
      </ul>
      {actions.dialogs}
    </section>
  )
}
