import type { PortfolioSummary } from '@investhesis/domain'
import type { ListSummary, Stock } from '@/features/stocks/types'
import type { ApiClient } from '@/lib/api-client'

export type Settings = {
  concentrationThreshold: number
  usdThbRate: string | null
  usdThbRateUpdatedAt: string | null
}

export type PageData = { stocks: Stock[]; lists: ListSummary[]; settings: Settings; portfolios: PortfolioSummary[] }

/** The four reads behind `/concentration` and `/chains`, started together. Any failure rejects (the route error page). */
export async function readPageData(api: ApiClient): Promise<PageData> {
  const [stocks, lists, settings, portfolios] = await Promise.all([
    api.get<{ items: Stock[] }>('/stocks'),
    api.get<{ items: ListSummary[] }>('/lists'),
    api.get<Settings>('/settings'),
    api.get<{ items: PortfolioSummary[] }>('/portfolios'),
  ])
  return { stocks: stocks.items, lists: lists.items, settings, portfolios: portfolios.items }
}
