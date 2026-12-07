import { useSyncExternalStore } from 'react'
import { getState, setTheme, subscribe, type Resolved, type Theme } from './theme'

/** The choice, the scheme it resolves to, and a setter. */
export function useTheme(): { theme: Theme; resolved: Resolved; setTheme: (theme: Theme) => void } {
  const { theme, resolved } = useSyncExternalStore(subscribe, getState, getState)
  return { theme, resolved, setTheme }
}
