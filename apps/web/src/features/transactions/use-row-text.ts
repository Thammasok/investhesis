import { parseDecimal, type Transaction } from '@investhesis/domain'
import { useTranslation } from 'react-i18next'
import { isLanguage } from '@/i18n/i18n'
import { formatDay } from '@/lib/format-date'
import { formatMoney } from '@/lib/number-format'

/** The texts of one trade row: its date (and time), its value and the bare day for labels. */
export function useRowText() {
  const { t, i18n } = useTranslation('shares')
  const lng = isLanguage(i18n.language) ? i18n.language : 'en'
  const when = (e: Transaction) => (e.time ? t('dateTime', { date: formatDay(e.date, lng), time: e.time }) : formatDay(e.date, lng))
  const value = (e: Transaction) => {
    const shares = parseDecimal(e.shares, 4)
    const price = parseDecimal(e.price, 4)
    return shares === null || price === null ? '—' : formatMoney(shares * price, 8, e.currency)
  }
  return { t, when, value, day: (e: Transaction) => formatDay(e.date, lng) }
}
