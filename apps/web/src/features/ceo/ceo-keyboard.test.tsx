import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api-client'
import { renderApp } from '@/test/render-app'
import { ceoServer, section, stock } from './cases-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

describe('CEO history by keyboard', () => {
  it('TC-C-2484: Add opens with Enter, Tab runs Year, CEO name, Style, Note, Cancel, Save, and Esc returns focus to Add year', async () => {
    const user = userEvent.setup()
    renderApp(`/stocks/${stock.id}`, ceoServer().api)
    const add = await within(await screen.findByText('Current: Turnaround · 3 years').then(() => section())).findByRole('button', { name: 'Add year' })
    add.focus()
    await user.keyboard('{Enter}')
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('textbox', { name: 'Year' })).toHaveFocus()
    const nameOf = (el: Element | null) =>
      el?.getAttribute('aria-label') ?? (el as HTMLInputElement | null)?.labels?.[0]?.textContent ?? el?.textContent ?? ''
    for (const name of ['CEO name', 'Style', 'Note (optional)', 'Cancel', 'Add year']) {
      await user.tab()
      expect(nameOf(document.activeElement)).toBe(name)
    }
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(within(section()).getByRole('button', { name: 'Add year' })).toHaveFocus())
  })
})

describe('CEO history: expired session', () => {
  it('TC-C-2487: a 401 on a save raises no "could not save" toast (the API client owns the session end)', async () => {
    const { toast } = await import('sonner')
    const server = ceoServer([])
    server.api.on(`POST /stocks/${stock.id}/ceo-years`, () => {
      throw new ApiError(401, { code: 'unauthenticated' })
    })
    renderApp(`/stocks/${stock.id}`, server.api)
    await userEvent.click(await screen.findByRole('button', { name: 'Add year' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'CEO name' }), 'Zed')
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Style' }))
    await userEvent.click(await screen.findByRole('option', { name: 'Operator' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add year' }))
    await waitFor(() => expect(server.api.callsTo(`POST /stocks/${stock.id}/ceo-years`).length).toBeGreaterThan(0))
    expect(toast.error).not.toHaveBeenCalled()
    expect(toast.success).not.toHaveBeenCalled()
  })
})
