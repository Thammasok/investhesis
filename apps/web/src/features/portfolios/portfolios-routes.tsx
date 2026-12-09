import type { RouteObject } from 'react-router'
import type { ApiClient } from '@/lib/api-client'
import type { RouteHandle } from '@/routers/route-handle'
import { revalidateUnlessQueryOnly } from '@/routers/should-revalidate'
import type { PortfolioPageData } from './portfolios-data'

/** The `/portfolios` subtree; loaders and actions are attached in `lazy`, so each page is its own chunk (ADR-008). */
export function portfoliosRoutes(api: ApiClient): RouteObject {
  const data = () => import('./portfolios-data')
  return {
    path: 'portfolios',
    handle: { crumb: 'common:crumbs.portfolios' } satisfies RouteHandle,
    children: [
      {
        index: true,
        lazy: async () => {
          const [{ createPortfoliosLoader, createPortfoliosAction }, view] = await Promise.all([data(), import('@/views/portfolios')])
          return { Component: view.Component, loader: createPortfoliosLoader(api), action: createPortfoliosAction(api) }
        },
      },
      {
        path: ':id',
        handle: { crumb: (params, page) => (page as PortfolioPageData | undefined)?.portfolio.name ?? params.id ?? '' } satisfies RouteHandle,
        // Sort, search and filters are in the query string and applied locally: a query change reads nothing, while the
        // trades card's Retry (a `revalidate()` with the same address) still re-reads.
        shouldRevalidate: revalidateUnlessQueryOnly,
        lazy: async () => {
          const [{ createPortfolioLoader, createPortfoliosAction }, view] = await Promise.all([data(), import('@/views/portfolio-detail')])
          return { Component: view.Component, loader: createPortfolioLoader(api), action: createPortfoliosAction(api) }
        },
      },
    ],
  }
}
