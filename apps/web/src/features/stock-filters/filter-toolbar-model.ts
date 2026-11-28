import { i18n } from '@/i18n/i18n'
import type { StockFilters } from './use-stock-filters'

/** The search box's id, so a page can move focus to it (Clear all on the no-match card). */
export const SEARCH_ID = 'stock-search'

/** "3 of 42 stocks" while filtered, "42 stocks" otherwise. */
export function resultText(filters: StockFilters, suffix = ''): string {
  const { shown, total, deferredActive } = filters
  const count = i18n.t('stocks:count', { count: total })
  return deferredActive
    ? i18n.t('filters:toolbar.resultFiltered', { shown: shown.length, total: count, suffix })
    : i18n.t('filters:toolbar.result', { total: count, suffix })
}

