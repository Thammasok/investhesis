// The colour scheme choice (ui-theme v1.0). No React and no i18n here, so the store can start before initI18n.
// The inline script in index.html repeats THEME_STORAGE_KEY and the three values; theme-prepaint.test.ts keeps them together.

export const THEMES = ['light', 'dark', 'system'] as const
export type Theme = (typeof THEMES)[number]
export type Resolved = 'light' | 'dark'

export const THEME_STORAGE_KEY = 'investhesis.theme'
const DARK_QUERY = '(prefers-color-scheme: dark)'

export const isTheme = (value: unknown): value is Theme => typeof value === 'string' && (THEMES as readonly string[]).includes(value)

export function readStoredTheme(): string | null {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY)
  } catch {
    return null
  }
}

export function storeTheme(theme: Theme): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme)
  } catch {
    // Storage may be blocked; the theme still applies for this page.
  }
}

export const resolveTheme = (theme: Theme, prefersDark: boolean): Resolved => (theme === 'dark' || (theme === 'system' && prefersDark) ? 'dark' : 'light')

const media = (): MediaQueryList | null => (typeof matchMedia === 'function' ? matchMedia(DARK_QUERY) : null)

/** Sets the class and color-scheme on <html>; a change (not the first paint) holds transitions off for one frame. */
export function applyScheme(resolved: Resolved, { animate = false }: { animate?: boolean } = {}): void {
  const root = document.documentElement
  if (animate) root.classList.add('theme-switching')
  root.classList.toggle('dark', resolved === 'dark')
  root.style.colorScheme = resolved
  if (animate) {
    void getComputedStyle(root).color // flush styles while transitions are off
    requestAnimationFrame(() => root.classList.remove('theme-switching'))
  }
}

export type ThemeState = { readonly theme: Theme; readonly resolved: Resolved }

let state: ThemeState = { theme: 'system', resolved: 'light' }
const listeners = new Set<() => void>()
let mediaList: MediaQueryList | null = null
let storageBound = false

export const getState = (): ThemeState => state
export const getTheme = (): Theme => state.theme
export const getResolved = (): Resolved => state.resolved

export function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function commit(theme: Theme, { animate }: { animate: boolean }): void {
  const resolved = resolveTheme(theme, media()?.matches ?? false)
  const changed = theme !== state.theme || resolved !== state.resolved
  if (resolved !== state.resolved || !document.documentElement.style.colorScheme) applyScheme(resolved, { animate })
  if (!changed) return
  state = { theme, resolved }
  for (const listener of [...listeners]) listener()
}

/** A choice made on this device: applied, stored and announced (a repeat of the current choice does nothing). */
export function setTheme(theme: Theme): void {
  storeTheme(theme)
  commit(theme, { animate: true })
}

const onMediaChange = () => {
  if (state.theme === 'system') commit('system', { animate: true })
}
const onStorage = (event: StorageEvent) => {
  if (event.key === THEME_STORAGE_KEY && isTheme(event.newValue)) commit(event.newValue, { animate: true })
}

/** Reads the stored choice (else System), applies it without the transition guard and starts listening. Safe to call again. */
export function initTheme(): void {
  const stored = readStoredTheme()
  mediaList?.removeEventListener('change', onMediaChange)
  mediaList = media()
  mediaList?.addEventListener('change', onMediaChange)
  if (!storageBound && typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage)
    storageBound = true
  }
  commit(isTheme(stored) ? stored : 'system', { animate: false })
}

const UNSAVED_KEY = 'investhesis.theme.unsaved'

/** A theme the browser shows but the account does not hold yet, because its save failed. */
export type UnsavedTheme = { userId: string; theme: Theme }

export function readUnsavedTheme(): UnsavedTheme | null {
  try {
    const raw = localStorage.getItem(UNSAVED_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<UnsavedTheme> | null
    return parsed && typeof parsed.userId === 'string' && isTheme(parsed.theme) ? { userId: parsed.userId, theme: parsed.theme } : null
  } catch {
    return null
  }
}

export function markThemeUnsaved(value: UnsavedTheme): void {
  try {
    localStorage.setItem(UNSAVED_KEY, JSON.stringify(value))
  } catch {
    // Without storage there is nothing to remember across a reload.
  }
}

export function clearThemeUnsaved(): void {
  try {
    localStorage.removeItem(UNSAVED_KEY)
  } catch {
    // ignore
  }
}
