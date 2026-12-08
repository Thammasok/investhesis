import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { renderApp } from '@/test/render-app'
import { makeStock } from '@/test/stock-fixtures'
import { StubApi } from '@/test/stub-api'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))
beforeEach(() => vi.mocked(toast).mockClear())

// Portfolio currency v1.1 T-008: TC-C-2014 (Add stock), 2024, 2025 on the first-buy card.
type User = ReturnType<typeof userEvent.setup>
type P = { id: string; name: string; description: null; currency: 'USD' | 'THB' | null; transactions: number }
const created = makeStock({ ticker: 'NVDA', name: 'NVIDIA Corporation' })
const P = (id: string, name: string, currency: P['currency']): P => ({ id, name, description: null, currency, transactions: 0 })
const THB = P('p-thb', 'Dime THB', 'THB')
const MAIN = P('p-main', 'Main', null)

async function openNew(portfolios: P[]) {
  const user = userEvent.setup()
  const api = new StubApi({ 'GET /portfolios': { items: portfolios }, 'GET /lists': { items: [] }, 'GET /stocks': { items: [] }, 'POST /stocks': created, [`GET /stocks/${created.id}`]: created })
  renderApp('/stocks/new', api)
  await screen.findByRole('dialog', { name: 'Add stock' })
  return { user, api }
}
const market = (user: User, name: 'US' | 'TH') => user.click(screen.getByRole('radio', { name }))
async function identity(user: User, m: 'US' | 'TH' = 'US') {
  await market(user, m)
  await user.type(screen.getByRole('textbox', { name: /^Ticker/ }), 'NVDA')
  await user.click(screen.getByRole('combobox', { name: /^Exchange/ }))
  await user.click(await screen.findByRole('option', { name: m === 'US' ? 'NASDAQ' : 'SET' }))
  await user.type(screen.getByRole('textbox', { name: /^Company name/ }), 'NVIDIA Corporation')
}
const tick = (user: User) => user.click(screen.getByRole('checkbox', { name: 'I already hold this stock' }))
const trade = async (user: User) => {
  fireEvent.change(screen.getByLabelText(/^Date/), { target: { value: '2026-11-01' } })
  await user.type(screen.getByRole('textbox', { name: /^Shares/ }), '5')
  await user.type(screen.getByRole('textbox', { name: /^Price per share/ }), '200')
}
const select = () => screen.getByRole('combobox', { name: 'Portfolio' })

describe('first buy and the portfolio currency', () => {
  it('TC-C-2014 Add stock has no Cost currency and sends firstBuy without a currency', async () => {
    const { user, api } = await openNew([THB])
    await identity(user)
    await tick(user)
    expect(screen.queryByRole('radiogroup', { name: /currency/i })).not.toBeInTheDocument()
    await trade(user)
    await user.click(screen.getByRole('button', { name: 'Save stock' }))
    await waitFor(() => expect(api.callsTo('POST /stocks')).toHaveLength(1))
    const body = api.callsTo('POST /stocks')[0]!.body as { firstBuy: object }
    expect(JSON.stringify(body)).not.toMatch(/currency|costCurrency/i)
    expect(body.firstBuy).toMatchObject({ portfolioId: 'p-thb' })
  })

  it('TC-C-2024 the card follows the portfolio: THB symbol for Dime THB; Main (unset) blocks Save stock and focuses the select', async () => {
    const { user, api } = await openNew([THB, MAIN])
    await identity(user, 'US')
    await tick(user)
    expect(screen.getAllByText('฿').length).toBeGreaterThan(0)
    await user.click(select())
    await user.click(await screen.findByRole('option', { name: /^Main/ }))
    expect(await screen.findByText(/Set a currency for Main first\./)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Set currency' })).toBeInTheDocument()
    await trade(user)
    await user.click(screen.getByRole('button', { name: 'Save stock' }))
    expect(api.callsTo('POST /stocks')).toHaveLength(0)
    expect(select()).toHaveFocus()
  })

  it('TC-C-2025 with no portfolios the symbol is USD before a market, then the market currency', async () => {
    const { user } = await openNew([])
    await tick(user)
    expect(screen.getAllByText('$').length).toBeGreaterThan(0)
    await market(user, 'TH')
    await waitFor(() => expect(screen.getAllByText('฿').length).toBeGreaterThan(0))
    await market(user, 'US')
    await waitFor(() => expect(screen.queryByText('฿')).not.toBeInTheDocument())
    expect(screen.getAllByText('$').length).toBeGreaterThan(0)
  })

  it('TC-C-2025 with a portfolio picked the symbol follows the portfolio and ignores a market change', async () => {
    const { user } = await openNew([THB])
    await market(user, 'US')
    await tick(user)
    expect(screen.getAllByText('฿').length).toBeGreaterThan(0)
    await market(user, 'TH')
    await market(user, 'US')
    expect(screen.getAllByText('฿').length).toBeGreaterThan(0)
    expect(screen.queryByText('$')).not.toBeInTheDocument()
  })
})
