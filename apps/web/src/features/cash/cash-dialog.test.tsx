import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { formatDay } from '@/lib/format-date'
import { ApiError } from '@/lib/api-client'
import { localToday } from '@/features/transactions/transaction-form-model'
import { ADBE, balancesOf, cashApi, cashRow, openCash, PID, portfolio, tradeRow } from './cash-test-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const saved = (kind = 'deposit') => ({ entry: cashRow({ kind: kind as 'deposit' }), balances: { THB: '0.0000', USD: '0.0000' } })
const today = localToday()

/** A deposit of THB 112,500 a month ago: the balance the conversion and withdrawal tests start from. */
const FUNDED = () => balancesOf([cashRow({ kind: 'deposit', date: '2026-11-01', currency: 'THB', amount: '112500.0000', thb: '112500.0000', balanceThb: '112500.0000' })])
const dialog = () => screen.getByRole('dialog')

describe('cash entry dialog', () => {
  it('TC-U-3243 Convert computes what you receive and previews the balances, and submit sends the conversion', async () => {
    const api = cashApi(FUNDED(), { [`POST /portfolios/${PID}/cash`]: saved('conversion') })
    openCash(api)
    await userEvent.click(await screen.findByRole('button', { name: 'Convert' }))
    const d = within(await screen.findByRole('dialog', { name: 'Add cash entry' }))
    expect(d.getByRole('radio', { name: 'Convert' })).toBeChecked()
    expect(d.getByRole('radio', { name: 'THB → USD' })).toBeChecked()
    await userEvent.type(d.getByLabelText('Amount paid'), '100000')
    await userEvent.type(d.getByLabelText('Rate'), '35.2')
    expect(d.getByText('THB per 1 USD')).toBeInTheDocument()
    expect(d.getByText('You receive $2,840.91')).toBeInTheDocument()
    expect(d.getByText('After this: THB ฿12,500.00 · USD $2,840.91')).toBeInTheDocument()
    await userEvent.click(d.getByRole('button', { name: 'Convert' }))
    await waitFor(() => expect(api.callsTo(`POST /portfolios/${PID}/cash`)).toHaveLength(1))
    expect(api.callsTo(`POST /portfolios/${PID}/cash`)[0]?.body).toEqual({ kind: 'conversion', from: 'THB', amount: '100000', rate: '35.2', date: today })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('TC-U-3244 a withdrawal over the balance shows the problem on Amount before any request; submit moves focus there and sends nothing', async () => {
    const api = cashApi(
      balancesOf([cashRow({ kind: 'deposit', date: '2026-11-01', currency: 'THB', amount: '50000.0000', thb: '50000.0000', balanceThb: '50000.0000' })]),
      { [`POST /portfolios/${PID}/cash`]: saved('withdrawal') },
    )
    openCash(api)
    await userEvent.click(await screen.findByRole('button', { name: 'Withdraw' }))
    const d = within(await screen.findByRole('dialog', { name: 'Add cash entry' }))
    await userEvent.click(d.getByRole('radio', { name: 'THB' }))
    const amount = d.getByLabelText('Amount')
    await userEvent.type(amount, '60000')
    const text = `Not enough THB on ${formatDay(today, 'en')}: 10,000.00 short.`
    expect(await d.findByText(text)).toBeInTheDocument()
    expect(amount).toHaveAttribute('aria-invalid', 'true')
    expect(amount).toHaveAccessibleDescription(expect.stringContaining(text))
    await userEvent.click(d.getByRole('button', { name: 'Withdraw' }))
    expect(amount).toHaveFocus()
    expect(api.callsTo(`POST /portfolios/${PID}/cash`)).toHaveLength(0)
  })

  it('TC-U-3244 names the sell that has no time when the problem date has one', async () => {
    const log = balancesOf([
      tradeRow({ kind: 'sell', date: today, time: null, usd: '400.0000', balanceUsd: '400.0000' }),
      cashRow({ kind: 'deposit', date: '2026-11-01', currency: 'USD', amount: '0.0001', usd: '0.0001', balanceUsd: '0.0001' }),
    ])
    openCash(cashApi(log))
    await userEvent.click(await screen.findByRole('button', { name: 'Withdraw' }))
    await userEvent.type(within(await screen.findByRole('dialog')).getByLabelText('Amount'), '300')
    expect(await screen.findByText('A same-day sell counts only if it has an earlier time.')).toBeInTheDocument()
  })

  it('TC-U-3244 a server insufficient_cash answer shows the same text on Amount', async () => {
    const api = cashApi(FUNDED(), {
      [`POST /portfolios/${PID}/cash`]: () => {
        throw new ApiError(409, { code: 'insufficient_cash', portfolioId: PID, currency: 'THB', date: '2026-11-05', missing: '2500.0000' })
      },
    })
    openCash(api)
    await userEvent.click(await screen.findByRole('button', { name: 'Deposit' }))
    const d = within(await screen.findByRole('dialog'))
    await userEvent.type(d.getByLabelText('Amount'), '10')
    await userEvent.click(d.getByRole('button', { name: 'Add deposit' }))
    expect(await d.findByText('Not enough THB on 5 Nov 2026: 2,500.00 short.')).toBeInTheDocument()
    expect(d.getByLabelText('Amount')).toHaveFocus()
  })

  it('TC-U-3243 Ctrl+Enter submits the form', async () => {
    const api = cashApi(FUNDED(), { [`POST /portfolios/${PID}/cash`]: saved() })
    openCash(api)
    await userEvent.click(await screen.findByRole('button', { name: 'Deposit' }))
    const d = within(await screen.findByRole('dialog'))
    await userEvent.type(d.getByLabelText('Amount'), '5{Control>}{Enter}{/Control}')
    await waitFor(() => expect(api.callsTo(`POST /portfolios/${PID}/cash`)).toHaveLength(1))
  })

  it('TC-U-3243 edit shows a kind title and no kind row; an unchanged edit sends nothing; opening edits Date, Amount and Note only', async () => {
    const opening = cashRow({ kind: 'opening', date: '2026-01-02', currency: 'USD', amount: '2000.0000', usd: '2000.0000', balanceUsd: '2000.0000' })
    const api = cashApi(balancesOf([opening]))
    openCash(api)
    await userEvent.click(await screen.findByRole('button', { name: /^Actions for opening/ }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }))
    const d = within(await screen.findByRole('dialog', { name: 'Edit opening cash' }))
    expect(d.queryByRole('radio')).not.toBeInTheDocument()
    expect(d.queryByLabelText('Time')).not.toBeInTheDocument()
    expect(d.getByLabelText('Amount')).toHaveValue('2000')
    await userEvent.click(d.getByRole('button', { name: 'Save' }))
    expect(api.callsTo(`PATCH /portfolios/${PID}/cash/${opening.id}`)).toHaveLength(0)
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('TC-U-3243 a dividend picks a stock traded in the portfolio and takes the portfolio currency', async () => {
    const log = balancesOf([tradeRow({ kind: 'buy', date: '2026-12-01', usd: '-100.0000', balanceUsd: '900.0000' }), cashRow({ kind: 'deposit', date: '2026-11-01', currency: 'USD', amount: '1000.0000', usd: '1000.0000', balanceUsd: '1000.0000' })])
    const api = cashApi(log, { [`POST /portfolios/${PID}/cash`]: saved('dividend') })
    openCash(api)
    await userEvent.click(await screen.findByRole('button', { name: 'Dividend' }))
    const d = within(await screen.findByRole('dialog'))
    expect(d.queryByRole('radio', { name: 'THB' })).not.toBeInTheDocument()
    await userEvent.click(d.getByRole('combobox', { name: 'Stock' }))
    await userEvent.click(await screen.findByRole('option', { name: /ADBE/ }))
    await userEvent.type(d.getByLabelText('Amount received (after tax)'), '12.4')
    await userEvent.click(d.getByRole('button', { name: 'Add dividend' }))
    await waitFor(() => expect(api.callsTo(`POST /portfolios/${PID}/cash`)).toHaveLength(1))
    expect(api.callsTo(`POST /portfolios/${PID}/cash`)[0]?.body).toEqual({ kind: 'dividend', stockId: ADBE.id, amount: '12.4', date: today })
  })

  it('TC-U-3243 a portfolio without a currency cannot take a dividend: the problem and Set currency show', async () => {
    const log = balancesOf([tradeRow({ kind: 'buy', usd: '-100.0000', balanceUsd: '900.0000' }), cashRow({ kind: 'deposit', date: '2026-11-01', currency: 'USD', amount: '1000.0000', usd: '1000.0000', balanceUsd: '1000.0000' })])
    openCash(cashApi(log, {}, portfolio({ currency: null })))
    await userEvent.click(await screen.findByRole('button', { name: 'Dividend' }))
    const d = within(await screen.findByRole('dialog'))
    expect(d.getByText('Dime has no currency.')).toBeInTheDocument()
    expect(d.getByRole('button', { name: 'Set currency' })).toBeInTheDocument()
  })

  it('TC-U-3243 Cancel closes the dialog without a request and returns focus to the button', async () => {
    const api = cashApi(FUNDED())
    openCash(api)
    await userEvent.click(await screen.findByRole('button', { name: 'Deposit' }))
    await userEvent.click(within(dialog()).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Deposit' })).toHaveFocus()
    expect(api.calls.filter((c) => c.method !== 'GET')).toHaveLength(0)
  })
})
