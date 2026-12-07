import { toast } from 'sonner'
import { i18n } from '@/i18n/i18n'
import { ApiError } from '@/lib/api-client'
import type { AccountSaver } from '@/lib/account-saver-context'
import { clearThemeUnsaved, markThemeUnsaved, type Theme } from './theme'

/** Sends the choice to the account. A failure keeps the theme and offers Retry (a 401 is the session-ended path). */
export async function saveTheme(saver: AccountSaver, theme: Theme): Promise<void> {
  try {
    await saver.api.patch('/settings', { body: { theme } })
    clearThemeUnsaved()
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return
    markThemeUnsaved({ userId: saver.userId, theme })
    toast.error(i18n.t('common:theme.saveFailed'), {
      action: { label: i18n.t('common:retry'), onClick: () => void saveTheme(saver, theme) },
    })
  }
}
