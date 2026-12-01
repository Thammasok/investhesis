import { ChartPieIcon } from 'lucide-react'
import { chainKey, groupChains } from '@investhesis/domain'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useFetchers, useLoaderData, useNavigate, useSearchParams } from 'react-router'
import { useIsMobile } from '@/hooks/use-mobile'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import type { ChainsData } from '@/features/chains/chains-data'
import { ChainRenameDialog, type RenameSaved } from '@/features/chains/components/chain-rename-dialog'
import { chainIdByName, chainRefsOf } from '@/features/stock-filters/chain-names'
import { chainGraphSearch, chainStocksHref, concentrationHref, planChains, readChainsView, selectChain, type RenameTarget } from '@/features/chains/chains-model'
import { ChainSection } from '@/features/chains/components/chain-section'
import { AdviceNote, NoChainNote, RateNote } from '@/features/chains/components/chain-notes'
import { NoChainsCard, NoStocksCard } from '@/features/chains/components/chains-empty'
import { ViewSwitch } from '@/features/chains/components/view-switch'
import { ChainGraphView } from '@/features/chains/graph/chain-graph-view'
import { AddressNotes } from '@/features/stock-filters/address-notes'
import { FilterToolbar } from '@/features/stock-filters/filter-toolbar'
import { ScopeSelect } from '@/features/stock-filters/scope-select'
import { stocksInScope } from '@/features/stock-filters/scope'
import { useStockFilters } from '@/features/stock-filters/use-stock-filters'

/** Parameters of this page that the filters leave alone. */
const KEEP = ['scope', 'view', 'chain'] as const

/** Where focus goes once a save has re-read the page: the chain's Rename button, or its heading after a merge. */
type FocusRequest = { key: string; on: 'rename-button' | 'heading' }

const renameButtonOf = (key: string) =>
  Array.from(document.querySelectorAll<HTMLElement>('[data-chain-rename]')).find((b) => b.dataset.chainRename === key)

