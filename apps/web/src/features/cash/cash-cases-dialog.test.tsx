import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-client'
import { deferred } from '@/test/stub-api'
import { pickDate } from '../transactions/test-helpers'
import type { CashLogRow, CashRead } from './cash-types'
import { balancesOf, cashApi, cashRow, openCash, PID, portfolio, tradeRow } from './cash-test-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

// portfolio-cash T-008: the component cases TC-C-3212..3232. "Today" is 2026-12-13 (the test clock of test-cases.md).
const TODAY = '2026-12-13'
const KO = { id: '00000000-0000-4000-8000-0000000000b2', ticker: 'KO', name: 'Coca-Cola Co.', market: 'US' }
const POST = `POST /portfolios/${PID}/cash`
const saved = (kind = 'deposit') => ({ entry: cashRow({ kind: kind as 'deposit' }), balances: { THB: '0.0000', USD: '0.0000' } })
const thbDeposit = (amount: string, date = '2026-11-01') => cashRow({ kind: 'deposit', date, currency: 'THB', amount, thb: amount, balanceThb: amount })
const usdDeposit = (amount: string, date = '2026-11-01', balance = amount) => cashRow({ kind: 'deposit', date, currency: 'USD', amount, usd: amount, balanceUsd: balance })
const FUNDED_THB = () => balancesOf([thbDeposit('112500.0000')])
const dialog = () => screen.getByRole('dialog')
const inDialog = async (name = 'Add cash entry') => within(await screen.findByRole('dialog', { name }))
async function openKind(kind: string) {
  await userEvent.click(await screen.findByRole('button', { name: kind }))
  return inDialog()
}
const setValue = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 13, 10, 0, 0))
  vi.mocked(toast).mockClear()
})
afterEach(() => vi.useRealTimers())

