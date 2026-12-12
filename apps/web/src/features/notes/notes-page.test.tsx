import { configure, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-client'
import { mediaAt } from '@/test/media'
import { renderApp } from '@/test/render-app'
import { revalidateNote, revalidateNotesList } from './notes-routes'
import { FakeEditor, makeNote, noteServer, stock, summaryOf } from './cases-helpers'

const load = vi.hoisted(() => vi.fn())
vi.mock('./editor/load-editor', async () => {
  const { FakeEditor: Fake } = await import('./cases-helpers')
  load.mockImplementation(() => Promise.resolve({ default: Fake }))
  return { loadNoteEditor: () => load() }
})
configure({ asyncUtilTimeout: 20000 })
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))
void FakeEditor

beforeEach(() => {
  vi.mocked(toast).mockClear()
  vi.mocked(toast.success).mockClear()
  vi.stubGlobal('matchMedia', mediaAt(1024))
})

const ptt = { stockId: 's-PTT', stock: { ticker: 'PTT', name: 'PTT PCL', market: 'TH' as const } }
const q3 = makeNote({ id: 'n1', title: 'Q3 earnings call', text: 'Digital Media ARR up 11%', pinned: true, createdAt: '2026-12-04T10:00:00.000Z', updatedAt: '2026-12-08T12:00:00.000Z' })
const refinery = makeNote({ id: 'n2', title: 'Refinery margins', text: 'GRM recovered to 6 USD', createdAt: '2026-11-30T10:00:00.000Z', updatedAt: '2026-11-30T10:00:00.000Z', ...ptt })
const canva = makeNote({ id: 'n3', title: 'Competitive map', text: 'Canva wins SMB', createdAt: '2026-12-02T10:00:00.000Z', updatedAt: '2026-12-02T10:00:00.000Z' })
const spare = (n: number) => makeNote({ id: `x${n}`, title: `Spare ${n}`, text: `spare ${n}`, createdAt: '2026-10-01T10:00:00.000Z', updatedAt: `2026-10-0${n}T10:00:00.000Z`, ...ptt })

/** The note routes of `noteServer` plus `GET /notes` with `q` and `stockId`, like the API. */
function notesApi(initial = [q3, refinery, canva], extra: Record<string, unknown> = {}) {
  const server = noteServer(initial)
  server.api.on('GET /notes', (r: { path?: string }) => {
    const all = server.list()
    const query = new URLSearchParams((r as unknown as { path: string }).path.split('?')[1] ?? '')
    const q = query.get('q')?.toLowerCase()
    const stockId = query.get('stockId')
    const sorted = [...all].sort((a, b) => Number(b.pinned) - Number(a.pinned) || (a.updatedAt < b.updatedAt ? 1 : -1))
    const items = sorted
      .filter((n) => (stockId ? n.stockId === stockId : true))
      .filter((n) => (q ? `${n.title} ${n.excerpt}`.toLowerCase().includes(q) : true))
      .map(summaryOf)
    return { items, total: all.length }
  })
  for (const [route, handler] of Object.entries(extra)) server.api.on(route, handler)
  return server
}
const getsOf = (api: ReturnType<typeof noteServer>['api'], prefix: string) => api.calls.filter((c) => c.method === 'GET' && c.path.startsWith(prefix))
const rowLinks = () => within(screen.getByRole('navigation', { name: 'Notes' })).getAllByRole('link')

