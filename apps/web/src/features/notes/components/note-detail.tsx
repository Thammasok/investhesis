import type { Note } from '@investhesis/domain'
import { ArrowLeftIcon, EllipsisIcon, InfoIcon, PencilIcon, PinIcon, PinOffIcon, Trash2Icon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useFetcher, useLoaderData, useLocation, useNavigation, useOutletContext, useRevalidator } from 'react-router'
import { toast } from 'sonner'
import { PageHeader } from '@/components/page-header'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'
import { isEdited, noteDay } from '../format'
import type { NoteActionResult } from '../note-actions'
import { NoteView } from '../note-render'
import type { NoteDetailData } from '../notes-data'
import { useUnsavedGuard } from '../use-unsaved-guard'
import { DeleteNoteDialog } from './delete-note-dialog'
import { DiscardChangesDialog } from './discard-changes-dialog'
import { NoteForm } from './note-form'
import type { NotesContext } from './notes-context'

/** `/notes/:noteId`: the open note in the detail pane (the whole page below `md`). */
export function NoteDetail() {
  const data = useLoaderData() as NoteDetailData
  const ctx = useOutletContext<NotesContext>()
  const { t } = useTranslation('notes')
  const navigation = useNavigation()
  const location = useLocation()
  const revalidator = useRevalidator()
  const loadingOther = navigation.state === 'loading' && navigation.location.pathname.startsWith('/notes/') && navigation.location.pathname !== location.pathname
  const back = ctx.wide ? null : <BackLink search={ctx.search} />

  if (loadingOther) {
    return (
      <div aria-busy="true" className="space-y-3 p-4" role="status">
        <span className="sr-only">{t('page.loadingNote')}</span>
        <Skeleton className="h-6 w-[60%] motion-reduce:animate-none" />
        {[90, 80, 70, 85, 60, 75].map((w) => (
          <Skeleton key={w} className="h-4 motion-reduce:animate-none" style={{ width: `${w}%` }} />
        ))}
      </div>
    )
  }
  if ('missing' in data) {
    return (
      <div className="space-y-3 p-4">
        {back}
        <p role="status" className="flex items-center gap-2 text-sm">
          <InfoIcon className="size-4 shrink-0" aria-hidden="true" />
          {t('page.missing')}
        </p>
      </div>
    )
  }
  if ('failed' in data) {
    return (
      <div className="space-y-3 p-4">
        {back}
        <Alert variant="destructive" role="alert">
          <AlertDescription className="flex flex-wrap items-center gap-3">
            {t('page.noteFailed')}
            <Button type="button" variant="outline" size="sm" onClick={() => void revalidator.revalidate()}>
              {t('page.retry')}
            </Button>
          </AlertDescription>
        </Alert>
      </div>
    )
  }
  return <Opened key={data.note.id} note={data.note} ctx={ctx} back={back} />
}

function BackLink({ search }: { search: string }) {
  const { t } = useTranslation('notes')
  return (
    <Button variant="ghost" size="sm" asChild>
      <Link to={{ pathname: '/notes', search }}>
        <ArrowLeftIcon aria-hidden="true" />
        {t('page.back')}
      </Link>
    </Button>
  )
}

