import { useMemo } from 'react'
import { LineChartIcon, PlusIcon, StarIcon, UploadIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, Outlet, useLoaderData } from 'react-router'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useFavoriteOverlay } from '@/features/favorites/use-favorite-overlay'
import { useRemovalFocus } from '@/features/favorites/use-removal-focus'
import { ExportMenu } from '@/features/exports/export-menu'
import { sortStocks } from '@/features/stocks/sort-stocks'
import { SeeConcentration } from '@/features/concentration/components/see-concentration'
import { AddressNotes } from '@/features/stock-filters/address-notes'
import { ToolbarSlotProvider } from '@/components/data-table/toolbar-slot'
import { FilterToolbar } from '@/features/stock-filters/filter-toolbar'
import { SEARCH_ID } from '@/features/stock-filters/filter-toolbar-model'
import { NoMatches } from '@/features/stock-filters/no-matches'
import { useStockFilters } from '@/features/stock-filters/use-stock-filters'
import { StockTable } from '@/features/stocks/components/stock-table'
import type { StocksPageData } from '@/features/stocks/stocks-data'

export function Component() {
  const { t } = useTranslation('stocks')
  const { t: tf } = useTranslation('filters')
  const { stocks: loaded, lists, portfolios } = useLoaderData() as StocksPageData
  // The stars as the investor sees them, so filter and sort agree with them (favorite-stocks ADR-003).
  const stocks = useFavoriteOverlay(loaded)
  const filters = useStockFilters(stocks, { portfolios })
  const empty = stocks.length === 0
  const picked = filters.state.picks.get('favorite')
  const onlyFavoriteYes = picked?.size === 1 && picked.has('yes')
  // What the table shows, in the order it shows it: the rows the Export menu writes.
  const ordered = useMemo(
    () => sortStocks(filters.shown, filters.sort.column, filters.sort.direction),
    [filters.shown, filters.sort],
  )
  const removal = useRemovalFocus(ordered)

  // One tree for both states, with the Outlet (the Add stock dialog) always in the same slot: when the
  // first stock appears while the dialog is open, the dialog and its form must not remount.
  return (
    <section className="space-y-6">
      {empty ? (
        <PageHeader title={t('title')} />
      ) : (
        <PageHeader
          title={t('title')}
          description={t('count', { count: stocks.length })}
          actions={
            <>
              <Button variant="outline" className="w-full sm:w-auto" asChild>
                <Link to="/import-export/import">
                  <UploadIcon aria-hidden="true" />
                  {t('actions.import')}
                </Link>
              </Button>
              <Button className="w-full sm:w-auto" asChild>
                <Link to="/stocks/new">
                  <PlusIcon aria-hidden="true" />
                  {t('actions.add')}
                </Link>
              </Button>
            </>
          }
        />
      )}
      {empty ? (
        <Card className="items-center gap-3 py-12 text-center">
          <LineChartIcon className="size-8 text-muted-foreground" aria-hidden="true" />
          <h2 className="font-heading text-lg font-semibold">{t('empty.title')}</h2>
          <p className="text-sm text-muted-foreground">{t('empty.body')}</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button asChild>
              <Link to="/stocks/new">
                <PlusIcon aria-hidden="true" />
                {t('actions.add')}
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link to="/import-export/import">
                <UploadIcon aria-hidden="true" />
                {t('actions.importFromFile')}
              </Link>
            </Button>
          </div>
        </Card>
      ) : (
        <ToolbarSlotProvider>
        <div className="space-y-6">
          <AddressNotes notes={filters.notes} />
          <FilterToolbar
            filters={filters}
            actions={<ExportMenu stocks={ordered} lists={lists} />}
            trailing={<SeeConcentration scope="all" filters={filters.state} />}
          />
          {filters.shown.length === 0 && onlyFavoriteYes && !stocks.some((s) => s.favorite) ? (
            <Card className="items-center gap-3 py-12 text-center">
              <StarIcon className="size-8 text-muted-foreground" aria-hidden="true" />
              <h2 className="font-heading text-lg font-semibold">{tf('noFavorites.title')}</h2>
              <p className="text-sm text-muted-foreground">{tf('noFavorites.body')}</p>
              <Button
                variant="outline"
                onClick={() => {
                  filters.clearFilters(true)
                  document.getElementById(SEARCH_ID)?.focus()
                }}
              >
                {tf('noFavorites.clear')}
              </Button>
            </Card>
          ) : filters.shown.length === 0 ? (
            <NoMatches
              onClearAll={() => {
                filters.clearFilters(true)
                document.getElementById(SEARCH_ID)?.focus()
              }}
            />
          ) : (
            <StockTable
              stocks={filters.shown}
              lists={lists}
              sort={filters.sort}
              onSort={filters.toggleSort}
              onFavoritePress={removal.onPress}
              pagination={filters.pagination}
              onPageChange={filters.setPage}
              onPageSizeChange={filters.setPageSize}
            />
          )}
        </div>
        </ToolbarSlotProvider>
      )}
      <div aria-live="polite" className="sr-only">
        {removal.status}
      </div>
      <Outlet />
    </section>
  )
}
