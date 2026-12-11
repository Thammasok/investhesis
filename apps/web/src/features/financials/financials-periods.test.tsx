import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import type { FinancialsRead } from './types'
import { adbeFinancials } from '@/test/financials-fixtures'
import { renderApp } from '@/test/render-app'
import { makeStock } from '@/test/stock-fixtures'
import { StubApi } from '@/test/stub-api'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const stock = makeStock({ ticker: 'ADBE', name: 'Adobe Inc.' })
const FIN = `GET /stocks/${stock.id}/financials`
const PERIODS = `/stocks/${stock.id}/financials/periods`

/** A stub that keeps the figures in memory: a delete drops the income annual column, a restore brings the original back. */
function server() {
  const original = adbeFinancials()
  let read: FinancialsRead = structuredClone(original)
  const dropped = (id: string) => {
    const block = read.statements.income.annual
    const index = block.periods.findIndex((p) => p.id === id)
    const period = block.periods[index]
    block.periods.splice(index, 1)
    for (const column of Object.values(block.values)) column.splice(index, 1)
    return period
  }
  const stub = new StubApi({
    [`GET /stocks/${stock.id}`]: stock,
    [`GET /stocks/${stock.id}/theses`]: { items: [] },
    'GET /lists': { items: [] },
    'GET /stocks': { items: [stock] },
    [FIN]: () => structuredClone(read),
    [`DELETE ${PERIODS}/:pid`]: (request: { params?: Record<string, string> }) => {
      const id = request.params?.['pid'] ?? ''
      const period = dropped(id)
      return { snapshot: { ...period, stockId: stock.id, statement: 'income', frequency: 'annual', values: {} } }
    },
    [`POST ${PERIODS}/restore`]: (request: { body: unknown }) => {
      read = structuredClone(original)
      return (request.body as { entry: unknown }).entry
    },
    [`POST ${PERIODS}`]: (request: { body: Record<string, unknown> }) => ({ id: 'new-1', stockId: stock.id, ...request.body }),
    [`PATCH ${PERIODS}/:pid`]: (request: { params?: Record<string, string> }) => ({ id: request.params?.['pid'] }),
  })
  return stub
}

const panel = () => document.getElementById(screen.getByRole('tab', { name: 'Financials' }).getAttribute('aria-controls') as string) as HTMLElement
const open = async (stub = server()) => {
  renderApp(`/stocks/${stock.id}?tab=financials`, stub)
  await screen.findByRole('heading', { level: 1, name: /ADBE/ })
  await within(panel()).findByRole('region')
  return stub
}
const menuOf = (name: string) => within(panel()).getByRole('button', { name: `Actions for ${name}` })

beforeEach(() => vi.mocked(toast).mockClear())

