import { useCallback, useSyncExternalStore } from 'react'
import { useAccountSaver } from '@/lib/account-saver-context'
import { saveTheme } from './save-theme'
import { getState, getTheme, setTheme as applyTheme, subscribe, type Resolved, type Theme } from './theme'

/** The choice, the scheme it resolves to, and the one way to change it (a signed-in change is saved to the account). */
export function useTheme(): { theme: Theme; resolved: Resolved; setTheme: (theme: Theme) => void } {
  const { theme, resolved } = useSyncExternalStore(subscribe, getState, getState)
  const saver = useAccountSaver()
  const setTheme = useCallback(
    (next: Theme) => {
      if (next === getTheme()) return
      applyTheme(next)
      if (saver) void saveTheme(saver, next)
    },
    [saver],
  )
  return { theme, resolved, setTheme }
}
