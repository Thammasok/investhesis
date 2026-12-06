import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Stock } from '@/features/stocks/types'

/**
 * When a press takes its row out of the view (unstarring in a favorites-only view), focus must not
 * fall to the page: it goes to the star of the row that took its place, else the one before, else the
 * page heading, and a polite status says what happened. `rows` is what the table shows, in its order.
 */
export function useRemovalFocus(rows: readonly Pick<Stock, 'id' | 'ticker'>[]) {
  const { t } = useTranslation('stocks')
  const pressed = useRef<{ id: string; ticker: string; index: number } | null>(null)
  const [status, setStatus] = useState('')

  const onPress = useCallback(
    (stock: Pick<Stock, 'id' | 'ticker'>) => {
      pressed.current = { id: stock.id, ticker: stock.ticker, index: rows.findIndex((r) => r.id === stock.id) }
    },
    [rows],
  )

  useEffect(() => {
    const press = pressed.current
    if (!press) return
    pressed.current = null
    if (rows.some((r) => r.id === press.id)) return
    const target = rows[Math.min(press.index, rows.length - 1)]
    const star = target ? document.querySelector<HTMLElement>(`[data-favorite="${CSS.escape(target.id)}"]`) : null
    ;(star ?? document.querySelector<HTMLElement>('h1'))?.focus()
    setStatus(t('favorite.removed', { ticker: press.ticker }))
  }, [rows, t])

  return { onPress, status }
}
