import { Loader2Icon, PlusIcon, TriangleAlertIcon } from 'lucide-react'
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useRevalidator, useSearchParams } from 'react-router'
import { MAX_TRANSACTIONS_PER_STOCK } from '@investhesis/domain'
import { ColumnsMenu } from '@/components/data-table/columns-menu'
import { setPageSize as storePageSize, type PageSize } from '@/components/data-table/data-table-store'
import { clampPage } from '@/components/data-table/page-address'
import { pageNoteText } from '@/components/data-table/page-note'
import { useDataTablePrefs } from '@/components/data-table/use-data-table'
import { AddressNotes } from '@/features/stock-filters/address-notes'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { useTransactions } from '../transactions-context'
import { nextTxSort, readTxView, sortTransactions, txPairs, type TxSortColumn, type TxSortState } from '../transactions-sort'
import { useTransactionsTable } from '../use-transactions-table'
import { TransactionsTable } from './transactions-table'


const ALL = '__all__'

/** The history entry that already landed on the heading: the section remounts on every re-read and must not steal focus again. */
let landedKey: string | null = null

/** The portfolio a link such as the ring card's names in router state, when there is one. */
const portfolioOf = (state: unknown): string | null => {
  const id = (state as { portfolioId?: unknown } | null)?.portfolioId
  return typeof id === 'string' ? id : null
}

