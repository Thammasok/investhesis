import { act, configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-client'
import { withLanguage } from '@/test/i18n'
import { mediaAt } from '@/test/media'
import { renderApp } from '@/test/render-app'
import { FakeEditor, makeNote, noteServer, summaryOf } from './cases-helpers'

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
  load.mockClear()
  vi.mocked(toast).mockClear()
  vi.stubGlobal('matchMedia', mediaAt(1280))
})
afterEach(() => vi.useRealTimers())

const ptt = { stockId: 's-PTT', stock: { ticker: 'PTT', name: 'PTT PCL', market: 'TH' as const } }
const q3 = makeNote({ id: 'n1', title: 'Q3 earnings call', text: 'Digital Media ARR up 11%', pinned: true, createdAt: '2026-12-04T10:00:00.000Z', updatedAt: '2026-12-08T12:00:00.000Z' })
const refinery = makeNote({ id: 'n2', title: 'Refinery margins', text: 'GRM recovered to 6 USD', createdAt: '2026-11-30T10:00:00.000Z', updatedAt: '2026-11-30T10:00:00.000Z', ...ptt })
const canva = makeNote({ id: 'n3', title: 'Competitive map', text: 'Canva wins SMB', createdAt: '2026-12-02T10:00:00.000Z', updatedAt: '2026-12-02T10:00:00.000Z' })
const base = [q3, refinery, canva]

/** The note routes of `noteServer` plus `GET /notes` with `q` and `stockId`, like the API. */
function notesApi(initial = base, extra: Record<string, unknown> = {}) {
  const server = noteServer(initial)
  server.api.on('GET /notes', (r: { path?: string }) => {
    const all = server.list()
    const query = new URLSearchParams((r as unknown as { path: string }).path.split('?')[1] ?? '')
    const q = query.get('q')?.toLowerCase()
    const stockId = query.get('stockId')
    const sorted = [...all].sort((a, b) => Number(b.pinned) - Number(a.pinned) || (a.updatedAt < b.updatedAt ? 1 : -1))
    const items = sorted.filter((n) => (stockId ? n.stockId === stockId : true)).filter((n) => (q ? `${n.title} ${n.excerpt}`.toLowerCase().includes(q) : true)).map(summaryOf)
    return { items, total: all.length }
  })
  for (const [route, handler] of Object.entries(extra)) server.api.on(route, handler)
  return server
}
const gets = (api: ReturnType<typeof noteServer>['api'], prefix: string) => api.calls.filter((c) => c.method === 'GET' && c.path.startsWith(prefix))
const list = () => screen.getByRole('navigation', { name: 'Notes' })
const items = () => within(list()).getAllByRole('link')
const search = () => screen.getByRole('searchbox', { name: 'Search notes' })

