import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { transactionInput, type PortfolioCurrency } from '@investhesis/domain'
import { describe, expect, it, vi } from 'vitest'
import { answer, api, entry, open, section, stock } from './test-helpers'
import { createBody, patchBody } from './transaction-form-model'
import { pickCurrency } from '@/test/currency'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

// portfolio-currency v1.1 T-006: the trade dialog has no Currency field; the portfolio decides (TC-U-2050..2058).
const USD_ID = '00000000-0000-7000-8000-0000000000aa'
const THB_ID = '00000000-0000-7000-8000-0000000000bb'
const MAIN_ID = '00000000-0000-7000-8000-0000000000cc'
const choice = (id: string, name: string, currency: PortfolioCurrency | null, transactions = 0) => ({ id, name, description: null, currency, transactions })
const DIME = choice(USD_ID, 'Dime', 'USD')
const DIME_THB = choice(THB_ID, 'Dime THB', 'THB')
const MAIN = choice(MAIN_ID, 'Main', null)
const base = `/stocks/${stock.id}/transactions`
const log = (transactions: ReturnType<typeof entry>[] = []) => answer(transactions)

async function openAdd() {
  const add = await waitFor(() => {
    const button = within(section()).getAllByRole('button', { name: /Add (trade|buy)/ })[0]!
    expect(button).not.toHaveAttribute('aria-disabled', 'true')
    return button
  })
  await userEvent.click(add)
  return within(await screen.findByRole('dialog'))
}
const pick = async (d: ReturnType<typeof within>, name: RegExp) => {
  await userEvent.click(d.getByRole('combobox', { name: 'Portfolio' }))
  await userEvent.click(await screen.findByRole('option', { name }))
}
const fill = async (d: ReturnType<typeof within>, shares = '5', price = '4100') => {
  await userEvent.type(d.getByLabelText('Shares'), shares)
  await userEvent.type(d.getByLabelText('Price per share'), price)
}

