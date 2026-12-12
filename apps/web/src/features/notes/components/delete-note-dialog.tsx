import type { Note } from '@investhesis/domain'
import { Loader2Icon } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useFetcher } from 'react-router'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { SOLID_DESTRUCTIVE_LIGHT } from '@/lib/solid-destructive'
import type { NoteActionResult } from '../note-actions'

type Props = {
  /** The note to delete: its id and title. */
  note: { id: string; title: string } | null
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Called once, with the snapshot the server returned (the page offers Undo with it). */
  onDeleted: (snapshot: Note) => void
  /** The note is already gone (404): treated as done, the lists re-read. */
  onGone: () => void
  onCloseAutoFocus: (event: Event) => void
}

/** Confirms deleting one note; focus starts on Cancel. The form mounts with the dialog, so each opening starts clean. */
export function DeleteNoteDialog({ note, open, onOpenChange, onDeleted, onGone, onCloseAutoFocus }: Props) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent onCloseAutoFocus={onCloseAutoFocus}>{note ? <DeleteForm note={note} onDeleted={onDeleted} onGone={onGone} /> : null}</AlertDialogContent>
    </AlertDialog>
  )
}

function DeleteForm({ note, onDeleted, onGone }: Pick<Props, 'onDeleted' | 'onGone'> & { note: { id: string; title: string } }) {
  const { t } = useTranslation('notes')
  const fetcher = useFetcher<NoteActionResult>()
  const sending = useRef(false)
  const handled = useRef<unknown>(null)
  const pending = fetcher.state !== 'idle'
  const result = fetcher.data
  const failure = result && !result.ok && !result.gone ? result.message : null

  useEffect(() => {
    if (!result || handled.current === result) return
    handled.current = result
    sending.current = false
    if (result.ok && 'note' in result) onDeleted(result.note)
    else if (!result.ok && result.gone) onGone()
  })

  const confirm = (event: React.MouseEvent) => {
    // Keep the dialog open until the action answers, and never send two requests.
    event.preventDefault()
    if (sending.current) return
    sending.current = true
    void Promise.resolve(fetcher.submit({ intent: 'delete-note', noteId: note.id }, { method: 'post' })).catch(() => {
      sending.current = false
    })
  }

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>{t('delete.title', { title: note.title })}</AlertDialogTitle>
        <AlertDialogDescription>{t('delete.body')}</AlertDialogDescription>
      </AlertDialogHeader>
      {failure ? (
        <Alert variant="destructive">
          <AlertDescription>{failure}</AlertDescription>
        </Alert>
      ) : null}
      <AlertDialogFooter>
        <AlertDialogCancel>{t('delete.cancel')}</AlertDialogCancel>
        <AlertDialogAction variant="destructive" className={SOLID_DESTRUCTIVE_LIGHT} aria-disabled={pending} onClick={confirm}>
          {pending ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
          {pending ? t('delete.deleting') : t('delete.delete')}
        </AlertDialogAction>
      </AlertDialogFooter>
    </>
  )
}
