import { MoreHorizontalIcon, PencilIcon, Trash2Icon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Outlet, useLoaderData, useLocation, useNavigation, useRouteLoaderData, useSearchParams } from 'react-router'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { AddressNotes } from '@/features/stock-filters/address-notes'
import { readStockTab, stockTabSearch, STOCK_TABS, type StockTab } from '@/features/stocks/stock-tab'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { FavoriteButton } from '@/features/favorites/favorite-button'
import { useBindOverlay } from '@/features/favorites/use-favorite-overlay'
import { ClassificationCard } from '@/features/stocks/components/classification-card'
import { StockChainsCard } from '@/features/stocks/components/stock-chains-card'
import { DeleteStockDialog } from '@/features/stocks/components/delete-stock-dialog'
import { StockListsCard } from '@/features/stocks/components/stock-lists-card'
import { identityLine } from '@/features/stocks/format'
import type { StockDetailData } from '@/features/stocks/stocks-data'
import type { Stock } from '@/features/stocks/types'
import { RelationsPanel } from '@/features/relations/components/relations-panel'
import { PositionCard } from '@/features/transactions/components/position-card'
import { TransactionsPanel } from '@/features/transactions/components/transactions-panel'
import { TransactionsSection } from '@/features/transactions/components/transactions-section'
import { FinancialsPanel } from '@/features/financials/components/financials-panel'
import { CeoPanel } from '@/features/ceo/components/ceo-panel'
import { NotesPanel } from '@/features/notes/components/notes-panel'
import { ThesisPanel } from '@/features/theses/components/thesis-panel'
import { STOCK_ROUTE_ID } from '@/routers/route-ids'

