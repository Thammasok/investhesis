import { NoteInput } from '@investhesis/domain'
import { configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-client'
import { renderApp } from '@/test/render-app'
import { docOf, FakeEditor, makeNote, noteServer, rowOf, section, stock } from './cases-helpers'

const load = vi.hoisted(() => vi.fn())
vi.mock('./editor/load-editor', async () => {
  const { FakeEditor: Fake } = await import('./cases-helpers')
  load.mockImplementation(() => Promise.resolve({ default: Fake }))
  return { loadNoteEditor: () => load() }
})
// The first page of a file pays for its lazy chunks; the default 1 s is tight when the files of the folder run together.
configure({ asyncUtilTimeout: 20000 })
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

beforeEach(() => {
  load.mockClear()
  vi.mocked(toast).mockClear()
  vi.mocked(toast.success).mockClear()
  vi.mocked(toast.error).mockClear()
})
void FakeEditor

const path = `/stocks/${stock.id}`
const base = `${path}/notes`
const q3 = makeNote({ id: 'n1', title: 'Q3 earnings call', text: 'Digital Media ARR up 11%', pinned: true, createdAt: '2026-12-04T10:00:00.000Z', updatedAt: '2026-12-08T12:00:00.000Z' })
const val = makeNote({ id: 'n2', title: 'Valuation notes', text: 'FCF yield 4.1% at the low', createdAt: '2026-11-20T10:00:00.000Z', updatedAt: '2026-11-20T10:00:00.000Z' })
const rows = () => [...within(section()).getAllByRole('button', { hidden: true })].filter((b) => b.hasAttribute('data-note-row'))
const openRow = async (user: ReturnType<typeof userEvent.setup>, name: RegExp) => {
  await waitForSection()
  await waitFor(() => within(section()).getByRole('button', { name }))
  await user.click(within(section()).getByRole('button', { name }))
  return screen.findByRole('dialog')
}
const waitForSection = async () => {
  await screen.findByRole('heading', { level: 2, name: 'Notes', hidden: true })
  return section()
}

describe('Notes section on the stock page', () => {
  it('TC-U-2819 lists the notes in the served order with the count, the pin and the Edited date', async () => {
    const { api } = noteServer([val, q3])
    renderApp(path, api)
    await waitFor(() => within(section()).getByRole('button', { name: /Q3 earnings call/ }))
    expect(rows().map((b) => b.getAttribute('aria-label'))).toEqual(['Q3 earnings call, pinned, Edited 8 Dec 2026', 'Valuation notes, 20 Nov 2026'])
    expect(section()).toHaveTextContent('2 notes')
    expect(section()).toHaveTextContent('Edited 8 Dec 2026')
    expect(screen.getByRole('heading', { level: 2, name: 'Classification' })).toBeInTheDocument()
  })

  it('TC-U-2820 shows the empty state, and a failed read its own alert with Retry', async () => {
    const empty = noteServer([])
    const { unmount } = renderApp(path, empty.api)
    await screen.findByText('No notes yet')
    expect(screen.getAllByRole('button', { name: /Add the first note/ })).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Add note' })).not.toBeInTheDocument()
    unmount()

    let reads = 0
    const { api } = noteServer([], {
      [`GET ${base}`]: () => {
        if (reads++ === 0) throw new ApiError(500, { code: 'boom' })
        return { items: [] }
      },
    })
    renderApp(path, api)
    await waitFor(() => within(section()).getByRole('alert'))
    expect(within(section()).getByRole('alert')).toHaveTextContent('Notes could not be loaded.')
    expect(screen.getByRole('heading', { level: 2, name: 'Classification' })).toBeInTheDocument()
    await userEvent.click(within(section()).getByRole('button', { name: 'Retry' }))
    await screen.findByText('No notes yet')
  })

  it('TC-U-2821 adds a note: one POST with a valid NoteDoc, a toast, the read view and the new row', async () => {
    const user = userEvent.setup()
    const { api } = noteServer([])
    renderApp(path, api)
    await user.click(await screen.findByRole('button', { name: 'Add the first note' }))
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByRole('textbox', { name: 'Title' }), 'Valuation notes')
    await user.type(await within(dialog).findByRole('textbox', { name: 'Note' }), 'FCF yield 4.1%')
    await user.click(within(dialog).getByRole('button', { name: 'Save note' }))
    // The new-note dialog hands over to the sheet, which shows the saved note.
    const sheet = (await screen.findByRole('heading', { level: 2, name: 'Valuation notes' })).closest('[role="dialog"]') as HTMLElement
    const posts = api.callsTo(`POST ${base}`)
    expect(posts).toHaveLength(1)
    expect(posts[0]!.body).toEqual({ title: 'Valuation notes', body: docOf('FCF yield 4.1%') })
    expect(NoteInput.safeParse(posts[0]!.body).success).toBe(true)
    expect(toast.success).toHaveBeenCalledWith('Note saved')
    expect(sheet).toHaveTextContent('FCF yield 4.1%')
    await waitFor(() => within(section()).getByRole('button', { name: /Valuation notes/, hidden: true }))
    expect(api.calls.filter((c) => c.method === 'GET' && c.path.startsWith('/notes/'))).toHaveLength(0)
  })

  it('TC-U-2822 a blank title sends nothing, names the problem, focuses the title and keeps the body', async () => {
    const user = userEvent.setup()
    const { api } = noteServer([])
    renderApp(path, api)
    await user.click(await screen.findByRole('button', { name: 'Add the first note' }))
    const dialog = await screen.findByRole('dialog')
    await user.type(await within(dialog).findByRole('textbox', { name: 'Note' }), 'Body kept')
    await user.click(within(dialog).getByRole('button', { name: 'Save note' }))
    const title = within(dialog).getByRole('textbox', { name: 'Title' })
    expect(await within(dialog).findByText('Enter a title')).toBeInTheDocument()
    expect(title).toHaveAttribute('aria-invalid', 'true')
    expect(title).toHaveFocus()
    expect(within(dialog).getByRole('textbox', { name: 'Note' })).toHaveValue('Body kept')
    expect(api.callsTo(`POST ${base}`)).toHaveLength(0)
  })

  it('TC-U-2823 a failed save keeps what was typed: the limit by scope, then the network message', async () => {
    const user = userEvent.setup()
    let posts = 0
    const { api } = noteServer([], {
      [`POST ${base}`]: () => {
        if (posts++ === 0) throw new ApiError(409, { code: 'note_limit', scope: 'stock', limit: 500 })
        throw new ApiError(0, undefined, 'network_error')
      },
    })
    renderApp(path, api)
    await user.click(await screen.findByRole('button', { name: 'Add the first note' }))
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByRole('textbox', { name: 'Title' }), 'Valuation notes')
    await user.type(await within(dialog).findByRole('textbox', { name: 'Note' }), 'Kept')
    await user.click(within(dialog).getByRole('button', { name: 'Save note' }))
    expect(await within(dialog).findByText('This stock already has 500 notes.')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Save note' }))
    expect(await within(dialog).findByText('Could not reach the server. Check your connection and try again.')).toBeInTheDocument()
    expect(within(dialog).queryByText('This stock already has 500 notes.')).not.toBeInTheDocument()
    expect(within(dialog).getByRole('textbox', { name: 'Title' })).toHaveValue('Valuation notes')
    expect(within(dialog).getByRole('textbox', { name: 'Note' })).toHaveValue('Kept')
  })

  it('TC-U-2824 the read view shows text as text, links safely, and never loads the editor', async () => {
    const body = {
      type: 'doc' as const,
      content: [
        { type: 'paragraph' as const, content: [{ type: 'text' as const, text: 'Read the transcript', marks: [{ type: 'link' as const, attrs: { href: 'https://ir.adobe.com' } }] }] },
        { type: 'paragraph' as const, content: [{ type: 'text' as const, text: '<img src=x onerror=alert(1)>' }] },
      ],
    }
    const { api } = noteServer([makeNote({ id: 'n1', title: 'Links', body })])
    renderApp(path, api)
    const dialog = await openRow(userEvent.setup(), /Links/)
    const link = await within(dialog).findByRole('link', { name: /Read the transcript/ })
    expect(link).toHaveAttribute('href', 'https://ir.adobe.com')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer nofollow')
    expect(dialog).toHaveTextContent('<img src=x onerror=alert(1)>')
    expect(dialog.querySelector('img')).toBeNull()
    expect(load).not.toHaveBeenCalled()
  })

  it('TC-U-2825 an edit sends only the changed fields, and an unchanged form sends nothing', async () => {
    const user = userEvent.setup()
    const { api } = noteServer([val])
    renderApp(path, api)
    const dialog = await openRow(user, /Valuation notes/)
    await user.click(await within(dialog).findByRole('button', { name: 'Edit' }))
    await user.click(within(dialog).getByRole('button', { name: 'Save note' }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith('No changes to save'))
    expect(api.callsTo('PATCH /notes/n2')).toHaveLength(0)
    await user.click(await within(dialog).findByRole('button', { name: 'Edit' }))
    const title = within(dialog).getByRole('textbox', { name: 'Title' })
    await user.clear(title)
    await user.type(title, 'Valuation, revised')
    await user.click(within(dialog).getByRole('button', { name: 'Save note' }))
    await waitFor(() => expect(within(dialog).getByRole('heading', { level: 2, name: 'Valuation, revised' })).toBeInTheDocument())
    const patches = api.callsTo('PATCH /notes/n2')
    expect(patches).toHaveLength(1)
    expect(patches[0]!.body).toEqual({ title: 'Valuation, revised' })
    expect(dialog).toHaveTextContent('Edited 12 Dec 2026')
  }, 40_000)

  it('TC-U-2826 Pin keeps focus on the button, flips its state and toasts', async () => {
    const user = userEvent.setup()
    const { api } = noteServer([val])
    renderApp(path, api)
    const dialog = await openRow(user, /Valuation notes/)
    const pin = await within(dialog).findByRole('button', { name: 'Pin' })
    pin.focus()
    await user.click(pin)
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Unpin' })).toHaveAttribute('aria-pressed', 'true'))
    expect(api.callsTo('PUT /notes/n2/pin')[0]!.body).toEqual({ pinned: true })
    expect(within(dialog).getByRole('button', { name: 'Unpin' })).toHaveFocus()
    expect(toast.success).toHaveBeenCalledWith('Note pinned')
    expect(dialog).not.toHaveTextContent('Edited')
  })

  it('TC-U-2827 Delete confirms, closes the sheet, moves focus to the next row; Undo restores the same note and focuses it', async () => {
    const user = userEvent.setup()
    const a = makeNote({ id: 'a', title: 'First', updatedAt: '2026-12-03T10:00:00.000Z', createdAt: '2026-12-03T10:00:00.000Z' })
    const b = makeNote({ id: 'b', title: 'Middle', updatedAt: '2026-12-02T10:00:00.000Z', createdAt: '2026-12-02T10:00:00.000Z' })
    const c = makeNote({ id: 'c', title: 'Last', updatedAt: '2026-12-01T10:00:00.000Z', createdAt: '2026-12-01T10:00:00.000Z' })
    const { api } = noteServer([a, b, c])
    renderApp(path, api)
    const dialog = await openRow(user, /Middle/)
    await user.click(await within(dialog).findByRole('button', { name: /More actions for Middle/ }))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete note' }))
    const confirm = await screen.findByRole('alertdialog', { name: 'Delete "Middle"?' })
    await user.click(within(confirm).getByRole('button', { name: 'Delete note' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(api.callsTo('DELETE /notes/b')).toHaveLength(1)
    await waitFor(() => expect(rowOf('c')).toHaveFocus())
    expect(rowOf('b')).toBeNull()
    const call = vi.mocked(toast).mock.calls.find((c0) => c0[0] === 'Note deleted')!
    const options = call[1] as { duration: number; action: { label: string; onClick: () => void } }
    expect(options.duration).toBe(5000)
    expect(options.action.label).toBe('Undo')
    options.action.onClick()
    await waitFor(() => expect(rowOf('b')).toHaveFocus())
    const restores = api.callsTo('POST /notes/restore')
    expect(restores).toHaveLength(1)
    expect((restores[0]!.body as { entry: unknown }).entry).toEqual(b)
  })

  it('TC-U-2828 leaving a changed form asks first by Esc and by a link; Keep editing stays, Discard leaves', async () => {
    const user = userEvent.setup()
    const { api } = noteServer([val])
    const { router } = renderApp(path, api)
    const dialog = await openRow(user, /Valuation notes/)
    await user.click(await within(dialog).findByRole('button', { name: 'Edit' }))
    await user.type(within(dialog).getByRole('textbox', { name: 'Title' }), '!')
    await user.keyboard('{Escape}')
    const ask = await screen.findByRole('alertdialog', { name: 'Discard your changes?' })
    await user.click(within(ask).getByRole('button', { name: 'Keep editing' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(within(screen.getByRole('dialog')).getByRole('textbox', { name: 'Title' })).toHaveValue('Valuation notes!')
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Main', hidden: true })).getByRole('link', { name: 'Stocks', hidden: true }))
    const again = await screen.findByRole('alertdialog', { name: 'Discard your changes?' })
    expect(router.state.location.pathname).toBe(path)
    await user.click(within(again).getByRole('button', { name: 'Discard' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/stocks'))
  })

  it('TC-U-2829 Delete stock names the notes', async () => {
    const user = userEvent.setup()
    const { api } = noteServer([val, q3, makeNote({ id: 'n3', title: 'Third' })])
    renderApp(path, api)
    await waitFor(() => within(section()).getByRole('button', { name: /Third/ }))
    await user.click(screen.getByRole('button', { name: 'More actions' }))
    await user.click(await screen.findByRole('menuitem', { name: /Delete/ }))
    expect(await screen.findByRole('alertdialog')).toHaveTextContent('This also deletes its 3 notes.')
  })
})