describe('trade dialog: the portfolio decides the currency', () => {
  it('TC-U-2050 the dialog has no Currency field; options read name · currency', async () => {
    open(api(log(), { 'GET /portfolios': { items: [DIME, DIME_THB] } }))
    const d = await openAdd()
    expect(d.queryByRole('combobox', { name: 'Currency' })).not.toBeInTheDocument()
    expect(d.queryByText('Currency')).not.toBeInTheDocument()
    await userEvent.click(d.getByRole('combobox', { name: 'Portfolio' }))
    expect(await screen.findByRole('option', { name: 'Dime · USD' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Dime THB · THB' })).toBeInTheDocument()
  })

  it('TC-U-2051 the symbol and the preview follow the picked portfolio', async () => {
    open(api(log(), { 'GET /portfolios': { items: [DIME, DIME_THB] } }))
    const d = await openAdd()
    await fill(d)
    await pick(d, /^Dime THB/)
    expect(d.getAllByText('฿').length).toBeGreaterThan(0)
    expect(await d.findByText(/After this buy in Dime THB: 5 shares · avg ฿4,100/)).toBeInTheDocument()
    await pick(d, /^Dime ·/)
    expect(d.queryByText('฿')).not.toBeInTheDocument()
    expect(await d.findByText(/After this buy in Dime: 5 shares · avg \$4,100/)).toBeInTheDocument()
  })

  it('TC-U-2052 a portfolio with no currency blocks the save and offers Set currency', async () => {
    const stubs = api(log(), { 'GET /portfolios': { items: [MAIN, DIME] } })
    open(stubs)
    const d = await openAdd()
    await fill(d)
    expect(await d.findByText('Set a currency for Main first.')).toBeInTheDocument()
    expect(d.getByRole('button', { name: 'Set currency' })).toBeInTheDocument()
    expect(d.queryByText('$')).not.toBeInTheDocument()
    expect(d.queryByText('฿')).not.toBeInTheDocument()
    expect(d.queryByRole('status')).toHaveTextContent('')
    await userEvent.click(d.getByRole('button', { name: 'Add trade' }))
    expect(stubs.callsTo(`POST ${base}`)).toHaveLength(0)
    expect(d.getByRole('combobox', { name: 'Portfolio' })).toHaveFocus()
  })

  it('TC-U-2053 a portfolio in another currency than the log is flagged on pick', async () => {
    const stubs = api(log([entry({ portfolioId: USD_ID, currency: 'USD' })]), { 'GET /portfolios': { items: [DIME, DIME_THB] } })
    open(stubs)
    const d = await openAdd()
    await fill(d)
    await pick(d, /^Dime THB/)
    expect(await d.findByText(/This stock's trades are in USD; Dime THB uses THB\. Pick a USD portfolio\./)).toBeInTheDocument()
    await userEvent.click(d.getByRole('button', { name: 'Add trade' }))
    expect(stubs.callsTo(`POST ${base}`)).toHaveLength(0)
  })

  it('TC-U-2054 Set currency keeps the typed trade and returns focus to the Portfolio select', async () => {
    const portfolios = { items: [MAIN] as ReturnType<typeof choice>[] }
    const stubs = api(log(), { 'GET /portfolios': () => portfolios })
    stubs.on(`PATCH /portfolios/${MAIN_ID}`, (request: { body?: unknown }) => {
      portfolios.items = [{ ...MAIN, currency: (request.body as { currency: PortfolioCurrency }).currency }]
      return portfolios.items[0]
    })
    open(stubs)
    const d = await openAdd()
    await fill(d)
    await userEvent.click(d.getByRole('button', { name: 'Set currency' }))
    const nested = within(await screen.findByRole('dialog', { name: 'Edit portfolio' }))
    await pickCurrency(nested, 'THB')
    await userEvent.click(nested.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit portfolio' })).not.toBeInTheDocument())
    await waitFor(() => expect(d.queryByText('Set a currency for Main first.')).not.toBeInTheDocument())
    expect(d.getByRole('textbox', { name: 'Shares' })).toHaveValue('5')
    expect(d.getByRole('textbox', { name: 'Price per share' })).toHaveValue('4100')
    expect(d.getByRole('combobox', { name: 'Portfolio' })).toHaveFocus()
    expect(d.getAllByText('฿').length).toBeGreaterThan(0)
  })

  it('TC-U-2055 create and patch bodies carry no currency', () => {
    const input = transactionInput({ today: '2026-12-08' }).parse({ type: 'buy', date: '2026-12-01', shares: '5', price: '10' })
    expect(createBody(input, USD_ID)).not.toHaveProperty('currency')
    const stored = entry({ portfolioId: USD_ID, date: '2026-12-02' })
    const patch = patchBody(input, stored, THB_ID)
    expect(patch).not.toHaveProperty('currency')
    expect(patch).toHaveProperty('portfolioId', THB_ID)
  })

  it('TC-U-2056 editing keeps the trade’s own currency and a move shows no problem', async () => {
    const e = entry({ portfolioId: USD_ID, currency: 'USD' })
    const stubs = api(log([e]), { 'GET /portfolios': { items: [DIME, DIME_THB] } })
    stubs.on(`PATCH ${base}/${e.id}`, () => ({ transaction: { ...e, portfolioId: THB_ID }, position: answer([e]).position }))
    open(stubs)
    const menu = await waitFor(() => {
      const found = document.querySelector<HTMLElement>(`[data-transaction-menu="${e.id}"]`)
      expect(found).not.toBeNull()
      return found!
    })
    await userEvent.click(menu)
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }))
    const d = within(await screen.findByRole('dialog'))
    await pick(d, /^Dime THB/)
    expect(d.getAllByText('$').length).toBeGreaterThan(0)
    expect(d.queryByText('฿')).not.toBeInTheDocument()
    expect(d.queryByText(/This stock's trades are in/)).not.toBeInTheDocument()
    await userEvent.click(d.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(stubs.callsTo(`PATCH ${base}/${e.id}`)).toHaveLength(1))
    expect(stubs.callsTo(`PATCH ${base}/${e.id}`)[0]!.body).toEqual({ portfolioId: THB_ID })
  })

  it('TC-U-2058 with no portfolios the hint names the stock’s currency and the symbol follows it', async () => {
    open(api(log(), { 'GET /portfolios': { items: [] }, [`GET /stocks/${stock.id}`]: { ...stock, market: 'TH', currency: 'THB' }, 'GET /stocks': { items: [{ ...stock, market: 'TH', currency: 'THB' }] } }))
    const d = await openAdd()
    expect(d.getByRole('combobox', { name: 'Portfolio' })).toHaveTextContent('Main (new)')
    expect(d.getByText(/in THB \(this stock's currency\)/)).toBeInTheDocument()
    expect(d.getAllByText('฿').length).toBeGreaterThan(0)
  })
})
