import { useTranslation } from 'react-i18next'
import { isLanguage } from '@/i18n/i18n'
import { formatDay } from '@/lib/format-date'

/** `2026-11-28` in the language on screen (the month tables of `lib/format-date.ts`). */
export function useDay() {
  const { i18n } = useTranslation()
  const lng = isLanguage(i18n.language) ? i18n.language : 'en'
  return (date: string) => formatDay(date, lng)
}
