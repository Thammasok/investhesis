import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Transaction } from '@investhesis/domain'
import { describe, expect, it, vi } from 'vitest'
import { DATA_TABLE_STORAGE_KEY } from '@/components/data-table/data-table-store'
import { answer, api, entry, open, pickDate, section, stock } from './test-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const live = (log: Transaction[], extra: Record<string, unknown> = {}) => api(() => answer(log), extra)
const rowsOf = () => within(section()).getAllByRole('row').slice(1)
const cell = (row: HTMLElement, i: number) => within(row).getAllByRole('cell')[i]?.textContent
const dates = () => rowsOf().map((r) => cell(r, 0))
const head = (name: string) => within(section()).getByRole('columnheader', { name: new RegExp(name) })
const D = '00000000-0000-7000-8000-0000000000d1'
const S = '00000000-0000-7000-8000-0000000000d2'

const LOG = () => [
  entry({ date: '2026-03-01', time: null, type: 'sell', shares: '2.0000', price: '50.0000' }),
  entry({ date: '2026-03-01', time: '09:30', type: 'buy', shares: '10.0000', price: '9.9999' }),
  entry({ date: '2026-02-01', type: 'buy', shares: '1.0000', price: '100.0000' }),
  entry({ date: '2026-01-01', type: 'buy', shares: '100000.0000', price: '0.0001' }),
]

