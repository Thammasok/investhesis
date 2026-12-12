import type { Note } from '@investhesis/domain'
import { ArrowRightIcon, EllipsisIcon, PencilIcon, PinIcon, PinOffIcon, Trash2Icon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useFetcher } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { useMinWidth } from '@/hooks/use-min-width'
import { ApiError } from '@/lib/api-client'
import { isEdited, noteDay } from '../format'
import type { NoteActionResult } from '../note-actions'
import type { NoteReads } from '../types'
import { useUnsavedGuard } from '../use-unsaved-guard'
import { DeleteNoteDialog } from './delete-note-dialog'
import { DiscardChangesDialog } from './discard-changes-dialog'
import { NoteForm } from './note-form'
import { NoteView } from '../note-render'

/** What the sheet shows: a new note, or the note with this id (`note` when it is already in hand, `title` for the loading header). */
export type SheetTarget = { kind: 'new' } | { kind: 'note'; id: string; title: string; note?: Note }

type Props = {
  target: SheetTarget | null
  stock: { id: string; ticker: string; name: string }
  reads: NoteReads
  /** The sheet is closed (Esc, X, overlay, Cancel on a new note, after a delete, or a missing note). */
  onClose: () => void
  /** A note was saved: the sheet shows it (a new note changes the target). `null` = nothing changed. */
  onSaved: (note: Note | null, created: boolean) => void
  /** A pin answered: the toast and the live text are the panel's. */
  onPinned: (pinned: boolean) => void
  onDeleted: (snapshot: Note) => void
  /** The note or stock does not exist (any more): the lists re-read; `close` also closes the sheet (after a delete). */
  onGone: (close?: boolean) => void
  onCloseAutoFocus: (event: Event) => void
}

type Load = { status: 'loading' } | { status: 'ready'; note: Note } | { status: 'missing' } | { status: 'error' }

/** The note sheet (FR-005): read view, edit and new. The form lives here, not in the list, which remounts on every re-read. */
export function NoteSheet({ target, stock, reads, onClose, onSaved, onPinned, onDeleted, onGone, onCloseAutoFocus }: Props) {
  const { t } = useTranslation('notes')
  const wide = useMinWidth(640)
  const guard = useUnsavedGuard()
  const targetRef = useRef(target)
  targetRef.current = target
  const key = target === null ? 'closed' : target.kind === 'new' ? 'new' : target.id
  return (
    <>
      <Sheet open={target !== null && target.kind === 'note'} onOpenChange={(open) => !open && guard.ask(onClose)}>
        <SheetContent
          side={wide ? 'right' : 'bottom'}
          className="w-full gap-0 sm:max-w-2xl data-[side=bottom]:h-[100svh]"
          onCloseAutoFocus={onCloseAutoFocus}
          // The discard dialog is a second layer: a click or Esc inside it is its own.
          onInteractOutside={(event) => {
            if (guard.open) event.preventDefault()
          }}
          onEscapeKeyDown={(event) => {
            if (guard.open) event.preventDefault()
          }}
        >
          {target && target.kind === 'note' ? (
            <SheetInner
              key={key}
              target={target}
              stock={stock}
              reads={reads}
              guard={guard}
              onClose={onClose}
              onSaved={onSaved}
              onPinned={onPinned}
              onDeleted={onDeleted}
              onGone={onGone}
            />
          ) : (
            <>
              <SheetTitle className="sr-only">{t('sheet.newTitle')}</SheetTitle>
              <SheetDescription className="sr-only" />
            </>
          )}
        </SheetContent>
      </Sheet>
      {/* A new note is a dialog; once it is saved the target becomes the note and the sheet shows it. */}
      <Dialog open={target !== null && target.kind === 'new'} onOpenChange={(open) => !open && guard.ask(onClose)}>
        <DialogContent
          className="max-h-[calc(100svh-2rem)] gap-0 overflow-hidden p-0 sm:max-w-2xl"
          onCloseAutoFocus={(event) => {
            // After a save the sheet opens on the new note and places focus itself.
            if (targetRef.current?.kind === 'note') event.preventDefault()
            else onCloseAutoFocus(event)
          }}
          onInteractOutside={(event) => {
            if (guard.open) event.preventDefault()
          }}
          onEscapeKeyDown={(event) => {
            if (guard.open) event.preventDefault()
          }}
        >
          {target && target.kind === 'new' ? (
            <SheetInner
              key={key}
              target={target}
              stock={stock}
              reads={reads}
              guard={guard}
              onClose={onClose}
              onSaved={onSaved}
              onPinned={onPinned}
              onDeleted={onDeleted}
              onGone={onGone}
            />
          ) : (
            <>
              <DialogTitle className="sr-only">{t('sheet.newTitle')}</DialogTitle>
              <DialogDescription className="sr-only" />
            </>
          )}
        </DialogContent>
      </Dialog>
      <DiscardChangesDialog open={guard.open} onKeep={guard.keep} onDiscard={guard.discard} />
    </>
  )
}

