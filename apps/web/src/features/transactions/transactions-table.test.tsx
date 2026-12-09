import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Transaction } from '@investhesis/domain'
import { describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { DATA_TABLE_STORAGE_KEY } from '@/components/data-table/data-table-store'
import { mediaAt } from '@/test/media'
import { answer, api, entry, open, pickDate, section, stock } from './test-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const base = `/stocks/${stock.id}/transactions`
const D = '00000000-0000-7000-8000-0000000000d1'
const S = '00000000-0000-7000-8000-0000000000d2'
/** `n` trades, one a day from 2026-01-01 (seq = day), so the newest is the last one made. */
const trades = (n: number, over: (i: number) => Partial<Transaction> = () => ({})): Transaction[] =>
  Array.from({ length: n }, (_, i) => {
    const date = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10)
    return entry({ date, seq: i + 1, ...over(i) })
  })
const live = (initial: Transaction[], extra: Record<string, unknown> = {}) => {
  const log = { current: [...initial] }
  return { log, stubs: api(() => answer(log.current), extra) }
}
const rowsOf = () => within(section()).getAllByRole('row').slice(1)
const head = (name: string) => within(section()).getByRole('columnheader', { name: new RegExp(name) })
const menuOf = (id: string) => document.querySelector<HTMLElement>(`[data-transaction-menu="${id}"]`)
const reads = (stubs: ReturnType<typeof api>) => stubs.calls.filter((c) => c.path !== '/me').length

