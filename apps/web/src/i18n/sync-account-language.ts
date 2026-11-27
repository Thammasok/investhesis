import type { ApiClient } from '@/lib/api-client'
import { isLanguage, i18n } from './i18n'
import { applyLanguage, clearLanguageUnsaved, readStoredLanguage, readUnsavedLanguage } from './language'

/**
 * The once-per-user read of the saved language (ADR-004). `sync` reads `GET /settings` the first time
 * it sees a user id and does nothing after; a different user id reads again, and `reset` (a visit to
 * a guest page, which means signed out) forgets the user. A null or failed read keeps the language on
 * screen and writes nothing. A language whose save failed stays until a retry succeeds.
 */
export function createAccountLanguageSync() {
  let syncedFor: string | null = null

  async function sync(api: ApiClient, userId: string): Promise<void> {
    if (syncedFor === userId) return
    syncedFor = userId
    let saved: unknown
    try {
      saved = (await api.get<{ language?: unknown }>('/settings'))?.language
    } catch {
      return
    }
    if (!isLanguage(saved)) return
    const unsaved = readUnsavedLanguage()
    if (unsaved && unsaved.userId === userId) {
      if (unsaved.language !== saved && unsaved.language === readStoredLanguage()) return
      clearLanguageUnsaved()
    }
    if (saved !== i18n.language) await applyLanguage(saved)
  }

  return { sync, reset: () => void (syncedFor = null) }
}
