import { MoreHorizontalIcon, PencilIcon, Trash2Icon } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Outlet, useLoaderData, useRouteLoaderData } from 'react-router'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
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
import { CeoPanel } from '@/features/ceo/components/ceo-panel'
import { ThesisPanel } from '@/features/theses/components/thesis-panel'
import { STOCK_ROUTE_ID } from '@/routers/route-ids'

export function Component() {
  const { t } = useTranslation('stocks')
  // The `:id` route loads the stock (it also gives the breadcrumb its ticker); this page loads the lists.
  const stock = useRouteLoaderData(STOCK_ROUTE_ID) as Stock
  const { lists, theses, ceoYears, transactions, portfolios, relations, relationReads } = useLoaderData() as StockDetailData
  useBindOverlay(stock)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const moreRef = useRef<HTMLButtonElement>(null)
  const [thesisCount, setThesisCount] = useState<number | null>(null)
  const [relationCount, setRelationCount] = useState<number | null>(null)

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
      <TransactionsPanel stock={stock} transactions={transactions} portfolios={portfolios}>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-2">
          <ClassificationCard stock={stock} />
          {/* Below lg Position follows Classification; from lg it sits at the top of the right column. */}
          <PositionCard className="lg:hidden" />
          <StockChainsCard stock={stock} />
          <RelationsPanel stock={stock} relations={relations} reads={relationReads} onCount={setRelationCount} />
          <TransactionsSection />
        </div>
        <div className="flex flex-col gap-6">
          <PositionCard className="hidden lg:flex" />
          <StockListsCard stock={stock} lists={lists} />
          <CeoPanel stock={stock} ceoYears={ceoYears} />
          <ThesisPanel stock={stock} theses={theses} onCount={setThesisCount} />
        </div>
      </div>
      </TransactionsPanel>
      <Outlet />
      <DeleteStockDialog stock={stock} thesisCount={thesisCount} relationCount={relationCount} open={confirmOpen} onOpenChange={setConfirmOpen} returnFocusTo={moreRef} />
    </section>
  )
}
