import { chainRelations, type ChainArea } from '@investhesis/domain'
import { ChartPieIcon } from 'lucide-react'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Card } from '@/components/ui/card'
import { Link, useFetcher, useFetchers, useLoaderData, useNavigate, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { useIsMobile } from '@/hooks/use-mobile'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { asJson, positionOfArea, type ChainsActionResult, type ChainsData } from '@/features/chains/chains-data'
import { AddStocksButton } from '@/features/chains/components/add-stocks-button'
import { AddStocksDialog, type StocksAdded } from '@/features/chains/components/add-stocks-dialog'
import type { StockActions } from '@/features/chains/components/stock-actions'
import { ChainDialog, type ChainChoice, type ChainSaved } from '@/features/chains/components/chain-dialog'
import { ChainMenu } from '@/features/chains/components/chain-menu'
import { DeleteChainDialog, type ChainDeleted } from '@/features/chains/components/delete-chain-dialog'
import { NewChainButton } from '@/features/chains/components/new-chain-button'
import { chainGraphSearch, chainStocksHref, concentrationHref, planChains, readChainsView, selectChain } from '@/features/chains/chains-model'
import { ChainSection } from '@/features/chains/components/chain-section'
import { AdviceNote, HiddenChainsNote, NoChainNote, RateNote } from '@/features/chains/components/chain-notes'
import { NoChainsCard, NoStocksCard } from '@/features/chains/components/chains-empty'
import { RelationsSwitch } from '@/features/chains/components/relations-switch'
import { ViewSwitch } from '@/features/chains/components/view-switch'
import { ChainGraphView } from '@/features/chains/graph/chain-graph-view'
import { AddressNotes } from '@/features/stock-filters/address-notes'
import { FilterToolbar } from '@/features/stock-filters/filter-toolbar'
import { useFavoriteOverlay } from '@/features/favorites/use-favorite-overlay'
import { ScopeSelect } from '@/features/stock-filters/scope-select'
import { stocksInScope } from '@/features/stock-filters/scope'
import { useStockFilters } from '@/features/stock-filters/use-stock-filters'

/**
 * Sonner hands focus back to whatever was focused before its toast when the toast loses focus. An Undo press moves focus
 * out of the toast, so the page's own focus request would be overridden; blurring first lets Sonner restore its element
 * at once, and the page places focus once the re-read is in.
 */
const afterToastFocus = (run: () => void) => {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  run()
}

/** Parameters of this page that the filters leave alone. */
const KEEP = ['scope', 'view', 'chain', 'rel'] as const

/** Where focus goes once an action has re-read the page: a chain's heading or its menu button. */
type FocusRequest =
  | { id: string; on: 'heading' }
  | { id: string; on: 'menu' }
  | { on: 'area'; chain: string; area: ChainArea }
  | { on: 'entry'; chain: string; stock: string; area: ChainArea }

const dataOf = (attr: 'chainHeading' | 'chainMenu' | 'areaHeading' | 'stockEntry', id: string) =>
  Array.from(
    document.querySelectorAll<HTMLElement>(
      { chainHeading: '[data-chain-heading]', chainMenu: '[data-chain-menu]', areaHeading: '[data-area-heading]', stockEntry: '[data-stock-entry]' }[attr],
    ),
  ).find((e) => e.dataset[attr] === id)

export function Component() {
  const { t, i18n } = useTranslation('chains')
  const { stocks: loaded, lists, settings, portfolios, chains: saved, relations: relationsRead } = useLoaderData() as ChainsData
  const stocks = useFavoriteOverlay(loaded)
  const [params] = useSearchParams()
  // Notes are worded when read, so a language switch reads again.
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  const view = useMemo(() => readChainsView(params, lists, portfolios), [params, lists, portfolios, i18n.language])
  const scoped = useMemo(() => stocksInScope(stocks, view.scope), [stocks, view.scope])
  // Search and filters work inside the scope: the options count over it, and the grouping uses what passes.
  const filters = useStockFilters(scoped, { keep: KEEP, sort: false, portfolios })
  const plan = useMemo(
    () => planChains({ stocks, scope: view.scope, filters: filters.deferredState, usdThbRate: settings.usdThbRate, chains: saved }),
    [stocks, view.scope, filters.deferredState, settings.usdThbRate, saved],
  )
  const stocksById = useMemo(() => new Map(stocks.map((s) => [s.id, s])), [stocks])
  // All is the default, so it leaves the address.
  const changeScope = useCallback((scope: string) => filters.setKept({ scope: scope === 'all' ? null : scope }), [filters])

  const { chains, noChainIds, needsRate, hiddenEmpty } = plan.result

  // Below `md` the graph is not drawn (and its chunk not fetched): Lanes show with a note, the address keeps `view=graph` (FR-113).
  const isMobile = useIsMobile()
  const graphAsked = view.view === 'graph'
  // After a create, merge or delete the chain to draw is known before the re-read has it, so the page never
  // flashes the first chain; the address follows once the re-read is in and says the same (FR-110).
  const [pendingChain, setPendingChain] = useState<string | null>(null)
  const wantedChain = pendingChain !== null && chains.some((c) => c.id === pendingChain) ? pendingChain : view.chain
  const selection = useMemo(() => selectChain(chains, wantedChain), [chains, wantedChain])
  const graphChain = graphAsked && !isMobile ? selection.chain : null
  // `view` and `chain` are written with `replace`, every other parameter as it is (chainGraphSearch).
  const navigate = useNavigate()
  const writeAddress = (change: Parameters<typeof chainGraphSearch>[1]) => {
    const search = chainGraphSearch(params, change)
    void navigate({ search: search ? `?${search}` : '' }, { replace: true })
  }
  const changeView = (next: 'lanes' | 'graph') => writeAddress({ view: next })
  const changeRel = (on: boolean) => writeAddress({ rel: on })
  // The relations between the stocks of a chain in view: arrows and note in the Graph, the count line in Lanes (FR-310, FR-312).
  const idsOf = (c: { areas: readonly { stocks: readonly { id: string }[] }[] }) => c.areas.flatMap((a) => a.stocks.map((s) => s.id))
  const countsByChain = useMemo(
    () => new Map(chains.map((c) => [c.id, chainRelations(relationsRead.relations, idsOf(c), relationsRead.outsideCounts).countsByStock])),
    [chains, relationsRead],
  )
  const graphRelations = useMemo(
    () => (view.rel && graphChain ? chainRelations(relationsRead.relations, idsOf(graphChain), relationsRead.outsideCounts) : null),
    [view.rel, graphChain, relationsRead],
  )

  // Every chain of the investor with the ids of all its stocks, in view or not, so a merge is known before anything is sent.
  const choices = useMemo<ChainChoice[]>(() => {
    const members = new Map<string, string[]>()
    for (const stock of stocks) for (const c of stock.chains) members.set(c.chainId, [...(members.get(c.chainId) ?? []), stock.id])
    return saved.map((c) => ({ id: c.id, name: c.name, description: c.description, stockCount: c.stockCount, stockIds: members.get(c.id) ?? [] }))
  }, [saved, stocks])
  const [dialog, setDialog] = useState<{ open: boolean; mode: 'create' | 'edit'; chain: ChainChoice | null }>({ open: false, mode: 'create', chain: null })
  const [deleting, setDeleting] = useState<{ open: boolean; chain: ChainChoice | null }>({ open: false, chain: null })
  const [adding, setAdding] = useState<{ open: boolean; chain: { id: string; name: string } | null; area: ChainArea }>({ open: false, chain: null, area: 'NoPosition' })
  const returnFocusTo = useRef<HTMLElement | null>(null)
  const headings = useRef(new Map<string, HTMLHeadingElement>())
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null)
  const focusDone = useRef<FocusRequest | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const mover = useFetcher<ChainsActionResult>()
  const restorer = useFetcher<ChainsActionResult>()
  // Move, remove and the Undo of an add or a remove (the dialog owns the fetcher of the add itself).
  const stocker = useFetcher<ChainsActionResult>()
  const neighbour = useRef<string | null>(null)
  const moving = useRef<string>('')
  const restoring = useRef<string | null>(null)

  // The re-read of the page data is a fetcher revalidation, so it is done when no fetcher is busy.
  const busy = useFetchers().some((f) => f.state !== 'idle')
  const ask = (request: FocusRequest | null) => {
    // The page places focus once the re-read is in, instead of Radix returning it to a button that is remounted.
    returnFocusTo.current = null
    setFocusRequest(request)
  }
  // Asked for, not drawn: a filter may hide every chain after the re-read, and the address still has to follow.
  const select = (id: string) => {
    if (graphAsked && !isMobile) setPendingChain(id)
  }

  const openCreate = (button: HTMLButtonElement) => {
    returnFocusTo.current = button
    setFocusRequest(null)
    setDialog({ open: true, mode: 'create', chain: null })
  }
  const openEdit = (id: string, button: HTMLButtonElement) => {
    returnFocusTo.current = button
    setFocusRequest(null)
    setDialog({ open: true, mode: 'edit', chain: choices.find((c) => c.id === id) ?? null })
  }
  const openDelete = (id: string, button: HTMLButtonElement) => {
    const at = chains.findIndex((c) => c.id === id)
    neighbour.current = chains[at + 1]?.id ?? chains[at - 1]?.id ?? null
    returnFocusTo.current = button
    setFocusRequest(null)
    setDeleting({ open: true, chain: choices.find((c) => c.id === id) ?? null })
  }
  const saved1 = (result: ChainSaved) => {
    // Whatever the address held (an id, or an old name), the saved chain is the one to draw from now on.
    select(result.chainId)
    ask({ id: result.chainId, on: result.intent === 'edit-chain' && !result.merged ? 'menu' : 'heading' })
  }
  const openExisting = (id: string) => {
    ask({ id, on: 'heading' })
    select(id)
  }
  const move = (id: string, direction: 'up' | 'down') => {
    const name = saved.find((c) => c.id === id)?.name ?? ''
    moving.current = name
    void mover.submit({ intent: 'move-chain', chainId: id, direction, name }, { method: 'post', encType: 'application/json' })
  }
  const undoDelete = (snapshot: ChainDeleted['snapshot']) => {
    restoring.current = snapshot.chain.id
    void restorer.submit(asJson({ intent: 'restore-chain', snapshot }), { method: 'post', encType: 'application/json' })
  }
  const openAdd = (chain: { id: string; name: string }, area: ChainArea, button: HTMLButtonElement) => {
    returnFocusTo.current = button
    setFocusRequest(null)
    setAdding({ open: true, chain, area })
  }
  const submitStock = (body: object) => void stocker.submit(asJson(body), { method: 'post', encType: 'application/json' })
  const stockActions: StockActions = {
    canAdd: stocks.length > 0,
    onAdd: openAdd,
    onMove: (chain, stock, _from, to) => {
      setAnnouncement('')
      submitStock({ intent: 'move-stock', chainId: chain.id, stockId: stock.id, ticker: stock.ticker, position: to === 'NoPosition' ? null : to })
    },
    onRemove: (chain, stock) => submitStock({ intent: 'remove-stock', chainId: chain.id, stockId: stock.id, ticker: stock.ticker, name: chain.name }),
  }
  const added = (result: StocksAdded) => {
    ask({ on: 'area', chain: result.chainId, area: result.area })
    if (result.added.length === 0) {
      toast(t('results.alreadyIn', { name: result.name }), { duration: 5000 })
      return
    }
    toast(t('results.addedStocks', { name: result.name, count: result.added.length }), {
      duration: 5000,
      action: {
        label: t('results.undo'),
        onClick: () => afterToastFocus(() => submitStock({ intent: 'undo-add', chainId: result.chainId, stockIds: result.added, position: positionOfArea(result.area) })),
      },
    })
  }
  const stockSeen = useRef<unknown>(null)
  useEffect(() => {
    const data = stocker.data
    if (!data || stockSeen.current === data) return
    stockSeen.current = data
    if (!data.ok) return
    if (data.intent === 'move-stock') {
      setAnnouncement(t('results.stockMoved', { ticker: data.ticker, area: t(`area.${data.area}`) }))
      ask({ on: 'entry', chain: data.chainId, stock: data.stockId, area: data.area })
    } else if (data.intent === 'remove-stock') {
      ask({ on: 'area', chain: data.chainId, area: data.area })
      toast(t('results.removedStock', { ticker: data.ticker, name: data.name }), {
        duration: 5000,
        action: {
          label: t('results.undo'),
          onClick: () => afterToastFocus(() => submitStock({ intent: 'undo-remove', chainId: data.chainId, stockId: data.stockId, position: positionOfArea(data.area) })),
        },
      })
    } else if (data.intent === 'undo-remove') {
      ask({ on: 'entry', chain: data.chainId, stock: data.stockId, area: data.area })
    } else if (data.intent === 'undo-add') {
      ask({ on: 'area', chain: data.chainId, area: data.area })
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  // The fetcher's state is a dependency too: in a browser the first render that carries the answer can be dropped, and an
  // effect keyed on the data alone then never saw it (the guard above makes the extra runs harmless).
  }, [stocker.data, stocker.state])
  const deleted = (result: ChainDeleted) => {
    // The next chain in view takes the focus (the one before it when it was the last); with none, the page heading.
    // It was found when the dialog opened: the re-read may have dropped the deleted chain already.
    const next = neighbour.current
    // With no chain left the request names none, so the page falls back to its h1 once the re-read is in (Radix would
    // otherwise hand focus back to the removed menu button after this).
    ask({ id: next ?? '', on: 'heading' })
    if (graphAsked && !isMobile) {
      if (next) setPendingChain(next)
      else if (view.chain !== null) writeAddress({ chain: null })
    }
    toast(
      result.stockCount === 0
        ? t('results.deleted', { name: result.name })
        : t('results.deletedStocks', { name: result.name, count: result.stockCount }),
      { duration: 5000, action: { label: t('results.undo'), onClick: () => afterToastFocus(() => undoDelete(result.snapshot)) } },
    )
  }

  const moveSeen = useRef<unknown>(null)
  useEffect(() => {
    const data = mover.data
    if (!data || moveSeen.current === data) return
    moveSeen.current = data
    if (data.intent === 'move-chain' && data.ok) {
      setAnnouncement(t('announce', { name: moving.current, position: data.order + 1, total: saved.length }))
      ask({ id: data.chainId, on: 'menu' })
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [mover.data])
  const restoreSeen = useRef<unknown>(null)
  useEffect(() => {
    const data = restorer.data
    if (!data || restoreSeen.current === data) return
    restoreSeen.current = data
    if (data.intent === 'restore-chain' && data.ok) {
      ask({ id: data.chainId, on: 'heading' })
      select(data.chainId)
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [restorer.data])

  // Write `chain` only when the re-read is in: a navigation, even one that changes only the query, cancels the
  // revalidation still running, and the page would keep the data from before the save (F-6, F-8). The first chain is
  // the default and is never written (F-3); a chain a filter hides is written, and the not-in-view note says so.
  // `pendingChain` is kept until the address says the same, so the note never flashes in between.
  useEffect(() => {
    if (pendingChain === null || busy) return
    const search = chainGraphSearch(params, { chain: pendingChain }, chains[0]?.id ?? null)
    if (search === chainGraphSearch(params, {})) setPendingChain(null)
    else void navigate({ search: search ? `?${search}` : '' }, { replace: true })
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingChain, chains, busy, params])
  useEffect(() => {
    if (!focusRequest || focusDone.current === focusRequest) return
    const chainHeading = (id: string) => headings.current.get(id) ?? dataOf('chainHeading', id)
    // Targets in order of preference: the thing itself, then the heading of its area, then its chain's heading.
    const targets = ((req: FocusRequest) => {
      if (req.on === 'heading') return [chainHeading(req.id)]
      if (req.on === 'menu') return [dataOf('chainMenu', req.id)]
      const area = dataOf('areaHeading', `${req.chain}:${req.area}`)
      return req.on === 'area'
        ? [area, chainHeading(req.chain)]
        : [dataOf('stockEntry', `${req.chain}:${req.stock}`), area, chainHeading(req.chain)]
    })(focusRequest)
    // A heading may be on screen already; everything else is found again after the re-read (its card was re-rendered).
    if ((focusRequest.on === 'heading' && targets[0]) || !busy) {
      // Still no stock entry while the re-read has not changed anything: wait for the data, not for the clock.
      const target = targets.find(Boolean) ?? document.querySelector<HTMLElement>('h1')
      target?.focus()
      focusDone.current = focusRequest
    }
  }, [focusRequest, chains, busy])
  const noChainHref = chainStocksHref(view.scope, filters.state, null)

  const headingRefOf = (id: string) => (el: HTMLHeadingElement | null) => {
    if (el) headings.current.set(id, el)
    else headings.current.delete(id)
  }
  const menuOf = (chain: { id: string; title: string }) => (
    <ChainMenu
      chain={{ id: chain.id, name: chain.title }}
      index={saved.findIndex((c) => c.id === chain.id)}
      total={saved.length}
      onEdit={openEdit}
      onMove={move}
      onDelete={openDelete}
    />
  )
  const addOf = (chain: { id: string; title: string }) => (
    <AddStocksButton chain={{ id: chain.id, name: chain.title }} disabled={stocks.length === 0} onClick={(button) => openAdd({ id: chain.id, name: chain.title }, 'NoPosition', button)} />
  )
  const switchView = (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
      <ViewSwitch view={view.view} onChange={changeView} />
      {graphAsked && !isMobile ? <RelationsSwitch on={view.rel} onChange={changeRel} /> : null}
    </div>
  )
  const notes = [...view.notes, ...filters.notes]
  if (view.portfolio) notes.push(t('notes.portfolioScope', { name: view.portfolio.name }))
  if (graphAsked && isMobile && chains.length > 0) notes.push(t('notes.phone'))
  if (graphChain && selection.notInView && pendingChain === null) notes.push(t('notes.notInView', { title: graphChain.title }))

  const header = (
    <PageHeader
      title={t('title')}
      description={t('description')}
      actions={
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <NewChainButton count={saved.length} onClick={openCreate} />
          <Button variant="outline" className="w-full sm:w-auto" asChild>
            <Link to={concentrationHref(view.scope, filters.state, 'valueChain')}>
              <ChartPieIcon aria-hidden="true" />
              {t('seeConcentration')}
            </Link>
          </Button>
        </div>
      }
    />
  )
  // Keyed, so the dialogs (and the fetchers inside them) survive the page switching between its states: deleting the
  // last chain turns the page into an empty state, and an unmounted dialog would never raise its Undo toast.
  const dialogs = (
    <Fragment key="dialogs">
      <ChainDialog
        open={dialog.open}
        onOpenChange={(open) => setDialog((d) => ({ ...d, open }))}
        mode={dialog.mode}
        chain={dialog.chain}
        all={choices}
        returnFocusTo={returnFocusTo}
        onSaved={saved1}
        onOpenExisting={openExisting}
      />
      <DeleteChainDialog
        chain={deleting.chain}
        open={deleting.open}
        onOpenChange={(open) => setDeleting((d) => ({ ...d, open }))}
        returnFocusTo={returnFocusTo}
        onDeleted={deleted}
      />
      <AddStocksDialog
        open={adding.open}
        onOpenChange={(open) => setAdding((a) => ({ ...a, open }))}
        chain={adding.chain}
        area={adding.area}
        stocks={stocks}
        returnFocusTo={returnFocusTo}
        onAdded={added}
      />
      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>
    </Fragment>
  )

  if (stocks.length === 0 && saved.length === 0) {
    return (
      <section className="space-y-6">
        {header}
        {switchView}
        <NoStocksCard />
        {dialogs}
      </section>
    )
  }

  const noStocks = stocks.length === 0
  const hrefOf = (id: string) => chainStocksHref(view.scope, filters.state, id)
  return (
    <section className="space-y-6">
      {header}
      <AddressNotes notes={notes} />
      {noStocks ? null : plan.scopeCount > 0 ? (
        <FilterToolbar
          filters={filters}
          afterSearch={<ScopeSelect scope={view.scope} stocks={stocks} lists={lists} portfolios={portfolios} onChange={changeScope} id="chains-scope" inline />}
        />
      ) : (
        <ScopeSelect scope={view.scope} stocks={stocks} lists={lists} portfolios={portfolios} onChange={changeScope} id="chains-scope" inline />
      )}
      {switchView}
      {view.scope === 'favorites' && !noStocks && plan.scopeCount === 0 ? (
        <Card className="items-center gap-3 py-10 text-center">
          <p className="text-sm">
            {t('empty.noneFavorite')}{' '}
            <Link to="/stocks" className="underline underline-offset-4 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
              {t('empty.markFavorites')}
            </Link>
          </p>
        </Card>
      ) : null}
      {saved.length > 0 && noChainIds.length > 0 ? <NoChainNote count={noChainIds.length} href={noChainHref} /> : null}
      {hiddenEmpty > 0 ? <HiddenChainsNote count={hiddenEmpty} /> : null}
      {needsRate ? <RateNote /> : null}
      {chains.length > 0 ? (
        graphChain ? (
          <ChainGraphView
            chains={chains}
            chain={graphChain}
            params={params}
            stocksById={stocksById}
            stocksHref={hrefOf(graphChain.id)}
            menu={menuOf(graphChain)}
            addSlot={addOf(graphChain)}
            headingRef={headingRefOf(graphChain.id)}
            onShowLanes={() => changeView('lanes')}
            relations={graphRelations}
          />
        ) : (
          <div className="space-y-6">
            {chains.map((chain) => (
              <ChainSection
                key={chain.id}
                chain={chain}
                stocksById={stocksById}
                stocksHref={hrefOf(chain.id)}
                menu={menuOf(chain)}
                addSlot={addOf(chain)}
                actions={stockActions}
                needStocks={noStocks}
                headingRef={headingRefOf(chain.id)}
                relationCounts={countsByChain.get(chain.id)}
              />
            ))}
          </div>
        )
      ) : saved.length === 0 && !(plan.scopeCount > 0 && plan.inView.length === 0) ? (
        <NoChainsCard noChainCount={noChainIds.length} href={noChainHref} onNew={openCreate} />
      ) : null}
      <AdviceNote />
      {dialogs}
    </section>
  )
}
