import { i18n, isLanguage, type Language } from '@/i18n/i18n'
import { formatDay, formatInstantDay } from '@/lib/format-date'
import type { Thesis } from './types'

const current = (): Language => (isLanguage(i18n.language) ? i18n.language : 'en')

/** `"2026-11-20"` to `20 Nov 2026` / `20 พ.ย. 2026`. Read from the text, never through a `Date`, so no time zone can move the day. */
export function formatEntryDate(date: string, lng: Language = current()): string {
  return formatDay(date, lng)
}

/** The calendar day of an instant in the browser's time zone, as `5 Oct 2026`. */
export function formatEditedDate(iso: string, lng: Language = current()): string {
  return formatInstantDay(iso, lng)
}

/** FR-004: an entry is edited once its last change is later than its creation. */
export const isEdited = (entry: Pick<Thesis, 'createdAt' | 'updatedAt'>): boolean =>
  Date.parse(entry.updatedAt) > Date.parse(entry.createdAt)

export const NOTE_CLAMP_LINES = 8
export const NOTE_CLAMP_CHARS = 600

/** The Show more rule is on the text, not on measured height, so it behaves the same in every browser and test. */
export const needsClamp = (note: string): boolean =>
  note.split('\n').length > NOTE_CLAMP_LINES || [...note].length > NOTE_CLAMP_CHARS

export const entryCount = (n: number): string => i18n.t('theses:count', { count: n })
