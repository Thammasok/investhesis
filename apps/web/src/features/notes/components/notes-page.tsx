import type { Note } from '@investhesis/domain'
import { NotebookTextIcon } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Outlet, useFetcher, useLoaderData, useLocation, useMatch, useNavigate, useRevalidator, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { PageHeader } from '@/components/page-header'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useMinWidth } from '@/hooks/use-min-width'
import { AddressNotes } from '@/features/stock-filters/address-notes'
import type { NoteActionResult } from '../note-actions'
import type { NotesPageData } from '../notes-data'
import { keptSearch, notesSearch, readNotesView } from '../notes-model'
import { NoteList } from './note-list'
import type { NotesContext } from './notes-context'
import { NotesToolbar } from './notes-toolbar'

export const UNDO_MS = 5000
const PANE = 'h-[calc(100svh-12rem)] min-h-[24rem] overflow-y-auto'

type FocusRequest = { kind: 'row'; id: string } | { kind: 'heading' }

/** `/notes`: the toolbar and the list, with the open note (`/notes/:noteId`) in the detail pane (FR-007..FR-011). */
export function NotesPage() {
  const { t } = useTranslation(['notes', 'common'])
  const data = useLoaderData() as NotesPageData
  const wide = useMinWidth(768)
  const [params] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const revalidator = useRevalidator()
  const restore = useFetcher<NoteActionResult>()
  const open = useMatch('/notes/:noteId')?.params.noteId
  const searchRef = useRef<HTMLInputElement>(null)
  const picked = useRef<string | null>(null)
  const handledRestore = useRef<unknown>(null)
  const [announcement, setAnnouncement] = useState('')
  const [focus, setFocus] = useState<FocusRequest | null>(null)

  const items = useMemo(() => (data.failed ? [] : data.items), [data])
  const view = readNotesView(params)
  const search = keptSearch(params)

  // A write builds on the newest one still in flight: the router does not queue address changes.
  const pending = useRef<URLSearchParams | null>(null)
  const paramsText = params.toString()
  useEffect(() => {
    pending.current = null
  }, [paramsText])
  const write = (change: { q?: string; stock?: string | null }) => {
    const next = notesSearch(pending.current ?? params, change)
    pending.current = new URLSearchParams(next)
    if (next === paramsText) return
    // Absolute path: a relative `?q=` would resolve to /notes and close the open note.
    void navigate({ pathname: location.pathname, search: next ? `?${next}` : '' }, { replace: true })
  }

  const say = useCallback((text: string) => {
    toast.success(text)
    setAnnouncement(text)
  }, [])

  const deleted = (snapshot: Note) => {
    const at = items.findIndex((n) => n.id === snapshot.id)
    const neighbour = items[at + 1] ?? items[at - 1]
    picked.current = null
    if (neighbour && neighbour.id !== snapshot.id && wide) {
      void navigate({ pathname: `/notes/${neighbour.id}`, search }, { replace: true })
      setFocus({ kind: 'row', id: neighbour.id })
    } else {
      void navigate({ pathname: '/notes', search }, { replace: true })
      setFocus({ kind: 'heading' })
    }
    setAnnouncement(t('notes:results.deleted'))
    toast(t('notes:results.deleted'), {
      duration: UNDO_MS,
      action: {
        label: t('common:undo'),
        onClick: () => restore.submit({ intent: 'restore-note', noteId: '', payload: JSON.stringify({ entry: snapshot }) }, { method: 'post' }),
      },
    })
  }
  const gone = () => {
    toast(t('notes:results.gone'))
    void navigate({ pathname: '/notes', search }, { replace: true })
    void revalidator.revalidate()
  }

  useEffect(() => {
    const result = restore.data
    if (!result || handledRestore.current === result) return
    handledRestore.current = result
    if (result.ok && 'note' in result) {
      say(t('notes:results.restored'))
      setFocus({ kind: 'row', id: result.note.id })
    } else toast.error(t('notes:results.restoreFailed'))
  })

  // Focus lands once its target is on screen: a re-read or a closing dialog may still be settling.
  useEffect(() => {
    if (!focus) return
    let tries = 0
    const timer = setInterval(() => {
      const el = focus.kind === 'row' ? document.querySelector<HTMLElement>(`[data-note-row="${CSS.escape(focus.id)}"]`) : document.querySelector<HTMLElement>('h1')
      if (el && !document.querySelector('[role="alertdialog"]')) {
        el.focus()
        if (document.activeElement === el) tries = 99
      }
      if (++tries > 40) {
        clearInterval(timer)
        setFocus(null)
      }
    }, 50)
    return () => clearInterval(timer)
  }, [focus])

  const filtered = data.q !== '' || data.stock !== null
  const context: NotesContext = { wide, items, filtered, search, picked, say, onDeleted: deleted, onGone: gone }
  const listOnly = wide || open === undefined
  const live = (
    <div role="status" aria-live="polite" className="sr-only">
      {announcement}
    </div>
  )

  if (data.failed) {
    return (
      <section className="space-y-4">
        <PageHeader title={t('notes:title')} />
        <Alert variant="destructive" role="alert">
          <AlertDescription className="flex flex-wrap items-center gap-3">
            {t('notes:page.loadFailed')}
            <Button type="button" variant="outline" size="sm" onClick={() => void revalidator.revalidate()}>
              {t('notes:page.retry')}
            </Button>
          </AlertDescription>
        </Alert>
      </section>
    )
  }

  if (data.total === 0) {
    return (
      <section className="space-y-4">
        <PageHeader title={t('notes:title')} />
        <Card className="items-center gap-3 py-12 text-center">
          <NotebookTextIcon className="size-8 text-muted-foreground" aria-hidden="true" />
          <h2 className="font-heading text-lg font-semibold">{t('notes:page.emptyTitle')}</h2>
          <p className="text-sm text-muted-foreground">{t('notes:page.emptyBody')}</p>
          <Button variant="outline" size="sm" asChild>
            <Link to="/stocks">{t('notes:page.goToStocks')}</Link>
          </Button>
        </Card>
      </section>
    )
  }

  const stockName = data.stocks.find((s) => s.id === data.stock)
  const stockText = stockName ? `${stockName.ticker}` : ''
  const result = filtered ? t('notes:page.matching', { shown: items.length, total: data.total }) : t('notes:page.count', { count: data.total })
  const list =
    items.length === 0 ? (
      <div role="status" className="space-y-3 p-4 text-sm">
        <p>{data.q && stockText ? t('notes:page.noMatchBoth', { q: data.q, stock: stockText }) : data.q ? t('notes:page.noMatchQ', { q: data.q }) : t('notes:page.noMatchStock', { stock: stockText })}</p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            write({ q: '', stock: null })
            searchRef.current?.focus()
          }}
        >
          {t('notes:page.clearFilters')}
        </Button>
      </div>
    ) : (
      <NoteList items={items} open={open} search={search} onPick={(id) => (picked.current = id)} />
    )

  return (
    <section className="space-y-4">
      {listOnly ? <PageHeader title={t('notes:title')} /> : null}
      {listOnly ? <NotesToolbar q={view.q} stock={view.stock !== null && data.stocks.some((o) => o.id === view.stock) ? view.stock : null} stocks={data.stocks} result={result} onWrite={write} searchRef={searchRef} /> : null}
      {listOnly ? <AddressNotes notes={data.notes.map((n) => t(`notes:page.${n}`))} /> : null}
      {wide ? (
        <div className="grid grid-cols-[minmax(16rem,22rem)_1fr] gap-4">
          <Card className={`${PANE} gap-0 py-0`}>{list}</Card>
          <Card className={`${PANE} gap-0 py-0`}>
            {open === undefined ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-muted-foreground">
                <NotebookTextIcon className="size-8" aria-hidden="true" />
                <p role="status">{t('notes:page.pick')}</p>
              </div>
            ) : (
              <Outlet context={context} />
            )}
          </Card>
        </div>
      ) : open === undefined ? (
        <Card className="gap-0 py-0">{list}</Card>
      ) : (
        <Outlet context={context} />
      )}
      {live}
    </section>
  )
}
