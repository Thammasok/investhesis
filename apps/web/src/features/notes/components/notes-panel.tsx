import type { Note, NoteSummary } from '@investhesis/domain'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useFetcher, useRevalidator } from 'react-router'
import { toast } from 'sonner'
import type { NoteActionResult } from '../note-actions'
import type { NoteReads } from '../types'
import { NoteSheet, type SheetTarget } from './note-sheet'
import { NotesLog, type FocusRequest } from './notes-section'

export const UNDO_MS = 5000

type Props = {
  stock: { id: string; ticker: string; name: string }
  /** The loader's unawaited read of the stock's notes. */
  notes: Promise<NoteSummary[]>
  /** What the sheet reads on its own. */
  reads: NoteReads
  /** The number of notes once they have loaded, `null` while loading or after a failure (for the stock delete wording). */
  onCount: (count: number | null) => void
}

/**
 * The Notes section with its sheet, delete dialog and Undo. The section remounts on every re-read, so everything that
 * must outlive a re-read (the open sheet, the form, the Undo, focus requests, the live text) lives here.
 */
export function NotesPanel({ stock, notes, reads, onCount }: Props) {
  const { t } = useTranslation(['notes', 'stocks', 'common'])
  const revalidator = useRevalidator()
  const restoreFetcher = useFetcher<NoteActionResult>()
  const addRef = useRef<HTMLButtonElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const entries = useRef<NoteSummary[] | null>(null)
  const handledRestore = useRef<unknown>(null)
  // Where focus goes when the sheet closes: the row of the open note, or the Add button. A delete places focus itself.
  const opener = useRef<string | 'add'>('add')
  const skipReturn = useRef(false)
  const [target, setTarget] = useState<SheetTarget | null>(null)
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null)
  const [returnRow, setReturnRow] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const clearFocusRequest = useCallback(() => setFocusRequest(null), [])

  const onEntries = useCallback(
    (list: NoteSummary[] | null) => {
      entries.current = list
      onCount(list === null ? null : list.length)
    },
    [onCount],
  )

  const say = (text: string, plain = false) => {
    if (!plain) toast.success(text)
    setAnnouncement(text)
  }

  useEffect(() => {
    const result = restoreFetcher.data
    if (!result || handledRestore.current === result) return
    handledRestore.current = result
    if (result.ok && 'note' in result) {
      say(t('notes:results.restored'))
      setFocusRequest({ target: 'row', id: result.note.id })
    } else toast.error(t('notes:results.restoreFailed'))
  })

  const openNote = (note: NoteSummary) => {
    opener.current = note.id
    skipReturn.current = false
    setReturnRow(null)
    setTarget({ kind: 'note', id: note.id, title: note.title })
  }
  const openNew = () => {
    opener.current = 'add'
    skipReturn.current = false
    setReturnRow(null)
    setTarget({ kind: 'new' })
  }

  const returnFocus = (event: Event) => {
    event.preventDefault()
    if (skipReturn.current) return
    const row = opener.current === 'add' ? null : document.querySelector<HTMLElement>(`[data-note-row="${CSS.escape(opener.current)}"]`)
    ;(row ?? addRef.current ?? headingRef.current)?.focus()
    // A save or pin still re-reading replaces the row after this; the new section focuses it again.
    if (row) setReturnRow(opener.current)
  }

  const saved = (note: Note | null, created: boolean) => {
    if (note === null) {
      toast(t('stocks:form.noChanges'))
      return
    }
    say(t('notes:results.saved'))
    if (created) {
      // The sheet shows the saved note; closing it returns to its row.
      opener.current = note.id
      setTarget({ kind: 'note', id: note.id, title: note.title, note })
    }
  }

  const deleted = (snapshot: Note) => {
    const list = entries.current ?? []
    const at = list.findIndex((n) => n.id === snapshot.id)
    const neighbour = list[at + 1] ?? list[at - 1]
    skipReturn.current = true
    setFocusRequest({ target: 'after-delete', gone: snapshot.id, next: neighbour && neighbour.id !== snapshot.id ? neighbour.id : null })
    setTarget(null)
    setAnnouncement(t('notes:results.deleted'))
    toast(t('notes:results.deleted'), {
      duration: UNDO_MS,
      action: {
        label: t('common:undo'),
        onClick: () => restoreFetcher.submit({ intent: 'restore-note', noteId: '', payload: JSON.stringify({ entry: snapshot }) }, { method: 'post' }),
      },
    })
  }

  return (
    <>
      <NotesLog
        notes={notes}
        stock={stock}
        addRef={addRef}
        headingRef={headingRef}
        onAdd={openNew}
        onOpen={openNote}
        onEntries={onEntries}
        focusRequest={focusRequest}
        onFocusDone={clearFocusRequest}
        returnRow={returnRow}
      />
      <NoteSheet
        target={target}
        stock={stock}
        reads={reads}
        onClose={() => setTarget(null)}
        onSaved={saved}
        onPinned={(pinned) => say(t(pinned ? 'notes:results.pinned' : 'notes:results.unpinned'))}
        onDeleted={deleted}
        onGone={(close) => {
          if (close) {
            skipReturn.current = false
            setTarget(null)
            toast(t('notes:results.gone'))
          }
          void revalidator.revalidate()
        }}
        onCloseAutoFocus={returnFocus}
      />
      <div role="status" aria-live="polite" className="sr-only">
        {announcement}
      </div>
    </>
  )
}
