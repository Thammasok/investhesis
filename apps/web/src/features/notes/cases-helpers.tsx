import { noteExcerpt, noteText, type Note, type NoteDocType, type NoteSummary } from '@investhesis/domain'
import { screen } from '@testing-library/react'
import { ApiError } from '@/lib/api-client'
import { makeStock } from '@/test/stock-fixtures'
import { StubApi } from '@/test/stub-api'
import type { NoteEditorProps } from './editor/note-editor'

/** A one-paragraph document. */
export const docOf = (text: string): NoteDocType => ({ type: 'doc', content: [{ type: 'paragraph', ...(text ? { content: [{ type: 'text', text }] } : {}) }] })

export const stock = makeStock({ ticker: 'ADBE', name: 'Adobe Inc.', listIds: [] })

type NoteOverrides = Partial<Omit<Note, 'body'>> & { text?: string; body?: NoteDocType }

export function makeNote(o: NoteOverrides = {}): Note {
  const body = o.body ?? docOf(o.text ?? 'Some text')
  const { text: _text, body: _body, ...rest } = o
  return {
    id: 'n1',
    stockId: stock.id,
    stock: { ticker: stock.ticker, name: stock.name, market: 'US' },
    title: 'Valuation notes',
    excerpt: noteExcerpt(noteText(body)),
    pinned: false,
    createdAt: '2026-11-20T10:00:00.000Z',
    updatedAt: '2026-11-20T10:00:00.000Z',
    body,
    ...rest,
  }
}

export const summaryOf = ({ body: _body, ...summary }: Note): NoteSummary => summary

/** The order the API serves: pinned first, then last edit newest first, then id. */
const served = (notes: Note[]) => [...notes].sort((a, b) => Number(b.pinned) - Number(a.pinned) || (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0) || (a.id < b.id ? 1 : -1))

/** A stub of the note routes that keeps its own list, like the API. `fail` scripts an answer for one route. */
export function noteServer(initial: Note[], extra: Record<string, unknown> = {}) {
  let notes = [...initial]
  const base = `/stocks/${stock.id}/notes`
  const api = new StubApi({
    'GET /lists': { items: [] },
    'GET /stocks': { items: [stock] },
    [`GET /stocks/${stock.id}`]: stock,
    [`GET /stocks/${stock.id}/theses`]: { items: [] },
    [`GET ${base}`]: () => ({ items: served(notes).map(summaryOf) }),
    'GET /notes/:id': (r: { params?: Record<string, string> }) => {
      const found = notes.find((n) => n.id === r.params?.['id'])
      if (!found) throw new ApiError(404, { code: 'not_found' })
      return found
    },
    [`POST ${base}`]: (r: { body: unknown }) => {
      const { title, body } = r.body as { title: string; body: NoteDocType }
      const note = makeNote({ id: `n${notes.length + 1}`, title, body, createdAt: '2026-12-12T09:00:00.000Z', updatedAt: '2026-12-12T09:00:00.000Z' })
      notes = [...notes, note]
      return note
    },
    'PATCH /notes/:id': (r: { params?: Record<string, string>; body: unknown }) => {
      const at = notes.findIndex((n) => n.id === r.params?.['id'])
      const patch = r.body as { title?: string; body?: NoteDocType }
      const next = { ...notes[at]!, ...patch, updatedAt: '2026-12-12T10:00:00.000Z' }
      if (patch.body) next.excerpt = noteExcerpt(noteText(patch.body))
      notes = notes.map((n, i) => (i === at ? next : n))
      return next
    },
    'PUT /notes/:id/pin': (r: { params?: Record<string, string>; body: unknown }) => {
      const pinned = (r.body as { pinned: boolean }).pinned
      notes = notes.map((n) => (n.id === r.params?.['id'] ? { ...n, pinned } : n))
      return { id: r.params?.['id'], pinned }
    },
    'DELETE /notes/:id': (r: { params?: Record<string, string> }) => {
      const found = notes.find((n) => n.id === r.params?.['id'])
      if (!found) throw new ApiError(404, { code: 'not_found' })
      notes = notes.filter((n) => n !== found)
      return { snapshot: found }
    },
    'POST /notes/restore': (r: { body: unknown }) => {
      const entry = (r.body as { entry: Note }).entry
      notes = [...notes, entry]
      return entry
    },
    ...extra,
  })
  return { api, list: () => notes }
}

/** What the mocked `loadNoteEditor` returns: a plain textarea that reports a one-paragraph document. */
export function FakeEditor({ value, onChange, labelledBy, describedBy, invalid }: NoteEditorProps) {
  return (
    <textarea
      role="textbox"
      aria-multiline="true"
      aria-labelledby={labelledBy}
      {...(describedBy ? { 'aria-describedby': describedBy } : {})}
      aria-invalid={invalid ? true : undefined}
      value={noteText(value)}
      onChange={(event) => onChange(docOf(event.target.value))}
    />
  )
}

/** The Notes card; `hidden` because an open sheet hides the page from the accessibility tree. */
export const section = () => screen.getByRole('heading', { level: 2, name: 'Notes', hidden: true }).closest('[data-slot="card"]') as HTMLElement
export const rowOf = (id: string) => document.querySelector<HTMLElement>(`[data-note-row="${id}"]`)
export const toastCalls = (fn: { mock: { calls: unknown[][] } }, text: string) => fn.mock.calls.filter((c) => c[0] === text)