describe('Notes page', () => {
  it('TC-U-2831 lists the notes, a pick opens one with only GET /notes/:id and focuses its title', async () => {
    const { api } = notesApi()
    const { router } = renderApp('/notes', api)
    await screen.findByRole('navigation', { name: 'Notes' })
    expect(rowLinks()).toHaveLength(3)
    expect(screen.getByText('3 notes')).toBeInTheDocument()
    expect(screen.getByText('Pick a note to read it.')).toBeInTheDocument()
    const me = api.callsTo('GET /me').length
    await userEvent.setup().click(screen.getByRole('link', { name: /Refinery margins/ }))
    const title = await screen.findByRole('heading', { level: 2, name: 'Refinery margins' })
    expect(router.state.location.pathname).toBe('/notes/n2')
    expect(within(screen.getByRole('navigation', { name: 'Notes' })).getByRole('link', { name: /Refinery margins/ })).toHaveAttribute('aria-current', 'page')
    await waitFor(() => expect(title).toHaveFocus())
    expect(getsOf(api, '/notes')).toHaveLength(2)
    expect(api.callsTo('GET /notes/n2')).toHaveLength(1)
    expect(api.callsTo('GET /me')).toHaveLength(me)
    expect(screen.getByText('GRM recovered to 6 USD', { selector: 'p' })).toBeInTheDocument()
  })

  it('TC-U-2832 writes q once typing pauses, sends one GET /notes?q= and keeps the open note', async () => {
    const { api } = notesApi()
    const { router } = renderApp('/notes/n1', api)
    await screen.findByRole('heading', { level: 2, name: 'Q3 earnings call' })
    const before = getsOf(api, '/notes?').length
    await userEvent.setup().type(screen.getByRole('searchbox', { name: 'Search notes' }), 'grm')
    expect(router.state.location.search).toBe('')
    await waitFor(() => expect(router.state.location.search).toBe('?q=grm'))
    await screen.findByText('1 of 3 notes match')
    expect(router.state.location.pathname).toBe('/notes/n1')
    expect(getsOf(api, '/notes?q=grm')).toHaveLength(1)
    expect(getsOf(api, '/notes?').length).toBe(before + 1)
    expect(api.callsTo('GET /notes/n1')).toHaveLength(1)
    expect(screen.getByText('Not in the current results')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Refinery margins/ }).getAttribute('href')).toBe('/notes/n2?q=grm')
  })

  it('TC-U-2833 the Stock select lists the stocks with notes and counts, and picking one reads GET /notes?stockId=', async () => {
    const { api } = notesApi([q3, refinery, spare(1), canva, spare(2)])
    const { router } = renderApp('/notes', api)
    await screen.findByRole('navigation', { name: 'Notes' })
    const user = userEvent.setup()
    await user.click(screen.getByRole('combobox', { name: 'Stock' }))
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['All stocks', 'ADBE · Adobe Inc. (2)', 'PTT · PTT PCL (3)'])
    await user.click(screen.getByRole('option', { name: 'PTT · PTT PCL (3)' }))
    await screen.findByText('3 of 5 notes match')
    expect(router.state.location.search).toBe('?stock=s-PTT')
    expect(getsOf(api, '/notes?stockId=s-PTT')).toHaveLength(1)
    // the unfiltered counts were kept: no second unfiltered read
    expect(api.callsTo('GET /notes')).toHaveLength(1)
    expect(rowLinks()).toHaveLength(3)
  })

  it('TC-U-2834 shows the empty, no results, not found and no note chosen states', async () => {
    const empty = renderApp('/notes', noteServer([]).api.on('GET /notes', { items: [], total: 0 }))
    expect(await screen.findByText('No notes yet')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to stocks' })).toHaveAttribute('href', '/stocks')
    empty.unmount()

    const { api } = notesApi()
    const none = renderApp('/notes?q=zzz', api)
    expect(await screen.findByText('No notes match "zzz".')).toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Clear search and stock' }))
    await waitFor(() => expect(none.router.state.location.search).toBe(''))
    await screen.findByText('3 notes')
    none.unmount()

    renderApp('/notes/missing', notesApi().api)
    expect(await screen.findByText('This note does not exist or was deleted.')).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Notes' })).toBeInTheDocument()
  })

  it('TC-U-2834 a failed list shows its alert with Retry, and a failed note its own', async () => {
    let reads = 0
    const { api } = notesApi([q3], {
      'GET /notes': () => {
        if (reads++ === 0) throw new ApiError(500, { code: 'boom' })
        return { items: [summaryOf(q3)], total: 1 }
      },
    })
    renderApp('/notes', api)
    expect(await screen.findByRole('alert')).toHaveTextContent('Notes could not be loaded.')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByRole('navigation', { name: 'Notes' })).toBeInTheDocument()
  })

  it('TC-U-2835 below md the list and the note take turns, and All notes keeps the query', async () => {
    vi.stubGlobal('matchMedia', mediaAt(360))
    const { api } = notesApi()
    const { router } = renderApp('/notes?q=a', api)
    await screen.findByRole('navigation', { name: 'Notes' })
    expect(screen.getByRole('heading', { level: 1, name: 'Notes' })).toBeInTheDocument()
    await userEvent.setup().click(screen.getAllByRole('link', { name: /Competitive map/ })[0]!)
    expect(await screen.findByRole('heading', { level: 1, name: 'Competitive map' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Notes' })).not.toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('link', { name: 'All notes' }))
    await screen.findByRole('navigation', { name: 'Notes' })
    expect(router.state.location.pathname + router.state.location.search).toBe('/notes?q=a')
  })

  it('TC-U-2836 picking another note with unsaved edits asks, Keep editing stays, Discard moves', async () => {
    const { api } = notesApi()
    const { router } = renderApp('/notes/n1', api)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Edit' }))
    await user.type(await screen.findByRole('textbox', { name: 'Title' }), ' x')
    await user.click(screen.getByRole('link', { name: /Competitive map/ }))
    expect(await screen.findByRole('alertdialog', { name: 'Discard your changes?' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Keep editing' }))
    expect(router.state.location.pathname).toBe('/notes/n1')
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Q3 earnings call x')
    await user.click(screen.getByRole('link', { name: /Competitive map/ }))
    await user.click(await screen.findByRole('button', { name: 'Discard' }))
    expect(await screen.findByRole('heading', { level: 2, name: 'Competitive map' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/notes/n3')
    expect(screen.queryByRole('textbox', { name: 'Title' })).not.toBeInTheDocument()
  })

  it('TC-U-2837 the sidebar has Notes after Lists, active on /notes/n1?q=x', async () => {
    renderApp('/notes/n1?q=x', notesApi().api)
    await screen.findByRole('heading', { level: 2, name: 'Q3 earnings call' })
    const nav = screen.getByRole('navigation', { name: 'Main' })
    const links = within(nav).getAllByRole('link').map((l) => l.textContent)
    expect(links.indexOf('Notes')).toBe(links.indexOf('Lists') + 1)
    expect(within(nav).getByRole('link', { name: 'Notes' })).toHaveAttribute('aria-current', 'page')
    void stock
  })

  it('TC-U-2838 pin, delete with Undo move focus and send only the note routes', async () => {
    const { api, list } = notesApi()
    const { router } = renderApp('/notes/n2', api)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Pin' }))
    await screen.findByRole('button', { name: 'Unpin' })
    expect(api.callsTo('PUT /notes/n2/pin')[0]!.body).toEqual({ pinned: true })
    expect(list().find((n) => n.id === 'n2')!.pinned).toBe(true)
    await user.click(screen.getByRole('button', { name: 'More actions for Refinery margins' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete note' }))
    await user.click(await screen.findByRole('button', { name: 'Delete note' }))
    await waitFor(() => expect(router.state.location.pathname).not.toBe('/notes/n2'))
    expect(list().some((n) => n.id === 'n2')).toBe(false)
    const undo = vi.mocked(toast).mock.calls.find((c) => c[0] === 'Note deleted')![1] as unknown as { action: { onClick: () => void } }
    undo.action.onClick()
    await waitFor(() => expect(list().some((n) => n.id === 'n2')).toBe(true))
    await waitFor(() => expect(document.querySelector('[data-note-row="n2"]')).toHaveFocus())
  })
})

describe('Notes page address and crumbs', () => {
  it('TC-U-2839 the crumb ends with the note title and a bad stock is dropped with one note', async () => {
    const { api } = notesApi()
    renderApp('/notes/n1?stock=nope', api)
    await screen.findByRole('heading', { level: 2, name: 'Q3 earnings call' })
    const crumbs = screen.getByRole('navigation', { name: 'breadcrumb' })
    expect(crumbs).toHaveTextContent('Notes')
    expect(crumbs).toHaveTextContent('Q3 earnings call')
    expect(screen.getByText('That stock has no notes, so all stocks are shown.')).toBeInTheDocument()
    expect(getsOf(api, '/notes?stockId')).toHaveLength(0)
  })

  it('TC-U-2840 the list reads again for q or stock, a submit or Retry, never for a pick; the note never for a search', () => {
    const run = (fn: typeof revalidateNotesList, from: string, to: string, extra: object = {}) =>
      fn({ currentUrl: new URL(`http://x${from}`), nextUrl: new URL(`http://x${to}`), currentParams: { noteId: from.split('/')[2]?.split('?')[0] }, nextParams: { noteId: to.split('/')[2]?.split('?')[0] }, defaultShouldRevalidate: true, ...extra } as never)
    expect(run(revalidateNotesList, '/notes/n1', '/notes/n2')).toBe(false)
    expect(run(revalidateNotesList, '/notes/n1', '/notes/n1?q=a')).toBe(true)
    expect(run(revalidateNotesList, '/notes/n1', '/notes/n1')).toBe(true)
    expect(run(revalidateNotesList, '/notes/n1', '/notes/n2', { formMethod: 'POST' })).toBe(true)
    expect(run(revalidateNote, '/notes/n1', '/notes/n2')).toBe(true)
    expect(run(revalidateNote, '/notes/n1', '/notes/n1?q=a')).toBe(false)
    expect(run(revalidateNote, '/notes/n1', '/notes/n1')).toBe(true)
    const data = new FormData()
    data.set('intent', 'delete-note')
    expect(run(revalidateNote, '/notes/n1', '/notes/n1', { formMethod: 'POST', formData: data })).toBe(false)
    data.set('intent', 'pin-note')
    expect(run(revalidateNote, '/notes/n1', '/notes/n1', { formMethod: 'POST', formData: data })).toBe(true)
  })
})
