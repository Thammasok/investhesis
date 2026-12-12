import { i18n, isLanguage, type Language } from '@/i18n/i18n'
import { formatInstantDay } from '@/lib/format-date'
import type { NoteSummary } from './types'

const current = (): Language => (isLanguage(i18n.language) ? i18n.language : 'en')

/** The calendar day of an instant in the browser's time zone (`8 Dec 2026`). */
export const noteDay = (iso: string, lng: Language = current()): string => formatInstantDay(iso, lng)

/** FR-012: a note is edited once its last change is later than its creation. */
export const isEdited = (note: Pick<NoteSummary, 'createdAt' | 'updatedAt'>): boolean => Date.parse(note.updatedAt) > Date.parse(note.createdAt)

/** The date a row shows: `Edited 8 Dec 2026` when edited, else the creation day. */
export const rowDate = (note: Pick<NoteSummary, 'createdAt' | 'updatedAt'>): string =>
  isEdited(note) ? i18n.t('notes:row.edited', { date: noteDay(note.updatedAt) }) : noteDay(note.createdAt)
