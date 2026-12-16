import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderApp } from '@/test/render-app'
import { makeStock } from '@/test/stock-fixtures'
import { StubApi } from '@/test/stub-api'
import { balancesOf, cashRow, PID } from './cash-test-helpers'
import type { CashRead } from './cash-types'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const created = makeStock({ ticker: 'NVDA', name: 'NVIDIA Corporation' })
type Pf = { id: string; name: string; description: null; currency: 'USD' | 'THB'; transactions: number }
const dime: Pf = { id: PID, name: 'Dime', description: null, currency: 'USD', transactions: 1 }
const body = (api: StubApi) => api.callsTo('POST /stocks').at(-1)?.body as { firstBuy: Record<string, string> }
const usd = (amount: string): CashRead => balancesOf([cashRow({ kind: 'deposit', date: '2020-01-01', currency: 'USD', amount, usd: amount, balanceUsd: amount })])

async function openNew(portfolios: Pf[] = [], read?: CashRead) {
  const user = userEvent.setup()
  const api = new StubApi({
    'GET /portfolios': { items: portfolios },
    'GET /lists': { items: [] },
    'GET /stocks': { items: [] },
    'POST /stocks': created,
    [`GET /stocks/${created.id}`]: created,
    ...(read ? { [`GET /portfolios/${PID}/cash`]: read } : {}),
  })
  renderApp('/stocks/new', api)
  await screen.findByRole('dialog', { name: 'Add stock' })
  await user.click(screen.getByRole('radio', { name: 'US' }))
  await user.type(screen.getByRole('textbox', { name: /^Ticker/ }), 'NVDA')
  await user.click(screen.getByRole('combobox', { name: /^Exchange/ }))
  await user.click(await screen.findByRole('option', { name: 'NASDAQ' }))
  await user.type(screen.getByRole('textbox', { name: /^Company name/ }), 'NVIDIA Corporation')
  await user.click(screen.getByRole('checkbox', { name: 'I already hold this stock' }))
  fireEvent.change(screen.getByLabelText(/^Date/), { target: { value: '2026-11-01' } })
  return { user, api }
}
const field = (name: RegExp) => screen.getByRole('textbox', { name })
async function trade(user: ReturnType<typeof userEvent.setup>, shares: string, price: string, fee = '') {
  await user.type(field(/^Shares/), shares)
  await user.type(field(/^Price per share/), price)
  if (fee) await user.type(field(/^Fee/), fee)
}

describe('first buy deposit', () => {
  it('TC-U-3254 Deposit follows the trade until edited, and is sent', async () => {
    const { user, api } = await openNew()
    await trade(user, '10', '120', '1')
    expect(field(/^Deposit/)).toHaveValue('1201')
    expect(screen.getByText('Cash added to Main before this buy.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save stock' }))
    await waitFor(() => expect(api.callsTo('POST /stocks')).toHaveLength(1))
    expect(body(api).firstBuy.deposit).toBe('1201')
  })

  it('TC-U-3254 an edited Deposit no longer follows the trade and is sent as typed', async () => {
    const { user, api } = await openNew()
    await trade(user, '10', '120', '1')
    await user.clear(field(/^Deposit/))
    await user.type(field(/^Deposit/), '2000')
    await user.clear(field(/^Shares/))
    await user.type(field(/^Shares/), '5')
    expect(field(/^Deposit/)).toHaveValue('2000')
    await user.click(screen.getByRole('button', { name: 'Save stock' }))
    await waitFor(() => expect(api.callsTo('POST /stocks')).toHaveLength(1))
    expect(body(api).firstBuy.deposit).toBe('2000')
  })

  it('TC-U-3254 a Deposit below the cost is a problem and sends nothing', async () => {
    const { user, api } = await openNew()
    await trade(user, '10', '120', '1')
    await user.clear(field(/^Deposit/))
    await user.type(field(/^Deposit/), '1000')
    expect(await screen.findByText('Not enough USD: 201.00 short.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save stock' }))
    expect(api.callsTo('POST /stocks')).toHaveLength(0)
    expect(field(/^Deposit/)).toHaveFocus()
  })

  it('TC-U-3254 an existing portfolio asks only for what its cash lacks', async () => {
    const funded = await openNew([dime], usd('5000.0000'))
    await trade(funded.user, '10', '120', '1')
    await waitFor(() => expect(funded.api.callsTo(`GET /portfolios/${PID}/cash`)).toHaveLength(1))
    expect(screen.queryByRole('textbox', { name: /^Deposit/ })).not.toBeInTheDocument()
  })

  it('TC-U-3254 an existing portfolio short of cash shows the missing amount', async () => {
    const { user } = await openNew([dime], usd('100.0000'))
    await trade(user, '10', '120', '1')
    await waitFor(() => expect(field(/^Deposit/)).toHaveValue('1101'))
    expect(screen.getByText('Cash added to Dime before this buy.')).toBeInTheDocument()
  })
})