describe('TC-C-3212..3220 entry dialog: fields, previews and problems', () => {
  it('TC-C-3212 kinds and per-kind fields; the typed date, time and note stay across kinds', async () => {
    // Arrange
    openCash(cashApi(balancesOf([tradeRow({ kind: 'buy', usd: '-100.0000', balanceUsd: '900.0000' }), usdDeposit('1000.0000')])))
    const d = await openKind('Deposit')
    // Assert: Deposit
    const kinds = d.getByRole('radiogroup', { name: 'Kind' })
    expect(within(kinds).getAllByRole('radio').map((r) => r.getAttribute('id'))).toEqual(['cash-kind-deposit', 'cash-kind-withdrawal', 'cash-kind-conversion', 'cash-kind-dividend'])
    expect(d.getByRole('radio', { name: 'Deposit' })).toBeChecked()
    for (const label of ['Date', 'Time', 'Amount', 'Note']) expect(d.getByLabelText(label)).toBeInTheDocument()
    expect(d.getByRole('radio', { name: 'THB' })).toBeInTheDocument()
    // Act: type a note and a time, pick a date, switch kinds
    await userEvent.type(d.getByLabelText('Note'), 'for later')
    setValue(d.getByLabelText('Time'), '09:30')
    await pickDate(d, '2026-12-05')
    const dateText = d.getByRole('button', { name: /^Date|\d{4}$/ }).textContent
    await userEvent.click(d.getByRole('radio', { name: 'Withdraw' }))
    expect(d.getByLabelText('Amount')).toBeInTheDocument()
    expect(d.getByRole('radio', { name: 'USD' })).toBeInTheDocument()
    await userEvent.click(d.getByRole('radio', { name: 'Convert' }))
    // Assert: Convert
    expect(d.getByRole('radio', { name: 'THB → USD' })).toBeInTheDocument()
    expect(d.getByRole('radio', { name: 'USD → THB' })).toBeInTheDocument()
    for (const label of ['Amount paid', 'Rate']) expect(d.getByLabelText(label)).toBeInTheDocument()
    expect(d.getByText('THB per 1 USD')).toBeInTheDocument()
    expect(d.getByText('Pay')).toBeInTheDocument()
    await userEvent.click(d.getByRole('radio', { name: 'Dividend' }))
    // Assert: Dividend
    expect(d.getByRole('combobox', { name: 'Stock' })).toBeInTheDocument()
    expect(d.getByLabelText('Amount received (after tax)')).toBeInTheDocument()
    expect(d.queryByText('Currency')).not.toBeInTheDocument()
    expect(d.queryByRole('radio', { name: 'THB' })).not.toBeInTheDocument()
    expect(d.getByLabelText('Note')).toHaveValue('for later')
    expect(d.getByLabelText('Time')).toHaveValue('09:30')
    expect(d.getByRole('button', { name: /^Date|\d{4}$/ }).textContent).toBe(dateText)
  })

  it('TC-C-3213 the amount addon and the After this line follow the currency; the line is polite', async () => {
    // Arrange: THB 12,500 and USD 310.25
    const log = balancesOf([usdDeposit('310.2500', '2026-11-02'), thbDeposit('12500.0000')])
    log.entries[0] = { ...(log.entries[0] as CashLogRow), balanceThb: '12500.0000' }
    openCash(cashApi({ balances: { THB: '12500.0000', USD: '310.2500' }, entries: log.entries }))
    const d = await openKind('Deposit')
    // Act and assert: THB
    await userEvent.click(d.getByRole('radio', { name: 'THB' }))
    await userEvent.type(d.getByLabelText('Amount'), '50000')
    expect(d.getByText('฿')).toBeInTheDocument()
    const line = await d.findByText('After this: THB ฿62,500.00 · USD $310.25')
    expect(line).toHaveAttribute('aria-live', 'polite')
    // Act and assert: USD
    await userEvent.click(d.getByRole('radio', { name: 'USD' }))
    expect(d.getByText('$')).toBeInTheDocument()
    expect(await d.findByText('After this: THB ฿12,500.00 · USD $50,310.25')).toBeInTheDocument()
  })

  it.each([['0'], ['-1'], ['1.00001'], ['abc'], ['']])('TC-C-3214 amount %j is a problem on Amount, with no request', async (amount) => {
    // Arrange
    const api = cashApi(FUNDED_THB(), { [POST]: saved() })
    openCash(api)
    const d = await openKind('Deposit')
    const field = d.getByLabelText('Amount')
    if (amount) await userEvent.type(field, amount)
    // Act
    await userEvent.click(d.getByRole('button', { name: 'Add deposit' }))
    // Assert
    const error = await d.findByText(/./, { selector: '#cash-amount-error' })
    expect(error).toBeInTheDocument()
    expect(field).toHaveAttribute('aria-invalid', 'true')
    expect(field).toHaveAttribute('aria-describedby', expect.stringContaining('cash-amount-error'))
    expect(api.callsTo(POST)).toHaveLength(0)
  })

  it('TC-C-3214 amount 0.0001 is accepted and sent', async () => {
    const api = cashApi(FUNDED_THB(), { [POST]: saved() })
    openCash(api)
    const d = await openKind('Deposit')
    await userEvent.type(d.getByLabelText('Amount'), '0.0001')
    await userEvent.click(d.getByRole('button', { name: 'Add deposit' }))
    await waitFor(() => expect(api.callsTo(POST)).toHaveLength(1))
    expect(api.callsTo(POST)[0]?.body).toMatchObject({ amount: '0.0001' })
  })

  it.each([['0'], ['35.1234567']])('TC-C-3215 rate %j is a problem on Rate', async (rate) => {
    const api = cashApi(FUNDED_THB(), { [POST]: saved('conversion') })
    openCash(api)
    const d = await openKind('Convert')
    await userEvent.type(d.getByLabelText('Amount paid'), '1000')
    await userEvent.type(d.getByLabelText('Rate'), rate)
    await userEvent.click(d.getByRole('button', { name: 'Convert' }))
    expect(await d.findByText(/./, { selector: '#cash-rate-error' })).toBeInTheDocument()
    expect(d.getByLabelText('Rate')).toHaveAttribute('aria-invalid', 'true')
    expect(api.callsTo(POST)).toHaveLength(0)
  })

  it.each([['0.000001'], ['35.123456']])('TC-C-3215 rate %j is accepted', async (rate) => {
    const api = cashApi(FUNDED_THB(), { [POST]: saved('conversion') })
    openCash(api)
    const d = await openKind('Convert')
    await userEvent.type(d.getByLabelText('Amount paid'), '1000')
    await userEvent.type(d.getByLabelText('Rate'), rate)
    if (rate === '35.123456') expect(await d.findByText('You receive $28.47')).toBeInTheDocument()
    await userEvent.click(d.getByRole('button', { name: 'Convert' }))
    await waitFor(() => expect(api.callsTo(POST)).toHaveLength(1))
    expect(api.callsTo(POST)[0]?.body).toMatchObject({ rate })
  })

  it('TC-C-3216 days after today cannot be picked, today is the default, Time accepts 09:30 and is optional', async () => {
    // Arrange
    const api = cashApi(FUNDED_THB(), { [POST]: saved() })
    openCash(api)
    const d = await openKind('Deposit')
    expect(d.getByRole('button', { name: /^Date|\d{4}$/ })).toHaveTextContent('13 Dec 2026')
    // Act
    await userEvent.click(d.getByRole('button', { name: /^Date|\d{4}$/ }))
    // Assert
    expect(await screen.findByRole('button', { name: /December 14th, 2026$/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: /December 13th, 2026/ })).toBeEnabled()
    await userEvent.keyboard('{Escape}')
    const time = d.getByLabelText('Time')
    setValue(time, '09:30')
    expect(time).toHaveValue('09:30')
    setValue(time, '')
    await userEvent.type(d.getByLabelText('Amount'), '5')
    await userEvent.click(d.getByRole('button', { name: 'Add deposit' }))
    await waitFor(() => expect(api.callsTo(POST)).toHaveLength(1))
    expect(api.callsTo(POST)[0]?.body).toEqual({ kind: 'deposit', currency: 'USD', amount: '5', date: TODAY })
  })

  it('TC-C-3217 the note counter reads 500/500 without a problem and 501/500 with one on submit', async () => {
    // Arrange
    const api = cashApi(FUNDED_THB(), { [POST]: saved() })
    openCash(api)
    const d = await openKind('Deposit')
    await userEvent.type(d.getByLabelText('Amount'), '5')
    const note = d.getByLabelText('Note')
    // Act and assert: 500
    setValue(note, 'x'.repeat(500))
    expect(d.getByText('500/500')).toBeInTheDocument()
    expect(note).not.toHaveAttribute('aria-invalid')
    // Act and assert: 501
    setValue(note, 'x'.repeat(501))
    expect(d.getByText('501/500')).toBeInTheDocument()
    await userEvent.click(d.getByRole('button', { name: 'Add deposit' }))
    expect(await d.findByText(/./, { selector: '#cash-note-error' })).toBeInTheDocument()
    expect(note).toHaveAttribute('aria-invalid', 'true')
    expect(api.callsTo(POST)).toHaveLength(0)
  })

  it('TC-C-3218 a withdrawal that fits shows no problem; one past the balance names the date and amount live; the same-day hint shows only when a sell has no earlier time', async () => {
    // Arrange: THB 50,000
    openCash(cashApi(balancesOf([thbDeposit('50000.0000')])))
    const d = await openKind('Withdraw')
    await userEvent.click(d.getByRole('radio', { name: 'THB' }))
    const amount = d.getByLabelText('Amount')
    // Act and assert
    await userEvent.type(amount, '20000')
    expect(d.queryByText(/Not enough/)).not.toBeInTheDocument()
    await userEvent.clear(amount)
    await userEvent.type(amount, '60000')
    expect(await d.findByText('Not enough THB on 13 Dec 2026: 10,000.00 short.')).toBeInTheDocument()
    expect(d.queryByText('A same-day sell counts only if it has an earlier time.')).not.toBeInTheDocument()
  })

  // The hint is shown only when the same-day sell has no time at all (cash-model.ts `sameDaySell`); the case also wants it for a
  // sell at 12:00 against a withdrawal with no time, which the ledger orders first as well. Pinned as F-CASH-4.
  it.fails('TC-C-3218 [F-CASH-4] second scenario: a same-day sell at 12:00 against a withdrawal with no time shows the hint line', async () => {
    const sell = tradeRow({ kind: 'sell', date: TODAY, time: '12:00', usd: '400.0000', balanceUsd: '500.0000' })
    openCash(cashApi(balancesOf([sell, usdDeposit('100.0000', '2026-11-01')])))
    const d = await openKind('Withdraw')
    await userEvent.type(d.getByLabelText('Amount'), '500')
    expect(await d.findByText(/Not enough USD on 13 Dec 2026: 400.00 short\./)).toBeInTheDocument()
    expect(await d.findByText('A same-day sell counts only if it has an earlier time.', undefined, { timeout: 500 })).toBeInTheDocument()
  })

  it('TC-C-3218 (as built) a same-day sell with no time shows the hint line', async () => {
    const sell = tradeRow({ kind: 'sell', date: TODAY, time: null, usd: '400.0000', balanceUsd: '500.0000' })
    openCash(cashApi(balancesOf([sell, usdDeposit('100.0000', '2026-11-01')])))
    const d = await openKind('Withdraw')
    await userEvent.type(d.getByLabelText('Amount'), '500')
    expect(await d.findByText('A same-day sell counts only if it has an earlier time.')).toBeInTheDocument()
  })

  it('TC-C-3219 withdrawing the exact balance is fine and previews zero; one cent more is 0.01 short', async () => {
    // Arrange
    openCash(cashApi(balancesOf([usdDeposit('310.2500')])))
    const d = await openKind('Withdraw')
    await userEvent.click(d.getByRole('radio', { name: 'USD' }))
    const amount = d.getByLabelText('Amount')
    // Act and assert
    await userEvent.type(amount, '310.25')
    expect(await d.findByText(/USD \$0\.00$/)).toBeInTheDocument()
    expect(d.queryByText(/Not enough/)).not.toBeInTheDocument()
    await userEvent.clear(amount)
    await userEvent.type(amount, '310.26')
    expect(await d.findByText('Not enough USD on 13 Dec 2026: 0.01 short.')).toBeInTheDocument()
  })

  it('TC-C-3220 You receive in both directions, and the request carries the typed strings, never the computed value', async () => {
    // Arrange: THB 112,500 and USD 5,000
    const log = balancesOf([usdDeposit('5000.0000', '2026-11-02', '5000.0000'), thbDeposit('112500.0000')])
    const api = cashApi({ balances: { THB: '112500.0000', USD: '5000.0000' }, entries: log.entries }, { [POST]: saved('conversion') })
    openCash(api)
    const d = await openKind('Convert')
    const amount = d.getByLabelText('Amount paid')
    const rate = d.getByLabelText('Rate')
    // Act and assert
    await userEvent.type(amount, '100000')
    await userEvent.type(rate, '35.2')
    expect(await d.findByText('You receive $2,840.91')).toBeInTheDocument()
    await userEvent.click(d.getByRole('radio', { name: 'USD → THB' }))
    await userEvent.clear(amount)
    await userEvent.type(amount, '2840.9091')
    expect(await d.findByText('You receive ฿100,000.00')).toBeInTheDocument()
    await userEvent.clear(amount)
    await userEvent.type(amount, '1000')
    expect(await d.findByText('You receive ฿35,200.00')).toBeInTheDocument()
    await userEvent.click(d.getByRole('button', { name: 'Convert' }))
    await waitFor(() => expect(api.callsTo(POST)).toHaveLength(1))
    expect(api.callsTo(POST)[0]?.body).toEqual({ kind: 'conversion', from: 'USD', amount: '1000', rate: '35.2', date: TODAY })
  })
})

