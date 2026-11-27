import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-client'
import { i18n, isLanguage, type Language } from './i18n'
import { applyLanguage, clearLanguageUnsaved, markLanguageUnsaved } from './language'
import { useLanguageSaver, type LanguageSaver } from './language-saver-context'

/** Sends the choice to the account. A failure keeps the language and offers Retry (a 401 is the session-ended path). */
async function saveLanguage(saver: LanguageSaver, language: Language): Promise<void> {
  try {
    await saver.api.patch('/settings', { body: { language } })
    clearLanguageUnsaved()
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return
    markLanguageUnsaved({ userId: saver.userId, language })
    toast.error(i18n.t('common:language.saveFailed'), {
      action: { label: i18n.t('common:retry'), onClick: () => void saveLanguage(saver, language) },
    })
  }
}

/** The language on screen and the one way to change it (FR-001, FR-002). */
export function useLanguage(): { language: Language; setLanguage: (language: Language) => void } {
  const { i18n: instance } = useTranslation()
  const saver = useLanguageSaver()
  const language: Language = isLanguage(instance.language) ? instance.language : 'en'

  const setLanguage = useCallback(
    (next: Language) => {
      if (next === i18n.language) return
      void applyLanguage(next)
      if (saver) void saveLanguage(saver, next)
    },
    [saver],
  )

  return { language, setLanguage }
}