describe('the trade table on the data table (data-tables FR-022..FR-026)', () => {
  it('TC-U-2165 a table, not a stacked list, on a phone, with the date pinned', async () => {
    vi.stubGlobal('matchMedia', mediaAt(360))
    const { stubs } = live(trades(3))
    const { container } = open(stubs)
    await waitFor(() => expect(rowsOf()).toHaveLength(3))
    expect(container.querySelectorAll('ul.sm\\:hidden li')).toHaveLength(0)
    expect(head('Date').style.position).toBe('sticky')
    expect(head('Date').style.insetInlineStart).toBe('0px')
    expect(head('Type').style.position).toBe('')
  })

  it('TC-U-2160 the default order is newest first and writes nothing; a sort header writes tsort and sends no request', async () => {
    const { stubs } = live(trades(3, (i) => ({ price: `${(i + 1) * 10}.0000` })))
    const { router } = open(stubs)
    await waitFor(() => expect(rowsOf()).toHaveLength(3))
    await waitFor(() => expect(head('Date')).toHaveAttribute('aria-sort', 'descending'))
    expect(router.state.location.search).toBe('')
    const before = reads(stubs)
    await userEvent.click(within(section()).getByRole('button', { name: 'Sort by Price' }))
    await waitFor(() => expect(router.state.location.search).toBe('?tsort=price'))
    await waitFor(() => expect(head('Price')).toHaveAttribute('aria-sort', 'descending'))
    await waitFor(() => expect(within(rowsOf()[0] as HTMLElement).getAllByRole('cell')[3]?.textContent).toBe('$30.00'))
    await userEvent.click(within(section()).getByRole('button', { name: 'Sort by Type' }))
    await waitFor(() => expect(router.state.location.search).toBe('?tsort=type'))
    await waitFor(() => expect(head('Type')).toHaveAttribute('aria-sort', 'ascending'))
    expect(reads(stubs)).toBe(before)
  })

  it('TC-U-2144 120 trades page 50 a time with tpage in the address, and no request', async () => {
    const { stubs } = live(trades(120))
    const { router } = open(stubs)
    await waitFor(() => expect(rowsOf()).toHaveLength(50))
    expect(within(section()).getByText('1–50 of 120')).toBeInTheDocument()
    const before = reads(stubs)
    await userEvent.click(within(section()).getByRole('button', { name: 'Last page' }))
    await waitFor(() => expect(router.state.location.search).toBe('?tpage=3'))
    await waitFor(() => expect(rowsOf()).toHaveLength(20))
    expect(reads(stubs)).toBe(before)
  })

  it('TC-U-2166 picking a portfolio goes back to page 1', async () => {
    const log = trades(120, (i) => ({ portfolioId: i % 2 === 0 ? D : S }))
    const { stubs } = live(log, { 'GET /portfolios': { items: [D, S].map((id, i) => ({ id, name: i === 0 ? 'Dime' : 'SBITO', description: null, currency: 'USD', transactions: 60 })) } })
    const { router } = open(stubs)
    await waitFor(() => expect(rowsOf()).toHaveLength(50))
    await userEvent.click(within(section()).getByRole('button', { name: 'Next page' }))
    await waitFor(() => expect(router.state.location.search).toBe('?tpage=2'))
    await waitFor(() => expect(within(section()).getByText('51–100 of 120')).toBeInTheDocument())
    await userEvent.click(within(section()).getByRole('combobox', { name: 'Show trades from' }))
    await userEvent.click(await screen.findByRole('option', { name: /^SBITO/ }))
    await waitFor(() => expect(router.state.location.search).toBe(''))
    await waitFor(() => expect(within(section()).getByText('1–50 of 60')).toBeInTheDocument())
  })

  it('TC-U-2167 a saved trade that sorts onto another page moves the table there and takes focus', async () => {
    const { log, stubs } = live(trades(120))
    const created = entry({ date: '2020-01-01', seq: 999, shares: '1.0000', price: '5.0000' })
    stubs.on(`POST ${base}`, () => {
      log.current = [...log.current, created]
      return { transaction: created, position: answer(log.current).position }
    })
    const { router } = open(stubs)
    await waitFor(() => expect(rowsOf()).toHaveLength(50))
    await userEvent.click(within(section()).getAllByRole('button', { name: /Add (trade|buy)/ })[0] as HTMLElement)
    const d = within(await screen.findByRole('dialog'))
    await pickDate(d, '2020-01-01')
    await userEvent.type(d.getByLabelText('Shares'), '1')
    await userEvent.type(d.getByLabelText('Price per share'), '5')
    await userEvent.click(d.getByRole('button', { name: 'Add trade' }))
    await waitFor(() => expect(router.state.location.search).toBe('?tpage=3'), { timeout: 4000 })
    await waitFor(() => expect(document.activeElement?.getAttribute('data-transaction-menu')).toBe(created.id), { timeout: 4000 })
  })

  it('TC-U-2168 deleting the only trade of the last page follows the address with no note and focuses the last row before it', async () => {
    const log0 = trades(51)
    const { log, stubs } = live(log0)
    const oldest = log0[0] as Transaction // the last row of the newest-first list
    stubs.on(`DELETE ${base}/${oldest.id}`, () => {
      log.current = log.current.filter((x) => x.id !== oldest.id)
      return { snapshot: oldest, position: answer(log.current).position }
    })
    const { router } = open(stubs)
    await waitFor(() => expect(rowsOf()).toHaveLength(50))
    await userEvent.click(within(section()).getByRole('button', { name: 'Next page' }))
    await waitFor(() => expect(router.state.location.search).toBe('?tpage=2'))
    await waitFor(() => expect(rowsOf()).toHaveLength(1))
    await userEvent.click(menuOf(oldest.id) as HTMLElement)
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete…' }))
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Trade deleted', expect.objectContaining({ duration: 5000 })))
    await waitFor(() => expect(router.state.location.search).toBe(''))
    expect(within(section()).queryByText(/does not exist/)).toBeNull()
    const previous = (log0[1] as Transaction).id // the trade now last on page 1
    await waitFor(() => expect(document.activeElement?.getAttribute('data-transaction-menu')).toBe(previous))
  })

  it('TC-U-2129 the Columns menu hides a column per device and leaves the address alone', async () => {
    const { stubs } = live(trades(3, () => ({ fee: '1.0000', note: 'hello' })))
    const { router } = open(stubs)
    await waitFor(() => expect(rowsOf()).toHaveLength(3))
    await userEvent.click(within(section()).getByRole('button', { name: 'Columns' }))
    const menu = await screen.findByRole('menu')
    expect(within(menu).getAllByRole('menuitemcheckbox').map((i) => i.textContent)).toEqual(['Type', 'Shares', 'Price', 'Fee', 'Value', 'Note'])
    await userEvent.click(within(menu).getByRole('menuitemcheckbox', { name: 'Note' }))
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(within(section()).queryByRole('columnheader', { name: /Note/, hidden: true })).toBeNull())
    expect(router.state.location.search).toBe('')
    expect(JSON.parse(localStorage.getItem(DATA_TABLE_STORAGE_KEY) as string).hidden).toEqual({ transactions: ['note'] })
  })
})