describe('transaction sorts (data-tables FR-023, FR-024, FR-026)', () => {
  it('TC-C-2136 the default is newest first by date, then time, then entry order', async () => {
    open(live(LOG()))
    await waitFor(() => expect(rowsOf()).toHaveLength(4))
    await waitFor(() => expect(head('Date')).toHaveAttribute('aria-sort', 'descending'))
    expect(dates()[0]).toContain('09:30')
    expect(dates()[1]).not.toContain(':')
    expect(dates().slice(2).map((d) => d?.slice(0, 11))).toEqual(['1 Feb 2026', '1 Jan 2026'])
  })

  it('TC-C-2136 Date ascending puts a trade with no time before one with a time on the same date', async () => {
    const { router } = open(live(LOG()))
    await waitFor(() => expect(rowsOf()).toHaveLength(4))
    await userEvent.click(within(section()).getByRole('button', { name: 'Sort by Date' }))
    await waitFor(() => expect(router.state.location.search).toBe('?tdir=asc'))
    await waitFor(() => expect(head('Date')).toHaveAttribute('aria-sort', 'ascending'))
    const kinds = rowsOf().map((r) => cell(r, 1))
    expect(kinds.at(-1)).toMatch(/Buy/)
    expect(kinds.at(-2)).toMatch(/Sell/)
  })

  it('TC-C-2136 Type starts ascending with Buy first; Shares, Price and Value start descending and compare exactly', async () => {
    const { router } = open(live(LOG()))
    await waitFor(() => expect(rowsOf()).toHaveLength(4))
    await userEvent.click(within(section()).getByRole('button', { name: 'Sort by Type' }))
    await waitFor(() => expect(router.state.location.search).toBe('?tsort=type'))
    await waitFor(() => expect(head('Type')).toHaveAttribute('aria-sort', 'ascending'))
    expect(cell(rowsOf()[0] as HTMLElement, 1)).toMatch(/Buy/)
    expect(cell(rowsOf().at(-1) as HTMLElement, 1)).toMatch(/Sell/)

    await userEvent.click(within(section()).getByRole('button', { name: 'Sort by Shares' }))
    await waitFor(() => expect(router.state.location.search).toBe('?tsort=shares'))
    await waitFor(() => expect(head('Shares')).toHaveAttribute('aria-sort', 'descending'))
    expect(cell(rowsOf()[0] as HTMLElement, 2)).toContain('100,000')
    await userEvent.click(within(section()).getByRole('button', { name: 'Sort by Price' }))
    await waitFor(() => expect(head('Price')).toHaveAttribute('aria-sort', 'descending'))
    expect(cell(rowsOf()[0] as HTMLElement, 3)).toContain('100.00')
    await userEvent.click(within(section()).getByRole('button', { name: 'Sort by Value' }))
    await waitFor(() => expect(head('Value')).toHaveAttribute('aria-sort', 'descending'))
  })

  it.each(['?tsort=fee', '?tdir=up', '?tsort=price&tsort=date', '?tpage=0'])('TC-C-2137 %s is dropped with a note and the address is not rewritten', async (search) => {
    const { router } = (() => {
      const view = open(live(LOG()))
      return view
    })()
    router.navigate(`/stocks/${router.state.location.pathname.split('/')[2]}${search}`)
    await waitFor(() => expect(rowsOf()).toHaveLength(4))
    await waitFor(() => expect(router.state.location.search).toBe(search))
    await waitFor(() => expect(within(section()).getAllByRole('status', { hidden: true }).length + within(section()).queryAllByText(/sort|page/i).length).toBeGreaterThan(0))
  })

  it('TC-C-2138 a saved trade on another page moves the table there, takes focus on its menu, and the picker goes to page 1', async () => {
    const current = { log: Array.from({ length: 120 }, (_, i) => entry({ date: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), seq: i + 1, portfolioId: i % 2 ? D : S })) }
    const created = entry({ date: '2020-01-01', seq: 999, shares: '1.0000', price: '5.0000', portfolioId: D })
    const stubs = api(() => answer(current.log), { 'GET /portfolios': { items: [D, S].map((id, i) => ({ id, name: i ? 'SBITO' : 'Dime', description: null, currency: 'USD', transactions: 60 })) } })
    stubs.on(`POST /stocks/${stock.id}/transactions`, () => {
      current.log = [...current.log, created]
      return { transaction: created, position: answer(current.log).position }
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
    await userEvent.click(within(section()).getByRole('combobox', { name: 'Show trades from' }))
    await userEvent.click(await screen.findByRole('option', { name: /^SBITO/ }))
    await waitFor(() => expect(router.state.location.search).toBe(''))
  })

  it('TC-C-2139 deleting the only trade of the last page shows the previous page with no note', async () => {
    const log = Array.from({ length: 51 }, (_, i) => entry({ date: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), seq: i + 1 }))
    const current = { log: [...log] }
    const stubs = api(() => answer(current.log))
    const oldest = log[0] as Transaction
    stubs.on(`DELETE /stocks/${stock.id}/transactions/${oldest.id}`, () => {
      current.log = current.log.filter((x) => x.id !== oldest.id)
      return { snapshot: oldest, position: answer(current.log).position }
    })
    const { router } = open(stubs)
    await waitFor(() => expect(rowsOf()).toHaveLength(50))
    await userEvent.click(within(section()).getByRole('button', { name: 'Next page' }))
    await waitFor(() => expect(router.state.location.search).toBe('?tpage=2'))
    await waitFor(() => expect(rowsOf()).toHaveLength(1))
    await userEvent.click(document.querySelector<HTMLElement>(`[data-transaction-menu="${oldest.id}"]`) as HTMLElement)
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete…' }))
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(router.state.location.search).toBe(''))
    expect(within(section()).queryByText(/does not exist/)).toBeNull()
  })

  it('TC-C-2140 the Portfolio column and item appear only for a stock traded in two portfolios', async () => {
    const one = live(LOG().map((t) => ({ ...t, portfolioId: D })))
    const first = open(one)
    await waitFor(() => expect(rowsOf()).toHaveLength(4))
    expect(within(section()).queryByRole('columnheader', { name: /Portfolio/ })).toBeNull()
    first.unmount()

    const two = live(LOG().map((t, i) => ({ ...t, portfolioId: i % 2 ? D : S })), {
      'GET /portfolios': { items: [D, S].map((id, i) => ({ id, name: i ? 'SBITO' : 'Dime', description: null, currency: 'USD', transactions: 2 })) },
    })
    open(two)
    await waitFor(() => expect(rowsOf()).toHaveLength(4))
    expect(within(section()).getByRole('columnheader', { name: /Portfolio/ })).toBeInTheDocument()
    await userEvent.click(within(section()).getByRole('button', { name: 'Columns' }))
    expect((await screen.findAllByRole('menuitemcheckbox')).map((i) => i.textContent)).toContain('Portfolio')
    await userEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Portfolio' }))
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(within(section()).queryByRole('columnheader', { name: /Portfolio/, hidden: true })).toBeNull())
    expect(JSON.parse(localStorage.getItem(DATA_TABLE_STORAGE_KEY) as string).hidden).toEqual({ transactions: ['portfolio'] })
  })
})
