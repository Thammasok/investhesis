import { configure, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-client'
import { mediaAt } from '@/test/media'
import { renderApp } from '@/test/render-app'
import { FakeEditor, makeNote, noteServer, rowOf, section, stock } from './cases-helpers'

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

const path = `/stocks/${stock.id}`
const base = `${path}/notes`
const pinned = makeNote({ id: 'n1', title: 'Q3 earnings call', text: 'Digital Media ARR up 11%', pinned: true, createdAt: '2026-12-04T10:00:00.000Z', updatedAt: '2026-12-08T12:00:00.000Z' })
const plain = makeNote({ id: 'n2', title: 'Valuation notes', text: 'FCF yield 4.1%', createdAt: '2026-11-20T10:00:00.000Z', updatedAt: '2026-11-20T10:00:00.000Z' })
const bare = makeNote({ id: 'n3', title: 'Empty one', text: '', createdAt: '2026-11-10T10:00:00.000Z', updatedAt: '2026-11-10T10:00:00.000Z' })
const long = makeNote({ id: 'n4', title: 'Long text', text: 'word '.repeat(80), createdAt: '2026-11-01T10:00:00.000Z', updatedAt: '2026-11-01T10:00:00.000Z' })
const waitSection = async () => {
  await screen.findByRole('heading', { level: 2, name: 'Notes', hidden: true })
  return section()
}
const openRow = async (user: ReturnType<typeof userEvent.setup>, name: RegExp) => {
  await waitSection()
  await waitFor(() => within(section()).getByRole('button', { name }))
  await user.click(within(section()).getByRole('button', { name }))
  return screen.findByRole('dialog')
}

describe('Notes section (cases)', () => {
  it('TC-C-2840: each row shows the title, the pin, the date and the excerpt, and is named by title, pinned and date', async () => {
    renderApp(path, noteServer([pinned, plain, bare, long]).api)
    await waitSection()
    await waitFor(() => within(section()).getByRole('button', { name: /Q3 earnings call/ }))
    const row = (id: string) => rowOf(id) as HTMLElement
    expect(row('n1')).toHaveAccessibleName('Q3 earnings call, pinned, Edited 8 Dec 2026')
    expect(row('n2')).toHaveAccessibleName('Valuation notes, 20 Nov 2026')
    expect(row('n1')).toHaveAccessibleDescription('Digital Media ARR up 11%')
    expect(row('n3').getAttribute('aria-describedby')).toBeNull()
    expect(row('n4').querySelector('.line-clamp-2')).not.toBeNull()
    expect(row('n4').textContent).not.toMatch(/<[a-z]/)
    // The section remounts on a re-read, so look it up again rather than keep an earlier node.
    await waitFor(() => expect(section()).toHaveTextContent('4 notes'))
  })

  it('TC-C-2841: the section follows the order the server serves, before and after a pin re-read', async () => {
    const server = noteServer([plain, pinned])
    renderApp(path, server.api)
    await waitSection()
    await waitFor(() => within(section()).getByRole('button', { name: /Q3 earnings call/ }))
    const order = () => [...section().querySelectorAll('[data-note-row]')].map((r) => r.getAttribute('data-note-row'))
    expect(order()).toEqual(['n1', 'n2'])
    const user = userEvent.setup()
    const dialog = await openRow(user, /Valuation notes/)
    await user.click(await within(dialog).findByRole('button', { name: 'Pin' }))
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Unpin' })).toBeInTheDocument())
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(order()).toEqual(['n1', 'n2']))
    // both pinned now: the server orders by last edit, n1 edited 8 Dec stays first
    expect(server.list().filter((n) => n.pinned)).toHaveLength(2)
  }, 30_000)

  it('TC-C-2842: an empty stock shows one Add the first note, names the stock and has no header Add', async () => {
    const user = userEvent.setup()
    renderApp(path, noteServer([]).api)
    expect(await screen.findByText('No notes yet')).toBeInTheDocument()
    expect(section()).toHaveTextContent('ADBE')
    expect(screen.getAllByRole('button', { name: /Add the first note/ })).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Add note' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Add the first note' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('textbox', { name: 'Title' })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Save note' })).toBeInTheDocument()
  })

  it('TC-C-2843: while the notes load, a busy skeleton shows and the other sections are all there', async () => {
    let release: (v: unknown) => void = () => undefined
    const pending = new Promise((r) => (release = r))
    const { api } = noteServer([pinned], { [`GET ${base}`]: () => pending })
    renderApp(path, api)
    for (const h of ['Classification', 'Value chains', 'Relations', 'Thesis']) {
      expect(await screen.findByRole('heading', { level: 2, name: h })).toBeInTheDocument()
    }
    const card = await waitSection()
    expect(card.querySelector('[aria-busy="true"]')).not.toBeNull()
    release({ items: [] })
    await screen.findByText('No notes yet')
  })

  it('TC-C-2844: a failed read is a local alert with Retry, twice, and never the route error', async () => {
    let reads = 0
    const { api } = noteServer([pinned], {
      [`GET ${base}`]: () => {
        reads++
        if (reads === 1) throw new ApiError(500, { code: 'boom' })
        if (reads === 2) throw new ApiError(0, undefined, 'network_error')
        return { items: [] }
      },
    })
    renderApp(path, api)
    const user = userEvent.setup()
    await waitFor(() => within(section()).getByRole('alert'))
    expect(within(section()).getByRole('alert')).toHaveTextContent('Notes could not be loaded.')
    // the button of an old alert may still be on screen while a read runs, so a press is repeated until the read count moves
    const retryUntil = (count: number) =>
      waitFor(async () => {
        if (reads < count) await user.click(within(section()).getByRole('button', { name: 'Retry' }))
        expect(reads).toBeGreaterThanOrEqual(count)
      })
    await retryUntil(2)
    await waitFor(() => within(section()).getByRole('alert'))
    expect(within(section()).getByRole('alert')).toHaveTextContent('Notes could not be loaded.')
    expect(screen.getByRole('heading', { level: 2, name: 'Relations' })).toBeInTheDocument()
    await retryUntil(3)
    await screen.findByText('No notes yet')
    expect(screen.queryByText(/Something went wrong/i)).not.toBeInTheDocument()
  }, 30_000)

  it('TC-C-2845: Notes sits after Relations at 1280 and 768, one heading, and stays mounted on another tab', async () => {
    for (const width of [1280, 768]) {
      vi.stubGlobal('matchMedia', mediaAt(width))
      const { unmount } = renderApp(path, noteServer([pinned]).api)
      await waitSection()
      const order = screen.getAllByRole('heading', { level: 2, hidden: true }).map((h) => h.textContent)
      const at = (name: string) => order.indexOf(name)
      expect(order.filter((n) => n === 'Notes')).toHaveLength(1)
      expect(at('Relations')).toBeLessThan(at('Notes'))
      if (width === 768) expect(at('Notes')).toBeLessThan(at('Lists'))
      unmount()
    }
    renderApp(`${path}?tab=transactions`, noteServer([pinned]).api)
    const card = await waitSection()
    expect(card.closest('[role="tabpanel"]')).toHaveAttribute('data-state', 'inactive')
  }, 30_000)
})