describe('Financials period dialogs', () => {
  it('TC-U-2637: the search keeps ancestors visible in the Edit dialog', async () => {
    const user = userEvent.setup()
    await open()
    await user.click(within(panel()).getByRole('button', { name: 'Balance sheet' }))
    await user.click((await within(panel()).findAllByRole('button', { name: /^Actions for .* annual balance sheet$/ }))[1] as HTMLElement)
    await user.click(await screen.findByRole('menuitem', { name: 'Edit period' }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit period' })
    expect(within(dialog).getByText('Balance sheet')).toBeInTheDocument()
    const all = within(dialog).getAllByRole('textbox').length
    await user.type(within(dialog).getByRole('searchbox', { name: 'Find a line item' }), 'Goodwill')
    await waitFor(() => expect(within(dialog).getAllByRole('textbox').length).toBeLessThan(all))
    expect(within(dialog).getByLabelText('Total Assets')).toBeInTheDocument()
    expect(within(dialog).getAllByLabelText(/^Goodwill/).length).toBeGreaterThan(0)
    expect(within(dialog).queryByLabelText('Total Liabilities Net Minority Interest')).not.toBeInTheDocument()
    await user.clear(within(dialog).getByRole('searchbox', { name: 'Find a line item' }))
    await user.type(within(dialog).getByRole('searchbox', { name: 'Find a line item' }), 'zzzz')
    expect(await within(dialog).findByText('No line item matches')).toBeInTheDocument()
  })

  it('TC-U-2638: a TTM column that is already there is disabled with its reason', async () => {
    const user = userEvent.setup()
    await open()
    await user.click(within(panel()).getByRole('button', { name: 'Add period' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add period' })
    const ttm = within(dialog).getByRole('radio', { name: 'TTM' })
    expect(ttm).toBeDisabled()
    expect(within(dialog).getByText('This statement already has a TTM column')).toBeInTheDocument()
    // Each statement has its own TTM state: the balance sheet has none.
    await user.click(within(dialog).getByRole('radio', { name: 'Balance sheet' }))
    expect(within(dialog).getByRole('radio', { name: 'TTM' })).toBeEnabled()
  })

  it('TC-U-2636: a taken date is refused before sending, then Add posts the typed values and focuses the new menu', async () => {
    const user = userEvent.setup()
    const stub = await open()
    await user.click(within(panel()).getByRole('button', { name: 'Add period' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add period' })
    await user.type(within(dialog).getByLabelText('Period end date'), '2025-11-30')
    await user.type(within(dialog).getByLabelText('Total Revenue'), '123.5')
    await user.click(within(dialog).getByRole('button', { name: 'Add period' }))
    expect(await within(dialog).findByText('2025-11-30 is already there. Edit it instead.')).toBeInTheDocument()
    expect(stub.callsTo(`POST ${PERIODS}`)).toHaveLength(0)
    const date = within(dialog).getByLabelText('Period end date')
    await user.clear(date)
    await user.type(date, '2026-01-31')
    await user.click(within(dialog).getByRole('button', { name: 'Add period' }))
    await waitFor(() => expect(stub.callsTo(`POST ${PERIODS}`)).toHaveLength(1))
    expect(stub.callsTo(`POST ${PERIODS}`)[0]?.body).toEqual({ statement: 'income', frequency: 'annual', ttm: false, periodEnd: '2026-01-31', currency: 'USD', values: { totalRevenue: '123.5' } })
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Period added'))
  })

  it('TC-U-2636: Edit sends only the changed value and null for an emptied one', async () => {
    const user = userEvent.setup()
    const stub = await open()
    await user.click(menuOf('2024-11-30 annual income statement'))
    await user.click(await screen.findByRole('menuitem', { name: 'Edit period' }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit period' })
    const revenue = within(dialog).getByLabelText('Total Revenue')
    const cost = within(dialog).getByLabelText('Cost of Revenue')
    expect(revenue).toHaveValue('21505000000')
    await user.clear(revenue)
    await user.type(revenue, '21505000001')
    await user.clear(cost)
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(stub.callsTo(`PATCH ${PERIODS}/:pid`)).toHaveLength(0))
    const call = stub.calls.find((c) => c.method === 'PATCH')
    expect(call?.path).toBe(`${PERIODS}/income-annual-2024-11-30`)
    expect(call?.body).toEqual({ values: { totalRevenue: '21505000001', costOfRevenue: null } })
  })

  it('TC-U-2639: delete the middle period, focus moves to the next menu, Undo restores with the snapshot', async () => {
    const user = userEvent.setup()
    const stub = await open()
    await user.click(menuOf('2024-11-30 annual income statement'))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete period' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText('Delete the 2024-11-30 annual income statement?')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus()
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Period deleted', expect.objectContaining({ duration: 5000 })))
    await waitFor(() => expect(document.activeElement).toHaveAttribute('data-period-menu', 'income-annual-2023-11-30'))
    expect(within(panel()).queryByText('2024-11-30')).not.toBeInTheDocument()
    const options = vi.mocked(toast).mock.calls[0]?.[1] as unknown as { action: { onClick: () => void } }
    options.action.onClick()
    await waitFor(() => expect(stub.callsTo(`POST ${PERIODS}/restore`)).toHaveLength(1))
    expect(stub.callsTo(`POST ${PERIODS}/restore`)[0]?.body).toMatchObject({ entry: { id: 'income-annual-2024-11-30' } })
    expect(stub.calls.map((c) => c.method + ' ' + c.path).filter((c) => c.includes('/periods'))).toEqual([`DELETE ${PERIODS}/income-annual-2024-11-30`, `POST ${PERIODS}/restore`])
    await waitFor(() => expect(within(panel()).getByText('2024-11-30')).toBeInTheDocument())
  })

  it('TC-U-2639: the Delete stock dialog names the financial periods, opened from the Overview tab', async () => {
    const user = userEvent.setup()
    const read = adbeFinancials()
    let total = 0
    for (const statement of Object.values(read.statements)) total += statement.annual.periods.length + statement.quarterly.periods.length
    renderApp(`/stocks/${stock.id}`, server())
    await screen.findByRole('heading', { level: 1, name: /ADBE/ })
    await waitFor(() => expect(within(panel()).getByRole('region')).toBeInTheDocument())
    await user.click(await screen.findByRole('button', { name: 'More actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Delete ADBE?' })
    expect(dialog.textContent).toContain(`This also deletes its ${total} financial periods.`)
  })
})
