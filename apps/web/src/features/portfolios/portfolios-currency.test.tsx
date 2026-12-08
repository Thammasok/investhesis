import type { PortfolioSummary } from '@investhesis/domain'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-client'
import { renderApp } from '@/test/render-app'
import { DEFAULT_SETTINGS, StubApi } from '@/test/stub-api'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

beforeEach(() => {
  vi.mocked(toast).mockClear()
  vi.mocked(toast.success).mockClear()
})

const STAMP = '2026-01-01T00:00:00.000Z'
const pf = (id: string, name: string, extra: Partial<PortfolioSummary> = {}): PortfolioSummary => ({
  id,
  name,
  description: null,
  currency: null,
  createdAt: STAMP,
  updatedAt: STAMP,
  heldStocks: 0,
  transactions: 0,
  costBasis: { USD: null, THB: null },
  ...extra,
})
const api = (store: PortfolioSummary[]) =>
  new StubApi({ 'GET /portfolios': () => ({ items: store }), 'GET /settings': DEFAULT_SETTINGS, 'GET /stocks': { items: [] }, 'GET /lists': { items: [] } })

const openEdit = async (name: string) => {
  await userEvent.click(await screen.findByRole('button', { name: `Actions for ${name}` }))
  await userEvent.click(await screen.findByRole('menuitem', { name: /Edit…/ }))
  return screen.findByRole('dialog', { name: 'Edit portfolio' })
}

describe('portfolio currency (TC-U-2040..2045)', () => {
  it('TC-U-2040: create needs a currency before any request', async () => {
    const stub = api([])
    renderApp('/portfolios', stub)
    await userEvent.click((await screen.findAllByRole('button', { name: 'New portfolio' }))[0] as HTMLElement)
    const dialog = await screen.findByRole('dialog', { name: 'New portfolio' })
    const radios = within(dialog).getAllByRole('radio')
    expect(radios.every((r) => r.getAttribute('aria-checked') === 'false')).toBe(true)
    await userEvent.type(within(dialog).getByLabelText('Name'), 'Dime')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create' }))
    expect(await within(dialog).findByText('Choose a currency.')).toBeInTheDocument()
    expect(within(dialog).getByRole('radio', { name: 'USD' })).toHaveFocus()
    expect(stub.callsTo('POST /portfolios')).toHaveLength(0)
  })

  it('TC-U-2041: create sends the picked currency', async () => {
    const stub = api([])
    stub.on('POST /portfolios', () => pf('n', 'Dime THB', { currency: 'THB' }))
    renderApp('/portfolios', stub)
    await userEvent.click((await screen.findAllByRole('button', { name: 'New portfolio' }))[0] as HTMLElement)
    const dialog = await screen.findByRole('dialog', { name: 'New portfolio' })
    await userEvent.type(within(dialog).getByLabelText('Name'), 'Dime THB')
    await userEvent.click(within(dialog).getByRole('radio', { name: 'THB' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create' }))
    await waitFor(() => expect(stub.callsTo('POST /portfolios')).toHaveLength(1))
    expect(stub.callsTo('POST /portfolios')[0]?.body).toEqual({ name: 'Dime THB', currency: 'THB' })
  })

  it('TC-U-2042: a used portfolio shows the currency locked', async () => {
    renderApp('/portfolios', api([pf('d', 'Dime', { currency: 'USD', transactions: 3 }), pf('s', 'Spare')]))
    const dialog = await openEdit('Dime')
    const group = within(dialog).getByRole('radiogroup')
    expect(within(dialog).getByRole('radio', { name: 'USD' })).toBeChecked()
    for (const radio of within(dialog).getAllByRole('radio')) expect(radio).toBeDisabled()
    expect(group).toHaveAccessibleDescription('Locked because this portfolio has trades.')
  })

  it('TC-U-2043: a migrated portfolio can be given a currency', async () => {
    const stub = api([pf('m', 'Main', { transactions: 5 })])
    stub.on('PATCH /portfolios/:id', () => pf('m', 'Main', { currency: 'THB', transactions: 5 }))
    renderApp('/portfolios', stub)
    const dialog = await openEdit('Main')
    expect(within(dialog).getByRole('radiogroup')).toHaveAccessibleDescription(/Set the currency new trades/)
    await userEvent.click(within(dialog).getByRole('radio', { name: 'THB' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(stub.callsTo('PATCH /portfolios/m')).toHaveLength(1))
    expect(stub.callsTo('PATCH /portfolios/m')[0]?.body).toEqual({ currency: 'THB' })
  })

  it('TC-U-2044: the lock race shows on the field and locks the radios', async () => {
    const stub = api([pf('d', 'Dime', { currency: 'USD' }), pf('s', 'Spare')])
    stub.on('PATCH /portfolios/:id', () => {
      throw new ApiError(409, { code: 'portfolio_currency_locked' })
    })
    renderApp('/portfolios', stub)
    const dialog = await openEdit('Dime')
    await userEvent.click(within(dialog).getByRole('radio', { name: 'THB' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await within(dialog).findByText("This portfolio now has trades, so its currency can't change.")).toBeInTheDocument()
    for (const radio of within(dialog).getAllByRole('radio')) expect(radio).toBeDisabled()
    expect(within(dialog).getByRole('radio', { name: 'USD' })).toBeChecked()
    expect(screen.getByRole('dialog', { name: 'Edit portfolio' })).toBeInTheDocument()
  })

  it('TC-U-2045: cards show the currency or the not-set state; Set currency opens Edit on the group and returns focus', async () => {
    const stub = api([pf('d', 'Dime', { currency: 'USD' }), pf('m', 'Main')])
    renderApp('/portfolios', stub)
    await screen.findByRole('heading', { level: 2, name: 'Dime' })
    expect(document.querySelector('[data-portfolio-currency="d"]')).toHaveTextContent('USD')
    expect(screen.getAllByText('Currency not set')).toHaveLength(1)
    const before = stub.calls.length
    const set = screen.getByRole('button', { name: /Set currency/ })
    await userEvent.click(set)
    const dialog = await screen.findByRole('dialog', { name: 'Edit portfolio' })
    await waitFor(() => expect(within(dialog).getByRole('radio', { name: 'USD' })).toHaveFocus())
    expect(stub.calls.length).toBe(before)
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(screen.getByRole('button', { name: /Set currency/ })).toHaveFocus())
  })

  it('the detail header shows the badge', async () => {
    renderApp('/portfolios/d', api([pf('d', 'Dime', { currency: 'THB' })]))
    await screen.findByRole('heading', { level: 1, name: 'Dime' })
    expect(document.querySelector('[data-portfolio-currency="d"]')).toHaveTextContent('THB')
  })
})
