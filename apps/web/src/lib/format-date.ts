import type { Language } from '@/i18n/i18n'

// Month tables rather than Intl, so the result is the same on every ICU build and in jsdom, the
// year is always CE (FR-010), and a `YYYY-MM-DD` text never passes through a Date (no zone shift).
const MONTHS: Record<Language, readonly string[]> = {
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  th: ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'],
}

const daysIn = (year: number, month: number) =>
  month === 2 ? (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28) : [4, 6, 9, 11].includes(month) ? 30 : 31

const label = (lng: Language, year: number, month: number, day: number) => `${day} ${MONTHS[lng][month - 1]} ${year}`

/** `"2026-11-27"` to `27 Nov 2026` / `27 พ.ย. 2026`. Anything that is not a real day is returned as given. */
export function formatDay(text: string, lng: Language): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  if (!m) return text
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])]
  if (month < 1 || month > 12 || day < 1 || day > daysIn(year, month)) return text
  return label(lng, year, month, day)
}

/** The calendar day of an instant in the browser's time zone. Unreadable input is returned as given. */
export function formatInstantDay(iso: string, lng: Language): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return label(lng, date.getFullYear(), date.getMonth() + 1, date.getDate())
}