describe('Note sheet (cases)', () => {
  it('TC-C-2846: opening a row shows the read view, reads one note and never loads the editor', async () => {
    const user = userEvent.setup()
    const { api } = noteServer([pinned])
    renderApp(path, api)
    const dialog = await openRow(user, /Q3 earnings call/)
    expect(await within(dialog).findByRole('heading', { level: 2, name: 'Q3 earnings call' })).toBeInTheDocument()
    expect(dialog).toHaveTextContent('ADBE')
    expect(dialog).toHaveTextContent('Created 4 Dec 2026')
    expect(dialog).toHaveTextContent('Edited 8 Dec 2026')
    for (const name of ['Edit', 'Unpin', 'Open in Notes', /More actions/]) expect(within(dialog).getByRole(name === 'Open in Notes' ? 'link' : 'button', { name })).toBeInTheDocument()
    expect(dialog).toContainElement(document.activeElement as HTMLElement)
    expect(api.callsTo('GET /notes/n1')).toHaveLength(1)
    expect(load).not.toHaveBeenCalled()
  })

  it('TC-C-2847: a pending note shows the row title and a skeleton, a missing one says so and the list re-reads', async () => {
    const user = userEvent.setup()
    let release: (v: unknown) => void = () => undefined
    const slow = noteServer([pinned], { 'GET /notes/:id': () => new Promise((r) => (release = r)) })
    const { unmount } = renderApp(path, slow.api)
    const dialog = await openRow(user, /Q3 earnings call/)
    expect(dialog).toHaveTextContent('Q3 earnings call')
    expect(dialog.querySelector('[aria-busy="true"]')).not.toBeNull()
    release(pinned)
    unmount()

    const gone = noteServer([pinned], {
      'GET /notes/:id': () => {
        throw new ApiError(404, { code: 'not_found' })
      },
    })
    renderApp(path, gone.api)
    const d2 = await openRow(userEvent.setup(), /Q3 earnings call/)
    expect(await within(d2).findByText('This note no longer exists.')).toBeInTheDocument()
    expect(within(d2).getAllByRole('button', { name: 'Close' }).length).toBeGreaterThan(0)
    await waitFor(() => expect(gone.api.callsTo(`GET ${base}`).length).toBeGreaterThanOrEqual(2))
  }, 30_000)

  it('TC-C-2848: Open in Notes is a client link to /notes/<id>, and View all carries the stock', async () => {
    const user = userEvent.setup()
    const { router } = renderApp(path, noteServer([pinned]).api)
    expect(within(await waitSection()).getByRole('link', { name: 'View all in Notes' })).toHaveAttribute('href', `/notes?stock=${stock.id}`)
    const dialog = await openRow(user, /Q3 earnings call/)
    const link = await within(dialog).findByRole('link', { name: 'Open in Notes' })
    expect(link).toHaveAttribute('href', '/notes/n1')
    await user.click(link)
    await waitFor(() => expect(router.state.location.pathname).toBe('/notes/n1'))
  })

  it('TC-C-2849: Esc, the X and the overlay close the sheet and focus returns to the row', async () => {
    const user = userEvent.setup()
    renderApp(path, noteServer([pinned]).api)
    for (const how of ['esc', 'x', 'overlay'] as const) {
      const dialog = await openRow(user, /Q3 earnings call/)
      if (how === 'esc') await user.keyboard('{Escape}')
      else if (how === 'x') await user.click(within(dialog).getAllByRole('button', { name: 'Close' })[0]!)
      else await user.click(document.querySelector('[data-slot="dialog-overlay"]') as HTMLElement)
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      await waitFor(() => expect(rowOf('n1')).toHaveFocus())
    }
  }, 45_000)
})
