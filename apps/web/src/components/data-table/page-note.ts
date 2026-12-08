import { i18n } from '@/i18n/i18n'
import type { PageNote } from './page-address'

const nf = new Intl.NumberFormat('en-US')

/** The words of a page note, in the current language (read again on a language switch by the caller's memo). */
export function pageNoteText(note: PageNote): string {
  switch (note.kind) {
    case 'badPage':
      return i18n.t('common:dataTable.notes.badPage', { raw: note.raw })
    case 'pageTwice':
      return i18n.t('common:dataTable.notes.pageTwice')
    case 'pagePastEnd':
      return i18n.t('common:dataTable.notes.pagePastEnd', { page: nf.format(note.page), last: nf.format(note.last) })
  }
}
