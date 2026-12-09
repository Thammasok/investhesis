import type { RouteObject } from 'react-router'
import { favoriteRoute } from '@/features/favorites/favorite-route'
import type { ApiClient } from '@/lib/api-client'
import type { RouteHandle } from '@/routers/route-handle'
import { STOCK_ROUTE_ID } from '@/routers/route-ids'
import { revalidateOnSubmitOrPathChange, revalidateUnlessQueryOnly } from '@/routers/should-revalidate'
import type { Stock } from './types'

/**
 * The `/stocks` subtree. Views export only components, so the loaders and actions (which need the
 * API client) are attached here; each page is still its own lazy chunk (ADR-008).
 */
export function stocksRoutes(api: ApiClient): RouteObject {
  const data = () => import('./stocks-data')
  return {
    path: 'stocks',
    handle: { crumb: 'common:crumbs.stocks' } satisfies RouteHandle,
    children: [
      {
        // Pathless layout: the Stocks page, with Add stock as a dialog in its outlet. Search, filters
        // and sort are in the query string and applied locally, so a query change reads nothing.
        shouldRevalidate: revalidateOnSubmitOrPathChange,
        lazy: async () => {
          const [{ createStocksLoader }, view] = await Promise.all([data(), import('@/views/stocks')])
          return { Component: view.Component, loader: createStocksLoader(api) }
        },
        children: [
          { index: true },
          {
            path: 'new',
            handle: { crumb: 'common:crumbs.newStock' } satisfies RouteHandle,
            lazy: async () => {
              const [{ createStockNewLoader, createStockCreateAction }, view] = await Promise.all([data(), import('@/views/stock-new')])
              return { Component: view.Component, loader: createStockNewLoader(api), action: createStockCreateAction(api) }
            },
          },
        ],
      },
      {
        path: ':id',
        id: STOCK_ROUTE_ID,
        // The ticker, from the loader's stock; the id while there is no data.
        handle: {
          crumb: (params, stock) => (stock as Stock | undefined)?.ticker ?? params.id ?? '',
        } satisfies RouteHandle,
        // A change of the trade table's sort or page (the query) reads nothing; Retry and every save still do.
        shouldRevalidate: revalidateUnlessQueryOnly,
        // The stock page's fetchers post to the last route that adds to the path (this one, not the
        // pathless layout below), so the page's action is attached here; `edit` has its own.
        lazy: async () => {
          const mod = await data()
          return { loader: mod.createStockLoader(api), action: mod.createStockDetailAction(api) }
        },
        children: [
          {
            // Pathless layout: the stock page, with Edit as a dialog in its outlet.
            shouldRevalidate: revalidateUnlessQueryOnly,
            lazy: async () => {
              const [{ createStockDetailLoader }, view] = await Promise.all([
                data(),
                import('@/views/stock-detail'),
              ])
              return {
                Component: view.Component,
                loader: createStockDetailLoader(api),
              }
            },
            children: [
              { index: true },
              {
                path: 'edit',
                handle: { crumb: 'common:crumbs.edit' } satisfies RouteHandle,
                lazy: async () => {
                  const [{ createStockUpdateAction, createStockEditLoader }, view] = await Promise.all([data(), import('@/views/stock-edit')])
                  return { Component: view.Component, loader: createStockEditLoader(api), action: createStockUpdateAction(api) }
                },
              },
            ],
          },
          // Action-only: the star on the table and on the stock page submit here (favorite-stocks ADR-004).
          favoriteRoute(api),
        ],
      },
    ],
  }
}
