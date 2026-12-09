import { applyStockFilters, filterOptions, type FilterableStock, type PortfolioSummary } from '@investhesis/domain'
import { useEffect, useMemo, useState } from 'react'
import { clampPage } from '@/components/data-table/page-address'
import { pageNoteText } from '@/components/data-table/page-note'
import { setPageSize as storePageSize, type PageSize } from '@/components/data-table/data-table-store'
import { useDataTablePrefs } from '@/components/data-table/use-data-table'
import type { Stock } from '@/features/stocks/types'
import { chainNamesOf, chainRefsOf } from './chain-names'
import { useFilterState, type FilterStateOptions } from './use-filter-state'

/**
 * The filter state of a page plus what it shows: `shown` is the stocks that match (rendered from the
 * deferred state), `options` the per-filter values and counts over the page's base set, not over the
 * result (FR-004).
 */
/** `portfolios` are the investor's portfolios in name order: they label the Portfolio filter and say which ids exist. */
export function useStockFilters<T extends FilterableStock & Pick<Stock, 'chains'>>(
  stocks: readonly T[],
  stateOptions?: Omit<FilterStateOptions, 'portfolios'> & { portfolios?: readonly Pick<PortfolioSummary, 'id' | 'name'>[] },
) {
  const portfolios = stateOptions?.portfolios
  const chains = useMemo(() => chainRefsOf(stocks), [stocks])
  const chainNames = useMemo(() => chainNamesOf(stocks), [stocks])
  const filter = useFilterState({ ...stateOptions, chains, portfolios })
  const options = useMemo(() => filterOptions(stocks, { portfolios }), [stocks, portfolios])
  const portfolioNames = useMemo(() => new Map((portfolios ?? []).map((p) => [p.id, p.name])), [portfolios])
  const shown = useMemo(() => applyStockFilters(stocks, filter.deferredState), [stocks, filter.deferredState])
  const activeCount = useMemo(
    () => [...filter.state.picks.values()].filter((v) => v.size > 0).length,
    [filter.state],
  )
  const deferredActive =
    filter.deferredState.q.trim() !== '' || [...filter.deferredState.picks.values()].some((v) => v.size > 0)

  // The page of the table (data-tables ADR-003, ADR-006): the address asks for one, the rows decide whether it exists.
  const { pageSize } = useDataTablePrefs()
  const rows = shown.length
  // "Shrank": the rows fell since the last render. Page 3 of 2 after the investor unstarred or removed the last row
  // of the last page is then not an address problem, so it gets no note and the address follows.
  const [seenRows, setSeenRows] = useState(rows)
  const shrank = rows < seenRows
  if (seenRows !== rows) setSeenRows(rows)
  const [followed, setFollowed] = useState<number | null>(null)
  const clamped = clampPage(filter.page, rows, pageSize, shrank || followed === filter.page)
  if (clamped.rewrite !== null && followed !== filter.page) setFollowed(filter.page)
  const { setPage } = filter
  const rewrite = clamped.rewrite
  useEffect(() => {
    if (rewrite !== null) setPage(rewrite)
  }, [rewrite, setPage])
  const notes = useMemo(() => (clamped.note ? [...filter.notes, pageNoteText(clamped.note)] : filter.notes), [filter.notes, clamped.note])
  const pagination = useMemo(() => ({ pageIndex: clamped.pageIndex, pageSize }), [clamped.pageIndex, pageSize])
  // A new size starts at page 1; the address is written first so the old page is never checked against the new size.
  const setPageSize = (size: PageSize) => {
    setPage(1)
    storePageSize(size)
  }
  return { ...filter, notes, pagination, setPageSize, chainNames, portfolioNames, options, shown, total: stocks.length, activeCount, deferredActive }
}

export type StockFilters = ReturnType<typeof useStockFilters>
