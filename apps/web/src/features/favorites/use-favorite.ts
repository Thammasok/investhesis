import { useEffect, useRef, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { useFetcher } from 'react-router'
import { toast } from 'sonner'
import type { Stock } from '@/features/stocks/types'
import type { FavoriteResult } from './favorite-route'
import { favoriteOverlay } from './favorite-overlay'
import { FAVORITE_KEY } from './use-favorite-overlay'

/**
 * The star of one stock. The fetcher is keyed by the stock, so the row and the page header share one
 * request. The shown value is the request in flight, else the server's last answer, else the stock's
 * own flag. A failure puts the star back and offers Retry; a 401 raises nothing (the session ends).
 */
export function useFavorite(stock: Pick<Stock, 'id' | 'ticker' | 'favorite'>) {
  const { t } = useTranslation('stocks')
  const { t: tc } = useTranslation('common')
  const fetcher = useFetcher<FavoriteResult>({ key: `${FAVORITE_KEY}${stock.id}` })
  // Re-render when the overlay changes (the stock page header reads no overlaid list).
  useSyncExternalStore(favoriteOverlay.subscribe, favoriteOverlay.version)
  const handled = useRef<unknown>(null)
  const lastWanted = useRef<boolean | null>(null)

  const send = (wanted: boolean) => {
    lastWanted.current = wanted
    // No re-read: the answer carries the stored value (ADR-003).
    return fetcher.submit({ favorite: String(wanted) }, { method: 'put', action: `/stocks/${encodeURIComponent(stock.id)}/favorite`, defaultShouldRevalidate: false })
  }

  const pending = fetcher.formData ? String(fetcher.formData.get('favorite')) === 'true' : undefined
  const favorite = pending ?? favoriteOverlay.get(stock.id) ?? stock.favorite

  const data = fetcher.data
  useEffect(() => {
    if (!data || data.ok || data.unauthorized || handled.current === data) return
    handled.current = data
    const wanted = lastWanted.current
    toast.error(t('favorite.saveFailed', { ticker: stock.ticker }), {
      action: { label: tc('retry'), onClick: () => send(wanted ?? true) },
    })
    // `send` and `favorite` belong to the render that failed; the toast keeps them.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [data])

  return { favorite, toggle: () => send(!favorite) }
}
