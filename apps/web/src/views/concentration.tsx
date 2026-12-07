import { ChartPieIcon, PlusIcon, SlidersHorizontalIcon, UploadIcon } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useFetchers, useLoaderData, useSearchParams } from 'react-router'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Controls } from '@/features/concentration/components/controls'
import { GroupTable } from '@/features/concentration/components/group-table'
import { AdviceNote, LeftOutNote, MultiValueNote } from '@/features/concentration/components/notes'
import { ConcentrationSettingsDialog } from '@/features/concentration/components/settings-dialog'
import { FallbackNotes, FlagSummary } from '@/features/concentration/components/summary'
import type { ConcentrationData } from '@/features/concentration/concentration-data'
import { planView, readView, type Measure } from '@/features/concentration/concentration-model'
import { useFavoriteOverlay } from '@/features/favorites/use-favorite-overlay'
import { stocksInScope } from '@/features/stock-filters/scope'
import { AddressNotes } from '@/features/stock-filters/address-notes'
import { FilterToolbar } from '@/features/stock-filters/filter-toolbar'
import { SEARCH_ID } from '@/features/stock-filters/filter-toolbar-model'
import { NoMatches } from '@/features/stock-filters/no-matches'
import { useStockFilters } from '@/features/stock-filters/use-stock-filters'

/** Parameters of this page that the filters leave alone. */
const KEEP = ['scope', 'lens', 'measure'] as const

