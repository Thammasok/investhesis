import { MAX_PORTFOLIOS } from '@investhesis/domain'
import { BriefcaseIcon, PlusIcon } from 'lucide-react'
import { useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useLoaderData } from 'react-router'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { PortfolioCard } from '@/features/portfolios/components/portfolio-card'
import type { PortfoliosPageData } from '@/features/portfolios/portfolios-data'
import { overviewOf } from '@/features/portfolios/overview/overview-model'
import { OverviewSection } from '@/features/portfolios/overview/overview-section'
import { usePortfolioActions } from '@/features/portfolios/use-portfolio-actions'

export function Component() {
  const { t } = useTranslation('portfolios')
  const { portfolios, stocks, settings } = useLoaderData() as PortfoliosPageData
  const rate = settings.usdThbRate
  const actions = usePortfolioActions({ portfolios })
  const newRef = useRef<HTMLButtonElement>(null)
  const full = portfolios.length >= MAX_PORTFOLIOS
  const overview = useMemo(() => overviewOf({ portfolios, stocks, rate }), [portfolios, stocks, rate])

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

  // One return, so the dialogs keep their place among the section's children whether or not there are portfolios: with
  // two returns a first create from the empty state moved them one position and remounted the open dialog (blank, left open).
  return (
    <section className="space-y-6">
      <PageHeader title={t('title')} actions={portfolios.length === 0 ? undefined : newWithLimit} />
      {portfolios.length === 0 ? (
        <Card className="items-center gap-3 py-12 text-center">
          <BriefcaseIcon className="size-8 text-muted-foreground" aria-hidden="true" />
          <h2 className="font-heading text-lg font-semibold">{t('empty.title')}</h2>
          <p className="text-sm text-muted-foreground">{t('empty.body')}</p>
          {newWithLimit}
          <p className="text-sm text-muted-foreground">{t('empty.hint')}</p>
        </Card>
      ) : (
        <>
          <OverviewSection overview={overview} />
          <ul aria-label={t('title')} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {portfolios.map((p) => (
              <li key={p.id}>
                <PortfolioCard portfolio={p} count={portfolios.length} rate={rate} onEdit={actions.openEdit} onSetCurrency={actions.openEdit} onMove={actions.openMove} onDelete={actions.openDelete} />
              </li>
            ))}
          </ul>
        </>
      )}
      {actions.dialogs}
    </section>
  )
}
