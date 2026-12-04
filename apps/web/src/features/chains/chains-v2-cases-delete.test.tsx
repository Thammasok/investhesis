import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api-client'
import { chainIdFor } from '@/test/stock-fixtures'
import { chainRegion, menuButtonOf, openChains, VCM, vcmServer } from './cases-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))
beforeEach(() => vi.clearAllMocks())

const headingOf = (id: string) => document.querySelector<HTMLElement>(`[data-chain-heading="${id}"]`)
const titles = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
type ToastOptions = { duration: number; action: { label: string; onClick: () => void } }
const lastToast = () => {
  const call = vi.mocked(toast).mock.calls.at(-1) as unknown as [string, ToastOptions]
  return { text: call[0], options: call[1] }
}
const errorToasts = () => vi.mocked(toast.error).mock.calls.map((c) => c[0])
const deleteVia = async (chain: string) => {
  await userEvent.click(menuButtonOf(chain))
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete chain…' }))
  const dialog = await screen.findByRole('alertdialog')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Delete chain' }))
}

describe('TC-C-1312 the chain menu and moving', () => {
  it('TC-C-1312 the menu items, the disabled ends, one POST per move and the announcement', async () => {
    const stub = vcmServer()
    await openChains('/chains', stub)

    await userEvent.click(menuButtonOf(VCM.ai))
    expect(await screen.findAllByRole('menuitem')).toHaveLength(4)
    expect(screen.getByRole('menuitem', { name: 'Edit chain' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Move up' })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('menuitem', { name: 'Move down' })).not.toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('menuitem', { name: 'Delete chain…' })).not.toHaveAttribute('data-variant', 'destructive')
    expect(screen.getByRole('separator')).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')

    await userEvent.click(menuButtonOf(VCM.ev))
    expect(await screen.findByRole('menuitem', { name: 'Move down' })).toHaveAttribute('aria-disabled', 'true')
    await userEvent.keyboard('{Escape}')

    await userEvent.click(menuButtonOf(VCM.oil))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Move up' }))
    await waitFor(() => expect(stub.callsTo(`POST /chains/${chainIdFor(VCM.oil)}/move`)).toHaveLength(1))
    expect(stub.callsTo(`POST /chains/${chainIdFor(VCM.oil)}/move`)[0]?.body).toEqual({ direction: 'up' })
    await waitFor(() => expect(titles()).toEqual([VCM.oil, VCM.ai, VCM.gaming, VCM.ev]))
    await waitFor(() => expect(menuButtonOf(VCM.oil)).toHaveFocus())
    expect(screen.getByText('Oil & Gas moved to 1 of 4').closest('[aria-live="polite"]')).not.toBeNull()
  })

  it('TC-C-1312 a failed move raises an error toast and leaves the page as it was', async () => {
    const stub = vcmServer()
    await openChains('/chains', stub)
    stub.on('POST /chains/:id/move', () => {
      throw new ApiError(500, { code: 'internal' })
    })

    await userEvent.click(menuButtonOf(VCM.gaming))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Move up' }))

    await waitFor(() => expect(errorToasts()).toContain("Couldn't move Gaming. Try again."))
    expect(titles()).toEqual([VCM.ai, VCM.oil, VCM.gaming, VCM.ev])
  })
})

describe('TC-C-1313..1314 delete and Undo', () => {
  it('TC-C-1313 the dialog counts the stocks, starts on Cancel, and Cancel or Esc send nothing', async () => {
    const stub = vcmServer()
    await openChains('/chains', stub)

    await userEvent.click(menuButtonOf(VCM.ai))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete chain…' }))
    let dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveAccessibleName('Delete "AI & Semis"?')
    expect(dialog).toHaveTextContent('6 stocks will leave this chain. They stay saved; only this chain is removed from them.')
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    await waitFor(() => expect(menuButtonOf(VCM.ai)).toHaveFocus())

    await userEvent.click(menuButtonOf(VCM.ev))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete chain…' }))
    dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent('This chain has no stocks.')
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(stub.calls.filter((c) => c.method === 'DELETE')).toHaveLength(0)
  })

  it('TC-C-1313 confirming sends one DELETE and toasts with an Undo that lasts 5000 ms; the stocks stay in their other chains', async () => {
    const stub = vcmServer()
    await openChains('/chains', stub)

    await deleteVia(VCM.ai)

    await waitFor(() => expect(stub.callsTo(`DELETE /chains/${chainIdFor(VCM.ai)}`)).toHaveLength(1))
    await waitFor(() => expect(toast).toHaveBeenCalled())
    const { text, options } = lastToast()
    expect(text).toBe('Deleted AI & Semis · 6 stocks left it')
    expect(options.duration).toBe(5000)
    expect(options.action.label).toBe('Undo')
    await waitFor(() => expect(titles()).toEqual([VCM.oil, VCM.gaming, VCM.ev]))
    expect(within(chainRegion(VCM.gaming)).getByRole('link', { name: /^NVDA/ })).toBeInTheDocument()
  })

  it('TC-C-1314 (a) Undo restores the chain at its place with its positions and focuses it; (b) deleting the last chain focuses the previous heading', async () => {
    const stub = vcmServer()
    await openChains('/chains', stub)
    await deleteVia(VCM.oil)
    await waitFor(() => expect(toast).toHaveBeenCalled())
    await waitFor(() => expect(headingOf(chainIdFor(VCM.gaming))).toHaveFocus())

    act(() => lastToast().options.action.onClick())

    await waitFor(() => expect(stub.callsTo('POST /chains/restore')).toHaveLength(1))
    expect(stub.callsTo('POST /chains/restore')[0]?.body).toMatchObject({ chain: { id: chainIdFor(VCM.oil), order: 1 }, members: expect.any(Array) })
    await waitFor(() => expect(titles()).toEqual([VCM.ai, VCM.oil, VCM.gaming, VCM.ev]))
    await waitFor(() => expect(headingOf(chainIdFor(VCM.oil))).toHaveFocus())
    expect(within(chainRegion(VCM.oil)).getByRole('link', { name: /^PTT(?!EP)/ })).toBeInTheDocument()

    vi.mocked(toast).mockClear()
    await deleteVia(VCM.ev)
    await waitFor(() => expect(toast).toHaveBeenCalled())
    await waitFor(() => expect(headingOf(chainIdFor(VCM.gaming))).toHaveFocus())
  })

  it('TC-C-1314 (c) deleting the only chain focuses the page heading', async () => {
    const { serverApi } = await import('./cases-helpers')
    const stub = serverApi([], undefined, undefined, [{ id: chainIdFor('Only'), name: 'Only', description: null, order: 0 }])
    await openChains('/chains', stub)

    await deleteVia('Only')

    await waitFor(() => expect(toast).toHaveBeenCalled())
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus())
  })

  it('TC-C-1314 (e) a taken name, (f) a skipped stock and (g) a network error on Undo each say so and change nothing', async () => {
    const stub = vcmServer()
    await openChains('/chains', stub)

    await deleteVia(VCM.gaming)
    await waitFor(() => expect(toast).toHaveBeenCalled())
    const first = lastToast().options.action
    stub.on('POST /chains/restore', () => {
      throw new ApiError(409, { code: 'chain_exists' })
    })
    act(() => first.onClick())
    await waitFor(() => expect(errorToasts()).toContain("Couldn't restore Gaming: another chain now has that name."))
    expect(titles()).toEqual([VCM.ai, VCM.oil, VCM.ev])

    stub.on('POST /chains/restore', () => {
      throw new ApiError(0, { code: 'network_error' })
    })
    act(() => first.onClick())
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(2))
    expect(titles()).toEqual([VCM.ai, VCM.oil, VCM.ev])

    stub.on('POST /chains/restore', () => ({ chain: { id: chainIdFor(VCM.gaming), name: 'Gaming', description: null, order: 2, stockCount: 1, createdAt: '', updatedAt: '' }, members: 1, skipped: 1 }))
    act(() => first.onClick())
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Restored Gaming · 1 stock no longer exists'))
  })

  it('TC-C-1314 (h) a failed delete keeps the chain and shows an alert in the dialog', async () => {
    const stub = vcmServer()
    await openChains('/chains', stub)
    stub.on('DELETE /chains/:id', () => {
      throw new ApiError(500, { code: 'internal' })
    })

    await userEvent.click(menuButtonOf(VCM.oil))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete chain…' }))
    const dialog = await screen.findByRole('alertdialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete chain' }))

    await waitFor(() => expect(within(screen.getByRole('alertdialog')).queryByRole('alert')).not.toBeNull())
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(titles()).toEqual([VCM.ai, VCM.oil, VCM.gaming, VCM.ev])
  })
})