function Opened({ note: loaded, ctx, back }: { note: Note; ctx: NotesContext; back: React.ReactNode }) {
  const { t } = useTranslation(['notes', 'stocks'])
  const guard = useUnsavedGuard()
  const pinFetcher = useFetcher<NoteActionResult>()
  const [note, setNote] = useState(loaded)
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const moreRef = useRef<HTMLButtonElement>(null)
  const chose = useRef(false)
  const handledPin = useRef<unknown>(null)
  const focusTitle = useRef(false)
  const { wide, picked } = ctx

  // A re-read (after a save or a pin) replaces what is shown.
  useEffect(() => setNote(loaded), [loaded])

  const titleElement = () => (wide ? titleRef.current : document.querySelector<HTMLElement>('h1'))
  // Picked in the list: the title takes focus once the note is on screen, so a screen reader reads it.
  useEffect(() => {
    if (wide && picked.current === loaded.id) {
      picked.current = null
      titleRef.current?.focus({ preventScroll: true })
    }
  }, [wide, picked, loaded.id])
  useEffect(() => {
    if (!editing && focusTitle.current) {
      focusTitle.current = false
      titleElement()?.focus()
    }
  })

  useEffect(() => {
    const result = pinFetcher.data
    if (!result || handledPin.current === result) return
    handledPin.current = result
    if (result.ok && result.intent === 'pin-note') {
      setNote((n) => ({ ...n, pinned: result.pinned }))
      ctx.say(t(result.pinned ? 'results.pinned' : 'results.unpinned'))
    } else if (!result.ok) {
      if (result.gone) ctx.onGone()
      else toast.error(result.message)
    }
  })

  const togglePin = () => {
    if (pinFetcher.state !== 'idle') return
    void pinFetcher.submit({ intent: 'pin-note', noteId: note.id, payload: JSON.stringify({ pinned: !note.pinned }) }, { method: 'post' })
  }

  const notInResults = ctx.filtered && !ctx.items.some((n) => n.id === note.id)
  const stockLink = (
    <p className="text-sm text-muted-foreground">
      <Link to={`/stocks/${note.stockId}`} className="hover:underline">
        {note.stock.ticker} · {note.stock.name}
      </Link>
    </p>
  )

  return (
    <article className="space-y-4 p-4" aria-labelledby={wide ? 'note-title' : undefined}>
      {wide ? null : <PageHeader title={note.title} />}
      {back}
      <header className="space-y-1">
        {stockLink}
        {wide ? (
          <h2 id="note-title" ref={titleRef} tabIndex={-1} className="font-heading text-xl font-semibold break-words outline-none">
            {note.title}
          </h2>
        ) : null}
        <p className="text-xs text-muted-foreground">
          {t('sheet.created', { date: noteDay(note.createdAt) })}
          {isEdited(note) ? ` · ${t('sheet.edited', { date: noteDay(note.updatedAt) })}` : ''}
        </p>
        {notInResults ? (
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <InfoIcon className="size-3.5" aria-hidden="true" />
            {t('page.notInResults')}
          </p>
        ) : null}
        {editing ? null : (
          <div className="flex flex-wrap items-center gap-2 pt-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)}>
              <PencilIcon aria-hidden="true" />
              {t('sheet.edit')}
            </Button>
            <Button type="button" variant="outline" size="sm" aria-pressed={note.pinned} aria-disabled={pinFetcher.state !== 'idle'} onClick={togglePin}>
              {note.pinned ? <PinOffIcon aria-hidden="true" /> : <PinIcon aria-hidden="true" />}
              {note.pinned ? t('sheet.unpin') : t('sheet.pin')}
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
        )}
      </header>
      <div className="border-t pt-4">
        {editing ? (
          <NoteForm
            mode="edit"
            note={note}
            onSaved={(saved) => {
              if (saved) {
                setNote(saved)
                ctx.say(t('results.saved'))
              } else toast(t('stocks:form.noChanges'))
              focusTitle.current = true
              setEditing(false)
            }}
            onCancel={() => guard.ask(() => setEditing(false))}
            onDirtyChange={guard.setDirty}
            onGone={ctx.onGone}
          />
        ) : (
          <NoteView doc={note.body} />
        )}
      </div>
      <DeleteNoteDialog
        note={{ id: note.id, title: note.title }}
        open={deleting}
        onOpenChange={setDeleting}
        onDeleted={(snapshot) => {
          setDeleting(false)
          ctx.onDeleted(snapshot)
        }}
        onGone={() => {
          setDeleting(false)
          ctx.onGone()
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          moreRef.current?.focus()
        }}
      />
      <DiscardChangesDialog open={guard.open} onKeep={guard.keep} onDiscard={guard.discard} />
    </article>
  )
}
