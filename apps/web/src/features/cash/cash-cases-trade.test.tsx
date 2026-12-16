import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api-client'
import { mediaAt } from '@/test/media'
import { renderApp } from '@/test/render-app'
import { makeStock } from '@/test/stock-fixtures'
import { DEFAULT_SETTINGS, deferred, StubApi } from '@/test/stub-api'
import { api as stockApi, entry, open, pickDate, answer, section, stock } from '../transactions/test-helpers'
import { balancesOf, cashRow, PID, portfolio } from './cash-test-helpers'
import type { CashRead } from './cash-types'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

// portfolio-cash T-008: the component cases TC-C-3233..3249.
const GROWTH = '00000000-0000-4000-8000-0000000000a2'
const EMPTY_LOG = answer([])
const dime = { id: PID, name: 'Dime', description: null, currency: 'USD', transactions: 0 }
const growth = { id: GROWTH, name: 'Growth', description: null, currency: 'USD', transactions: 0 }
const usd = (amount: string, date = '2026-12-01', id?: string) => cashRow({ ...(id ? { id } : {}), kind: 'deposit', date, currency: 'USD', amount, usd: amount, balanceUsd: amount })
const cashAt = (...rows: ReturnType<typeof usd>[]): CashRead => balancesOf(rows)
const cashRoute = (id: string) => `GET /portfolios/${id}/cash`
const post = `POST /stocks/${stock.id}/transactions`

