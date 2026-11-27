import { i18n, isLanguage, type Language } from '@/i18n/i18n'

export const LANGUAGE_STORAGE_KEY = 'investhesis.language'

/** FR-003: a valid stored choice, else Thai when a Thai tag comes before any English tag, else English. */
export function detectLanguage({
  stored,
  languages,
}: {
  stored: string | null | undefined
  languages: readonly string[]
}): Language {
  if (isLanguage(stored)) return stored
  for (const tag of languages) {
    const primary = tag.toLowerCase().split('-')[0]
    if (primary === 'th') return 'th'
    if (primary === 'en') return 'en'
  }
  return 'en'
}

export function readStoredLanguage(): string | null {
  try {
    return localStorage.getItem(LANGUAGE_STORAGE_KEY)
  } catch {
    return null
  }
}

export function storeLanguage(lng: Language): void {
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, lng)
  } catch {
    // Storage may be blocked; the language still applies for this page.
  }
}

export async function applyLanguage(lng: Language): Promise<void> {
  await i18n.changeLanguage(lng)
  document.documentElement.lang = lng
  storeLanguage(lng)
}

const UNSAVED_KEY = 'investhesis.language.unsaved'

/** A language the browser shows but the account does not hold yet, because its save failed. */
export type UnsavedLanguage = { userId: string; language: Language }

export function readUnsavedLanguage(): UnsavedLanguage | null {
  try {
    const raw = localStorage.getItem(UNSAVED_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<UnsavedLanguage> | null
    return parsed && typeof parsed.userId === 'string' && isLanguage(parsed.language)
      ? { userId: parsed.userId, language: parsed.language }
      : null
  } catch {
    return null
  }
}

export function markLanguageUnsaved(value: UnsavedLanguage): void {
  try {
    localStorage.setItem(UNSAVED_KEY, JSON.stringify(value))
  } catch {
    // Without storage there is nothing to remember across a reload.
  }
}

export function clearLanguageUnsaved(): void {
  try {
    localStorage.removeItem(UNSAVED_KEY)
  } catch {
    // ignore
  }
}
