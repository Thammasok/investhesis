import { useCallback, useSyncExternalStore } from 'react'

/**
 * True while the viewport is at least `px` wide (`(min-width: <px>px)`). Kept apart from
 * `use-mobile.ts`, which a `shadcn add` may overwrite (data-tables ADR-005).
 */
export function useMinWidth(px: number): boolean {
  const query = `(min-width: ${px}px)`
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query)
      list.addEventListener('change', onChange)
      return () => list.removeEventListener('change', onChange)
    },
    [query],
  )
  const getSnapshot = useCallback(() => window.matchMedia(query).matches, [query])
  return useSyncExternalStore(subscribe, getSnapshot, () => true)
}
