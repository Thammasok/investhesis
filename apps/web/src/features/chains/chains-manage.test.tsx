import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Stock } from '@/features/stocks/types'
import { chainIdFor, makeStock } from '@/test/stock-fixtures'
import { inChain, menuButtonOf, openChains, serverApi } from './cases-helpers'
import { canvas } from './graph-cases-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))
beforeEach(() => vi.clearAllMocks())

const mk = (names: string[]): Stock[] => names.flatMap((n, i) => inChain(n, `T${i}`, 1))
const headingOf = (id: string) => document.querySelector<HTMLElement>(`[data-chain-heading="${id}"]`)
const chainDialog = () => screen.findByRole('dialog')
const menuItem = async (chain: string, item: string) => {
  await userEvent.click(menuButtonOf(chain))
  await userEvent.click(await screen.findByRole('menuitem', { name: item }))
}

describe('manage chains on the chains page', () => {
  it('TC-U-1372 New chain creates and focuses the new heading', async () => {
    const stub = serverApi(mk(['x', 'y']))
    await openChains('/chains', stub)
    await userEvent.click(screen.getByRole('button', { name: 'New chain' }))
    const dialog = await chainDialog()
    expect(dialog).toHaveAccessibleName('New chain')
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'EV Batteries')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create' }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Created EV Batteries'))
    expect(stub.callsTo('POST /chains')).toHaveLength(1)
    expect(stub.callsTo('POST /chains')[0]?.body).toEqual({ name: 'EV Batteries' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const created = stub.chainRows().at(-1)!
    await waitFor(() => expect(headingOf(created.id)).toHaveFocus())
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['x', 'y', 'EV Batteries'])
  })

  it('TC-U-1373 Create with a taken name shows Open it', async () => {
    const stub = serverApi(mk(['x', 'AI & Semis']))
    await openChains('/chains', stub)
    await userEvent.click(screen.getByRole('button', { name: 'New chain' }))
    const dialog = await chainDialog()
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'ai & semis')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create' }))
    expect(await within(dialog).findByText(/A chain named "AI & Semis" already exists\./)).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Open it' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(headingOf(chainIdFor('AI & Semis'))).toHaveFocus())
  })

  it('TC-U-1374 Edit to another chain\'s name goes through the merge step', async () => {
    const a = (position: 'Upstream' | null) => ({ chainId: chainIdFor('AI semis'), name: 'AI semis', order: 0, position })
    const b = (position: 'Upstream' | null) => ({ chainId: chainIdFor('AI & Semis'), name: 'AI & Semis', order: 1, position })
    const stocks = [
      makeStock({ ticker: 'A1', chains: [a('Upstream')] }),
      makeStock({ ticker: 'A2', chains: [a('Upstream')] }),
      makeStock({ ticker: 'BOTH', chains: [a('Upstream'), b(null)] }),
      ...Array.from({ length: 11 }, (_, i) => makeStock({ ticker: `B${i}`, chains: [b('Upstream')] })),
    ]
    const stub = serverApi(stocks)
    await openChains('/chains', stub)
    await menuItem('AI semis', 'Edit chain')
    const dialog = await chainDialog()
    const input = within(dialog).getByRole('textbox', { name: 'Name' })
    await userEvent.clear(input)
    await userEvent.type(input, 'AI & Semis')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await within(dialog).findByRole('heading', { name: 'Merge into "AI & Semis"?' })).toBeInTheDocument()
    expect(stub.callsTo('PATCH /chains/' + chainIdFor('AI semis'))).toHaveLength(0)
    expect(dialog).toHaveTextContent('"AI semis" (3 stocks) and "AI & Semis" (12 stocks) will become one chain named "AI & Semis".')
    expect(dialog).toHaveTextContent('1 stock is in both')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Merge 14 stocks' }))
    await waitFor(() => expect(stub.callsTo('PATCH /chains/' + chainIdFor('AI semis'))).toHaveLength(1))
    expect(stub.callsTo('PATCH /chains/' + chainIdFor('AI semis'))[0]?.body).toEqual({ name: 'AI & Semis', merge: true })
    await waitFor(() => expect(headingOf(chainIdFor('AI & Semis'))).toHaveFocus())
  })

  it('TC-U-1375 Move up and down, disabled at the ends, announced', async () => {
    const stub = serverApi(mk(['x', 'y', 'z']))
    await openChains('/chains', stub)
    await userEvent.click(menuButtonOf('x'))
    const first = await screen.findByRole('menuitem', { name: 'Move up' })
    expect(first).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('menuitem', { name: 'Move down' })).not.toHaveAttribute('aria-disabled', 'true')
    await userEvent.keyboard('{Escape}')
    await menuItem('y', 'Move up')
    await waitFor(() => expect(stub.callsTo('POST /chains/' + chainIdFor('y') + '/move')).toHaveLength(1))
    expect(stub.callsTo('POST /chains/' + chainIdFor('y') + '/move')[0]?.body).toEqual({ direction: 'up' })
    await waitFor(() => expect(screen.getByText('y moved to 1 of 3')).toBeInTheDocument())
    expect(screen.getByText('y moved to 1 of 3').closest('[aria-live="polite"]')).not.toBeNull()
    await waitFor(() => expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['y', 'x', 'z']))
    await waitFor(() => expect(menuButtonOf('y')).toHaveFocus())
  })

  it('TC-U-1376 Delete with Undo', async () => {
    const stub = serverApi(mk(['x', 'y', 'z']))
    await openChains('/chains', stub)
    await menuItem('y', 'Delete chain…')
    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus()
    expect(dialog).toHaveTextContent('Delete "y"?')
    expect(dialog).toHaveTextContent('1 stock will leave this chain.')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete chain' }))
    await waitFor(() => expect(stub.callsTo('DELETE /chains/' + chainIdFor('y'))).toHaveLength(1))
    await waitFor(() => expect(toast).toHaveBeenCalled())
    const [text, options] = vi.mocked(toast).mock.calls[0] as unknown as [string, { duration: number; action: { label: string; onClick: () => void } }]
    expect(text).toBe('Deleted y · 1 stock left it')
    expect(options.duration).toBe(5000)
    expect(options.action.label).toBe('Undo')
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    await waitFor(() => expect(headingOf(chainIdFor('z'))).toHaveFocus())
    expect(screen.queryByRole('region', { name: 'y' })).toBeNull()

    act(() => options.action.onClick())
    await waitFor(() => expect(stub.callsTo('POST /chains/restore')).toHaveLength(1))
    const body = stub.callsTo('POST /chains/restore')[0]?.body as { chain: { id: string; name: string }; members: unknown[] }
    expect(body.chain).toMatchObject({ id: chainIdFor('y'), name: 'y', order: 1 })
    expect(body.members).toHaveLength(1)
    await waitFor(() => expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['x', 'y', 'z']))
  })

  it('TC-U-1377 Graph selects by id, falls back to an old key, and follows delete', async () => {
    const stocks = [...inChain('AI & Semis', 'A', 1), ...inChain('Banks', 'B', 1)]
    const bId = chainIdFor('Banks')
    const first = await openChains(`/chains?view=graph&chain=${bId}`, serverApi(stocks))
    await canvas('Banks')
    first.unmount()

    const second = await openChains('/chains?view=graph&chain=ai%20%26%20semis', serverApi(stocks))
    await canvas('AI & Semis')
    expect(screen.queryByText(/The chosen chain is not in this view/)).toBeNull()
    second.unmount()

    const { router } = await openChains(`/chains?view=graph&chain=${bId}`, serverApi(stocks))
    await canvas('Banks')
    await menuItem('Banks', 'Delete chain…')
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete chain' }))
    await canvas('AI & Semis')
    await waitFor(() => expect(router.state.location.search).toBe('?view=graph'))
    expect(screen.queryByText(/The chosen chain is not in this view/)).toBeNull()
  })
})