function stubs(read: CashRead | (() => CashRead | Promise<CashRead>), extra: Record<string, unknown> = {}, log: unknown = EMPTY_LOG, portfolios: unknown[] = [dime]): StubApi {
  return stockApi(log, { 'GET /portfolios': { items: portfolios }, [cashRoute(PID)]: typeof read === 'function' ? read : () => read, ...extra })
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
const shares = (d: ReturnType<typeof within>) => d.getByRole('textbox', { name: 'Shares', hidden: true })
const price = (d: ReturnType<typeof within>) => d.getByRole('textbox', { name: 'Price per share' })
async function fill(d: ReturnType<typeof within>, qty: string, each: string, date: string | null = '2026-12-01') {
  if (date) await pickDate(d, date)
  await userEvent.type(shares(d), qty)
  await userEvent.type(price(d), each)
}

describe('TC-C-3233..3241 trade dialog cash line', () => {
  it('TC-C-3233 the cash line reads "Cash: …" while the read is pending, then the figures with no shares, in a polite region', async () => {
    const slow = deferred<CashRead>()
    open(stubs(() => slow.promise))
    const d = await openAdd()
    await pickDate(d, '2026-12-01')
    expect(await d.findByText('Cash: …')).toHaveAttribute('aria-live', 'polite')
    slow.resolve(cashAt(usd('310.2500')))
    const line = await d.findByText('Cash on 1 Dec 2026: $310.25 · after: $310.25')
    expect(line).toHaveAttribute('aria-live', 'polite')
  })

  it('TC-C-3234 buying exactly the balance leaves $0.00 with no problem; one cent more is −$0.01 with the problem and Add cash', async () => {
    open(stubs(cashAt(usd('310.2500'))))
    const d = await openAdd()
    await fill(d, '1', '310.25')
    expect(await d.findByText('Cash on 1 Dec 2026: $310.25 · after: $0.00')).toBeInTheDocument()
    expect(d.queryByText(/Not enough USD/)).not.toBeInTheDocument()
    await userEvent.clear(price(d))
    await userEvent.type(price(d), '310.26')
    expect(await d.findByText('Cash on 1 Dec 2026: $310.25 · after: −$0.01')).toBeInTheDocument()
    expect(d.getByText('Not enough USD: 0.01 short.')).toHaveAttribute('id', 'tx-cash-error')
    expect(d.getByRole('button', { name: 'Add cash' })).toBeInTheDocument()
  })

  it('TC-C-3235 changing the date re-reads the line: the lowest balance from that date on is what counts', async () => {
    // Arrange: deposit 1,000 on 1 Dec, buy 800 on 10 Dec
    const log = balancesOf([
      { source: 'trade', id: '00000000-0000-4000-8000-0000000000e1', kind: 'buy', date: '2026-12-10', time: null, stock: { id: stock.id, ticker: 'NVDA', name: 'NVIDIA Corporation', market: 'US' }, thb: null, usd: '-800.0000', balanceThb: '0.0000', balanceUsd: '200.0000' },
      usd('1000.0000'),
    ])
    open(stubs(log))
    const d = await openAdd()
    // Act and assert: 1 x 300 on 5 Dec
    await fill(d, '1', '300', '2026-12-05')
    expect(await d.findByText('Cash on 5 Dec 2026: $200.00 · after: −$100.00')).toBeInTheDocument()
    expect(d.getByText(/Not enough USD/)).toBeInTheDocument()
    // 30 Nov, before the deposit
    await pickDate(d, '2026-11-30')
    expect(await d.findByText('Cash on 30 Nov 2026: $0.00 · after: −$300.00')).toBeInTheDocument()
    // 1 x 150 on 5 Dec
    await userEvent.clear(price(d))
    await userEvent.type(price(d), '150')
    await pickDate(d, '2026-12-05')
    expect(await d.findByText('Cash on 5 Dec 2026: $200.00 · after: $50.00')).toBeInTheDocument()
    expect(d.queryByText(/Not enough USD/)).not.toBeInTheDocument()
  })

  it('TC-C-3236 picking another portfolio loads its cash once; the line follows the selection', async () => {
    const api = stubs(cashAt(usd('310.2500')), { [cashRoute(GROWTH)]: cashAt(usd('5000.0000', '2026-12-01', '00000000-0000-4000-8000-0000000000e9')) }, EMPTY_LOG, [dime, growth])
    open(api)
    const d = await openAdd()
    await fill(d, '1', '100')
    expect(await d.findByText('Cash on 1 Dec 2026: $310.25 · after: $210.25')).toBeInTheDocument()
    const pick = async (name: RegExp) => {
      await userEvent.click(d.getByRole('combobox', { name: 'Portfolio' }))
      await userEvent.click(await screen.findByRole('option', { name }))
    }
    await pick(/Growth/)
    expect(await d.findByText('Cash on 1 Dec 2026: $5,000.00 · after: $4,900.00')).toBeInTheDocument()
    await pick(/Dime/)
    expect(await d.findByText('Cash on 1 Dec 2026: $310.25 · after: $210.25')).toBeInTheDocument()
    await pick(/Growth/)
    await d.findByText('Cash on 1 Dec 2026: $5,000.00 · after: $4,900.00')
    expect(api.callsTo(cashRoute(PID))).toHaveLength(1)
    expect(api.callsTo(cashRoute(GROWTH))).toHaveLength(1)
  })

  const MOVED = () => {
    const e = entry({ portfolioId: PID, date: '2026-12-01', shares: '10.0000', price: '100.0000' })
    const log = answer([e])
    return stubs(cashAt(usd('2000.0000')), { [cashRoute(GROWTH)]: cashAt(usd('100.0000', '2026-11-01', '00000000-0000-4000-8000-0000000000e8')) }, log, [dime, growth])
  }
  async function editMovedToGrowth(api: StubApi) {
    open(api)
    const menu = await waitFor(() => {
      const found = document.querySelector<HTMLElement>('[data-transaction-menu]')
      expect(found).not.toBeNull()
      return found!
    })
    await userEvent.click(menu)
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }))
    const d = within(await screen.findByRole('dialog'))
    await userEvent.click(d.getByRole('combobox', { name: 'Portfolio' }))
    await userEvent.click(await screen.findByRole('option', { name: /Growth/ }))
    return d
  }

  it('TC-C-3237 an edit that moves a trade shows both portfolios, and the problem names Growth and the amount missing', async () => {
    const d = await editMovedToGrowth(MOVED())
    expect(await d.findByText(/Growth · .*after:/)).toBeInTheDocument()
    expect(d.getByText(/Dime · .*after:/)).toBeInTheDocument()
    expect(d.getByText(/Growth · Not enough USD: 900\.00 short\./)).toBeInTheDocument()
  })

  it('TC-C-3238 Add cash deposits into the portfolio that is short, with the missing amount [pending owner R-7]', async () => {
    const api = MOVED()
    api.on(`POST /portfolios/${GROWTH}/cash`, { entry: { ...usd('900.0000'), stockId: null, stock: null }, balances: { THB: '0.0000', USD: '1000.0000' } })
    const d = await editMovedToGrowth(api)
    await userEvent.click(await d.findByRole('button', { name: 'Add cash' }))
    const nested = within(await screen.findByRole('dialog', { name: 'Add cash entry' }))
    expect(nested.getByRole('textbox', { name: /^Amount/ })).toHaveValue('900')
    await userEvent.click(nested.getByRole('button', { name: 'Add deposit' }))
    await waitFor(() => expect(api.callsTo(`POST /portfolios/${GROWTH}/cash`)).toHaveLength(1))
    expect(api.callsTo(`POST /portfolios/${PID}/cash`)).toHaveLength(0)
  })

  const SHORT = () => cashAt(usd('310.2500'))
  it('TC-C-3239 Add cash opens a nested deposit prefilled with the shortfall; Tab stays inside it; Escape closes only the nested dialog', async () => {
    open(stubs(SHORT()))
    const d = await openAdd()
    await fill(d, '5', '506')
    await userEvent.click(await d.findByRole('button', { name: 'Add cash' }))
    const nestedDialog = await screen.findByRole('dialog', { name: 'Add cash entry' })
    const nested = within(nestedDialog)
    expect(nested.getByRole('radio', { name: 'Deposit' })).toBeChecked()
    expect(nested.getByRole('radio', { name: 'USD' })).toBeChecked()
    expect(nested.getByRole('textbox', { name: /^Amount/ })).toHaveValue('2219.75')
    expect(nested.getByRole('button', { name: /^Date|\d{4}$/ })).toHaveTextContent('1 Dec 2026')
    for (let i = 0; i < 14; i++) {
      await userEvent.tab()
      expect(nestedDialog).toContainElement(document.activeElement as HTMLElement)
    }
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add cash entry' })).not.toBeInTheDocument())
    expect(screen.getByRole('dialog', { name: /Add trade/ })).toBeInTheDocument()
    expect(shares(d)).toHaveValue('5')
    expect(price(d)).toHaveValue('506')
  })

  it('TC-C-3240 a failed nested save is an alert inside the nested dialog and keeps the trade; a changed amount of 3000 then clears the problem', async () => {
    let read = SHORT()
    let fail = true
    const api = stubs(() => read, {
      [`POST /portfolios/${PID}/cash`]: () => {
        if (fail) throw new ApiError(500, { code: 'boom' })
        read = cashAt(usd('3310.2500'))
        return { entry: { ...usd('3000.0000'), stockId: null, stock: null }, balances: { THB: '0.0000', USD: '3310.2500' } }
      },
    })
    open(api)
    const d = await openAdd()
    await fill(d, '5', '506')
    await userEvent.click(await d.findByRole('button', { name: 'Add cash' }))
    const nested = within(await screen.findByRole('dialog', { name: 'Add cash entry' }))
    await userEvent.click(nested.getByRole('button', { name: 'Add deposit' }))
    expect(await nested.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Add cash entry' })).toBeInTheDocument()
    expect(shares(d)).toHaveValue('5')
    // Fresh: the amount is changed to 3000
    fail = false
    const amount = nested.getByRole('textbox', { name: /^Amount/ })
    await userEvent.clear(amount)
    await userEvent.type(amount, '3000')
    await userEvent.click(nested.getByRole('button', { name: 'Add deposit' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add cash entry' })).not.toBeInTheDocument())
    expect(await d.findByText('Cash on 1 Dec 2026: $3,310.25 · after: $780.25')).toBeInTheDocument()
    expect(d.queryByText(/Not enough USD/)).not.toBeInTheDocument()
  })

  it('TC-C-3241 a sell with a fee above its proceeds shows a problem; a server 409 on a buy that looked funded sits on tx-cash-error, linked from Shares and Price', async () => {
    // Arrange: USD 0
    const first = open(stubs(balancesOf([])))
    const d = await openAdd()
    await userEvent.click(d.getByRole('radio', { name: 'Sell' }))
    await pickDate(d, '2026-12-01')
    await userEvent.type(shares(d), '1')
    await userEvent.type(price(d), '500')
    await userEvent.type(d.getByRole('textbox', { name: /^Fee/ }), '600')
    expect(await d.findByText(/after: −\$100\.00/)).toBeInTheDocument()
    expect(d.getByText('Not enough USD: 100.00 short.')).toBeInTheDocument()
    first.unmount()
    // Fresh: a buy the client thought funded
    const api = stubs(cashAt(usd('100000.0000')), {
      [post]: () => {
        throw new ApiError(409, { code: 'insufficient_cash', portfolioId: PID, currency: 'USD', date: '2026-12-10', missing: '100.0000' })
      },
    })
    open(api)
    const e = await openAdd()
    await fill(e, '5', '506')
    await userEvent.click(e.getByRole('button', { name: 'Add trade' }))
    const error = await e.findByText('Not enough USD on 10 Dec 2026: 100.00 short.')
    expect(error).toHaveAttribute('id', 'tx-cash-error')
    expect(shares(e)).toHaveAttribute('aria-describedby', expect.stringContaining('tx-cash-error'))
    expect(price(e)).toHaveAttribute('aria-describedby', expect.stringContaining('tx-cash-error'))
  })
})

// ---- first-buy card (TC-C-3242..3246) ----
const created = makeStock({ ticker: 'NVDA', name: 'NVIDIA Corporation' })
type Pf = { id: string; name: string; description: null; currency: 'USD' | 'THB'; transactions: number }
const dimePf: Pf = { id: PID, name: 'Dime', description: null, currency: 'USD', transactions: 1 }
const body = (api: StubApi) => api.callsTo('POST /stocks').at(-1)?.body as { firstBuy: Record<string, string> }

async function openNew(portfolios: Pf[] = [], read?: CashRead, extra: Record<string, unknown> = {}, market: 'US' | 'TH' = 'US') {
  const user = userEvent.setup()
  const api = new StubApi({
    'GET /portfolios': { items: portfolios },
    'GET /lists': { items: [] },
    'GET /stocks': { items: [] },
    'POST /stocks': created,
    [`GET /stocks/${created.id}`]: created,
    ...(read ? { [cashRoute(PID)]: read } : {}),
    ...extra,
  })
  renderApp('/stocks/new', api)
  await screen.findByRole('dialog', { name: 'Add stock' })
  await user.click(screen.getByRole('radio', { name: market }))
  await user.type(screen.getByRole('textbox', { name: /^Ticker/ }), market === 'US' ? 'NVDA' : 'PTT')
  await user.click(screen.getByRole('combobox', { name: /^Exchange/ }))
  await user.click(await screen.findByRole('option', { name: market === 'US' ? 'NASDAQ' : 'SET' }))
  await user.type(screen.getByRole('textbox', { name: /^Company name/ }), market === 'US' ? 'NVIDIA Corporation' : 'PTT Public Company')
  await user.click(screen.getByRole('checkbox', { name: 'I already hold this stock' }))
  fireEvent.change(screen.getByLabelText(/^Date/), { target: { value: '2026-11-01' } })
  return { user, api }
}
const field = (name: RegExp) => screen.getByRole('textbox', { name })
async function trade(user: ReturnType<typeof userEvent.setup>, qty: string, each: string, fee = '') {
  await user.type(field(/^Shares/), qty)
  await user.type(field(/^Price per share/), each)
  if (fee) await user.type(field(/^Fee/), fee)
}
const funded = (amount: string): CashRead => balancesOf([cashRow({ kind: 'deposit', date: '2020-01-01', currency: 'USD', amount, usd: amount, balanceUsd: amount })])

describe('TC-C-3242..3246 first-buy card', () => {
  it('TC-C-3242 Deposit shows for a new Main (1201) and for Dime with 100 (1101), and is hidden for Dime with 5,000', async () => {
    const none = await openNew()
    await trade(none.user, '10', '120', '1')
    expect(field(/^Deposit/)).toHaveValue('1201')
    expect(screen.getByText('Cash added to Main before this buy.')).toBeInTheDocument()
    expect(within(field(/^Deposit/).closest('[data-slot="input-group"]') as HTMLElement).getByText('$')).toBeInTheDocument()
  })

  it('TC-C-3242 Dime with USD 5,000 hides Deposit', async () => {
    const rich = await openNew([dimePf], funded('5000.0000'))
    await trade(rich.user, '10', '120', '1')
    await waitFor(() => expect(rich.api.callsTo(cashRoute(PID))).toHaveLength(1))
    expect(screen.queryByRole('textbox', { name: /^Deposit/ })).not.toBeInTheDocument()
  })

  it('TC-C-3242 Dime with USD 100 shows Deposit 1101', async () => {
    const poor = await openNew([dimePf], funded('100.0000'))
    await trade(poor.user, '10', '120', '1')
    await waitFor(() => expect(field(/^Deposit/)).toHaveValue('1101'))
    expect(screen.getByText('Cash added to Dime before this buy.')).toBeInTheDocument()
  })

  it('TC-C-3243 Deposit follows the trade until edited, then stays and is sent as typed', async () => {
    const { user, api } = await openNew()
    await trade(user, '10', '120', '1')
    expect(field(/^Deposit/)).toHaveValue('1201')
    await user.clear(field(/^Shares/))
    await user.type(field(/^Shares/), '20')
    expect(field(/^Deposit/)).toHaveValue('2401')
    await user.clear(field(/^Deposit/))
    await user.type(field(/^Deposit/), '2000')
    await user.clear(field(/^Shares/))
    await user.type(field(/^Shares/), '5')
    expect(field(/^Deposit/)).toHaveValue('2000')
    await user.click(screen.getByRole('button', { name: 'Save stock' }))
    await waitFor(() => expect(api.callsTo('POST /stocks')).toHaveLength(1))
    expect(body(api).firstBuy.deposit).toBe('2000')
  })

  it('TC-C-3244 (as built) a Deposit of 1000 against a cost of 1,201 is a problem under Deposit before submit; submit sends nothing', async () => {
    const { user, api } = await openNew()
    await trade(user, '10', '120', '1')
    await user.clear(field(/^Deposit/))
    await user.type(field(/^Deposit/), '1000')
    expect(await screen.findByText('Not enough USD: 201.00 short.')).toHaveAttribute('id', 'stock-buyDeposit-error')
    await user.click(screen.getByRole('button', { name: 'Save stock' }))
    expect(api.callsTo('POST /stocks')).toHaveLength(0)
  })

  // The case says "the cash line shows after: −$201.00"; the first-buy card has no cash line, it shows the problem under
  // the Deposit field (first-buy-cash.ts). Pinned as F-CASH-5 until the owner decides which the design means.
  it.fails('TC-C-3244 [F-CASH-5] the cash line shows "after: −$201.00" before submit', async () => {
    const { user } = await openNew()
    await trade(user, '10', '120', '1')
    await user.clear(field(/^Deposit/))
    await user.type(field(/^Deposit/), '1000')
    expect(await screen.findByText(/after: −\$201\.00/, undefined, { timeout: 500 })).toBeInTheDocument()
  })

  it('TC-C-3245 a server 409 insufficient_cash at firstBuy is a form-level alert with the date and amount [pending owner R-8]', async () => {
    const { user, api } = await openNew([], undefined, {
      'POST /stocks': () => {
        throw new ApiError(409, { code: 'insufficient_cash', currency: 'USD', date: '2026-11-01', missing: '201' })
      },
    })
    await trade(user, '10', '120', '1')
    await user.click(screen.getByRole('button', { name: 'Save stock' }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Not enough USD on 1 Nov 2026: 201.00 short.')
    expect(api.callsTo('POST /stocks')).toHaveLength(1)
  })

  it('TC-C-3246 a Thai stock first buy shows Deposit in baht with the ฿ addon and sends 3560', async () => {
    const { user, api } = await openNew([], undefined, {}, 'TH')
    await trade(user, '100', '35.5', '10')
    expect(field(/^Deposit/)).toHaveValue('3560')
    expect(within(field(/^Deposit/).closest('[data-slot="input-group"]') as HTMLElement).getByText('฿')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save stock' }))
    await waitFor(() => expect(api.callsTo('POST /stocks')).toHaveLength(1))
    expect(body(api).firstBuy.deposit).toBe('3560')
  })
})

// ---- other dialogs (TC-C-3247..3249) ----
const adbe = makeStock({ ticker: 'ADBE', name: 'Adobe Inc.' })

describe('TC-C-3247..3249 delete stock, delete portfolio, portfolio cards', () => {
  async function refuseDelete(portfolioId: string, portfolioName: string) {
    const api = new StubApi({
      [`GET /stocks/${adbe.id}`]: adbe,
      'GET /stocks': { items: [adbe] },
      'GET /lists': { items: [] },
      'GET /portfolios': { items: [dime, growth] },
      [`DELETE /stocks/${adbe.id}`]: () => {
        throw new ApiError(409, { code: 'insufficient_cash', portfolioId, currency: 'USD', date: '2026-12-05', missing: '1000.0000' })
      },
    })
    const view = renderApp(`/stocks/${adbe.id}`, api)
    const more = await screen.findByRole('button', { name: 'More actions' })
    await userEvent.click(more)
    await userEvent.click(await screen.findByRole('menuitem', { name: /Delete/ }))
    const dialog = within(await screen.findByRole('alertdialog'))
    await userEvent.click(dialog.getByRole('button', { name: 'Delete' }))
    const alert = await dialog.findByRole('alert')
    expect(alert).toHaveTextContent(`Deleting ADBE removes its sells, which leaves USD cash in ${portfolioName} short by 1,000.00 on 5 Dec 2026.`)
    return { ...view, dialog, alert }
  }

  it('TC-C-3247 a refused stock delete moves focus to the alert, offers a keyboard link to the Cash tab, and Close returns to the page', async () => {
    const { router, dialog, alert } = await refuseDelete(PID, 'Dime')
    await waitFor(() => expect(alert).toHaveFocus())
    await userEvent.tab()
    const link = dialog.getByRole('link', { name: 'Open Dime cash' })
    expect(link).toHaveFocus()
    expect(link).toHaveAttribute('href', `/portfolios/${PID}?tab=cash`)
    expect(router.state.location.pathname).toBe(`/stocks/${adbe.id}`)
    await userEvent.tab()
    expect(dialog.getByRole('button', { name: 'Close' })).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(router.state.location.pathname).toBe(`/stocks/${adbe.id}`)
    expect(document.activeElement).not.toBe(document.body)
  })

  it('TC-C-3247 when the failing portfolio is the second one, the alert names it', async () => {
    const { dialog } = await refuseDelete(GROWTH, 'Growth')
    expect(dialog.getByRole('link', { name: 'Open Growth cash' })).toHaveAttribute('href', `/portfolios/${GROWTH}?tab=cash`)
  })

  it.each([
    [{ transactions: 42, cashEntries: 6 }, 'This portfolio still has 42 trades and 6 cash entries. Move or delete them first.'],
    [{ transactions: 0, cashEntries: 1 }, 'This portfolio still has 1 cash entry. Move or delete them first.'],
  ])('TC-C-3248 delete portfolio counts trades and cash entries: %j', async (counts, text) => {
    const api = new StubApi({
      'GET /portfolios': { items: [portfolio(), portfolio({ id: 'other', name: 'Other' })] },
      'GET /settings': DEFAULT_SETTINGS,
      'GET /stocks': { items: [] },
      'GET /lists': { items: [] },
      'DELETE /portfolios/:id': () => {
        throw new ApiError(409, { code: 'portfolio_not_empty', ...counts })
      },
    })
    renderApp('/portfolios', api)
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for Dime' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: /Delete…/ }))
    const confirm = within(await screen.findByRole('alertdialog'))
    await userEvent.click(confirm.getByRole('button', { name: 'Delete' }))
    expect(await confirm.findByText(text)).toBeInTheDocument()
  })

  it('TC-C-3249 the card Cash line shows both currencies, zero included, as one wrapping line at 360 px', async () => {
    vi.stubGlobal('matchMedia', mediaAt(360))
    const full = portfolio({ id: 'd1', name: 'Dime', cash: { THB: '12500.0000', USD: '310.2500' } })
    const zero = portfolio({ id: 'm1', name: 'Main', cash: { THB: '0.0000', USD: '0.0000' } })
    const view = renderApp('/portfolios', new StubApi({ 'GET /portfolios': { items: [full, zero] }, 'GET /settings': DEFAULT_SETTINGS }))
    const lineOf = async (name: string) => {
      const card = (await screen.findByRole('heading', { name })).closest('[data-slot="card"]') as HTMLElement
      return within(card).getByText((_t, el) => el?.tagName === 'P' && (el.textContent ?? '').startsWith('Cash '))
    }
    const a = await lineOf('Dime')
    const b = await lineOf('Main')
    expect(a.textContent).toBe('Cash ฿12,500.00 · $310.25')
    expect(b.textContent).toBe('Cash ฿0.00 · $0.00')
    for (const line of [a, b]) expect(line.className).not.toMatch(/whitespace-nowrap|overflow-x|truncate/)
    view.unmount()
    vi.stubGlobal('matchMedia', mediaAt(1024))
  })
})
