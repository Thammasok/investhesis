import { PencilIcon } from 'lucide-react'
import { useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useLoaderData, useSearchParams } from 'react-router'
import { PageHeader } from '@/components/page-header'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { SeeConcentration } from '@/features/concentration/components/see-concentration'
import { AddressNotes } from '@/features/stock-filters/address-notes'
import { FilterToolbar } from '@/features/stock-filters/filter-toolbar'
import { SEARCH_ID } from '@/features/stock-filters/filter-toolbar-model'
import { NoMatches } from '@/features/stock-filters/no-matches'
import { PORTFOLIO_SCOPE, stocksInScope } from '@/features/stock-filters/scope'
import { useStockFilters } from '@/features/stock-filters/use-stock-filters'
import { CurrencyMark } from '@/features/portfolios/components/currency-mark'
import { PortfolioHoldingsTable } from '@/features/portfolios/components/portfolio-holdings-table'
import { PortfolioMenu } from '@/features/portfolios/components/portfolio-menu'
import type { PortfolioPageData } from '@/features/portfolios/portfolios-data'
import { cardFigures, DEFAULT_DETAIL_SORT, holdingRows, nextDetailSort, readDetailSort, sortRows, type DetailSort } from '@/features/portfolios/portfolios-model'
import { usePortfolioActions } from '@/features/portfolios/use-portfolio-actions'
import { formatMoney } from '@/lib/number-format'

const KEEP = ['sort', 'dir'] as const

export function Component() {
  const { t } = useTranslation('portfolios')
  const { portfolio, portfolios, stocks, settings } = useLoaderData() as PortfolioPageData
  const rate = settings.usdThbRate
  const [params] = useSearchParams()
  const actions = usePortfolioActions({ portfolios, stay: true })
  const editRef = useRef<HTMLButtonElement>(null)

  const scoped = useMemo(() => stocksInScope(stocks, `${PORTFOLIO_SCOPE}${portfolio.id}`), [stocks, portfolio.id])
  const filters = useStockFilters(scoped, { keep: KEEP, sort: false, portfolios })
  const sort = readDetailSort(params)
  const rows = useMemo(() => holdingRows(stocks, portfolio.id, rate), [stocks, portfolio.id, rate])
  const shown = useMemo(() => {
    const ids = new Set(filters.shown.map((s) => s.id))
    return sortRows(rows.filter((r) => ids.has(r.stock.id)), sort)
  }, [rows, filters.shown, sort])

  const press = (column: DetailSort) => {
    const next = nextDetailSort(sort, column)
    const isDefault = next.column === DEFAULT_DETAIL_SORT.column && next.direction === DEFAULT_DETAIL_SORT.direction
    // The default direction of a column is not written (ticker ascending, the others descending).
    const defaultDirection = next.column === 'ticker' ? 'asc' : 'desc'
    filters.setKept({ sort: isDefault ? null : next.column, dir: isDefault || next.direction === defaultDirection ? null : next.direction })
  }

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
            <p className="tabular-nums">{summary}</p>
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
      {rows.length === 0 ? (
        <Card className="items-center gap-2 py-12 text-center">
          <h2 className="font-heading text-lg font-semibold">{t('detail.empty.title', { name: portfolio.name })}</h2>
          <p className="text-sm text-muted-foreground">{t('detail.empty.body')}</p>
        </Card>
      ) : (
        <>
          <AddressNotes notes={filters.notes} />
          <FilterToolbar
            filters={filters}
            trailing={<SeeConcentration scope={`${PORTFOLIO_SCOPE}${portfolio.id}`} filters={filters.state} />}
          />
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
            <PortfolioHoldingsTable name={portfolio.name} rows={shown} sort={sort} onSort={press} />
          )}
        </>
      )}
      {actions.dialogs}
    </section>
  )
}
