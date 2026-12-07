import { applyStockFilters, filterOptions, type FilterableStock, type PortfolioSummary } from '@investhesis/domain'
import { useMemo } from 'react'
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
  return { ...filter, chainNames, portfolioNames, options, shown, total: stocks.length, activeCount, deferredActive }
}

export type StockFilters = ReturnType<typeof useStockFilters>
