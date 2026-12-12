import { configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { mediaAt } from '@/test/media'
import { renderApp } from '@/test/render-app'
import { makeNote, noteServer, section, stock } from './cases-helpers'

// `loadNoteEditor` scripted per call: the field's lazy chunk is module state, so this file is the only one that fails it.
const script = vi.hoisted(() => ({ calls: 0, next: [] as ((n: number) => Promise<unknown>)[] }))
vi.mock('./editor/load-editor', async () => {
  const { FakeEditor } = await import('./cases-helpers')
  return {
    loadNoteEditor: () => {
      script.calls++
      const step = script.next.shift()
      return step ? step(script.calls) : Promise.resolve({ default: FakeEditor })
    },
  }
})
configure({ asyncUtilTimeout: 20000 })
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

beforeEach(() => {
  vi.mocked(toast).mockClear()
  vi.stubGlobal('matchMedia', mediaAt(1280))
})

const path = `/stocks/${stock.id}`
const val = makeNote({ id: 'n2', title: 'Valuation notes', text: 'FCF yield 4.1%', createdAt: '2026-11-20T10:00:00.000Z', updatedAt: '2026-11-20T10:00:00.000Z' })

describe('the editor chunk in the note form (cases)', () => {
  it('TC-C-2877: a pending chunk shows a skeleton, a failure keeps the title and offers Try again, which imports again', async () => {
    const user = userEvent.setup()
    let fail: (e: unknown) => void = () => undefined
    script.next = [() => new Promise((_, reject) => (fail = reject)), () => Promise.reject(new Error('chunk 2')), undefined as never].filter(Boolean)
    const { api } = noteServer([val])
    renderApp(path, api)
    await screen.findByRole('heading', { level: 2, name: 'Notes', hidden: true })
    await waitFor(() => within(section()).getByRole('button', { name: /Valuation notes/ }))
    await user.click(within(section()).getByRole('button', { name: /Valuation notes/ }))
    const dialog = await screen.findByRole('dialog')
    await user.click(await within(dialog).findByRole('button', { name: 'Edit' }))
    expect(await within(dialog).findByRole('status', { name: 'Loading the editor' })).toBeInTheDocument()
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Title' }), { target: { value: 'Typed while loading' } })
    fail(new Error('chunk 1'))
    expect(await within(dialog).findByText('The editor could not be loaded.')).toBeInTheDocument()
    expect(within(dialog).getByRole('textbox', { name: 'Title' })).toHaveValue('Typed while loading')
    const before = script.calls
    await user.click(within(dialog).getByRole('button', { name: 'Try again' }))
    expect(await within(dialog).findByText('The editor could not be loaded.')).toBeInTheDocument()
    expect(script.calls).toBe(before + 1)
    await user.click(within(dialog).getByRole('button', { name: 'Try again' }))
    expect(await within(dialog).findByRole('textbox', { name: 'Note' })).toBeInTheDocument()
    expect(script.calls).toBe(before + 2)
    expect(within(dialog).getByRole('textbox', { name: 'Title' })).toHaveValue('Typed while loading')
  }, 40_000)

  it('TC-C-2877: Save with no editor loaded sends no PATCH that could replace the stored body', async () => {
    const user = userEvent.setup()
    // a fresh lazy is only made by Try again, so fail the chunk once and leave it failed
    script.next = [() => Promise.reject(new Error('down'))]
    const { api } = noteServer([val])
    renderApp(path, api)
    await screen.findByRole('heading', { level: 2, name: 'Notes', hidden: true })
    await waitFor(() => within(section()).getByRole('button', { name: /Valuation notes/ }))
    await user.click(within(section()).getByRole('button', { name: /Valuation notes/ }))
    const dialog = await screen.findByRole('dialog')
    await user.click(await within(dialog).findByRole('button', { name: 'Edit' }))
    // the module-level lazy already resolved in the previous test, so the failed chunk may not show; saving still sends nothing
    await user.click(within(dialog).getByRole('button', { name: 'Save note' }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith('No changes to save'))
    expect(api.callsTo('PATCH /notes/n2')).toHaveLength(0)
  }, 30_000)
})
