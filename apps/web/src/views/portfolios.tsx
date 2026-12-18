import { MAX_PORTFOLIOS } from '@investhesis/domain'
import { BriefcaseIcon, PlusIcon } from 'lucide-react'
import { useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useLoaderData, useSearchParams } from 'react-router'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { PortfolioCard } from '@/features/portfolios/components/portfolio-card'
import type { PortfoliosPageData } from '@/features/portfolios/portfolios-data'
import { overviewOf } from '@/features/portfolios/overview/overview-model'
import { OverviewSection } from '@/features/portfolios/overview/overview-section'
import { PORTFOLIOS_TABS, portfoliosTabSearch, readPortfoliosTab, type PortfoliosTab } from '@/features/portfolios/portfolios-tab'
import { usePortfolioActions } from '@/features/portfolios/use-portfolio-actions'

export function Component() {
  const { t } = useTranslation('portfolios')
  const { portfolios, stocks, settings } = useLoaderData() as PortfoliosPageData
  const rate = settings.usdThbRate
  const [params, setParams] = useSearchParams()
  const tab = readPortfoliosTab(params)
  const pickTab = (next: string) => {
    if ((PORTFOLIOS_TABS as readonly string[]).includes(next)) setParams(new URLSearchParams(portfoliosTabSearch(params, next as PortfoliosTab)), { replace: true })
  }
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
        // Both panels stay mounted (hidden by CSS) so an open dialog or an Undo toast outlives a switch, as on the stock page.
        <Tabs value={tab} onValueChange={pickTab}>
          <TabsList aria-label={t('tabs.label')}>
            <TabsTrigger value="overview">{t('tabs.overview')}</TabsTrigger>
            <TabsTrigger value="portfolios">{t('tabs.portfolios')}</TabsTrigger>
          </TabsList>
          <TabsContent value="overview" forceMount className="mt-4 data-[state=inactive]:hidden">
            <OverviewSection overview={overview} />
          </TabsContent>
          <TabsContent value="portfolios" forceMount className="mt-4 data-[state=inactive]:hidden">
            <ul aria-label={t('title')} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {portfolios.map((p) => (
                <li key={p.id}>
                  <PortfolioCard portfolio={p} count={portfolios.length} rate={rate} onEdit={actions.openEdit} onSetCurrency={actions.openEdit} onMove={actions.openMove} onDelete={actions.openDelete} />
                </li>
              ))}
            </ul>
          </TabsContent>
        </Tabs>
      )}
      {actions.dialogs}
    </section>
  )
}