export function Component() {
  const { t, i18n } = useTranslation('concentration')
  const { stocks: loaded, lists, settings, portfolios } = useLoaderData() as ConcentrationData
  const stocks = useFavoriteOverlay(loaded)
  const [params] = useSearchParams()
  const [settingsFocus, setSettingsFocus] = useState<'threshold' | 'rate' | null>(null)
  const settingsButton = useRef<HTMLButtonElement>(null)
  const openerRef = useRef<HTMLElement | null>(null)

  // Notes are worded when read, so a language switch reads again.
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  const view = useMemo(() => readView(params, lists, portfolios), [params, lists, portfolios, i18n.language])
  const scoped = useMemo(() => stocksInScope(stocks, view.scope), [stocks, view.scope])
  // Search and filters work inside the scope: the options count over it, and the grouping uses what passes.
  const filters = useStockFilters(scoped, { keep: KEEP, sort: false, portfolios })
  const plan = useMemo(
    () => planView({ stocks, view, settings, filters: filters.deferredState }),
    [stocks, view, settings, filters.deferredState],
  )

  // The re-read after a save is a fetcher revalidation, and any navigation, even a query-only one, cancels it (HF-8: the page
  // stayed on the old settings). So a change made while a fetcher is busy waits until none is, then is written.
  // The settings dialog's fetcher goes with the dialog, so a save also marks the settings it was answered on until they change.
  const [savedOn, setSavedOn] = useState<typeof settings | null>(null)
  const busy = useFetchers().some((f) => f.state !== 'idle') || savedOn === settings
  const [waiting, setWaiting] = useState<{ scope?: string; lensKey?: string; measure?: Measure } | null>(null)
  const write = useCallback(
    (next: { scope?: string; lensKey?: string; measure?: Measure }) => {
      // The full canonical address, with `replace`, so Back leaves the page instead of undoing each tweak.
      filters.setKept({
        scope: next.scope ?? view.scope,
        lens: next.lensKey ?? view.lens.key,
        measure: next.measure ?? view.measure,
      })
    },
    [filters, view],
  )
  const change = useCallback(
    (next: { scope?: string; lensKey?: string; measure?: Measure }) => {
      if (busy) setWaiting((was) => ({ ...was, ...next }))
      else write(next)
    },
    [busy, write],
  )
  useEffect(() => {
    if (waiting === null || busy) return
    setWaiting(null)
    write(waiting)
  }, [waiting, busy, write])
  const openSettings = (focus: 'threshold' | 'rate', opener: HTMLElement | null) => {
    openerRef.current = opener
    setSettingsFocus(focus)
  }

  if (stocks.length === 0) {
    return (
      <section className="space-y-6">
        <PageHeader title={t('title')} description={t('description')} />
        <Card className="items-center gap-3 py-12 text-center">
          <ChartPieIcon className="size-8 text-muted-foreground" aria-hidden="true" />
          <h2 className="font-heading text-lg font-semibold">{t('empty.title')}</h2>
          <p className="text-sm text-muted-foreground">{t('empty.body')}</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button asChild>
              <Link to="/stocks/new">
                <PlusIcon aria-hidden="true" />
                {t('empty.add')}
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link to="/import-export">
                <UploadIcon aria-hidden="true" />
                {t('empty.import')}
              </Link>
            </Button>
          </div>
        </Card>
        <AdviceNote />
      </section>
    )
  }

  const emptyScope = plan.scopeCount === 0
  const noMatch = !emptyScope && plan.inScope.length === 0
  const setRate = () => openSettings('rate', settingsButton.current)
  return (
    <section className="space-y-6">
      <PageHeader
        title={t('title')}
        description={t('description')}
        actions={
          <Button
            ref={settingsButton}
            variant="outline"
            // The outline variant's dark border wins over focus-visible:border-ring, which would leave only the translucent ring.
            className="w-full sm:w-auto dark:focus-visible:border-ring"
            onClick={(e) => openSettings('threshold', e.currentTarget)}
          >
            <SlidersHorizontalIcon aria-hidden="true" />
            {t('settings')}
          </Button>
        }
      />
      <FallbackNotes notes={view.portfolio ? [...view.notes, t('notes.portfolioScope', { name: view.portfolio.name })] : view.notes} />
      <Controls view={view} plan={plan} stocks={stocks} lists={lists} portfolios={portfolios} onChange={change} onSetRate={setRate} />
      {emptyScope ? null : (
        <div className="space-y-3">
          <AddressNotes notes={filters.notes} />
          <FilterToolbar filters={filters} countSuffix={t('inScope')} />
        </div>
      )}

      {emptyScope && view.list ? (
        <Card className="items-center gap-3 py-10 text-center">
          <h2 className="font-heading text-lg font-semibold">{t('empty.listEmpty', { name: view.list.name })}</h2>
          <Button variant="outline" asChild>
            <Link to={`/lists/${view.list.id}`}>{t('empty.openList', { name: view.list.name })}</Link>
          </Button>
        </Card>
      ) : emptyScope ? (
        <Card className="items-center gap-3 py-10 text-center">
          <p className="text-sm">
            {view.scope === 'favorites' ? t('empty.noneFavorite') : t('empty.noneHeld')}{' '}
            <Link to="/stocks" className="underline underline-offset-4 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
              {view.scope === 'favorites' ? t('empty.markFavorites') : t('empty.markHoldings')}
            </Link>
          </p>
        </Card>
      ) : noMatch ? (
        <NoMatches
          onClearAll={() => {
            filters.clearFilters(true)
            document.getElementById(SEARCH_ID)?.focus()
          }}
        />
      ) : (
        <>
          <FlagSummary plan={plan} settings={settings} lensKey={view.lens.key} />
          {plan.measure === 'value' && plan.value.available && plan.value.zeroTotal ? (
            <p className="text-sm text-muted-foreground">{t('summary.zeroCost')}</p>
          ) : null}
          <GroupTable plan={plan} view={view} stocks={stocks} settings={settings} />
          {plan.result.multiValue ? <MultiValueNote lensKey={view.lens.key} /> : null}
          {plan.measure === 'value' ? <LeftOutNote plan={plan} stocks={stocks} onSetRate={setRate} /> : null}
        </>
      )}
      <AdviceNote />
      <ConcentrationSettingsDialog
        open={settingsFocus !== null}
        onOpenChange={(open) => {
          if (!open) setSettingsFocus(null)
        }}
        settings={settings}
        initialFocus={settingsFocus ?? 'threshold'}
        returnFocusTo={openerRef}
        onSaved={() => setSavedOn(settings)}
      />
    </section>
  )
}