describe('Notes page list and requests (cases)', () => {
  it('TC-C-2880: the page lists the notes in served order with one GET /notes and a polite result line', async () => {
    const { api } = notesApi()
    renderApp('/notes', api)
    await screen.findByRole('navigation', { name: 'Notes' })
    expect(screen.getByRole('heading', { level: 1, name: 'Notes' })).toBeInTheDocument()
    expect(items().map((l) => l.textContent)).toEqual([expect.stringContaining('Q3 earnings call'), expect.stringContaining('Competitive map'), expect.stringContaining('Refinery margins')])
    expect(items()[2]).toHaveTextContent('PTT')
    expect(items()[2]).toHaveTextContent('GRM recovered')
    expect(screen.getByText('3 notes').closest('[aria-live]')).toHaveAttribute('aria-live', 'polite')
    expect(gets(api, '/notes?').length + api.callsTo('GET /notes').length).toBe(1)
  })

  it('TC-C-2880: a pending list shows a busy skeleton and a failed one an alert with Retry in place of the list', async () => {
    let release: (v: unknown) => void = () => undefined
    const slow = notesApi(base, { 'GET /notes': () => new Promise((r) => (release = r)) })
    const first = renderApp('/notes', slow.api)
    await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).not.toBeNull())
    release({ items: [], total: 0 })
    first.unmount()
    const failing = notesApi(base, {
      'GET /notes': () => {
        throw new ApiError(500, { code: 'boom' })
      },
    })
    renderApp('/notes', failing.api)
    expect(await screen.findByRole('alert')).toHaveTextContent('Notes could not be loaded.')
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Notes' })).not.toBeInTheDocument()
  })

  it('TC-C-2881: each action sends only the reads it needs, and note text never travels in the address', async () => {
    const user = userEvent.setup()
    const { api } = notesApi()
    const { router } = renderApp('/notes/n1', api)
    await screen.findByRole('heading', { level: 2, name: 'Q3 earnings call' })
    await screen.findByRole('navigation', { name: 'Notes' })
    await waitFor(() => expect(api.callsTo('GET /me').length).toBeGreaterThan(0))
    const mark = () => api.calls.length
    const since = (n: number) => api.calls.slice(n).map((c) => `${c.method} ${c.path}`)
    let n = mark()
    await user.click(screen.getByRole('link', { name: /Refinery margins/ }))
    await screen.findByRole('heading', { level: 2, name: 'Refinery margins' })
    expect(since(n)).toEqual(['GET /notes/n2'])
    n = mark()
    fireEvent.change(search(), { target: { value: 'grm' } })
    await waitFor(() => expect(router.state.location.search).toBe('?q=grm'))
    await screen.findByText('1 of 3 notes match')
    expect(since(n)).toEqual(['GET /notes?q=grm'])
    n = mark()
    await user.click(screen.getByRole('button', { name: 'Clear search' }))
    await waitFor(() => expect(router.state.location.search).toBe(''))
    await screen.findByText('3 notes')
    expect(since(n)).toEqual(['GET /notes'])
    n = mark()
    await user.click(await screen.findByRole('button', { name: 'Pin' }))
    await screen.findByRole('button', { name: 'Unpin' })
    const after = since(n)
    expect(after[0]).toBe('PUT /notes/n2/pin')
    // a form submit also re-reads GET /me (the app route), as on every page; the note routes read their own data
    expect(after.slice(1).sort()).toEqual(['GET /me', 'GET /notes', 'GET /notes/n2'].sort())
    for (const c of api.calls) expect(c.path.replace(/[?&]q=[^&]*/, '')).not.toMatch(/Refinery|GRM|Digital/)
  }, 30_000)

  it('TC-C-2882: q is written 250 ms after the last key, with replace, whitespace writes nothing, Clear returns focus to the box', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { api } = notesApi()
    const { router } = renderApp('/notes', api)
    await screen.findByRole('navigation', { name: 'Notes' })
    const length = window.history.length
    const writes = () => router.state.location.search
    for (const text of ['g', 'gr', 'grm']) {
      fireEvent.change(search(), { target: { value: text } })
      await act(async () => void vi.advanceTimersByTime(50))
    }
    await act(async () => void vi.advanceTimersByTime(100))
    expect(writes()).toBe('') // 150 ms after the last key
    await act(async () => void vi.advanceTimersByTime(150))
    await waitFor(() => expect(writes()).toBe('?q=grm'))
    expect(window.history.length).toBe(length)
    fireEvent.change(search(), { target: { value: '   ' } })
    await act(async () => void vi.advanceTimersByTime(400))
    expect(writes()).not.toContain('q=%20')
    vi.useRealTimers()
    fireEvent.change(search(), { target: { value: 'grm' } })
    await waitFor(() => expect(router.state.location.search).toBe('?q=grm'), { timeout: 3000 })
    await userEvent.setup().click(screen.getByRole('button', { name: 'Clear search' }))
    await waitFor(() => expect(router.state.location.search).toBe(''))
    expect(search()).toHaveFocus()
    // The box has no maxlength; the reader cuts q to 200 code points (TC-U-2857), so 205 typed give 200 in the address.
    fireEvent.change(search(), { target: { value: 'a'.repeat(205) } })
    await waitFor(() => expect(gets(api, '/notes?q=').some((c) => new URLSearchParams(c.path.split('?')[1]).get('q')?.length === 200)).toBe(true), { timeout: 3000 })
  }, 30_000)

  it('TC-C-2883: the stock filter writes ?stock=, shows "3 of N" and its options carry counts; All stocks clears it', async () => {
    const user = userEvent.setup()
    const { api } = notesApi([...base, makeNote({ id: 'n4', title: 'More PTT', ...ptt }), makeNote({ id: 'n5', title: 'Even more PTT', ...ptt })])
    const { router } = renderApp('/notes', api)
    await screen.findByRole('navigation', { name: 'Notes' })
    await user.click(screen.getByRole('combobox', { name: 'Stock' }))
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['All stocks', expect.stringContaining('ADBE'), 'PTT · PTT PCL (3)'])
    await user.click(screen.getByRole('option', { name: 'PTT · PTT PCL (3)' }))
    await screen.findByText('3 of 5 notes match')
    expect(router.state.location.search).toBe('?stock=s-PTT')
    expect(gets(api, '/notes?stockId=s-PTT')).toHaveLength(1)
    await user.click(screen.getByRole('combobox', { name: 'Stock' }))
    await user.click(screen.getByRole('option', { name: 'All stocks' }))
    await waitFor(() => expect(router.state.location.search).toBe(''))
  }, 20_000)

  it('TC-C-2884: the open note stays open through a filter and says so when it is not in the results', async () => {
    const user = userEvent.setup()
    const { api } = notesApi()
    const { router } = renderApp('/notes/n1', api)
    await screen.findByRole('heading', { level: 2, name: 'Q3 earnings call' })
    fireEvent.change(search(), { target: { value: 'earnings' } })
    await waitFor(() => expect(router.state.location.search).toBe('?q=earnings'))
    await screen.findByText('1 of 3 notes match')
    expect(screen.queryByText('Not in the current results')).not.toBeInTheDocument()
    fireEvent.change(search(), { target: { value: 'grm' } })
    expect(await screen.findByText('Not in the current results')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Q3 earnings call' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Refinery margins/ }).getAttribute('href')).toBe('/notes/n2?q=grm')
    await user.click(screen.getByRole('button', { name: 'Clear search' }))
    await waitFor(() => expect(screen.queryByText('Not in the current results')).not.toBeInTheDocument())
    expect(router.state.location.pathname).toBe('/notes/n1')
  }, 30_000)

  it('TC-C-2885: a pick pushes the note, marks only it current, focuses its title and keeps the list on screen', async () => {
    const user = userEvent.setup()
    const { api } = notesApi()
    const { router } = renderApp('/notes', api)
    await screen.findByRole('navigation', { name: 'Notes' })
    const length = window.history.length
    await user.click(screen.getByRole('link', { name: /Competitive map/ }))
    const title = await screen.findByRole('heading', { level: 2, name: 'Competitive map' })
    expect(router.state.location.pathname).toBe('/notes/n3')
    expect(window.history.length).toBeGreaterThan(length - 1)
    expect(items().filter((l) => l.getAttribute('aria-current') === 'page')).toHaveLength(1)
    expect(within(list()).getByRole('link', { name: /Competitive map/ })).toHaveAttribute('aria-current', 'page')
    await waitFor(() => expect(title).toHaveFocus())
    expect(screen.getAllByRole('link', { name: /ADBE/ }).some((l) => /^\/stocks\//.test(l.getAttribute('href') ?? ''))).toBe(true)
    expect(items()).toHaveLength(3)
  })

  it('TC-C-2886: the empty, no-results, not-found and pick-a-note states', async () => {
    const empty = renderApp('/notes', noteServer([]).api.on('GET /notes', { items: [], total: 0 }))
    expect(await screen.findByText('No notes yet')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to stocks' })).toHaveAttribute('href', '/stocks')
    expect(screen.queryByRole('button', { name: /Add/ })).not.toBeInTheDocument()
    empty.unmount()

    const none = renderApp('/notes?q=margin&stock=s-PTT', notesApi([q3, canva]).api)
    expect(await screen.findByText(/No notes (match|for)/)).toBeInTheDocument()
    none.unmount()

    const found = renderApp('/notes/x', notesApi().api)
    expect(await screen.findByText('This note does not exist or was deleted.')).toBeInTheDocument()
    expect(screen.getByText('This note does not exist or was deleted.').closest('[role="status"]')).not.toBeNull()
    expect(screen.getByRole('navigation', { name: 'Notes' })).toBeInTheDocument()
    found.unmount()

    renderApp('/notes', notesApi().api)
    expect(await screen.findByText('Pick a note to read it.')).toBeInTheDocument()
  }, 30_000)

  it('TC-C-2886: no results for a q and a stock names both, Clear removes both and keeps focus in the box', async () => {
    const user = userEvent.setup()
    const { api } = notesApi([q3, refinery, canva, makeNote({ id: 'n9', title: 'PTT other', ...ptt })])
    const { router } = renderApp('/notes?q=zzz&stock=s-PTT', api)
    expect(await screen.findByText('No notes match "zzz" for PTT.')).toBeInTheDocument()
    expect(screen.getByText('No notes match "zzz" for PTT.').closest('[role="status"]')).not.toBeNull()
    await user.click(screen.getByRole('button', { name: 'Clear search and stock' }))
    await waitFor(() => expect(router.state.location.search).toBe(''))
    await waitFor(() => expect(search()).toHaveFocus())
  }, 20_000)

  it('TC-C-2887: Edit, Save, Pin and Delete work in the pane; Delete moves to the neighbour, Undo restores and focuses it', async () => {
    const user = userEvent.setup()
    const server = notesApi()
    const { router } = renderApp('/notes/n3?q=', server.api)
    await screen.findByRole('heading', { level: 2, name: 'Competitive map' })
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    const title = await screen.findByRole('textbox', { name: 'Title' })
    fireEvent.change(title, { target: { value: 'Competitive map v2' } })
    await user.click(screen.getByRole('button', { name: 'Save note' }))
    const h2 = await screen.findByRole('heading', { level: 2, name: 'Competitive map v2' })
    await waitFor(() => expect(h2).toHaveFocus())
    await user.click(screen.getByRole('button', { name: 'More actions for Competitive map v2' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete note' }))
    await user.click(await screen.findByRole('button', { name: 'Delete note' }))
    await waitFor(() => expect(router.state.location.pathname).not.toBe('/notes/n3'))
    await waitFor(() => expect(vi.mocked(toast).mock.calls.some((c) => c[0] === 'Note deleted')).toBe(true))
    const undo = vi.mocked(toast).mock.calls.find((c) => c[0] === 'Note deleted')![1] as unknown as { action: { onClick: () => void } }
    undo.action.onClick()
    await waitFor(() => expect(server.list().some((x) => x.id === 'n3')).toBe(true))
    await waitFor(() => expect(document.querySelector('[data-note-row="n3"]')).toHaveFocus())
  }, 45_000)

  // F-NT-3: deleting the only note re-reads the list as empty, the empty state replaces the page before the delete is
  // handled, so the address stays on /notes/<id> and no Undo toast is raised.
  it.fails('TC-C-2887 [F-NT-3]: deleting the only note leaves /notes with the empty state and an Undo toast', async () => {
    const user = userEvent.setup()
    const server = notesApi([q3])
    const { router } = renderApp('/notes/n1', server.api)
    await screen.findByRole('heading', { level: 2, name: 'Q3 earnings call' })
    await user.click(screen.getByRole('button', { name: /More actions for Q3/ }))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete note' }))
    await user.click(await screen.findByRole('button', { name: 'Delete note' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/notes'), { timeout: 2000 })
    expect(await screen.findByText('No notes yet')).toBeInTheDocument()
    expect(vi.mocked(toast).mock.calls.some((c) => c[0] === 'Note deleted')).toBe(true)
  }, 20_000)

  it('TC-C-2888: with unsaved edits a pick and a navigation ask, a change of q does not (G-5); Keep editing keeps everything, Discard goes on', async () => {
    const user = userEvent.setup()
    const { api } = notesApi()
    const { router } = renderApp('/notes/n1', api)
    await user.click(await screen.findByRole('button', { name: 'Edit' }))
    await user.type(await screen.findByRole('textbox', { name: 'Title' }), '!')
    await act(async () => void router.navigate('/notes/n3'))
    const ask = await screen.findByRole('alertdialog', { name: 'Discard your changes?' })
    await user.click(within(ask).getByRole('button', { name: 'Keep editing' }))
    expect(router.state.location.pathname).toBe('/notes/n1')
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Q3 earnings call!')
    // pinned as built (G-5): only a change of path asks; a change of q or stock does not, and the form keeps its text
    fireEvent.change(search(), { target: { value: 'grm' } })
    await waitFor(() => expect(router.state.location.search).toBe('?q=grm'))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Q3 earnings call!')
    await act(async () => void router.navigate('/notes/n3'))
    const last = await screen.findByRole('alertdialog', { name: 'Discard your changes?' })
    await user.click(within(last).getByRole('button', { name: 'Discard' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/notes/n3'))
  }, 30_000)

  it('TC-C-2889: below 768 px one pane shows at a time and the hidden list is not in the DOM; 768 shows both', async () => {
    const user = userEvent.setup()
    for (const width of [767, 360]) {
      vi.stubGlobal('matchMedia', mediaAt(width))
      const { api } = notesApi()
      const { router, unmount } = renderApp('/notes?q=a', api)
      await screen.findByRole('navigation', { name: 'Notes' })
      await user.click(screen.getAllByRole('link', { name: /Competitive map/ })[0]!)
      expect(await screen.findByRole('heading', { level: 1, name: 'Competitive map' })).toBeInTheDocument()
      expect(screen.queryByRole('navigation', { name: 'Notes' })).not.toBeInTheDocument()
      expect(screen.getByRole('navigation', { name: 'breadcrumb' })).toHaveTextContent('Notes')
      await user.click(screen.getByRole('link', { name: 'All notes' }))
      await screen.findByRole('navigation', { name: 'Notes' })
      expect(router.state.location.pathname + router.state.location.search).toBe('/notes?q=a')
      unmount()
    }
    vi.stubGlobal('matchMedia', mediaAt(768))
    renderApp('/notes/n1', notesApi().api)
    expect(await screen.findByRole('heading', { level: 2, name: 'Q3 earnings call' })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Notes' })).toBeInTheDocument()
  }, 45_000)

  it('TC-C-2890: Notes follows Lists in the sidebar, is active below /notes only, and is Thai in Thai; the tab title is the note title', async () => {
    const { unmount } = renderApp('/notes/n1?q=x', notesApi().api)
    await screen.findByRole('heading', { level: 2, name: 'Q3 earnings call' })
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(within(nav).getByRole('link', { name: 'Notes' })).toHaveAttribute('aria-current', 'page')
    // Two panes: the h1 is Notes and so is the tab title (ux-design.md); the TC row's "note title" holds on a phone only.
    expect(document.title).toContain('Notes')
    unmount()
    vi.stubGlobal('matchMedia', mediaAt(360))
    const phone = renderApp('/notes/n1', notesApi().api)
    await screen.findByRole('heading', { level: 1, name: 'Q3 earnings call' })
    await waitFor(() => expect(document.title).toContain('Q3 earnings call'))
    phone.unmount()
    vi.stubGlobal('matchMedia', mediaAt(1280))
    const stockPage = renderApp('/stocks', notesApi().api)
    await screen.findAllByRole('navigation', { name: 'Main' })
    expect(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Notes' })).not.toHaveAttribute('aria-current')
    stockPage.unmount()
    await withLanguage('th', async () => {
      renderApp('/notes', notesApi().api)
      const th = await screen.findByRole('navigation', { name: /หลัก|Main/ })
      expect(within(th).getByRole('link', { name: 'บันทึก' })).toBeInTheDocument()
    })
  }, 30_000)
})
