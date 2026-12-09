import { Loader2Icon, TriangleAlertIcon } from 'lucide-react'
import { Suspense, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Await, useAsyncError, useRevalidator, useSearchParams } from 'react-router'
import { ColumnsMenu } from '@/components/data-table/columns-menu'
import { DataTable } from '@/components/data-table/data-table'
import { DataTablePagination } from '@/components/data-table/data-table-pagination'
import { setPageSize as storePageSize, type PageSize } from '@/components/data-table/data-table-store'
import { clampPage } from '@/components/data-table/page-address'
import { pageNoteText } from '@/components/data-table/page-note'
import { ariaSortOf } from '@/components/data-table/sort-state'
import { useDataTable, useDataTablePrefs } from '@/components/data-table/use-data-table'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { AddressNotes } from '@/features/stock-filters/address-notes'
import { nextTxSort, PORTFOLIO_TX_COLUMNS, readTxView, sortTransactions, txPairs, type TxSortColumn, type TxSortState } from '@/features/transactions/transactions-sort'
import type { PortfolioTrade } from '../portfolios-data'
import { tradeColumns } from './trade-columns'
import { TradeTableContext } from './trade-table-context'

const PIN = { always: ['date'], fromSm: ['stock'] } as const

type ShellProps = {
  count: number | null
  actions?: React.ReactNode
  children: React.ReactNode
}

/** The card around every state, so the heading stays put while the trades load. */
function TradesShell({ count, actions, children }: ShellProps) {
  const { t } = useTranslation('portfolios')
  const titleId = useId()
  return (
    <Card aria-labelledby={titleId} className="min-w-0 lg:col-span-3">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-baseline gap-x-2">
          <h2 id={titleId} tabIndex={-1}>
            {t('trades.title')}
          </h2>
          {count !== null && count > 0 ? <span className="text-sm font-normal text-muted-foreground">{t('trades.count', { count })}</span> : null}
        </CardTitle>
        {actions ? <CardAction className="flex flex-wrap items-center justify-end gap-2">{actions}</CardAction> : null}
      </CardHeader>
      <CardContent className="space-y-3">{children}</CardContent>
    </Card>
  )
}

function TradesSkeleton() {
  const { t } = useTranslation('portfolios')
  return (
    <TradesShell count={null}>
      <div aria-busy="true" className="space-y-3">
        <span className="sr-only">{t('trades.loading')}</span>
        <Skeleton className="h-4 w-[30%] motion-reduce:animate-none" />
        <Skeleton className="h-4 w-[90%] motion-reduce:animate-none" />
        <Skeleton className="h-4 w-[60%] motion-reduce:animate-none" />
      </div>
    </TradesShell>
  )
}

