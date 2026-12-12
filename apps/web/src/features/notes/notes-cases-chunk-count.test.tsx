import { configure, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mediaAt } from '@/test/media'
import { renderApp } from '@/test/render-app'
import { makeNote, noteServer, section, stock } from './cases-helpers'

// The field's lazy chunk caches its first load for the whole file, so the count is read in one ordered test.
const load = vi.hoisted(() => vi.fn())
vi.mock('./editor/load-editor', async () => {
  const { FakeEditor } = await import('./cases-helpers')
  load.mockImplementation(() => Promise.resolve({ default: FakeEditor }))
  return { loadNoteEditor: () => load() }
})
configure({ asyncUtilTimeout: 20000 })
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))
beforeEach(() => vi.stubGlobal('matchMedia', mediaAt(1280)))

const val = makeNote({ id: 'n2', title: 'Valuation notes', text: 'FCF yield', createdAt: '2026-11-20T10:00:00.000Z', updatedAt: '2026-11-20T10:00:00.000Z' })

describe('editor chunk loads (cases)', () => {
  it('TC-C-2878: reading loads the editor 0 times; the first form loads it once; later forms reuse it', async () => {
    const user = userEvent.setup()
    const { api } = noteServer([val])
    const { unmount } = renderApp(`/stocks/${stock.id}`, api)
    await screen.findByRole('heading', { level: 2, name: 'Notes', hidden: true })
    // the section remounts when its notes arrive, so it is looked up again on every try
    await waitFor(() => within(section()).getByRole('button', { name: /Valuation notes/ }))
    await user.click(within(section()).getByRole('button', { name: /Valuation notes/ }))
    const dialog = await screen.findByRole('dialog')
    await within(dialog).findByRole('heading', { level: 2, name: 'Valuation notes' })
    expect(load).toHaveBeenCalledTimes(0)
    unmount()

    const page = renderApp('/notes/n2', noteServer([val]).api.on('GET /notes', { items: [], total: 1 }))
    await screen.findByRole('heading', { level: 2, name: 'Valuation notes' })
    expect(load).toHaveBeenCalledTimes(0)
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    await screen.findByRole('textbox', { name: 'Note' })
    expect(load).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(await screen.findByRole('button', { name: 'Edit' }))
    await screen.findByRole('textbox', { name: 'Note' })
    expect(load).toHaveBeenCalledTimes(1)
    page.unmount()

    renderApp(`/stocks/${stock.id}`, noteServer([]).api)
    await user.click(await screen.findByRole('button', { name: 'Add the first note' }))
    await waitFor(async () => expect(await screen.findByRole('textbox', { name: 'Note' })).toBeInTheDocument())
    expect(load).toHaveBeenCalledTimes(1)
  }, 40_000)
})
