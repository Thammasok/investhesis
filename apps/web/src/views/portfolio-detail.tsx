import { PencilIcon } from 'lucide-react'
import { lazy, Suspense, useCallback, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useLoaderData, useSearchParams } from 'react-router'
import { setPageSize as storePageSize, type PageSize } from '@/components/data-table/data-table-store'
import { clampPage, readPage } from '@/components/data-table/page-address'
import { pageNoteText } from '@/components/data-table/page-note'
import { useDataTablePrefs } from '@/components/data-table/use-data-table'
import { PageHeader } from '@/components/page-header'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { SeeConcentration } from '@/features/concentration/components/see-concentration'
import { AddressNotes } from '@/features/stock-filters/address-notes'
import { ToolbarSlotProvider } from '@/components/data-table/toolbar-slot'
import { FilterToolbar } from '@/features/stock-filters/filter-toolbar'
import { SEARCH_ID } from '@/features/stock-filters/filter-toolbar-model'
import { NoMatches } from '@/features/stock-filters/no-matches'
import { PORTFOLIO_SCOPE, stocksInScope } from '@/features/stock-filters/scope'
import { useStockFilters } from '@/features/stock-filters/use-stock-filters'
import { CurrencyMark } from '@/features/portfolios/components/currency-mark'
import { PortfolioHoldingsTable } from '@/features/portfolios/components/portfolio-holdings-table'
import { PortfolioPanel } from '@/features/portfolios/components/portfolio-panel'
import { PortfolioMenu } from '@/features/portfolios/components/portfolio-menu'
import type { PortfolioPageData } from '@/features/portfolios/portfolios-data'
import { cardFigures, PORTFOLIO_TABS, readPortfolioTab, type PortfolioTab, DEFAULT_DETAIL_SORT, defaultDetailDirection, holdingRows, nextDetailSort, readDetailSort, sortRows, type DetailSort } from '@/features/portfolios/portfolios-model'
import { usePortfolioActions } from '@/features/portfolios/use-portfolio-actions'
import { formatMoney } from '@/lib/number-format'

// `page` is carried like the sort: the filters drop it (back to page 1) on every change of search or filter.
const KEEP = ['sort', 'dir', 'page', 'tab', 'cpage'] as const

// The Cash tab is its own chunk and mounts only while the tab is shown (portfolio-cash ADR: the entry chunk does not grow).
const CashTab = lazy(() => import('@/features/cash/components/cash-tab'))