/** The Transactions card: the log newest first, an empty state, and a note at the limit. */
export function TransactionsSection() {
  const { t } = useTranslation(['shares', 'common'])
  const { state, stock, portfolios, onAdd, focusRequest } = useTransactions()
  const { i18n } = useTranslation()
  const revalidator = useRevalidator()
  const titleId = useId()
  const all = state.log?.transactions ?? []
  const names = new Map(portfolios.map((p) => [p.id, p.name]))
  // The picker and the column exist only for a stock traded in 2+ portfolios. The choice is state of this stock's page.
  const spans = new Set(all.map((e) => e.portfolioId)).size >= 2
  const location = useLocation()
  // A link may name the portfolio to start in; it applies only when the stock spans 2+ portfolios and has a trade there (below).
  const startId = portfolioOf(location.state) ?? ALL
  const [pick, setPick] = useState<{ stockId: string; id: string }>({ stockId: stock.id, id: startId })
  // Another stock starts at All portfolios again: a choice made for stock A is gone when A is opened later.
  if (pick.stockId !== stock.id) setPick({ stockId: stock.id, id: startId })
  const picked = pick.stockId === stock.id && spans && all.some((e) => e.portfolioId === pick.id) ? pick.id : ALL
  const entries = useMemo(() => (picked === ALL ? all : all.filter((e) => e.portfolioId === picked)), [all, picked])
  const ready = state.status === 'ready'

  // Sort and page live in the address (`tsort`, `tdir`, `tpage`), written with `replace` (data-tables ADR-003, P-6).
  const [params, setParams] = useSearchParams()
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- the notes are worded when read, so a language switch reads again
  const view = useMemo(() => readTxView(params), [params, i18n.language])
  const { pageSize } = useDataTablePrefs('transactions')
  const sorted = useMemo(() => sortTransactions(entries, view.sort), [entries, view.sort])
  const write = useCallback(
    (change: (current: { sort: TxSortState; page: number }) => { sort: TxSortState; page: number }) => {
      const now = readTxView(params)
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

  // The page the address asks for, checked against the rows (a page past the end shows the last, with a note unless the
  // rows shrank through the investor's own delete, when the address follows with none; FR-015).
  const rows = ready ? sorted.length : 0
  const [seenRows, setSeenRows] = useState(rows)
  const shrank = rows < seenRows
  if (seenRows !== rows) setSeenRows(rows)
  const [followed, setFollowed] = useState<number | null>(null)
  const clamped = ready ? clampPage(view.page, rows, pageSize, shrank || followed === view.page) : { pageIndex: 0, note: null, rewrite: null }
  if (clamped.rewrite !== null && followed !== view.page) setFollowed(view.page)
  const rewrite = clamped.rewrite
  // A portfolio pick shows another list of trades before its own reset to page 1 reaches the address: that render must
  // not write the old page's clamp over the reset.
  const resetting = useRef(false)
  useEffect(() => {
    if (rewrite !== null && !resetting.current) setPage(rewrite)
  }, [rewrite, setPage])
  useEffect(() => {
    if (view.page === 1) resetting.current = false
  }, [view.page])
  const notes = useMemo(() => (clamped.note ? [...view.notes, pageNoteText(clamped.note)] : view.notes), [view.notes, clamped.note])
  const pagination = useMemo(() => ({ pageIndex: clamped.pageIndex, pageSize }), [clamped.pageIndex, pageSize])
  const setSize = (size: PageSize) => {
    setPage(1)
    storePageSize(size)
  }
  const neighbourOf = useCallback(
    (id: string) => {
      const at = sorted.findIndex((e) => e.id === id)
      return (sorted[at + 1] ?? sorted[at - 1])?.id ?? null
    },
    [sorted],
  )
  const table = useTransactionsTable({ rows: sorted, showPortfolio: spans, pagination })
  const prefs = useDataTablePrefs('transactions')

  // The log is re-read after every action, which remounts the rows: place focus once the outcome is on screen, moving
  // to the trade's page first when it is on another one (FR-025).
  useEffect(() => {
    const request = focusRequest.current
    if (!request || state.status !== 'ready') return
    const list = state.log.transactions
    let target: string | null
    if (request.kind === 'menu') {
      const saved = list.find((e) => e.id === request.id)
      if (!saved || saved.updatedAt === request.staleUpdatedAt) return
      target = request.id
    } else {
      if (list.some((e) => e.id === request.id)) return
      target = request.neighbour
    }
    if (target !== null) {
      const at = sorted.findIndex((e) => e.id === target)
      if (at >= 0) {
        const want = Math.floor(at / pageSize)
        if (want !== clamped.pageIndex) {
          setPage(want + 1)
          return
        }
        document.querySelector<HTMLElement>(`[data-transaction-menu="${CSS.escape(target)}"]`)?.focus()
      }
    } else document.querySelector<HTMLElement>('[data-transactions-heading]')?.focus()
    focusRequest.current = null
  })
  // `/stocks/:id#transactions` lands on the heading once per history entry (portfolios v1.2 OQ-3).
  useEffect(() => {
    // The log streams in after the page and the section remounts when it arrives: land on the heading that stays.
    if (location.hash !== '#transactions' || landedKey === location.key || state.status === 'loading') return
    const heading = document.querySelector<HTMLElement>('[data-transactions-heading]')
    if (!heading) return
    landedKey = location.key
    heading.focus()
    heading.scrollIntoView?.({ block: 'start' })
  }, [location.hash, location.key, state.status])
  const full = all.length >= MAX_TRANSACTIONS_PER_STOCK
  const addDisabled = state.status !== 'ready' || full
  return (
    <Card id="transactions" aria-labelledby={titleId}>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-baseline gap-x-2">
          <h2 id={titleId} tabIndex={-1} data-transactions-heading="">
            {t('shares:section.title')}
          </h2>
          {state.status === 'ready' && all.length > 0 ? (
            <span className="text-sm font-normal text-muted-foreground">
              {picked === ALL ? t('shares:section.count', { count: all.length }) : t('shares:section.countOf', { shown: entries.length, total: all.length })}
            </span>
          ) : null}
        </CardTitle>
        {state.status === 'ready' && all.length > 0 ? (
          <CardAction className="flex flex-wrap items-center justify-end gap-2">
            <ColumnsMenu table={table} onReset={prefs.resetHidden} />
            {spans ? (
              <Select
                value={picked}
                onValueChange={(id) => {
                  // Another portfolio is another list of trades: start at its first page.
                  resetting.current = view.page !== 1
                  setPick({ stockId: stock.id, id })
                  setPage(1)
                }}
              >
                <SelectTrigger size="sm" className="w-44" aria-label={t('shares:section.showFrom')}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>{t('shares:section.allPortfolios')}</SelectItem>
                  {portfolios
                    .filter((p) => all.some((e) => e.portfolioId === p.id))
                    .map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            ) : null}
            <Button type="button" variant="outline" size="sm" aria-disabled={addDisabled} onClick={(e) => !addDisabled && onAdd(e.currentTarget)}>
              <PlusIcon aria-hidden="true" />
              {t('shares:position.addTrade')}
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-3">
        {state.status === 'loading' ? (
          <div aria-busy="true" className="space-y-3">
            <span className="sr-only">{t('shares:section.loading')}</span>
            <Skeleton className="h-4 w-[30%] motion-reduce:animate-none" />
            <Skeleton className="h-4 w-[90%] motion-reduce:animate-none" />
            <Skeleton className="h-4 w-[60%] motion-reduce:animate-none" />
          </div>
        ) : state.status === 'error' ? (
          <Alert>
            <TriangleAlertIcon aria-hidden="true" />
            <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
              <span>{t('shares:section.loadFailed')}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-disabled={revalidator.state !== 'idle'}
                onClick={() => revalidator.state === 'idle' && void revalidator.revalidate()}
              >
                {revalidator.state !== 'idle' ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
                {t('common:retry')}
              </Button>
            </AlertDescription>
          </Alert>
        ) : all.length === 0 ? (
          <div className="space-y-3 py-4">
            <p className="text-sm text-muted-foreground">{t('shares:section.emptyBody')}</p>
            <Button type="button" size="sm" aria-disabled={addDisabled} onClick={(e) => !addDisabled && onAdd(e.currentTarget)}>
              <PlusIcon aria-hidden="true" />
              {t('shares:position.addBuy')}
            </Button>
          </div>
        ) : (
          <>
            {entries.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('shares:section.noneIn', { portfolio: names.get(picked) ?? '' })}</p>
            ) : (
              <>
                <AddressNotes notes={notes} />
                <TransactionsTable
                  table={table}
                  ticker={stock.ticker}
                  rowCount={sorted.length}
                  sort={view.sort}
                  onSort={onSort}
                  names={names}
                  neighbourOf={neighbourOf}
                  pagination={pagination}
                  onPageChange={setPage}
                  onPageSizeChange={setSize}
                  countLabel=""
                />
              </>
            )}
            {full ? <p className="text-sm text-muted-foreground">{t('shares:section.limit', { limit: MAX_TRANSACTIONS_PER_STOCK })}</p> : null}
          </>
        )}
      </CardContent>
    </Card>
  )
}

