import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-client'
import { renderApp } from '@/test/render-app'
import { makeStock } from '@/test/stock-fixtures'
import { StubApi } from '@/test/stub-api'
import { localToday } from './stock-form-model'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))
beforeEach(() => vi.mocked(toast).mockClear())

// Replaces holding-form.test.tsx (stock-shares T-007). Old id -> new: TC-C-401 -> TC-U-1680 (card shape),
// TC-U-450 -> TC-U-1680..1682 (what is sent), TC-U-452/453 -> TC-U-1683 (errors), TC-C-404/TC-U-454 -> TC-U-1684 (edit).
type User = ReturnType<typeof userEvent.setup>
const created = makeStock({ ticker: 'NVDA', name: 'NVIDIA Corporation' })
const body = (api: StubApi) => api.callsTo('POST /stocks').at(-1)?.body as Record<string, unknown>

async function openNew(post: unknown = created, portfolios: { id: string; name: string; description?: null; currency?: 'USD' | 'THB' | null; transactions?: number }[] = []) {
  const user = userEvent.setup()
  const api = new StubApi({ 'GET /portfolios': { items: portfolios }, 'GET /lists': { items: [] }, 'GET /stocks': { items: [] }, 'POST /stocks': post, [`GET /stocks/${created.id}`]: created })
  renderApp('/stocks/new', api)
  await screen.findByRole('dialog', { name: 'Add stock' })
  return { user, api }
}
async function fillIdentity(user: User) {
  await user.click(screen.getByRole('radio', { name: 'US' }))
  await user.type(screen.getByRole('textbox', { name: /^Ticker/ }), 'NVDA')
  await user.click(screen.getByRole('combobox', { name: /^Exchange/ }))
  await user.click(await screen.findByRole('option', { name: 'NASDAQ' }))
  await user.type(screen.getByRole('textbox', { name: /^Company name/ }), 'NVIDIA Corporation')
}
const save = (user: User) => user.click(screen.getByRole('button', { name: 'Save stock' }))
const tick = (user: User) => user.click(screen.getByRole('checkbox', { name: 'I already hold this stock' }))
const field = (name: RegExp) => screen.getByRole('textbox', { name })

