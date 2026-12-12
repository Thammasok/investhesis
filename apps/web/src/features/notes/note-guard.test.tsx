import { configure, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderApp } from '@/test/render-app'
import { makeNote, noteServer, section, stock } from './cases-helpers'

vi.mock('./editor/load-editor', async () => {
  const { FakeEditor } = await import('./cases-helpers')
  return { loadNoteEditor: () => Promise.resolve({ default: FakeEditor }) }
})
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

configure({ asyncUtilTimeout: 20000 })

const unload = () => {
  const event = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(event)
  return event.defaultPrevented
}

describe('unsaved guard', () => {
  it('TC-C-2867 a reload is warned about only while the form holds changes, and never after a save or a restore', async () => {
    const user = userEvent.setup()
    const { api } = noteServer([makeNote({ id: 'n1', title: 'Valuation notes' })])
    renderApp(`/stocks/${stock.id}`, api)
    await screen.findByRole('heading', { level: 2, name: 'Notes' })
    await waitFor(() => within(section()).getByRole('button', { name: /Valuation notes/ }))
    await user.click(within(section()).getByRole('button', { name: /Valuation notes/ }))
    const dialog = await screen.findByRole('dialog')
    await user.click(await within(dialog).findByRole('button', { name: 'Edit' }))
    expect(unload()).toBe(false)
    const title = within(dialog).getByRole('textbox', { name: 'Title' })
    await user.type(title, 'x')
    await waitFor(() => expect(unload()).toBe(true))
    await user.type(title, '{Backspace}')
    await waitFor(() => expect(unload()).toBe(false))
    await user.type(title, 'y')
    await waitFor(() => expect(unload()).toBe(true))
    await user.click(within(dialog).getByRole('button', { name: 'Save note' }))
    await waitFor(() => expect(within(dialog).getByRole('heading', { level: 2, name: 'Valuation notesy' })).toBeInTheDocument())
    expect(unload()).toBe(false)
  })
})
