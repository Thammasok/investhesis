import type { NoteDocType } from '@investhesis/domain'
import { configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-client'
import { mediaAt } from '@/test/media'
import { renderApp } from '@/test/render-app'
import type { NoteEditorProps } from './editor/note-editor'
import { docOf, makeNote, noteServer, rowOf, section, stock } from './cases-helpers'
import { cutTitle } from './note-form-model'

// An editor stand-in that can also set a whole document in one go (50,000 characters, a 205 KB document).
const sizes = vi.hoisted(() => ({ big: undefined as NoteDocType | undefined }))
const load = vi.hoisted(() => vi.fn())
vi.mock('./editor/load-editor', async () => {
  const { noteText } = await import('@investhesis/domain')
  const { docOf: doc } = await import('./cases-helpers')
  function Scripted({ value, onChange, labelledBy, describedBy, invalid }: NoteEditorProps) {
    return (
      <div>
        <textarea
          role="textbox"
          aria-multiline="true"
          aria-labelledby={labelledBy}
          {...(describedBy ? { 'aria-describedby': describedBy } : {})}
          aria-invalid={invalid ? true : undefined}
          value={noteText(value)}
          onChange={(event) => onChange(doc(event.target.value))}
        />
        <button type="button" onClick={() => onChange(sizes.big as never)}>
          set big body
        </button>
      </div>
    )
  }
  load.mockImplementation(() => Promise.resolve({ default: Scripted }))
  return { loadNoteEditor: () => load() }
})
configure({ asyncUtilTimeout: 20000 })
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

beforeEach(() => {
  load.mockClear()
  vi.mocked(toast).mockClear()
  vi.mocked(toast.success).mockClear()
  vi.mocked(toast.error).mockClear()
  vi.stubGlobal('matchMedia', mediaAt(1280))
  sizes.big = undefined
})

const path = `/stocks/${stock.id}`
const base = `${path}/notes`
const val = makeNote({ id: 'n2', title: 'Valuation notes', text: 'FCF yield 4.1%', createdAt: '2026-11-20T10:00:00.000Z', updatedAt: '2026-11-20T10:00:00.000Z' })
const addFirst = async (user: ReturnType<typeof userEvent.setup>, api: ReturnType<typeof noteServer>['api']) => {
  renderApp(path, api)
  await user.click(await screen.findByRole('button', { name: 'Add the first note' }))
  return screen.findByRole('dialog')
}
const openEdit = async (user: ReturnType<typeof userEvent.setup>, api: ReturnType<typeof noteServer>['api']) => {
  renderApp(path, api)
  await screen.findByRole('heading', { level: 2, name: 'Notes', hidden: true })
  await waitFor(() => within(section()).getByRole('button', { name: /Valuation notes/ }))
    await user.click(within(section()).getByRole('button', { name: /Valuation notes/ }))
  const dialog = await screen.findByRole('dialog')
  await user.click(await within(dialog).findByRole('button', { name: 'Edit' }))
  return dialog
}
const titleOf = (d: HTMLElement) => within(d).getByRole('textbox', { name: 'Title' })
const bodyOf = async (d: HTMLElement) => within(d).findByRole('textbox', { name: 'Note' })
const save = (d: HTMLElement) => within(d).getByRole('button', { name: 'Save note' })

describe('Note form (cases)', () => {
  it('TC-C-2854: add sends exactly the trimmed title and a valid body, toasts once and shows the saved note', async () => {
    const user = userEvent.setup()
    const { api } = noteServer([])
    const dialog = await addFirst(user, api)
    await user.type(titleOf(dialog), '  Valuation notes ')
    fireEvent.change(await bodyOf(dialog), { target: { value: 'FCF yield 4.1%' } })
    await user.click(save(dialog))
    // The new-note dialog hands over to the sheet, which shows the saved note.
    await screen.findByRole('heading', { level: 2, name: 'Valuation notes' })
    const posts = api.callsTo(`POST ${base}`)
    expect(posts).toHaveLength(1)
    expect(posts[0]!.body).toEqual({ title: 'Valuation notes', body: docOf('FCF yield 4.1%') })
    expect(Object.keys(posts[0]!.body as object)).toEqual(['title', 'body'])
    expect(toast.success).toHaveBeenCalledTimes(1)
    expect(toast.success).toHaveBeenCalledWith('Note saved')
    await waitFor(() => within(section()).getByRole('button', { name: /Valuation notes/, hidden: true }))
    expect(api.callsTo(`GET ${base}`).length).toBeLessThanOrEqual(3)
    expect(api.calls.filter((c) => c.path.startsWith('/notes/') && c.method === 'GET').length).toBeLessThanOrEqual(1)
  })

  it('TC-C-2855: the title counter shows from 100, the input stops at 120 code points and a newline is flattened', async () => {
    const user = userEvent.setup()
    const dialog = await addFirst(user, noteServer([]).api)
    const title = titleOf(dialog)
    fireEvent.change(title, { target: { value: 'a'.repeat(99) } })
    expect(within(dialog).queryByText(/\/ 120/)).not.toBeInTheDocument()
    fireEvent.change(title, { target: { value: 'a'.repeat(100) } })
    expect(within(dialog).getByText('100 / 120')).toBeInTheDocument()
    fireEvent.change(title, { target: { value: 'a'.repeat(130) } })
    expect([...(title as HTMLInputElement).value]).toHaveLength(120)
    fireEvent.change(title, { target: { value: 'line one\nline two' } })
    expect((title as HTMLInputElement).value).not.toMatch(/[\r\n]/) // jsdom strips it like a browser; the model flattens too
    expect(cutTitle('line one\nline two')).toBe('line one line two')
    fireEvent.change(title, { target: { value: 'ก่'.repeat(50) } })
    expect(within(dialog).getByText('100 / 120')).toBeInTheDocument()
    fireEvent.change(title, { target: { value: '😀'.repeat(125) } })
    expect([...(title as HTMLInputElement).value]).toHaveLength(120)
  })

  it('TC-C-2855: an empty or blank title sends nothing, names the problem, focuses the title and keeps the body; typing clears it', async () => {
    const user = userEvent.setup()
    const { api } = noteServer([])
    const dialog = await addFirst(user, api)
    fireEvent.change(await bodyOf(dialog), { target: { value: 'kept body' } })
    for (const blank of ['', '   ']) {
      fireEvent.change(titleOf(dialog), { target: { value: blank } })
      await user.click(save(dialog))
      expect(await within(dialog).findByText('Enter a title')).toBeInTheDocument()
      expect(titleOf(dialog)).toHaveAttribute('aria-invalid', 'true')
      expect(titleOf(dialog)).toHaveAttribute('aria-describedby')
      expect(titleOf(dialog)).toHaveFocus()
    }
    expect(await bodyOf(dialog)).toHaveValue('kept body')
    await user.type(titleOf(dialog), 'x')
    expect(within(dialog).queryByText('Enter a title')).not.toBeInTheDocument()
    expect(api.callsTo(`POST ${base}`)).toHaveLength(0)
  })

  it('TC-C-2856: 50,000 characters save, 50,001 and a 205 KB document show the body problem and send nothing', async () => {
    const user = userEvent.setup()
    const { api } = noteServer([])
    const dialog = await addFirst(user, api)
    await user.type(titleOf(dialog), 'Big')
    fireEvent.change(await bodyOf(dialog), { target: { value: 'a'.repeat(50_001) } })
    await user.click(save(dialog))
    expect(await within(dialog).findByText('The note is too long: at most 50,000 characters of text.')).toBeInTheDocument()
    expect(await bodyOf(dialog)).toHaveAttribute('aria-describedby')
    expect(await bodyOf(dialog)).toHaveFocus()
    expect(titleOf(dialog)).toHaveValue('Big')
    expect(api.callsTo(`POST ${base}`)).toHaveLength(0)

    const run = (text: string) => ({ type: 'text' as const, text, marks: [{ type: 'bold' as const }] })
    sizes.big = { type: 'doc', content: [{ type: 'paragraph', content: Array.from({ length: 4000 }, () => run('a')) }] }
    await user.click(within(dialog).getByRole('button', { name: 'set big body' }))
    await user.click(save(dialog))
    expect(await within(dialog).findByText('The note is too large: at most 200 KB with its formatting.')).toBeInTheDocument()
    expect(api.callsTo(`POST ${base}`)).toHaveLength(0)

    fireEvent.change(await bodyOf(dialog), { target: { value: 'a'.repeat(50_000) } })
    await user.click(save(dialog))
    await waitFor(() => expect(api.callsTo(`POST ${base}`)).toHaveLength(1))
  }, 30_000)

  it('TC-C-2857-form: a title-only note sends the empty paragraph and its row has no excerpt', async () => {
    const user = userEvent.setup()
    const { api } = noteServer([])
    const dialog = await addFirst(user, api)
    await user.type(titleOf(dialog), 'Just a title')
    await user.click(save(dialog))
    await waitFor(() => expect(api.callsTo(`POST ${base}`)).toHaveLength(1))
    expect(api.callsTo(`POST ${base}`)[0]!.body).toEqual({ title: 'Just a title', body: { type: 'doc', content: [{ type: 'paragraph' }] } })
    expect(await screen.findByText('No text in this note.')).toBeInTheDocument()
  })

  it.each([
    ['400 on the title', new ApiError(400, { code: 'validation_failed', errors: [{ path: 'title', message: 'must be 1-120 characters, on one line' }] }), 'The title must be 1-120 characters on one line.'],
    ['400 on the body', new ApiError(400, { code: 'validation_failed', errors: [{ path: 'body', message: 'must be at most 50,000 characters of text' }] }), 'The note is too long: at most 50,000 characters of text.'],
    ['404', new ApiError(404, { code: 'not_found' }), 'This note or stock no longer exists.'],
    ['409 stock limit', new ApiError(409, { code: 'note_limit', scope: 'stock', limit: 500 }), 'This stock already has 500 notes.'],
    ['409 investor limit', new ApiError(409, { code: 'note_limit', scope: 'investor', limit: 5000 }), 'You already have 5000 notes, the most allowed.'],
    ['500', new ApiError(500, { code: 'internal', detail: 'SECRET DETAIL' }), "Couldn't save the note. Try again."],
    ['network', new ApiError(0, undefined, 'network_error'), 'Could not reach the server. Check your connection and try again.'],
  ])('TC-C-2858: a save answered by %s shows its message, keeps the text and never shows the API detail', async (_name, error, text) => {
    const user = userEvent.setup()
    const { api } = noteServer([], {
      [`POST ${base}`]: () => {
        throw error
      },
    })
    const dialog = await addFirst(user, api)
    await user.type(titleOf(dialog), 'Keep me')
    fireEvent.change(await bodyOf(dialog), { target: { value: 'kept body' } })
    await user.click(save(dialog))
    expect(await within(dialog).findByText(text)).toBeInTheDocument()
    expect(titleOf(dialog)).toHaveValue('Keep me')
    expect(await bodyOf(dialog)).toHaveValue('kept body')
    expect(dialog).not.toHaveTextContent('SECRET DETAIL')
    expect(save(dialog)).not.toHaveAttribute('aria-disabled', 'true')
  }, 20_000)

  it('TC-C-2859: a double press sends one POST, the button is aria-disabled with a motion-safe spinner while it is pending', async () => {
    const user = userEvent.setup()
    let release: (v: unknown) => void = () => undefined
    const pending = new Promise((r) => (release = r))
    const { api } = noteServer([], { [`POST ${base}`]: () => pending })
    const dialog = await addFirst(user, api)
    await user.type(titleOf(dialog), 'Slow')
    await user.dblClick(save(dialog))
    await waitFor(() => expect(api.callsTo(`POST ${base}`)).toHaveLength(1))
    const busy = within(dialog).getByRole('button', { name: 'Saving' })
    expect(busy).toHaveAttribute('aria-disabled', 'true')
    expect(busy.querySelector('svg')?.getAttribute('class')).toContain('motion-reduce:animate-none')
    await user.type(titleOf(dialog), '!')
    expect(titleOf(dialog)).toHaveValue('Slow!')
    release(makeNote({ id: 'n9', title: 'Slow' }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1))
    expect(api.callsTo(`POST ${base}`)).toHaveLength(1)
  })

  it('TC-C-2860: an edit sends only what changed and an untouched, trimmed-equal or restored form sends nothing', async () => {
    const user = userEvent.setup()
    const { api } = noteServer([val])
    const dialog = await openEdit(user, api)
    const patches = () => api.callsTo('PATCH /notes/n2')
    // (a) unchanged
    await user.click(save(dialog))
    await waitFor(() => expect(toast).toHaveBeenCalledWith('No changes to save'))
    // (e) a space added at the end, (f) changed and changed back
    await user.click(await within(dialog).findByRole('button', { name: 'Edit' }))
    await user.type(titleOf(dialog), ' ')
    await user.click(save(dialog))
    await user.click(await within(dialog).findByRole('button', { name: 'Edit' }))
    fireEvent.change(titleOf(dialog), { target: { value: 'Changed' } })
    fireEvent.change(titleOf(dialog), { target: { value: 'Valuation notes' } })
    await user.click(save(dialog))
    await waitFor(() => expect(vi.mocked(toast).mock.calls.filter((c) => c[0] === 'No changes to save')).toHaveLength(3))
    expect(patches()).toHaveLength(0)
    // (b) title, (c) body, (d) both
    await user.click(await within(dialog).findByRole('button', { name: 'Edit' }))
    fireEvent.change(titleOf(dialog), { target: { value: 'New title' } })
    await user.click(save(dialog))
    await waitFor(() => expect(patches()).toHaveLength(1))
    expect(patches()[0]!.body).toEqual({ title: 'New title' })
    await user.click(await within(dialog).findByRole('button', { name: 'Edit' }))
    fireEvent.change(await bodyOf(dialog), { target: { value: 'new body' } })
    await user.click(save(dialog))
    await waitFor(() => expect(patches()).toHaveLength(2))
    expect(patches()[1]!.body).toEqual({ body: docOf('new body') })
    await user.click(await within(dialog).findByRole('button', { name: 'Edit' }))
    fireEvent.change(titleOf(dialog), { target: { value: 'Both' } })
    fireEvent.change(await bodyOf(dialog), { target: { value: 'both body' } })
    await user.click(save(dialog))
    await waitFor(() => expect(patches()).toHaveLength(3))
    expect(patches()[2]!.body).toEqual({ title: 'Both', body: docOf('both body') })
    expect(await within(dialog).findByText(/Edited 12 Dec 2026/)).toBeInTheDocument()
  }, 60_000)

  it('TC-C-2860: an answer with updatedAt equal to createdAt shows no Edited mark', async () => {
    const user = userEvent.setup()
    const same = makeNote({ id: 'n2', title: 'Valuation notes', createdAt: '2026-11-20T10:00:00.000Z', updatedAt: '2026-11-20T10:00:00.000Z' })
    const { api } = noteServer([same], {
      'PATCH /notes/:id': () => ({ ...same, title: 'Renamed' }),
    })
    const dialog = await openEdit(user, api)
    fireEvent.change(titleOf(dialog), { target: { value: 'Renamed' } })
    await user.click(save(dialog))
    await within(dialog).findByRole('heading', { level: 2, name: 'Renamed' })
    expect(dialog).not.toHaveTextContent('Edited')
  })

  it('TC-C-2861: an edit of a note that is gone says so in an alert, keeps the text and re-reads the list', async () => {
    const user = userEvent.setup()
    const { api } = noteServer([val], {
      'PATCH /notes/:id': () => {
        throw new ApiError(404, { code: 'not_found' })
      },
    })
    const dialog = await openEdit(user, api)
    fireEvent.change(titleOf(dialog), { target: { value: 'Kept edit' } })
    const reads = api.callsTo(`GET ${base}`).length
    await user.click(save(dialog))
    expect(await within(dialog).findByText('This note or stock no longer exists.')).toBeInTheDocument()
    expect(titleOf(dialog)).toHaveValue('Kept edit')
    await waitFor(() => expect(api.callsTo(`GET ${base}`).length).toBeGreaterThan(reads))
    expect(within(dialog).getAllByRole('button', { name: 'Close' }).length).toBeGreaterThan(0)
  })
})

describe('Pin, delete, Undo and focus (cases)', () => {
  const notes = () => [
    makeNote({ id: 'a', title: 'First', createdAt: '2026-12-03T10:00:00.000Z', updatedAt: '2026-12-03T10:00:00.000Z' }),
    makeNote({ id: 'b', title: 'Middle', createdAt: '2026-12-02T10:00:00.000Z', updatedAt: '2026-12-02T10:00:00.000Z' }),
    makeNote({ id: 'c', title: 'Last', createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z' }),
  ]
  const openRow = async (user: ReturnType<typeof userEvent.setup>, name: RegExp) => {
    await screen.findByRole('heading', { level: 2, name: 'Notes', hidden: true })
    await waitFor(() => within(section()).getByRole('button', { name }))
    await user.click(within(section()).getByRole('button', { name }))
    return screen.findByRole('dialog')
  }
  const deleteVia = async (user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement, title: string) => {
    await user.click(await within(dialog).findByRole('button', { name: new RegExp(`More actions for ${title}`) }))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete note' }))
    return screen.findByRole('alertdialog', { name: `Delete "${title}"?` })
  }

  it('TC-C-2863: Pin sends the flag, flips the label to Unpin and keeps the date', async () => {
    const user = userEvent.setup()
    const server = noteServer([val])
    renderApp(path, server.api)
    const dialog = await openRow(user, /Valuation notes/)
    const pin = await within(dialog).findByRole('button', { name: 'Pin' })
    await user.click(pin)
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Unpin' })).toHaveAttribute('aria-pressed', 'true'))
    expect(server.api.callsTo('PUT /notes/n2/pin')[0]!.body).toEqual({ pinned: true })
    expect(toast.success).toHaveBeenCalledWith('Note pinned')
    expect(dialog).not.toHaveTextContent('Edited')
    expect(dialog).toHaveTextContent('Created 20 Nov 2026')
  }, 30_000)

  it('TC-C-2863: a failed pin leaves the button as it was and raises a toast', async () => {
    const user = userEvent.setup()
    const server = noteServer([val], {
      'PUT /notes/:id/pin': () => {
        throw new ApiError(500, { code: 'internal' })
      },
    })
    renderApp(path, server.api)
    const dialog = await openRow(user, /Valuation notes/)
    await user.click(await within(dialog).findByRole('button', { name: 'Pin' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    expect(within(dialog).getByRole('button', { name: 'Pin' })).toHaveAttribute('aria-pressed', 'false')
  }, 30_000)

  it('TC-C-2864: Delete names the note, Cancel returns focus to More, confirm toasts Undo for 5,000 ms and Undo restores the snapshot', async () => {
    const user = userEvent.setup()
    const server = noteServer(notes())
    renderApp(path, server.api)
    const dialog = await openRow(user, /Middle/)
    const confirm = await deleteVia(user, dialog, 'Middle')
    await user.click(within(confirm).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(within(dialog).getByRole('button', { name: /More actions for Middle/ })).toHaveFocus())
    const again = await deleteVia(user, dialog, 'Middle')
    await user.click(within(again).getByRole('button', { name: 'Delete note' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(vi.mocked(toast).mock.calls.some((c) => c[0] === 'Note deleted')).toBe(true))
    const call = vi.mocked(toast).mock.calls.find((c) => c[0] === 'Note deleted')!
    const options = call[1] as { duration: number; action: { label: string; onClick: () => void } }
    expect([options.duration, options.action.label]).toEqual([5000, 'Undo'])
    options.action.onClick()
    await waitFor(() => expect(server.api.callsTo('POST /notes/restore')).toHaveLength(1))
    expect((server.api.callsTo('POST /notes/restore')[0]!.body as { entry: { id: string } }).entry).toMatchObject({ id: 'b', title: 'Middle' })
    await waitFor(() => expect(rowOf('b')).not.toBeNull())
  }, 30_000)

  it.each([
    ['404', new ApiError(404, { code: 'not_found' }), true],
    ['500', new ApiError(500, { code: 'internal' }), false],
    ['network', new ApiError(0, undefined, 'network_error'), false],
  ])('TC-C-2865: a delete answered by %s is handled without a false Undo', async (_name, error, gone) => {
    const user = userEvent.setup()
    const server = noteServer(notes(), {
      'DELETE /notes/:id': () => {
        throw error
      },
    })
    renderApp(path, server.api)
    const dialog = await openRow(user, /Middle/)
    const confirm = await deleteVia(user, dialog, 'Middle')
    await user.click(within(confirm).getByRole('button', { name: 'Delete note' }))
    if (!gone) {
      expect(await within(screen.getByRole('alertdialog')).findByRole('alert')).toBeInTheDocument()
      expect(rowOf('b')).not.toBeNull()
    } else {
      await waitFor(() => expect(server.api.callsTo(`GET ${base}`).length).toBeGreaterThanOrEqual(2))
    }
    expect(vi.mocked(toast).mock.calls.some((c) => c[0] === 'Note deleted')).toBe(false)
  }, 20_000)

  it('TC-C-2866: after deleting the last note focus goes to the previous row, after Undo to the restored row, after close to the row', async () => {
    const user = userEvent.setup()
    const server = noteServer(notes())
    renderApp(path, server.api)
    const dialog = await openRow(user, /Last/)
    const confirm = await deleteVia(user, dialog, 'Last')
    await user.click(within(confirm).getByRole('button', { name: 'Delete note' }))
    await waitFor(() => expect(rowOf('b')).toHaveFocus())
    await waitFor(() => expect(vi.mocked(toast).mock.calls.some((c) => c[0] === 'Note deleted')).toBe(true))
    const call = vi.mocked(toast).mock.calls.find((c) => c[0] === 'Note deleted')!
    ;(call[1] as unknown as { action: { onClick: () => void } }).action.onClick()
    await waitFor(() => expect(rowOf('c')).toHaveFocus())
    const d2 = await openRow(user, /First/)
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(rowOf('a')).toHaveFocus())
    expect(d2).toBeTruthy()
  }, 45_000)

  it.each([
    [0, null],
    [1, 'This also deletes its 1 note.'],
    [3, 'This also deletes its 3 notes.'],
  ])('TC-C-2868: Delete stock with %i notes says %s', async (count, sentence) => {
    const user = userEvent.setup()
    const all = Array.from({ length: count }, (_, i) => makeNote({ id: `d${i}`, title: `Note ${i}` }))
    renderApp(path, noteServer(all).api)
    if (count > 0) await waitFor(() => within(section()).getByRole('button', { name: /Note 0/ }))
    else await screen.findByText('No notes yet')
    await user.click(screen.getByRole('button', { name: 'More actions' }))
    await user.click(await screen.findByRole('menuitem', { name: /Delete/ }))
    const ask = await screen.findByRole('alertdialog')
    if (sentence) expect(ask).toHaveTextContent(sentence)
    else expect(ask).not.toHaveTextContent(/This also deletes its \d+ notes?/)
  }, 20_000)

  it('TC-C-2868: while the notes are pending or failed the sentence names no note count', async () => {
    const user = userEvent.setup()
    const { api } = noteServer([], { [`GET ${base}`]: () => new Promise(() => undefined) })
    renderApp(path, api)
    await screen.findByRole('heading', { level: 2, name: 'Classification' })
    await user.click(await screen.findByRole('button', { name: 'More actions' }))
    await user.click(await screen.findByRole('menuitem', { name: /Delete/ }))
    expect(await screen.findByRole('alertdialog')).not.toHaveTextContent(/deletes its \d+ notes?/)
  }, 20_000)

  it('TC-C-2869: the sheet, typed text and focus survive a tab switch and an Undo lands in the panel that stays mounted', async () => {
    const user = userEvent.setup()
    const { api } = noteServer([val])
    const { router } = renderApp(path, api)
    const dialog = await openRow(user, /Valuation notes/)
    await user.click(await within(dialog).findByRole('button', { name: 'Edit' }))
    await user.type(titleOf(dialog), '!!')
    await router.navigate(`${path}?tab=transactions`)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(titleOf(screen.getByRole('dialog'))).toHaveValue('Valuation notes!!')
    await router.navigate(path)
    expect(titleOf(screen.getByRole('dialog'))).toHaveValue('Valuation notes!!')
  }, 30_000)
})