export function Component() {
  const { t } = useTranslation(['portfolios', 'cash'])
  const { portfolio, portfolios, stocks, settings } = useLoaderData() as PortfolioPageData
  const rate = settings.usdThbRate
  const [params, setParams] = useSearchParams()
  const actions = usePortfolioActions({ portfolios, stay: true })
  const editRef = useRef<HTMLButtonElement>(null)

  const scoped = useMemo(() => stocksInScope(stocks, `${PORTFOLIO_SCOPE}${portfolio.id}`), [stocks, portfolio.id])
  const filters = useStockFilters(scoped, { keep: KEEP, sort: false, portfolios })
  const sort = readDetailSort(params)
  const { tab, bad: badTab } = readPortfolioTab(params)
  const pickTab = (next: string) => {
    if (PORTFOLIO_TABS.includes(next as PortfolioTab)) filters.setKept({ tab: next === 'stocks' ? null : next })
  }
  const rows = useMemo(() => holdingRows(stocks, portfolio.id, rate), [stocks, portfolio.id, rate])
  const shown = useMemo(() => {
    const ids = new Set(filters.shown.map((s) => s.id))
    return sortRows(rows.filter((r) => ids.has(r.stock.id)), sort)
  }, [rows, filters.shown, sort])

  const press = (column: DetailSort) => {
    const next = nextDetailSort(sort, column)
    const isDefault = next.column === DEFAULT_DETAIL_SORT.column && next.direction === DEFAULT_DETAIL_SORT.direction
    // The default direction of a column is not written (text ascending, numbers descending); a sort starts at page 1.
    filters.setKept({ sort: isDefault ? null : next.column, dir: isDefault || next.direction === defaultDetailDirection(next.column) ? null : next.direction, page: null })
  }

  // The page of the table (data-tables ADR-003): asked for in the address, checked against the rows on screen.
  const { pageSize } = useDataTablePrefs('holdings')
  const asked = readPage(params, 'page')
  const clamped = clampPage(asked.page, shown.length, pageSize, false)
  const pageNotes = [...(asked.note ? [pageNoteText(asked.note)] : []), ...(clamped.note ? [pageNoteText(clamped.note)] : [])]
  const pagination = useMemo(() => ({ pageIndex: clamped.pageIndex, pageSize }), [clamped.pageIndex, pageSize])
  const setPage = (page: number) => filters.setKept({ page: page <= 1 ? null : String(page) })
  const setSize = (size: PageSize) => {
    filters.setKept({ page: null })
    storePageSize(size)
  }

  // The Cash tab pages its own log (`cpage`); it checks the page against its rows.
  const cashAsked = readPage(params, 'cpage')
  // Written straight to the address (replace, no flush): the Cash tab calls it from an effect after a re-read. The same
  // address is no navigation (it would read the page again).
  const asking = params.get('cpage')
  const setCashPage = useCallback(
    (page: number) => {
      if ((page <= 1 ? null : String(page)) === asking) return
      setParams(
        (current) => {
          const next = new URLSearchParams(current)
          if (page <= 1) next.delete('cpage')
          else next.set('cpage', String(page))
          return next
        },
        { replace: true, preventScrollReset: true },
      )
    },
    [setParams, asking],
  )

  const figures = cardFigures(portfolio, rate)
  const costParts = [figures.usd !== null ? formatMoney(figures.usd, 2, 'USD') : null, figures.thb !== null ? formatMoney(figures.thb, 2, 'THB') : null].filter((p): p is string => p !== null)
  const cost = costParts.length > 0 ? costParts.join(' + ') : formatMoney(0n, 2, 'THB')
  const held = t('card.held', { count: portfolio.heldStocks })
  const summary =
    figures.usd !== null && figures.converted !== null
      ? t('detail.summaryConverted', { held, cost, converted: formatMoney(figures.counted, 2, 'THB') })
      : t('detail.summary', { held, cost })
  const missingWeight = rows.some((r) => r.weight === null)

  return (
    <section className="space-y-6">
      <PageHeader
        title={portfolio.name}
        description={
          <>
            <div>
              <CurrencyMark portfolio={portfolio} onSetCurrency={actions.openEdit} />
            </div>
            {portfolio.description ? <p className="whitespace-pre-wrap wrap-anywhere">{portfolio.description}</p> : null}
            <p className="text-lg font-medium text-foreground tabular-nums">{summary}</p>
          </>
        }
        actions={
          <>
            <Button ref={editRef} type="button" variant="outline" size="sm" onClick={() => actions.openEdit(portfolio.id, editRef.current)}>
              <PencilIcon aria-hidden="true" />
              {t('detail.edit')}
            </Button>
            <PortfolioMenu portfolio={portfolio} count={portfolios.length} withEdit={false} onEdit={actions.openEdit} onMove={actions.openMove} onDelete={actions.openDelete} />
          </>
        }
      />
      {badTab !== null ? <AddressNotes notes={[t('detail.badTab', { raw: badTab })]} /> : null}
      <Tabs value={tab} onValueChange={pickTab}>
        <TabsList aria-label={t('detail.tabs.label')}>
          <TabsTrigger value="stocks">{t('detail.tabs.stocks')}</TabsTrigger>
          <TabsTrigger value="weights">{t('detail.tabs.weights')}</TabsTrigger>
          <TabsTrigger value="cash">{t('detail.tabs.cash')}</TabsTrigger>
        </TabsList>
        <TabsContent value="stocks" className="space-y-6">
          {rows.length === 0 ? (
            <Card className="items-center gap-2 py-12 text-center">
              <h2 className="font-heading text-lg font-semibold">{t('detail.empty.title', { name: portfolio.name })}</h2>
              <p className="text-sm text-muted-foreground">{t('detail.empty.body')}</p>
            </Card>
          ) : (
            <ToolbarSlotProvider>
              <AddressNotes notes={[...filters.notes, ...pageNotes]} />
              <FilterToolbar filters={filters} trailing={<SeeConcentration scope={`${PORTFOLIO_SCOPE}${portfolio.id}`} filters={filters.state} />} />
              {missingWeight ? (
                <Alert role="status">
                  <p>{t('detail.noRateNote')}</p>
                </Alert>
              ) : null}
              {shown.length === 0 ? (
                <NoMatches
                  onClearAll={() => {
                    filters.clearFilters(true)
                    document.getElementById(SEARCH_ID)?.focus()
                  }}
                />
              ) : (
                <PortfolioHoldingsTable name={portfolio.name} rows={shown} sort={sort} onSort={press} pagination={pagination} onPageChange={setPage} onPageSizeChange={setSize} />
              )}
            </ToolbarSlotProvider>
          )}
        </TabsContent>
        <TabsContent value="weights">
          <PortfolioPanel rows={rows} />
        </TabsContent>
        <TabsContent value="cash">
          <Suspense fallback={<Skeleton role="status" aria-busy="true" aria-label={t('cash:loading')} className="h-48 w-full motion-reduce:animate-none" />}>
            <CashTab
              portfolio={{ id: portfolio.id, name: portfolio.name, currency: portfolio.currency }}
              asked={cashAsked}
              onPageChange={setCashPage}
              onSetCurrency={(opener) => actions.openEdit(portfolio.id, opener, { focus: 'currency' })}
            />
          </Suspense>
        </TabsContent>
      </Tabs>
      {actions.dialogs}
    </section>
  )
}