export function Component() {
  const { t } = useTranslation('stocks')
  // The `:id` route loads the stock (it also gives the breadcrumb its ticker); this page loads the lists.
  const stock = useRouteLoaderData(STOCK_ROUTE_ID) as Stock
  const { lists, theses, ceoYears, transactions, portfolios, relations, relationReads, financials, notes, noteReads, cashRead } = useLoaderData() as StockDetailData
  useBindOverlay(stock)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const moreRef = useRef<HTMLButtonElement>(null)
  const [thesisCount, setThesisCount] = useState<number | null>(null)
  const [relationCount, setRelationCount] = useState<number | null>(null)
  const [noteCount, setNoteCount] = useState<number | null>(null)
  const [financialPeriodCount, setFinancialPeriodCount] = useState<number | null>(null)
  const [params, setParams] = useSearchParams()
  const { hash, key } = useLocation()
  const read = readStockTab(params)
  const badTab = read.bad
  // Old `#position` / `#transactions` bookmarks with no `tab` open Transactions without writing the address (R-6).
  const urlTab: StockTab = !params.has('tab') && (hash === '#position' || hash === '#transactions') ? 'transactions' : read.tab
  // React Router does not queue address writes and a slower earlier one can land after a later one (F-ST-1), and Radix
  // ignores a click on the tab it still thinks is selected. So the tab picked last shows at once (`picked`), the address
  // catches up behind it (a pick made while a navigation runs waits for it; the last pick wins), and `picked` is dropped
  // once the address agrees, or the history moved on its own (Back, Forward) and nothing of ours is waiting.
  const [picked, setPicked] = useState<StockTab | null>(null)
  const navigation = useNavigation()
  const queued = useRef<StockTab | null>(null)
  const pickedAt = useRef(key)
  const tab: StockTab = picked ?? urlTab
  const write = (next: StockTab) => setParams(new URLSearchParams(stockTabSearch(params, next)), { replace: true })
  const pickTab = (next: string) => {
    if (!(STOCK_TABS as readonly string[]).includes(next)) return
    setPicked(next as StockTab)
    pickedAt.current = key
    if (navigation.state !== 'idle') queued.current = next as StockTab
    else write(next as StockTab)
  }
  useEffect(() => {
    const settled = navigation.state === 'idle' && queued.current === null
    if (picked !== null && (urlTab === picked || (settled && key !== pickedAt.current))) setPicked(null)
    const next = queued.current
    if (next === null || navigation.state !== 'idle') return
    queued.current = null
    if (next !== urlTab) write(next)
  })
  // Every panel stays mounted (R-5): dialogs, Undo toasts and the delete counts outlive a switch.
  const panel = 'data-[state=inactive]:hidden'

  return (
    <section className="space-y-6">
      <PageHeader
        title={stock.ticker}
        leading={<FavoriteButton stock={stock} className="-ml-1.5" />}
        heading={
          <>
            <span className="tabular-nums">{stock.ticker}</span>{' '}
            <span className="font-normal break-words">{stock.name}</span>
          </>
        }
        description={identityLine(stock)}
        actions={
          <>
            <Button variant="outline" asChild>
              <Link to={`/stocks/${stock.id}/edit`}>
                <PencilIcon aria-hidden="true" />
                {t('detail.edit')}
              </Link>
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button ref={moreRef} variant="ghost" size="icon" aria-label={t('detail.moreActions')}>
                  <MoreHorizontalIcon aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem variant="destructive" onSelect={() => setConfirmOpen(true)}>
                  <Trash2Icon aria-hidden="true" />
                  {t('detail.delete')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />
      {badTab !== null ? <AddressNotes notes={[t('notes.badTab', { raw: badTab })]} /> : null}
      <Tabs value={tab} onValueChange={pickTab}>
        <div className="max-w-full overflow-x-auto">
          <TabsList aria-label={t('detail.tabs.label')}>
            <TabsTrigger value="overview" className="min-w-0 px-1 text-xs sm:px-1.5 sm:text-sm">{t('detail.tabs.overview')}</TabsTrigger>
            <TabsTrigger value="transactions" className="min-w-0 px-1 text-xs sm:px-1.5 sm:text-sm">{t('detail.tabs.transactions')}</TabsTrigger>
            <TabsTrigger value="ceo" className="min-w-0 px-1 text-xs sm:px-1.5 sm:text-sm">{t('detail.tabs.ceo')}</TabsTrigger>
            <TabsTrigger value="financials" className="min-w-0 px-1 text-xs sm:px-1.5 sm:text-sm">{t('detail.tabs.financials')}</TabsTrigger>
          </TabsList>
        </div>
        <TransactionsPanel stock={stock} transactions={transactions} portfolios={portfolios} cashRead={cashRead}>
          <TabsContent value="overview" forceMount className={panel}>
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <div className="flex min-w-0 flex-col gap-6 lg:col-span-2">
                <ClassificationCard stock={stock} />
                <StockChainsCard stock={stock} />
                <RelationsPanel stock={stock} relations={relations} reads={relationReads} onCount={setRelationCount} />
              </div>
              <div className="flex flex-col gap-6">
                <StockListsCard stock={stock} lists={lists} />
                <ThesisPanel stock={stock} theses={theses} onCount={setThesisCount} />
                <NotesPanel stock={stock} notes={notes} reads={noteReads} onCount={setNoteCount} />
              </div>
            </div>
          </TabsContent>
          <TabsContent value="transactions" forceMount className={`${panel} space-y-6`}>
            <PositionCard />
            <TransactionsSection />
          </TabsContent>
        </TransactionsPanel>
        <TabsContent value="ceo" forceMount className={panel}>
          <CeoPanel stock={stock} ceoYears={ceoYears} />
        </TabsContent>
        <TabsContent value="financials" forceMount className={panel}>
          <FinancialsPanel stock={stock} financials={financials} onCount={setFinancialPeriodCount} />
        </TabsContent>
      </Tabs>
      <Outlet />
      <DeleteStockDialog stock={stock} thesisCount={thesisCount} relationCount={relationCount} noteCount={noteCount} financialPeriodCount={financialPeriodCount} open={confirmOpen} onOpenChange={setConfirmOpen} returnFocusTo={moreRef} />
    </section>
  )
}
