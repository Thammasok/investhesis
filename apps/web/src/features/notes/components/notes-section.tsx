import type { NoteSummary } from '@investhesis/domain'
import { Loader2Icon, NotebookPenIcon, PlusIcon, TriangleAlertIcon } from 'lucide-react'
import { Suspense, useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Await, Link, useAsyncError, useRevalidator } from 'react-router'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { NoteRow } from './note-row'

type Shell = {
  /** Notes loaded (shows the count and Add note); `null` while loading or failed. */
  count: number | null
  onAdd?: (() => void) | undefined
  addRef?: React.Ref<HTMLButtonElement> | undefined
  headingRef?: React.Ref<HTMLHeadingElement> | undefined
  children: React.ReactNode | ((titleId: string) => React.ReactNode)
}

/** The card around every state, so the heading stays put while the notes load. */
function NotesCard({ count, onAdd, addRef, headingRef, children }: Shell) {
  const { t } = useTranslation('notes')
  const titleId = useId()
  const loaded = count !== null && count > 0
  return (
    <Card aria-labelledby={titleId}>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-x-2">
          <h2 id={titleId} ref={headingRef} tabIndex={-1}>
            {t('title')}
          </h2>
          {loaded ? (
            <Badge variant="secondary">
              {count}
              <span className="sr-only"> {t('countWord', { count })}</span>
            </Badge>
          ) : null}
        </CardTitle>
        {loaded ? (
          <CardAction>
            <Button ref={addRef} type="button" variant="outline" size="sm" onClick={onAdd}>
              <PlusIcon aria-hidden="true" />
              {t('section.add')}
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-2">{typeof children === 'function' ? children(titleId) : children}</CardContent>
    </Card>
  )
}

export function NotesSkeleton() {
  const { t } = useTranslation('notes')
  return (
    <NotesCard count={null}>
      <div aria-busy="true" className="space-y-3">
        <span className="sr-only">{t('section.loading')}</span>
        <Skeleton className="h-4 w-[30%] motion-reduce:animate-none" />
        <Skeleton className="h-4 w-[90%] motion-reduce:animate-none" />
        <Skeleton className="h-4 w-[60%] motion-reduce:animate-none" />
      </div>
    </NotesCard>
  )
}

/** The notes failed to load: the rest of the page keeps working, and Retry re-runs the loaders. */
export function NotesLoadError() {
  const { t } = useTranslation(['notes', 'common'])
  const revalidator = useRevalidator()
  // Read the failure so it counts as handled; the section never shows its text (it may name a server).
  useAsyncError()
  const retrying = revalidator.state !== 'idle'
  return (
    <NotesCard count={null}>
      <Alert role="alert">
        <TriangleAlertIcon aria-hidden="true" />
        <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
          <span>{t('notes:section.loadFailed')}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-disabled={retrying}
            onClick={() => {
              if (!retrying) void revalidator.revalidate()
            }}
          >
            {retrying ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
            {t('common:retry')}
          </Button>
        </AlertDescription>
      </Alert>
    </NotesCard>
  )
}

/** Where focus goes once the re-read list shows the outcome (the section remounts on every re-read, so the panel cannot hold the nodes). */
export type FocusRequest = { target: 'row'; id: string } | { target: 'after-delete'; gone: string; next: string | null }

export type NotesSectionProps = {
  entries: readonly NoteSummary[]
  stock: { id: string; ticker: string }
  onAdd?: () => void
  onOpen: (note: NoteSummary) => void
  addRef?: React.Ref<HTMLButtonElement>
  headingRef?: React.Ref<HTMLHeadingElement>
  focusRequest?: FocusRequest | null
  onFocusDone?: () => void
  /**
   * The row the closed sheet returned focus to. A re-read that lands after the close remounts the section and drops
   * that focus, so the new section gives it back when nothing else holds it.
   */
  returnRow?: string | null
}

/** The loaded section: the notes in the server's order, or the empty state. */
export function NotesSection({ entries, stock, onAdd, onOpen, addRef, headingRef, focusRequest, onFocusDone, returnRow }: NotesSectionProps) {
  const { t } = useTranslation('notes')
  useEffect(() => {
    if (!returnRow) return
    const active = document.activeElement
    if (active && active !== document.body && active.isConnected) return
    document.querySelector<HTMLElement>(`[data-note-row="${CSS.escape(returnRow)}"]`)?.focus()
  }, [entries, returnRow])
  useEffect(() => {
    if (!focusRequest) return
    const row = (id: string) => document.querySelector<HTMLElement>(`[data-note-row="${CSS.escape(id)}"]`)
    if (focusRequest.target === 'row') {
      const el = entries.some((e) => e.id === focusRequest.id) ? row(focusRequest.id) : null
      if (!el) return
      el.focus()
    } else {
      // A delete: wait until the re-read list no longer has the note, then the neighbour (else the heading) takes focus.
      if (entries.some((e) => e.id === focusRequest.gone)) return
      const next = focusRequest.next === null ? null : row(focusRequest.next)
      if (next) next.focus()
      else (headingRef as React.RefObject<HTMLHeadingElement | null> | undefined)?.current?.focus()
    }
    onFocusDone?.()
  }, [entries, focusRequest, headingRef, onFocusDone])
  return (
    <NotesCard count={entries.length} onAdd={onAdd} addRef={addRef} headingRef={headingRef}>
      {(titleId) =>
        entries.length === 0 ? (
          <div className="py-8 text-center">
            <NotebookPenIcon className="mx-auto mb-2 size-8 text-muted-foreground" aria-hidden="true" />
            <h3 className="font-medium">{t('section.emptyTitle')}</h3>
            <p className="mx-auto mt-1 max-w-prose text-sm text-muted-foreground">{t('section.emptyBody', { ticker: stock.ticker })}</p>
            <Button ref={addRef} type="button" size="sm" className="mt-4" onClick={onAdd}>
              <PlusIcon aria-hidden="true" />
              {t('section.addFirst')}
            </Button>
          </div>
        ) : (
          <>
            <ul aria-labelledby={titleId} className="divide-y">
              {entries.map((note) => (
                <li key={note.id}>
                  <NoteRow note={note} onOpen={onOpen} />
                </li>
              ))}
            </ul>
            <div className="flex">
              <Button variant="link" size="sm" className="ms-auto" asChild>
                <Link to={`/notes?stock=${encodeURIComponent(stock.id)}`}>{t('section.viewAll')}</Link>
              </Button>
            </div>
          </>
        )
      }
    </NotesCard>
  )
}

type NotesLogProps = Omit<NotesSectionProps, 'entries'> & {
  /** The loader's unawaited `GET /stocks/:id/notes`. */
  notes: Promise<NoteSummary[]>
  /** The resolved list, so the panel can name a neighbour and count the notes. */
  onEntries: (entries: NoteSummary[] | null) => void
}

// `Await` keeps a rejection until it remounts, so each read gets its own key: Retry must show the new answer.
const readIds = new WeakMap<Promise<unknown>, number>()
let nextReadId = 0
const readId = (read: Promise<unknown>): number => {
  let id = readIds.get(read)
  if (id === undefined) readIds.set(read, (id = nextReadId++))
  return id
}

/** Hands the resolved list up, so the next re-read can keep showing it. */
function Remember({ entries, onResolved, children }: { entries: NoteSummary[]; onResolved: (entries: NoteSummary[]) => void; children: React.ReactNode }) {
  useEffect(() => onResolved(entries), [entries, onResolved])
  return children
}

/**
 * Streams the notes in: the skeleton shows only until the first answer. After an action the router re-reads and the
 * last list stays on screen until the new one arrives. A failure shows the section error, never the route error page.
 */
export function NotesLog({ notes, onEntries, ...section }: NotesLogProps) {
  const [last, setLast] = useState<readonly NoteSummary[] | null>(null)
  useEffect(() => {
    let current = true
    notes.then(
      (entries) => current && onEntries(entries),
      () => current && onEntries(null),
    )
    return () => {
      current = false
    }
  }, [notes, onEntries])
  return (
    <Suspense fallback={last ? <NotesSection entries={last} {...section} /> : <NotesSkeleton />}>
      <Await key={readId(notes)} resolve={notes} errorElement={<NotesLoadError />}>
        {(entries: NoteSummary[]) => (
          <Remember entries={entries} onResolved={setLast}>
            <NotesSection entries={entries} {...section} />
          </Remember>
        )}
      </Await>
    </Suspense>
  )
}
