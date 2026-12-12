import type { Note, NoteSummary } from '@investhesis/domain'
import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router'
import { ApiError, type ApiClient } from '@/lib/api-client'
import { changeNote, isNoteIntent, type NoteActionResult } from './note-actions'
import { readNotesView, stockOptions, type NotesNote, type StockOption } from './notes-model'

type Read = { items: NoteSummary[]; total: number }

export type NotesPageData =
  | { failed: false; items: NoteSummary[]; total: number; q: string; stock: string | null; stocks: StockOption[]; notes: NotesNote[] }
  | { failed: true; q: string; stock: string | null }

export type NoteDetailData = { note: Note } | { missing: true } | { failed: true }

/** How long the unfiltered list (the Stock select's counts) is kept between a search and the next. */
const ALL_TTL_MS = 30_000

/**
 * The loaders and the action of `/notes`. The unfiltered list gives the Stock select its options and counts, so it is
 * read once and kept for a few seconds: changing `q` or `stock` then sends only the filtered `GET /notes`. A write
 * through the action drops it. A failure is data (`failed`), so it shows in place of the list, not as the error page.
 */
export function createNotesData(api: ApiClient) {
  let all: { at: number; read: Promise<Read> } | null = null
  const readAll = (): Promise<Read> => {
    if (all && Date.now() - all.at < ALL_TTL_MS) return all.read
    const read = api.get<Read>('/notes')
    all = { at: Date.now(), read }
    read.catch(() => {
      if (all?.read === read) all = null
    })
    return read
  }
  const readFiltered = (q: string, stock: string | null) => {
    const query = new URLSearchParams()
    if (q) query.set('q', q)
    if (stock) query.set('stockId', stock)
    const text = query.toString()
    return api.get<Read>(text ? `/notes?${text}` : '/notes')
  }

  const notesLoader = async ({ request }: LoaderFunctionArgs): Promise<NotesPageData> => {
    const wanted = readNotesView(new URL(request.url).searchParams)
    try {
      let { stock } = wanted
      const notes: NotesNote[] = []
      let everything: Read
      let shown: Read
      if (wanted.q === '' && stock === null) {
        shown = everything = await api.get<Read>('/notes')
        all = { at: Date.now(), read: Promise.resolve(everything) }
      } else {
        everything = await readAll()
        if (stock !== null && !everything.items.some((n) => n.stockId === stock)) {
          stock = null
          notes.push('badStock')
        }
        shown = wanted.q === '' && stock === null ? everything : await readFiltered(wanted.q, stock)
        if (shown.total !== everything.total) {
          // Notes were added or deleted since the unfiltered list was read.
          all = null
          everything = await readAll()
        }
      }
      return { failed: false, items: shown.items, total: shown.total, q: wanted.q, stock, stocks: stockOptions(everything.items), notes }
    } catch (error) {
      if (!(error instanceof ApiError) || error.status === 401) throw error
      return { failed: true, q: wanted.q, stock: wanted.stock }
    }
  }

  const noteLoader = async ({ params }: LoaderFunctionArgs): Promise<NoteDetailData> => {
    try {
      return { note: await api.get<Note>(`/notes/${encodeURIComponent(params['noteId'] ?? '')}`) }
    } catch (error) {
      if (!(error instanceof ApiError) || error.status === 401) throw error
      return error.status === 404 ? { missing: true } : { failed: true }
    }
  }

  // The same five intents as the stock page except add-note (a note is added from its stock).
  const notesAction = async ({ request }: ActionFunctionArgs): Promise<NoteActionResult> => {
    const form = await request.formData()
    const intent = String(form.get('intent') ?? '')
    if (!isNoteIntent(intent) || intent === 'add-note') throw new Response('Unknown intent', { status: 400 })
    all = null
    return changeNote(api, '', intent, form)
  }

  return { notesLoader, noteLoader, notesAction }
}
