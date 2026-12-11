/** The sections of the stock page (stock-detail-tabs R-3, R-9): `financials` (financials v1.0) is the fourth. */
export const STOCK_TABS = ['overview', 'transactions', 'ceo', 'financials'] as const
export type StockTab = (typeof STOCK_TABS)[number]

/** The tab asked for in the address: Overview is the default; any other value is a bad value (`bad`), first `tab` wins. */
export function readStockTab(params: URLSearchParams): { tab: StockTab; bad: string | null } {
  const raw = params.get('tab')
  if (raw === null || raw === 'overview') return { tab: 'overview', bad: null }
  if ((STOCK_TABS as readonly string[]).includes(raw)) return { tab: raw as StockTab, bad: null }
  return { tab: 'overview', bad: raw }
}

/** The query text after a tab switch: `tab` is set (not written for Overview), every other parameter is kept. */
export function stockTabSearch(params: URLSearchParams, tab: StockTab): string {
  const next = new URLSearchParams(params)
  if (tab === 'overview') next.delete('tab')
  else next.set('tab', tab)
  return next.toString()
}
