import { useCallback, useSyncExternalStore } from 'react'

const QUERY = '(prefers-reduced-motion: reduce)'

/** True while the user asks for less motion; follows a change of the setting. */
export function useReducedMotion(): boolean {
  const subscribe = useCallback((onChange: () => void) => {
    const list = window.matchMedia(QUERY)
    list.addEventListener('change', onChange)
    return () => list.removeEventListener('change', onChange)
  }, [])
  return useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => false)
}