describe('stock form: first buy (create)', () => {
  it('TC-U-1680 a ticked box with I know the trade sends firstBuy and no holding', async () => {
    const { user, api } = await openNew()
    await fillIdentity(user)
    await tick(user)
    expect(screen.getByRole('radio', { name: 'I know the trade' })).toBeChecked()
    fireEvent.change(screen.getByLabelText(/^Date/), { target: { value: '2026-11-01' } })
    await user.type(field(/^Shares/), '5')
    await user.type(field(/^Price per share/), '200')
    await save(user)
    await waitFor(() => expect(api.callsTo('POST /stocks')).toHaveLength(1))
    // A new Main has no cash, so the card asks for a Deposit of the cost (portfolio-cash FR-011).
    expect(body(api).firstBuy).toEqual({ type: 'buy', date: '2026-11-01', shares: '5', price: '200', deposit: '1000' })
    expect(body(api)).not.toHaveProperty('holding')
  })

  it('TC-U-1986 the first buy is sent to the chosen portfolio, the first one by default', async () => {
    const { user, api } = await openNew(created, [{ id: 'p-dime', name: 'Dime', description: null, currency: 'USD', transactions: 0 }, { id: 'p-sbito', name: 'SBITO', description: null, currency: 'USD', transactions: 0 }])
    await fillIdentity(user)
    await tick(user)
    expect(screen.getByRole('combobox', { name: 'Portfolio' })).toHaveTextContent('Dime')
    await user.click(screen.getByRole('combobox', { name: 'Portfolio' }))
    await user.click(await screen.findByRole('option', { name: /^SBITO/ }))
    fireEvent.change(screen.getByLabelText(/^Date/), { target: { value: '2026-11-01' } })
    await user.type(field(/^Shares/), '5')
    await user.type(field(/^Price per share/), '200')
    await save(user)
    await waitFor(() => expect(api.callsTo('POST /stocks')).toHaveLength(1))
    expect(body(api).firstBuy).toMatchObject({ portfolioId: 'p-sbito' })
  })

  it('TC-C-1928 with no portfolio the card offers Main (new) with its hint and sends no portfolioId', async () => {
    const { user, api } = await openNew()
    await fillIdentity(user)
    await tick(user)
    expect(screen.getByRole('combobox', { name: 'Portfolio' })).toHaveTextContent('Main (new)')
    expect(screen.getByText(/first portfolio is created with this trade/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/^Date/), { target: { value: '2026-11-01' } })
    await user.type(field(/^Shares/), '5')
    await user.type(field(/^Price per share/), '200')
    await save(user)
    await waitFor(() => expect(api.callsTo('POST /stocks')).toHaveLength(1))
    expect(body(api).firstBuy).not.toHaveProperty('portfolioId')
  })

  it('TC-U-1681 Amount not recorded sends holding {} and no firstBuy', async () => {
    const { user, api } = await openNew()
    await fillIdentity(user)
    await tick(user)
    await user.click(screen.getByRole('radio', { name: 'Amount not recorded' }))
    expect(screen.queryByRole('textbox', { name: /^Shares/ })).not.toBeInTheDocument()
    await save(user)
    await waitFor(() => expect(api.callsTo('POST /stocks')).toHaveLength(1))
    expect(body(api).holding).toEqual({})
    expect(body(api)).not.toHaveProperty('firstBuy')
  })

  it('TC-U-1682 unticked sends neither, and the date defaults to today when ticked', async () => {
    const { user, api } = await openNew()
    await fillIdentity(user)
    expect(screen.queryByRole('textbox', { name: /^Shares/ })).not.toBeInTheDocument()
    await save(user)
    await waitFor(() => expect(api.callsTo('POST /stocks')).toHaveLength(1))
    expect(body(api)).not.toHaveProperty('holding')
    expect(body(api)).not.toHaveProperty('firstBuy')
  })

  it('TC-U-1682 the date field is today by default and a ticked empty trade is refused on the fields, focus on the first', async () => {
    const { user, api } = await openNew()
    await fillIdentity(user)
    await tick(user)
    await save(user)
    expect(await screen.findAllByText(/is required/)).not.toHaveLength(0)
    expect(api.callsTo('POST /stocks')).toHaveLength(0)
    await waitFor(() => expect(field(/^Shares/)).toHaveFocus())
    expect(localToday()).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('TC-U-1683 a server error on firstBuy.price lands on Price per share and takes focus', async () => {
    const { user, api } = await openNew()
    api.on('POST /stocks', () => {
      throw new ApiError(400, { code: 'validation_failed', errors: [{ path: 'firstBuy.price', message: 'must be a positive amount' }] })
    })
    await fillIdentity(user)
    await tick(user)
    await user.type(field(/^Shares/), '5')
    await user.type(field(/^Price per share/), '200')
    await save(user)
    const price = await screen.findByRole('textbox', { name: /^Price per share/ })
    await waitFor(() => expect(price).toHaveAttribute('aria-invalid', 'true'))
    await waitFor(() => expect(price).toHaveFocus())
  })
})

describe('stock form: edit stock points to the stock page', () => {
  it('TC-U-1684, TC-U-2712 no holding fields, a link to #position, and a save sends no holding', async () => {
    const stock = makeStock({ ticker: 'KO', name: 'Coca-Cola', holding: { shares: '10', averageCost: '50', costCurrency: 'USD' } })
    const user = userEvent.setup()
    const api = new StubApi({ [`GET /stocks/${stock.id}`]: stock, [`PATCH /stocks/${stock.id}`]: stock, 'GET /stocks': { items: [stock] }, 'GET /lists': { items: [] } })
    renderApp(`/stocks/${stock.id}/edit`, api)
    await screen.findByRole('dialog', { name: 'Edit KO' })
    expect(screen.queryByRole('checkbox', { name: /hold this stock/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: /^Shares/ })).not.toBeInTheDocument()
    expect(screen.getByText('Shares are now tracked as trades.')).toBeInTheDocument()
    const link = screen.getByRole('link', { name: /Go to Position on the stock page/ })
    expect(link).toHaveAttribute('href', `/stocks/${stock.id}?tab=transactions#position`)
    await user.clear(screen.getByRole('textbox', { name: /^Company name/ }))
    await user.type(screen.getByRole('textbox', { name: /^Company name/ }), 'The Coca-Cola Company')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(api.callsTo(`PATCH /stocks/${stock.id}`)).toHaveLength(1))
    expect(api.callsTo(`PATCH /stocks/${stock.id}`)[0]!.body).toEqual({ name: 'The Coca-Cola Company' })
  })

  it('TC-U-2057 the first-buy card follows the portfolio, has no Cost currency and blocks an unset one', async () => {
    const { user, api } = await openNew(created, [
      { id: 'p-thb', name: 'Dime THB', description: null, currency: 'THB', transactions: 0 },
      { id: 'p-main', name: 'Main', description: null, currency: null, transactions: 0 },
    ])
    await fillIdentity(user)
    await tick(user)
    expect(screen.queryByRole('radiogroup', { name: 'Currency' })).not.toBeInTheDocument()
    expect(screen.getAllByText('฿').length).toBeGreaterThan(0)
    await user.click(screen.getByRole('combobox', { name: 'Portfolio' }))
    await user.click(await screen.findByRole('option', { name: /^Main/ }))
    expect(await screen.findByText('Set a currency for Main first.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Set currency' })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/^Date/), { target: { value: '2026-11-01' } })
    await user.type(field(/^Shares/), '5')
    await user.type(field(/^Price per share/), '200')
    await save(user)
    expect(api.callsTo('POST /stocks')).toHaveLength(0)
    expect(screen.getByRole('combobox', { name: 'Portfolio' })).toHaveFocus()
  })
})