describe('TC-C-3221..3232 entry dialog: conversion, dividend, edit, server answers, focus', () => {
  it('TC-C-3221 a conversion that pays more THB than held flags Amount paid, not Rate', async () => {
    openCash(cashApi(balancesOf([thbDeposit('50000.0000')])))
    const d = await openKind('Convert')
    await userEvent.type(d.getByLabelText('Amount paid'), '60000')
    await userEvent.type(d.getByLabelText('Rate'), '35.2')
    const text = await d.findByText(/Not enough THB on 13 Dec 2026: 10,000\.00 short\./)
    expect(text).toHaveAttribute('id', 'cash-amount-error')
    expect(d.getByLabelText('Amount paid')).toHaveAttribute('aria-invalid', 'true')
    expect(d.getByLabelText('Rate')).not.toHaveAttribute('aria-invalid')
  })

  it('TC-C-3222 the dividend picker lists only traded stocks, says so when empty, and blocks a portfolio with no currency', async () => {
    // Arrange: Dime traded ADBE and KO
    const log = balancesOf([tradeRow({ kind: 'buy', stock: KO, usd: '-10.0000', balanceUsd: '980.0000' }), tradeRow({ kind: 'buy', usd: '-10.0000', balanceUsd: '990.0000' }), usdDeposit('1000.0000')])
    const first = openCash(cashApi(log))
    const d = await openKind('Dividend')
    // Act and assert
    await userEvent.click(d.getByRole('combobox', { name: 'Stock' }))
    expect((await screen.findAllByRole('option')).map((o) => o.textContent)).toEqual([expect.stringContaining('ADBE'), expect.stringContaining('KO')])
    await userEvent.keyboard('{Escape}{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    first.unmount()
    // A portfolio with no stock
    const second = openCash(cashApi(balancesOf([usdDeposit('1000.0000')])))
    const empty = await openKind('Dividend')
    await userEvent.click(empty.getByRole('combobox', { name: 'Stock' }))
    expect(await screen.findByText('No stock has been traded in this portfolio.')).toBeInTheDocument()
    await userEvent.keyboard('{Escape}{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    second.unmount()
    // A portfolio with no currency
    const api = cashApi(log, { [POST]: saved('dividend') }, portfolio({ currency: null }))
    openCash(api)
    const none = await openKind('Dividend')
    expect(none.getByText('Dime has no currency.')).toBeInTheDocument()
    expect(none.getByRole('button', { name: 'Set currency' })).toBeInTheDocument()
    expect(none.queryByRole('radio', { name: 'THB' })).not.toBeInTheDocument()
    await userEvent.type(none.getByLabelText('Amount received (after tax)'), '5')
    await userEvent.click(none.getByRole('button', { name: 'Add dividend' }))
    expect(api.callsTo(POST)).toHaveLength(0)
  })

  it('TC-C-3223 editing a dividend whose stock was deleted keeps "Deleted stock" and saves a new amount [pending owner R-10]', async () => {
    // Arrange
    const dividend = cashRow({ kind: 'dividend', date: '2026-12-05', currency: 'USD', amount: '12.4000', stock: null, usd: '12.4000', balanceUsd: '12.4000' })
    const api = cashApi(balancesOf([dividend]), { [`PATCH /portfolios/${PID}/cash/${dividend.id}`]: { entry: dividend, balances: { THB: '0.0000', USD: '10.0000' } } })
    openCash(api)
    // Act
    await userEvent.click(await screen.findByRole('button', { name: /^Actions for dividend/ }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }))
    const d = await inDialog('Edit dividend')
    // Assert
    expect(d.getByRole('combobox', { name: 'Stock' })).toHaveTextContent('Deleted stock')
    const amount = d.getByLabelText('Amount received (after tax)')
    await userEvent.clear(amount)
    await userEvent.type(amount, '10')
    await userEvent.click(d.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.callsTo(`PATCH /portfolios/${PID}/cash/${dividend.id}`)).toHaveLength(1))
    expect(api.callsTo(`PATCH /portfolios/${PID}/cash/${dividend.id}`)[0]?.body).toEqual({ amount: '10' })
  })

  it('TC-C-3224 edit titles by kind, no Kind row, and the opening edit shows Date, Amount and Note only', async () => {
    // Arrange
    const deposit = cashRow({ kind: 'deposit', date: '2026-11-28', currency: 'THB', amount: '100.0000', thb: '100.0000', balanceThb: '100.0000' })
    const convert = cashRow({ kind: 'conversion', date: '2026-11-27', currency: 'THB', amount: '100.0000', rate: '35.000000', amountReceived: '2.8571', thb: '-100.0000', usd: '2.8571' })
    const opening = cashRow({ kind: 'opening', date: '2026-01-02', currency: 'USD', amount: '2000.0000', usd: '2000.0000', balanceUsd: '2000.0000' })
    openCash(cashApi(balancesOf([deposit, convert, opening])))
    await screen.findByRole('table')
    const edit = async (kind: string) => {
      await userEvent.click(screen.getByRole('button', { name: new RegExp(`^Actions for ${kind}`) }))
      await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }))
    }
    // Act and assert
    for (const [kind, title] of [['deposit', 'Edit deposit'], ['conversion', 'Edit conversion'], ['opening cash', 'Edit opening cash']] as const) {
      await edit(kind)
      const d = await inDialog(title)
      expect(d.queryByRole('radio', { name: 'Deposit' })).not.toBeInTheDocument()
      expect(d.queryByText('Kind')).not.toBeInTheDocument()
      if (kind === 'opening cash') {
        expect(d.getByLabelText('Date')).toBeInTheDocument()
        expect(d.getByLabelText('Amount')).toBeInTheDocument()
        expect(d.getByLabelText('Note')).toBeInTheDocument()
        for (const absent of ['Time', 'Currency']) expect(d.queryByText(absent)).not.toBeInTheDocument()
      }
      await userEvent.click(d.getByRole('button', { name: 'Cancel' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    }
  })

  it('TC-C-3225 Save with no change says "No changes to save" and sends no request', async () => {
    const deposit = thbDeposit('50000.0000', '2026-11-28')
    const api = cashApi(balancesOf([deposit]))
    openCash(api)
    await userEvent.click(await screen.findByRole('button', { name: /^Actions for deposit/ }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }))
    const d = await inDialog('Edit deposit')
    await userEvent.click(d.getByRole('button', { name: 'Save' }))
    expect(toast).toHaveBeenCalledWith('No changes to save')
    expect(api.calls.filter((c) => c.method !== 'GET')).toHaveLength(0)
  })

  const F1 = (): CashRead => balancesOf([tradeRow({ kind: 'buy', date: '2026-12-10', usd: '-800.0000', balanceUsd: '200.0000' }), usdDeposit('1000.0000', '2026-12-01')])

  async function editF1Amount(value: string) {
    const api = cashApi(F1())
    openCash(api)
    await userEvent.click(await screen.findByRole('button', { name: /^Actions for deposit/ }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }))
    const d = await inDialog('Edit deposit')
    const amount = d.getByLabelText('Amount')
    await userEvent.clear(amount)
    await userEvent.type(amount, value)
    return { api, d }
  }

  it('TC-C-3226 (as built) editing the deposit down to 700 names 10 Dec 2026 and 100.00 before any request', async () => {
    const { api, d } = await editF1Amount('700')
    expect(await d.findByText(/10 Dec 2026/)).toHaveTextContent('100.00')
    expect(api.calls.filter((c) => c.method !== 'GET')).toHaveLength(0)
  })

  // The case words the problem "Removing this leaves USD short on 10 Dec 2026"; the product reuses the live withdrawal
  // sentence "Not enough USD on 10 Dec 2026: 100.00 short." (cash:problem.short). Pinned until the owner picks the text.
  it.fails('TC-C-3226 [F-CASH-3] the edit problem reads "Removing this leaves USD short on 10 Dec 2026"', async () => {
    const { d } = await editF1Amount('700')
    expect(await d.findByText(/Removing this leaves USD short on 10 Dec 2026/, undefined, { timeout: 500 })).toBeInTheDocument()
  })

  it('TC-C-3227 a server 409 shows on Amount, or on Date when only the date changed; the dialog stays with the typed values', async () => {
    // Arrange
    const refuse = () => {
      throw new ApiError(409, { code: 'insufficient_cash', portfolioId: PID, currency: 'THB', date: '2026-12-02', missing: '100' })
    }
    const text = 'Not enough THB on 2 Dec 2026: 100.00 short.'
    const add = cashApi(FUNDED_THB(), { [POST]: refuse })
    const first = openCash(add)
    const d = await openKind('Deposit')
    // Act: an amount that looked fine
    await userEvent.type(d.getByLabelText('Amount'), '10')
    await userEvent.click(d.getByRole('button', { name: 'Add deposit' }))
    // Assert
    expect(await d.findByText(text, { selector: '#cash-amount-error' })).toBeInTheDocument()
    expect(dialog()).toBeInTheDocument()
    expect(d.getByLabelText('Amount')).toHaveValue('10')
    first.unmount()
    // Edit a deposit's date only
    const deposit = thbDeposit('100.0000', '2026-11-28')
    const edit = cashApi(balancesOf([deposit]), { [`PATCH /portfolios/${PID}/cash/${deposit.id}`]: refuse })
    openCash(edit)
    await userEvent.click(await screen.findByRole('button', { name: /^Actions for deposit/ }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }))
    const e = await inDialog('Edit deposit')
    await pickDate(e, '2026-11-27')
    await userEvent.click(e.getByRole('button', { name: 'Save' }))
    expect(await e.findByText(text, { selector: '#cash-date-error' })).toBeInTheDocument()
    expect(dialog()).toBeInTheDocument()
    expect(e.getByLabelText('Amount')).toHaveValue('100')
  })

  it('TC-C-3228 an invalid submit focuses the first invalid field and sends nothing', async () => {
    const api = cashApi(FUNDED_THB(), { [POST]: saved() })
    openCash(api)
    const dep = await openKind('Deposit')
    await userEvent.click(dep.getByRole('button', { name: 'Add deposit' }))
    await waitFor(() => expect(dep.getByLabelText('Amount')).toHaveFocus())
    await userEvent.click(dep.getByRole('radio', { name: 'Convert' }))
    await userEvent.type(dep.getByLabelText('Rate'), '0')
    await userEvent.click(dep.getByRole('button', { name: 'Convert' }))
    await waitFor(() => expect(dep.getByLabelText('Amount paid')).toHaveFocus())
    await userEvent.type(dep.getByLabelText('Amount paid'), '1000')
    await userEvent.click(dep.getByRole('button', { name: 'Convert' }))
    await waitFor(() => expect(dep.getByLabelText('Rate')).toHaveFocus())
    expect(api.callsTo(POST)).toHaveLength(0)
  })

  it('TC-C-3229 Ctrl+Enter sends one request; a second press of Add while pending sends none and the button keeps focus and is aria-disabled', async () => {
    // Arrange
    const slow = deferred<unknown>()
    const api = cashApi(FUNDED_THB(), { [POST]: () => slow.promise })
    openCash(api)
    const d = await openKind('Deposit')
    await userEvent.type(d.getByLabelText('Amount'), '5')
    const add = d.getByRole('button', { name: 'Add deposit' })
    // Act
    await userEvent.click(add)
    await userEvent.click(add)
    await userEvent.keyboard('{Control>}{Enter}{/Control}')
    // Assert
    await waitFor(() => expect(add).toHaveAttribute('aria-disabled', 'true'))
    expect(api.callsTo(POST)).toHaveLength(1)
    expect(add).toHaveFocus()
    slow.resolve(saved())
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('TC-C-3230 after a save the log re-reads and focus is on the new row\'s menu; after an edit on that row\'s menu', async () => {
    // Arrange
    const rows = [thbDeposit('30.0000', '2026-11-30'), thbDeposit('20.0000', '2026-11-29'), thbDeposit('10.0000', '2026-11-28')]
    let log: CashLogRow[] = [...rows]
    const fresh = cashRow({ kind: 'deposit', date: TODAY, currency: 'THB', amount: '5.0000', thb: '5.0000', balanceThb: '65.0000' })
    const target = rows[1] as CashLogRow
    const api = cashApi(() => balancesOf(log), {
      [POST]: () => {
        log = [fresh, ...log]
        return { entry: { ...fresh, stockId: null }, balances: { THB: '65.0000', USD: '0.0000' } }
      },
      [`PATCH /portfolios/${PID}/cash/${target.id}`]: () => {
        log = log.map((r) => (r.id === target.id ? { ...r, updatedAt: '2026-12-13T00:00:00.000Z', amount: '25.0000' } : r))
        return { entry: { ...target, stockId: null, amount: '25.0000', updatedAt: '2026-12-13T00:00:00.000Z' }, balances: { THB: '65.0000', USD: '0.0000' } }
      },
    })
    openCash(api)
    const d = await openKind('Deposit')
    await userEvent.type(d.getByLabelText('Amount'), '5')
    // Act: save
    const before = api.calls.length
    await userEvent.click(d.getByRole('button', { name: 'Add deposit' }))
    // Assert
    await waitFor(() => expect(document.querySelector(`[data-cash-menu="${fresh.id}"]`)).toHaveFocus())
    expect(api.calls.slice(before).filter((c) => c.method === 'GET' && c.path === `/portfolios/${PID}/cash`)).toHaveLength(1)
    // Act: edit
    await userEvent.click(document.querySelector(`[data-cash-menu="${target.id}"]`) as HTMLElement)
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }))
    const e = await inDialog('Edit deposit')
    const amount = e.getByLabelText('Amount')
    await userEvent.clear(amount)
    await userEvent.type(amount, '25')
    await userEvent.click(e.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(document.querySelector(`[data-cash-menu="${target.id}"]`)).toHaveFocus())
  })

  it('TC-C-3231 the delete dialog quotes the amount and date with a solid destructive Delete; a refused delete shows the alert, only Close, and keeps the entry', async () => {
    // Arrange
    const deposit = thbDeposit('50000.0000', '2026-11-28')
    const api = cashApi(balancesOf([deposit]), {
      [`DELETE /portfolios/${PID}/cash/${deposit.id}`]: () => {
        throw new ApiError(409, { code: 'insufficient_cash', portfolioId: PID, currency: 'USD', date: '2026-12-01', missing: '2219.7500' })
      },
    })
    openCash(api)
    await userEvent.click(await screen.findByRole('button', { name: /^Actions for deposit/ }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete…' }))
    const confirm = within(await screen.findByRole('alertdialog'))
    // Assert
    expect(confirm.getByText('฿50,000.00 on 28 Nov 2026. Balances change from the date on.')).toBeInTheDocument()
    const del = confirm.getByRole('button', { name: 'Delete' })
    expect(del).toHaveAttribute('data-variant', 'destructive')
    expect(del.className).toContain('bg-destructive')
    // Act
    await userEvent.click(del)
    expect(await confirm.findByRole('alert')).toHaveTextContent('Deleting it leaves USD short by 2,219.75 on 1 Dec 2026.')
    expect(confirm.getAllByRole('button').map((b) => b.textContent)).toEqual(['Close'])
    await userEvent.click(confirm.getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: /^Actions for deposit/ })).toBeInTheDocument()
  })

  it('TC-C-3232 the delete toast lasts 5,000 ms and its Undo sends the restore with the snapshot', async () => {
    // Arrange
    const deposit = thbDeposit('50000.0000', '2026-11-28')
    const snapshot = { ...deposit, source: undefined, stockId: null }
    const api = cashApi(balancesOf([deposit]), {
      [`DELETE /portfolios/${PID}/cash/${deposit.id}`]: { snapshot, balances: { THB: '0.0000', USD: '0.0000' } },
      [`POST /portfolios/${PID}/cash/restore`]: { entry: snapshot, balances: { THB: '50000.0000', USD: '0.0000' } },
    })
    openCash(api)
    await userEvent.click(await screen.findByRole('button', { name: /^Actions for deposit/ }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete…' }))
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete' }))
    // Assert: the window is the toast's duration (sonner removes it; the wall-clock part is sonner's, see the report)
    await waitFor(() => expect(toast).toHaveBeenCalled())
    const [message, options] = vi.mocked(toast).mock.calls[0] as unknown as [string, { duration: number; action: { label: string; onClick: () => void } }]
    expect(message).toBe('Deposit deleted')
    expect(options.duration).toBe(5000)
    options.action.onClick()
    await waitFor(() => expect(api.callsTo(`POST /portfolios/${PID}/cash/restore`)).toHaveLength(1))
    expect(api.callsTo(`POST /portfolios/${PID}/cash/restore`)[0]?.body).toEqual({ entry: snapshot })
  })
})