/** The trades failed to load: the holdings and the ring keep working, and Retry re-runs the loader. */
function TradesLoadError() {
  const { t } = useTranslation(['portfolios', 'common'])
  const revalidator = useRevalidator()
  // Read the failure so it counts as handled; the card never shows its text (it may name a server).
  useAsyncError()
  const retrying = revalidator.state !== 'idle'
  return (
    <TradesShell count={null}>
      <Alert>
        <TriangleAlertIcon aria-hidden="true" />
        <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
          <span>{t('portfolios:trades.loadFailed')}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-disabled={retrying}
            onClick={() => {
              if (!retrying) void revalidator.revalidate()
            }}
          >
            {retrying ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
            {t('common:retry')}
          </Button>
        </AlertDescription>
      </Alert>
    </TradesShell>
  )
}

type LoadedProps = { trades: readonly PortfolioTrade[]; portfolio: { id: string; name: string } }

/** The loaded card: sorted and paged in the browser from the one read, with sort and page in the address. */
function TradesLoaded({ trades, portfolio }: LoadedProps) {
  const { t, i18n } = useTranslation('portfolios')
  const [params, setParams] = useSearchParams()
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- the notes are worded when read, so a language switch reads again
  const view = useMemo(() => readTxView(params, PORTFOLIO_TX_COLUMNS), [params, i18n.language])
  const { pageSize } = useDataTablePrefs('portfolioTrades')
  const sorted = useMemo(() => sortTransactions(trades, view.sort), [trades, view.sort])

  const write = useCallback(
    (change: (current: { sort: TxSortState; page: number }) => { sort: TxSortState; page: number }) => {
      const now = readTxView(params, PORTFOLIO_TX_COLUMNS)
      const next = change({ sort: now.sort, page: now.page })
      const out = new URLSearchParams(params)
      for (const name of ['tsort', 'tdir', 'tpage']) out.delete(name)
      for (const [name, value] of txPairs(next.sort, next.page)) out.append(name, value)
      // The same address is no navigation (and would read the page again).
      if (out.toString() !== params.toString()) setParams(out, { replace: true, preventScrollReset: true })
    },
    [params, setParams],
  )
  const setPage = useCallback((page: number) => write((c) => ({ ...c, page: Math.max(1, Math.floor(page)) })), [write])
  const onSort = useCallback((column: TxSortColumn) => write((c) => ({ sort: nextTxSort(c.sort, column), page: 1 })), [write])

  // A page past the end shows the last one, with a note (the rows here never shrink under the investor's hands).
  const clamped = clampPage(view.page, sorted.length, pageSize, false)
  const notes = useMemo(() => (clamped.note ? [...view.notes, pageNoteText(clamped.note)] : view.notes), [view.notes, clamped.note])
  const pagination = useMemo(() => ({ pageIndex: clamped.pageIndex, pageSize }), [clamped.pageIndex, pageSize])
  const setSize = (size: PageSize) => {
    setPage(1)
    storePageSize(size)
  }

  const columns = useMemo(
    () =>
      tradeColumns({
        names: {
          name: t('trades.columns.name'),
          type: t('trades.columns.type'),
          shares: t('trades.columns.shares'),
          price: t('trades.columns.price'),
          fee: t('trades.columns.fee'),
          value: t('trades.columns.value'),
          note: t('trades.columns.note'),
        },
      }),
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the names follow the language; `t` changes with it
    [i18n.language],
  )
  const table = useDataTable({ data: sorted, columns, getRowId: (e) => e.id, pin: PIN, tableId: 'portfolioTrades', pagination })
  const prefs = useDataTablePrefs('portfolioTrades')
  const box = useRef<HTMLDivElement | null>(null)
  const context = useMemo(() => ({ sort: view.sort, onSort, portfolioId: portfolio.id }), [view.sort, onSort, portfolio.id])
  const caption = t('trades.caption', { name: portfolio.name })

  if (trades.length === 0) {
    return (
      <TradesShell count={0}>
        <p className="py-4 text-sm text-muted-foreground">{t('trades.empty')}</p>
      </TradesShell>
    )
  }
  return (
    <TradesShell count={trades.length} actions={<ColumnsMenu table={table} onReset={prefs.resetHidden} />}>
      <AddressNotes notes={notes} />
      <TradeTableContext.Provider value={context}>
        <div className="min-w-0 space-y-2">
          <DataTable table={table} caption={caption} boxRef={box} ariaSort={(id) => ariaSortOf(view.sort.column === id, view.sort.direction)} />
          <DataTablePagination
            rowCount={sorted.length}
            pageIndex={pagination.pageIndex}
            pageSize={pagination.pageSize}
            onPageChange={(index) => setPage(index + 1)}
            onPageSizeChange={setSize}
            countLabel=""
            caption={caption}
            focusTarget={box}
          />
        </div>
      </TradeTableContext.Provider>
    </TradesShell>
  )
}

// `Await` keeps a rejection until it remounts, so each read gets its own key: Retry must show the new answer.
const readIds = new WeakMap<Promise<unknown>, number>()
let nextReadId = 0
const readId = (read: Promise<unknown>): number => {
  let id = readIds.get(read)
  if (id === undefined) readIds.set(read, (id = nextReadId++))
  return id
}

/** Hands the resolved list up, so the next re-read can keep showing it. */
function Remember({ trades, onResolved, children }: { trades: PortfolioTrade[]; onResolved: (trades: PortfolioTrade[]) => void; children: React.ReactNode }) {
  useEffect(() => onResolved(trades), [trades, onResolved])
  return children
}

/**
 * Streams the trades in (portfolios v1.2 FR-009): the skeleton shows only until the first answer. After a re-read the
 * last list stays on screen until the new one arrives. A failure shows the card's own error, never the route error page.
 */
export function PortfolioTradesCard({ trades, portfolio }: { trades: Promise<PortfolioTrade[]>; portfolio: { id: string; name: string } }) {
  const [last, setLast] = useState<readonly PortfolioTrade[] | null>(null)
  return (
    <Suspense fallback={last ? <TradesLoaded trades={last} portfolio={portfolio} /> : <TradesSkeleton />}>
      <Await key={readId(trades)} resolve={trades} errorElement={<TradesLoadError />}>
        {(list: PortfolioTrade[]) => (
          <Remember trades={list} onResolved={setLast}>
            <TradesLoaded trades={list} portfolio={portfolio} />
          </Remember>
        )}
      </Await>
    </Suspense>
  )
}
