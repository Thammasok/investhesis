import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { useFetchers } from 'react-router'
import type { Stock } from '@/features/stocks/types'
import { favoriteOverlay } from './favorite-overlay'

export const FAVORITE_KEY = 'favorite:'

/** The stars being saved right now, by stock id (a request in flight shows its wanted value). */
function pendingValues(fetchers: ReturnType<typeof useFetchers>): Map<string, boolean> {
  const out = new Map<string, boolean>()
  for (const fetcher of fetchers) {
    if (!fetcher.key?.startsWith(FAVORITE_KEY) || !fetcher.formData) continue
    out.set(fetcher.key.slice(FAVORITE_KEY.length), String(fetcher.formData.get('favorite')) === 'true')
  }
  return out
}

/** Tells the overlay which data the page holds, so an answer older than a fresher read is dropped. */
export function useBindOverlay(base: unknown) {
  const version = useSyncExternalStore(favoriteOverlay.subscribe, favoriteOverlay.version)
  useEffect(() => favoriteOverlay.bind(base), [base, version])
  return version
}

/**
 * `stocks` with the stars as the investor sees them: a request in flight first, then the server's
 * last answer, then what the loader said. Filter, sort and scope read this, so they agree with the
 * stars on screen. Returns the same array when nothing is overlaid.
 */
export function useFavoriteOverlay(stocks: Stock[]): Stock[] {
  const version = useBindOverlay(stocks)
  const fetchers = useFetchers()
  return useMemo(() => {
    const pending = pendingValues(fetchers)
    let changed = false
    const out = stocks.map((stock) => {
      const value = pending.get(stock.id) ?? favoriteOverlay.get(stock.id)
      if (value === undefined || value === stock.favorite) return stock
      changed = true
      return { ...stock, favorite: value }
    })
    return changed ? out : stocks
    // `version` stands for the overlay's contents, which are not React state.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [stocks, fetchers, version])
}
