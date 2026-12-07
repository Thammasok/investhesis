import type { ApiClient } from '@/lib/api-client'
import { isLanguage, i18n } from '@/i18n/i18n'
import { applyLanguage, clearLanguageUnsaved, readStoredLanguage, readUnsavedLanguage } from '@/i18n/language'
import { clearThemeUnsaved, isTheme, readStoredTheme, readUnsavedTheme, setTheme, getTheme } from '@/theme/theme'

/**
 * The once-per-user read of the saved language and theme (ADR-003, ADR-004). `sync` reads `GET /settings` the first time
 * it sees a user id and does nothing after; a different user id reads again, and `reset` (a visit to
 * a guest page, which means signed out) forgets the user. A null or failed read keeps the language and
 * theme on screen and writes nothing. A value whose save failed stays until a retry succeeds.
 */
export function createAccountPreferencesSync() {
  let syncedFor: string | null = null

  async function sync(api: ApiClient, userId: string): Promise<void> {
    if (syncedFor === userId) return
    syncedFor = userId
    let settings: { language?: unknown; theme?: unknown } | undefined
    try {
      settings = await api.get<{ language?: unknown; theme?: unknown }>('/settings')
    } catch {
      return
    }
    syncTheme(settings?.theme, userId)
    await syncLanguage(settings?.language, userId)
  }

  async function syncLanguage(saved: unknown, userId: string): Promise<void> {
    if (!isLanguage(saved)) return
    const unsaved = readUnsavedLanguage()
    if (unsaved && unsaved.userId === userId) {
      if (unsaved.language !== saved && unsaved.language === readStoredLanguage()) return
      clearLanguageUnsaved()
    }
    if (saved !== i18n.language) await applyLanguage(saved)
  }

  function syncTheme(saved: unknown, userId: string): void {
    if (!isTheme(saved)) return
    const unsaved = readUnsavedTheme()
    if (unsaved && unsaved.userId === userId) {
      if (unsaved.theme !== saved && unsaved.theme === readStoredTheme()) return
      clearThemeUnsaved()
    }
    if (saved !== getTheme()) setTheme(saved)
  }

  return { sync, reset: () => void (syncedFor = null) }
}