export function Component() {
  const { t, i18n } = useTranslation('chains')
  const { stocks, lists, settings } = useLoaderData() as ChainsData
  const [params] = useSearchParams()
  // Notes are worded when read, so a language switch reads again.
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  const view = useMemo(() => readChainsView(params, lists), [params, lists, i18n.language])
  const scoped = useMemo(() => stocksInScope(stocks, view.scope), [stocks, view.scope])
  // Search and filters work inside the scope: the options count over it, and the grouping uses what passes.
  const filters = useStockFilters(scoped, { keep: KEEP, sort: false })
  const plan = useMemo(
    () => planChains({ stocks, scope: view.scope, filters: filters.deferredState, usdThbRate: settings.usdThbRate }),
    [stocks, view.scope, filters.deferredState, settings.usdThbRate],
  )
  const stocksById = useMemo(() => new Map(stocks.map((s) => [s.id, s])), [stocks])
  // All is the default, so it leaves the address.
  const changeScope = useCallback((scope: string) => filters.setKept({ scope: scope === 'all' ? null : scope }), [filters])

  const { chains, noChainIds, needsRate } = plan.result

  // Below `md` the graph is not drawn (and its chunk not fetched): Lanes show with a note, the address keeps `view=graph` (FR-113).
  const isMobile = useIsMobile()
  const graphAsked = view.view === 'graph'
  // After a rename or merge the renamed chain is the one to draw as soon as the re-read has it, so the page never
  // flashes the first chain; the address follows once the re-read is in and says the same (FR-110).
  const [pendingChain, setPendingChain] = useState<string | null>(null)
  const wantedChain = pendingChain !== null && chains.some((c) => c.key === pendingChain) ? pendingChain : view.chain
  const selection = useMemo(() => selectChain(chains, wantedChain), [chains, wantedChain])
  const graphChain = graphAsked && !isMobile ? selection.chain : null
  // `view` and `chain` are written with `replace`, every other parameter as it is (chainGraphSearch).
  const navigate = useNavigate()
  const writeAddress = (change: Parameters<typeof chainGraphSearch>[1]) => {
    const search = chainGraphSearch(params, change)
    void navigate({ search: search ? `?${search}` : '' }, { replace: true })
  }
  const changeView = (next: 'lanes' | 'graph') => writeAddress({ view: next })

  // Rename counts every stock of a chain, in view or not, so a merge is known before anything is sent (FR-009, FR-010).
  const allChains = useMemo(() => {
    const map = new Map<string, RenameTarget>()
    for (const c of groupChains({ stocks, usdThbRate: null }).chains) map.set(c.key, { key: c.key, title: c.title, count: c.count })
    return map
  }, [stocks])
  const [rename, setRename] = useState<{ open: boolean; chain: RenameTarget | null }>({ open: false, chain: null })
  const returnFocusTo = useRef<HTMLElement | null>(null)
  const headings = useRef(new Map<string, HTMLHeadingElement>())
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null)
  const focusDone = useRef<FocusRequest | null>(null)
  const openRename = (chain: RenameTarget, button: HTMLButtonElement) => {
    returnFocusTo.current = button
    setFocusRequest(null)
    setRename({ open: true, chain })
  }
  // The re-read of the stocks is a fetcher revalidation, so it is done when no fetcher is busy.
  const busy = useFetchers().some((f) => f.state !== 'idle')
  const saved = (result: RenameSaved) => {
    // The section is re-read under its new key, so focus waits for it (below) instead of returning to the old button.
    returnFocusTo.current = null
    const key = chainKey(result.name)
    setFocusRequest({ key, on: result.merged ? 'heading' : 'rename-button' })
    // Asked for, not drawn: a filter may hide every chain after the re-read, and the address still has to follow.
    if (graphAsked && !isMobile) setPendingChain(key)
  }
  // Write `chain` only when the re-read is in: a navigation, even one that changes only the query, cancels the
  // revalidation still running, and the page would keep the data from before the save (F-6, F-8). The first chain is
  // the default and is never written (F-3); a chain a filter hides is written, and the not-in-view note says so.
  // `pendingChain` is kept until the address says the same, so the note never flashes in between.
  useEffect(() => {
    if (pendingChain === null || busy) return
    const search = chainGraphSearch(params, { chain: pendingChain }, chains[0]?.key ?? null)
    if (search === chainGraphSearch(params, {})) setPendingChain(null)
    else void navigate({ search: search ? `?${search}` : '' }, { replace: true })
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingChain, chains, busy, params])
  useEffect(() => {
    if (!focusRequest || focusDone.current === focusRequest) return
    const target = focusRequest.on === 'heading' ? headings.current.get(focusRequest.key) : renameButtonOf(focusRequest.key)
    if (target) {
      target.focus()
      focusDone.current = focusRequest
    } else if (!busy) {
      // The re-read is in and the chain is not on screen (a filter hides it): keep focus on the page, on its heading.
      document.querySelector<HTMLElement>('h1')?.focus()
      focusDone.current = focusRequest
    }
  }, [focusRequest, chains, busy])
  // Chain links filter by id; until /chains reads chain ids itself the page finds the id from the stocks' memberships.
  const chainRefs = useMemo(() => chainRefsOf(stocks), [stocks])
  const idOf = (title: string) => chainIdByName(chainRefs, title) ?? title
  const noChainHref = chainStocksHref(view.scope, filters.state, null)

  const headingRefOf = (key: string) => (el: HTMLHeadingElement | null) => {
    if (el) headings.current.set(key, el)
    else headings.current.delete(key)
  }
  const renameOf = (chain: { key: string; title: string; count: number }) => (button: HTMLButtonElement) =>
    openRename({ key: chain.key, title: chain.title, count: allChains.get(chain.key)?.count ?? chain.count }, button)
  const switchView = <ViewSwitch view={view.view} onChange={changeView} />
  const notes = [...view.notes, ...filters.notes]
  if (graphAsked && isMobile && chains.length > 0) notes.push(t('notes.phone'))
  if (graphChain && selection.notInView && pendingChain === null) notes.push(t('notes.notInView', { title: graphChain.title }))

  const header = (
    <PageHeader
      title={t('title')}
      description={t('description')}
      actions={
        <Button variant="outline" className="w-full sm:w-auto" asChild>
          <Link to={concentrationHref(view.scope, filters.state, 'valueChain')}>
            <ChartPieIcon aria-hidden="true" />
            {t('seeConcentration')}
          </Link>
        </Button>
      }
    />
  )

  if (stocks.length === 0) {
    return (
      <section className="space-y-6">
        {header}
        {switchView}
        <NoStocksCard />
      </section>
    )
  }

  const inViewEmpty = plan.scopeCount > 0 && plan.inView.length === 0
  return (
    <section className="space-y-6">
      {header}
      <AddressNotes notes={notes} />
      <div className="flex flex-wrap items-end gap-4">
        <ScopeSelect scope={view.scope} stocks={stocks} lists={lists} onChange={changeScope} id="chains-scope" />
        {plan.scopeCount > 0 ? (
          <div className="min-w-0 flex-1">
            <FilterToolbar filters={filters} />
          </div>
        ) : null}
      </div>
      {switchView}
      {chains.length > 0 && noChainIds.length > 0 ? <NoChainNote count={noChainIds.length} href={noChainHref} /> : null}
      {needsRate ? <RateNote /> : null}
      {chains.length > 0 ? (
        graphChain ? (
          <ChainGraphView
            chains={chains}
            chain={graphChain}
            params={params}
            stocksById={stocksById}
            stocksHref={chainStocksHref(view.scope, filters.state, idOf(graphChain.title))}
            onRename={renameOf(graphChain)}
            headingRef={headingRefOf(graphChain.key)}
            onShowLanes={() => changeView('lanes')}
          />
        ) : (
          <div className="space-y-6">
            {chains.map((chain) => (
              <ChainSection
                key={chain.key}
                chain={chain}
                stocksById={stocksById}
                stocksHref={chainStocksHref(view.scope, filters.state, idOf(chain.title))}
                onRename={renameOf(chain)}
                headingRef={headingRefOf(chain.key)}
              />
            ))}
          </div>
        )
      ) : inViewEmpty ? null : (
        <NoChainsCard noChainCount={noChainIds.length} href={noChainHref} />
      )}
      <AdviceNote />
      <ChainRenameDialog
        open={rename.open}
        onOpenChange={(open) => setRename((r) => ({ ...r, open }))}
        chain={rename.chain}
        all={allChains}
        returnFocusTo={returnFocusTo}
        onSaved={saved}
      />
    </section>
  )
}
