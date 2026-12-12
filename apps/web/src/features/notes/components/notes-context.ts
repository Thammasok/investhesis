import type { Note, NoteSummary } from '@investhesis/domain'
import type { MutableRefObject } from 'react'

/** What the Notes page gives its detail pane through the outlet. */
export type NotesContext = {
  /** Two panes (from `md`); below it the list and the detail take turns. */
  wide: boolean
  /** The notes of the current list, in order (for the neighbour after a delete and "Not in the current results"). */
  items: readonly NoteSummary[]
  /** A search or a stock filter is on. */
  filtered: boolean
  /** `?q=&stock=` of the address, or `''`: what a link back to the list keeps. */
  search: string
  /** The id of the note just picked in the list, so its title takes focus once it has loaded. */
  picked: MutableRefObject<string | null>
  /** A toast and the page's live text. */
  say: (text: string) => void
  /** A note was deleted: the page moves to its neighbour and offers Undo. */
  onDeleted: (snapshot: Note) => void
  /** The open note no longer exists. */
  onGone: () => void
}
