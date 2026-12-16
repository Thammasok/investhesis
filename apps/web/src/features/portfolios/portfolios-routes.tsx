import type { RouteObject } from 'react-router'
import type { ApiClient } from '@/lib/api-client'
import { PORTFOLIO_CASH_ROUTE_ID } from '@/routers/route-ids'
import { revalidateUnlessQueryOnly } from '@/routers/should-revalidate'
import type { RouteHandle } from '@/routers/route-handle'
import type { PortfolioPageData } from './portfolios-data'

/** The `/portfolios` subtree; loaders and actions are attached in `lazy`, so each page is its own chunk (ADR-008). */
export function portfoliosRoutes(api: ApiClient): RouteObject {
  const data = () => import('./portfolios-data')
  const detail = () => import('./portfolio-detail-route')
  return {
    path: 'portfolios',
    handle: { crumb: 'common:crumbs.portfolios' } satisfies RouteHandle,
    children: [
      {
        index: true,
        lazy: async () => {
          const [{ createPortfoliosLoader, createPortfoliosAction }, view] = await Promise.all([data(), import('@/views/portfolios')])
          // The combined holdings table keeps sort and page in the query string (overview FR-010): a query-only change reads nothing.
          return { Component: view.Component, loader: createPortfoliosLoader(api), action: createPortfoliosAction(api), shouldRevalidate: revalidateUnlessQueryOnly }
        },
      },
      {
        path: ':id',
        handle: { crumb: (params, page) => (page as PortfolioPageData | undefined)?.portfolio.name ?? params.id ?? '' } satisfies RouteHandle,
        // Sort, search and filters are in the query string and applied locally: a query change reads nothing. That rule, and
        // the one that keeps a cash save from re-reading the page, come with the lazy part (`portfolio-detail-route.ts`).
        lazy: async () => (await detail()).portfolioDetailRoute(api),
        // The index child holds the cash read (portfolio-cash ADR-009), so a cash save re-reads only it.
        children: [{ index: true, id: PORTFOLIO_CASH_ROUTE_ID, lazy: async () => (await detail()).portfolioCashRoute(api) }],
      },
    ],
  }
}