type InnerProps = Pick<Props, 'target' | 'stock' | 'reads' | 'onClose' | 'onSaved' | 'onPinned' | 'onDeleted' | 'onGone'> & {
  target: SheetTarget
  guard: ReturnType<typeof useUnsavedGuard>
}

function SheetInner({ target, stock, reads, guard, onClose, onSaved, onPinned, onDeleted, onGone }: InnerProps) {
  const { t } = useTranslation('notes')
  const initial: Load = target.kind === 'new' ? { status: 'loading' } : target.note ? { status: 'ready', note: target.note } : { status: 'loading' }
  const [load, setLoad] = useState<Load>(initial)
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const moreRef = useRef<HTMLButtonElement>(null)
  const chose = useRef(false)
  const gone = useRef(onGone)
  gone.current = onGone
  const pinFetcher = useFetcher<NoteActionResult>()
  const handledPin = useRef<unknown>(null)
  const focusTitle = useRef(target.kind === 'note' && target.note !== undefined)

  // The note is read once when the sheet opens on it (a note just saved is already in hand).
  const id = target.kind === 'note' ? target.id : null
  const preloaded = target.kind === 'note' && target.note !== undefined
  useEffect(() => {
    if (id === null || preloaded) return
    let current = true
    reads.get(id).then(
      (note) => current && setLoad({ status: 'ready', note }),
      (error: unknown) => {
        if (!current) return
        if (error instanceof ApiError && error.status === 404) {
          setLoad({ status: 'missing' })
          gone.current()
        } else setLoad({ status: 'error' })
      },
    )
    return () => {
      current = false
    }
  }, [id, preloaded, reads])

  // After a save or when the saved note first shows, focus lands on its title.
  useEffect(() => {
    if (load.status === 'ready' && !editing && focusTitle.current) {
      focusTitle.current = false
      titleRef.current?.focus()
    }
  })

  const note = load.status === 'ready' ? load.note : null

  useEffect(() => {
    const result = pinFetcher.data
    if (!result || handledPin.current === result) return
    handledPin.current = result
    if (result.ok && result.intent === 'pin-note') {
      setLoad((l) => (l.status === 'ready' ? { status: 'ready', note: { ...l.note, pinned: result.pinned } } : l))
      onPinned(result.pinned)
    } else if (!result.ok) {
      if (result.gone) onGone()
      toast.error(result.message)
    }
  })

  const togglePin = () => {
    if (!note || pinFetcher.state !== 'idle') return
    void pinFetcher.submit({ intent: 'pin-note', noteId: note.id, payload: JSON.stringify({ pinned: !note.pinned }) }, { method: 'post' })
  }

  const saved = (next: Note | null) => {
    if (target.kind === 'new') {
      if (next) onSaved(next, true)
      return
    }
    if (next) setLoad({ status: 'ready', note: next })
    focusTitle.current = true
    setEditing(false)
    onSaved(next, false)
  }

  const header =
    target.kind === 'new' ? (
      <DialogHeader className="px-4 pt-4 pe-12">
        <DialogTitle className="text-xl font-semibold">{t('sheet.newTitle')}</DialogTitle>
        <DialogDescription className="sr-only">{stock.ticker}</DialogDescription>
      </DialogHeader>
    ) : (
      <SheetHeader className="gap-1 px-4 pt-4 pe-12">
        <p className="text-sm text-muted-foreground">
          <Link to={`/stocks/${stock.id}`} className="hover:underline">
            {stock.ticker} · {stock.name}
          </Link>
        </p>
        <SheetTitle ref={titleRef} tabIndex={-1} className="text-xl font-semibold break-words outline-none">
          {note?.title ?? target.title}
        </SheetTitle>
        <SheetDescription asChild>
          {note ? (
            <p className="text-xs text-muted-foreground">
              {t('sheet.created', { date: noteDay(note.createdAt) })}
              {isEdited(note) ? ` · ${t('sheet.edited', { date: noteDay(note.updatedAt) })}` : ''}
            </p>
          ) : (
            <span className="sr-only">{t('sheet.loadingBody')}</span>
          )}
        </SheetDescription>
        {note && !editing ? (
          <div className="flex flex-wrap items-center gap-2 pt-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)}>
              <PencilIcon aria-hidden="true" />
              {t('sheet.edit')}
            </Button>
            <Button type="button" variant="outline" size="sm" aria-pressed={note.pinned} aria-disabled={pinFetcher.state !== 'idle'} onClick={togglePin}>
              {note.pinned ? <PinOffIcon aria-hidden="true" /> : <PinIcon aria-hidden="true" />}
              {note.pinned ? t('sheet.unpin') : t('sheet.pin')}
            </Button>
            <Button type="button" variant="ghost" size="sm" asChild>
              <Link to={`/notes/${note.id}`}>
                {t('sheet.openInNotes')}
                <ArrowRightIcon aria-hidden="true" />
              </Link>
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button ref={moreRef} type="button" variant="ghost" size="icon-sm" aria-label={t('sheet.more', { title: note.title })}>
                  <EllipsisIcon aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                onCloseAutoFocus={(event) => {
                  // The delete dialog opened from the item puts focus back on this button itself.
                  if (chose.current) event.preventDefault()
                  chose.current = false
                }}
              >
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() => {
                    chose.current = true
                    setDeleting(true)
                  }}
                >
                  <Trash2Icon aria-hidden="true" />
                  {t('sheet.delete')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : null}
      </SheetHeader>
    )

  return (
    <>
      {header}
      <div className="flex-1 overflow-y-auto px-4 pt-4 pb-6 max-h-[calc(100svh-8rem)] sm:max-h-[calc(100svh-7rem)]">
        {target.kind === 'new' || editing ? (
          <NoteForm
            mode={target.kind === 'new' ? 'new' : 'edit'}
            note={target.kind === 'new' ? undefined : note ?? undefined}
            onSaved={saved}
            onCancel={() => guard.ask(() => (editing ? setEditing(false) : onClose()))}
            onDirtyChange={guard.setDirty}
            onGone={onGone}
          />
        ) : load.status === 'loading' ? (
          <div aria-busy="true" className="space-y-3">
            <Skeleton className="h-4 w-[90%] motion-reduce:animate-none" />
            <Skeleton className="h-4 w-[70%] motion-reduce:animate-none" />
            <Skeleton className="h-4 w-[50%] motion-reduce:animate-none" />
          </div>
        ) : load.status === 'ready' ? (
          <NoteView doc={load.note.body} />
        ) : (
          <div className="space-y-3" role="status">
            <p>{load.status === 'missing' ? t('sheet.missing') : t('sheet.loadFailed')}</p>
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              {t('sheet.close')}
            </Button>
          </div>
        )}
      </div>
      <DeleteNoteDialog
        note={note ? { id: note.id, title: note.title } : null}
        open={deleting}
        onOpenChange={setDeleting}
        onDeleted={(snapshot) => {
          setDeleting(false)
          onDeleted(snapshot)
        }}
        onGone={() => {
          setDeleting(false)
          onGone(true)
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          moreRef.current?.focus()
        }}
      />
    </>
  )
}
