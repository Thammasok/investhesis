import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api-client'
import { StubApi } from '@/test/stub-api'
import { api as stockApi, open, pickDate, section, stock } from '../transactions/test-helpers'
import { balancesOf, cashRow, PID } from './cash-test-helpers'
import type { CashRead } from './cash-types'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const LOG = { position: { shares: '0.0000', averageCost: null, costBasis: null, minBuyPrice: null, maxBuyPrice: null, count: 0, firstDate: null, lastDate: null, currency: null, soldOut: false }, heldUnknown: false, transactions: [] }
const dime = { id: PID, name: 'Dime', description: null, currency: 'USD', transactions: 0 }
const deposit = (amount: string, date = '2026-12-01') => cashRow({ kind: 'deposit', date, currency: 'USD', amount, usd: amount, balanceUsd: amount })
const cashRead = (): CashRead => balancesOf([deposit('310.2500')])

function stubs(read: CashRead | (() => CashRead), extra: Record<string, unknown> = {}): StubApi {
  return stockApi(LOG, { 'GET /portfolios': { items: [dime] }, [`GET /portfolios/${PID}/cash`]: typeof read === 'function' ? read : () => read, ...extra })
}

async function openAdd() {
  const add = await waitFor(() => {
    const button = within(section()).getAllByRole('button', { name: /Add (trade|buy)/ })[0]!
    expect(button).not.toHaveAttribute('aria-disabled', 'true')
    return button
  })
  await userEvent.click(add)
  return within(await screen.findByRole('dialog'))
}

async function fill(d: ReturnType<typeof within>, shares: string, price: string, date = '2026-12-01') {
  await pickDate(d, date)
  await userEvent.type(d.getByRole('textbox', { name: 'Shares' }), shares)
  await userEvent.type(d.getByRole('textbox', { name: 'Price per share' }), price)
}

const LINE = 'Cash on 1 Dec 2026: $310.25 · after: −$2,219.75'

describe('trade dialog cash', () => {
  it('TC-U-3250 the cash line and the shortfall; submit sends nothing and focuses Shares', async () => {
    const api = stubs(cashRead())
    open(api)
    const d = await openAdd()
    await fill(d, '5', '506')
    expect(await d.findByText(LINE)).toHaveAttribute('aria-live', 'polite')
    const problem = await d.findByText('Not enough USD: 2,219.75 short.')
    expect(problem).toHaveAttribute('id', 'tx-cash-error')
    expect(d.getByRole('textbox', { name: 'Shares' })).toHaveAccessibleDescription(/Not enough USD: 2,219.75 short\./)
    expect(d.getByRole('textbox', { name: 'Price per share' })).toHaveAccessibleDescription(/Not enough USD/)
    expect(d.getByRole('button', { name: 'Add cash' })).toBeInTheDocument()
    await userEvent.click(d.getByRole('button', { name: 'Add trade' }))
    expect(api.callsTo(`POST /stocks/${stock.id}/transactions`)).toHaveLength(0)
    expect(d.getByRole('textbox', { name: 'Shares' })).toHaveFocus()
  })

  it('TC-U-3251 Add cash opens the nested deposit, saves, re-reads, clears the problem and focuses Shares', async () => {
    let read = cashRead()
    const api = stubs(() => read, {
      [`POST /portfolios/${PID}/cash`]: () => {
        read = balancesOf([deposit('2530.0000')])
        return { entry: { ...deposit('2219.7500'), stockId: null, stock: null }, balances: { THB: '0.0000', USD: '2530.0000' } }
      },
    })
    open(api)
    const d = await openAdd()
    await fill(d, '5', '506')
    await userEvent.click(await d.findByRole('button', { name: 'Add cash' }))
    const nested = within(await screen.findByRole('dialog', { name: 'Add cash entry' }))
    expect(nested.getByRole('radio', { name: 'Deposit' })).toBeChecked()
    expect(nested.getByRole('textbox', { name: /^Amount/ })).toHaveValue('2219.75')
    await userEvent.click(nested.getByRole('button', { name: 'Add deposit' }))
    await waitFor(() => expect(api.callsTo(`POST /portfolios/${PID}/cash`)).toHaveLength(1))
    expect(api.callsTo(`POST /portfolios/${PID}/cash`)[0]?.body).toEqual({ kind: 'deposit', currency: 'USD', amount: '2219.75', date: '2026-12-01' })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add cash entry' })).not.toBeInTheDocument())
    await waitFor(() => expect(d.queryByText(/Not enough USD/)).not.toBeInTheDocument())
    expect(d.getByRole('textbox', { name: 'Shares' })).toHaveFocus()
    expect(d.getByRole('textbox', { name: 'Shares' })).toHaveValue('5')
    expect(d.getByRole('textbox', { name: 'Price per share' })).toHaveValue('506')
    expect(api.callsTo(`POST /stocks/${stock.id}/transactions`)).toHaveLength(0)
  })

  it('TC-U-3251 Escape closes only the nested dialog', async () => {
    open(stubs(cashRead()))
    const d = await openAdd()
    await fill(d, '5', '506')
    await userEvent.click(await d.findByRole('button', { name: 'Add cash' }))
    await screen.findByRole('dialog', { name: 'Add cash entry' })
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add cash entry' })).not.toBeInTheDocument())
    expect(screen.getByRole('dialog', { name: /Add trade/ })).toBeInTheDocument()
    expect(d.getByRole('textbox', { name: 'Shares' })).toHaveValue('5')
  })

  it('TC-U-3252 a sell never shows a problem', async () => {
    open(stubs(balancesOf([])))
    const d = await openAdd()
    await userEvent.click(d.getByRole('radio', { name: 'Sell' }))
    await pickDate(d, '2026-12-01')
    await userEvent.type(d.getByRole('textbox', { name: 'Shares' }), '1')
    await userEvent.type(d.getByRole('textbox', { name: 'Price per share' }), '500')
    expect(await d.findByText(/after: \$500\.00/)).toBeInTheDocument()
    expect(d.queryByText(/Not enough/)).not.toBeInTheDocument()
  })

  it('TC-U-3253 a server 409 insufficient_cash shows the same text on the same field', async () => {
    const api = stubs(balancesOf([deposit('100000.0000')]), {
      [`POST /stocks/${stock.id}/transactions`]: () => {
        throw new ApiError(409, { code: 'insufficient_cash', portfolioId: PID, currency: 'USD', date: '2026-12-10', missing: '100.0000' })
      },
    })
    open(api)
    const d = await openAdd()
    await fill(d, '5', '506')
    expect(d.queryByText(/Not enough/)).not.toBeInTheDocument()
    await userEvent.click(d.getByRole('button', { name: 'Add trade' }))
    const problem = await d.findByText('Not enough USD on 10 Dec 2026: 100.00 short.')
    expect(problem).toHaveAttribute('id', 'tx-cash-error')
    await waitFor(() => expect(d.getByRole('textbox', { name: 'Shares' })).toHaveFocus())
  })
})
