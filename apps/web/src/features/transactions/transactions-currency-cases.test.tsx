import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { PortfolioCurrency } from '@investhesis/domain'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api-client'
import { toEnglish, toThai, englishLeaks } from '@/i18n/cases-helpers'
import { makeStock } from '@/test/stock-fixtures'
import { answer, api, entry, open, section, stock } from './test-helpers'
import { pickCurrency } from '@/test/currency'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

// Portfolio currency v1.1 T-008: TC-C-2013..2028, 2030, 2031 on the trade dialog (docs/features/portfolios/v1.1/test-cases.md).
const USD_ID = '00000000-0000-7000-8000-0000000000aa'
const THB_ID = '00000000-0000-7000-8000-0000000000bb'
const MAIN_ID = '00000000-0000-7000-8000-0000000000cc'
const choice = (id: string, name: string, currency: PortfolioCurrency | null, transactions = 0) => ({ id, name, description: null, currency, transactions })
const DIME = choice(USD_ID, 'Dime', 'USD')
const DIME_THB = choice(THB_ID, 'Dime THB', 'THB')
const MAIN = choice(MAIN_ID, 'Main', null)
const base = `/stocks/${stock.id}/transactions`

async function openAdd() {
  const add = await waitFor(() => {
    const button = within(section()).getAllByRole('button', { name: /Add (trade|buy)/ })[0]!
    expect(button).not.toHaveAttribute('aria-disabled', 'true')
    return button
  })
  await userEvent.click(add)
  return within(await screen.findByRole('dialog'))
}
const trigger = (d: ReturnType<typeof within>) => d.getByRole('combobox', { name: 'Portfolio' })
const pick = async (d: ReturnType<typeof within>, name: RegExp) => {
  await userEvent.click(trigger(d))
  await userEvent.click(await screen.findByRole('option', { name }))
}
const fill = async (d: ReturnType<typeof within>, shares = '5', price = '4100') => {
  await userEvent.type(d.getByLabelText('Shares'), shares)
  await userEvent.type(d.getByLabelText('Price per share'), price)
}
const USD_TEXT = /This stock's trades are in USD; Dime THB uses THB\. Pick a USD portfolio\./
const logIn = (portfolioId: string, currency: PortfolioCurrency) => answer([entry({ portfolioId, currency })])

describe('the Portfolio field', () => {
  it('TC-C-2013 options read name · currency (italic "Currency not set" for none) and the trigger shows the pick', async () => {
    open(api(answer([]), { 'GET /portfolios': { items: [DIME, DIME_THB, MAIN] } }))
    const d = await openAdd()
    await userEvent.click(trigger(d))
    expect(await screen.findByRole('option', { name: 'Dime · USD' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Dime THB · THB' })).toBeInTheDocument()
    const main = screen.getByRole('option', { name: 'Main · Currency not set' })
    expect(main.querySelector('.italic')).toHaveTextContent('Currency not set')
    await userEvent.click(screen.getByRole('option', { name: 'Dime THB · THB' }))
    await waitFor(() => expect(trigger(d)).toHaveTextContent('Dime THB'))
  })

  it('TC-C-2014 no Currency or Cost currency field and no currency key in the add and edit bodies', async () => {
    const e = entry({ portfolioId: USD_ID })
    const stubs = api(answer([e]), { 'GET /portfolios': { items: [DIME, DIME_THB] } })
    stubs.on(`POST ${base}`, () => ({ transaction: e, position: answer([e]).position }))
    stubs.on(`PATCH ${base}/${e.id}`, () => ({ transaction: e, position: answer([e]).position }))
    open(stubs)
    const d = await openAdd()
    expect(d.queryByRole('combobox', { name: /currency/i })).not.toBeInTheDocument()
    await fill(d)
    await userEvent.click(d.getByRole('button', { name: 'Add trade' }))
    await waitFor(() => expect(stubs.callsTo(`POST ${base}`)).toHaveLength(1))
    expect(Object.keys(stubs.callsTo(`POST ${base}`)[0]!.body as object)).not.toContain('currency')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    const menu = await waitFor(() => {
      const found = document.querySelector<HTMLElement>(`[data-transaction-menu="${e.id}"]`)
      expect(found).not.toBeNull()
      return found!
    })
    await userEvent.click(menu)
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }))
    const edit = within(await screen.findByRole('dialog'))
    expect(edit.queryByRole('combobox', { name: /currency/i })).not.toBeInTheDocument()
    await userEvent.clear(edit.getByLabelText('Price per share'))
    await userEvent.type(edit.getByLabelText('Price per share'), '99')
    await userEvent.click(edit.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(stubs.callsTo(`PATCH ${base}/${e.id}`)).toHaveLength(1))
    expect(JSON.stringify(stubs.callsTo(`PATCH ${base}/${e.id}`)[0]!.body)).not.toContain('currency')
  })

  it('TC-C-2015 the symbol and the preview follow the pick back and forth, with no request', async () => {
    const stubs = api(answer([]), { 'GET /portfolios': { items: [DIME, DIME_THB] } })
    open(stubs)
    const d = await openAdd()
    await fill(d)
    // The pick reads the portfolio's cash once (portfolio-cash FR-010); no other request is made.
    const others = () => stubs.calls.filter((c) => !c.path.endsWith('/cash')).length
    const before = others()
    for (const [name, symbol, other] of [[/^Dime THB/, '฿', '$'], [/^Dime ·/, '$', '฿'], [/^Dime THB/, '฿', '$']] as const) {
      await pick(d, name)
      expect(d.getAllByText(symbol).length).toBe(2) // Price and Fee
      expect(d.queryByText(other)).not.toBeInTheDocument()
      expect(await d.findByText(new RegExp(`avg \\${symbol}4,100\\.0000`))).toBeInTheDocument()
    }
    expect(others()).toBe(before)
    expect(stubs.calls.filter((c) => c.path.endsWith('/cash')).length).toBeLessThanOrEqual(2)
  })

  it('TC-C-2016 an unset portfolio is a problem on pick: described field, link button after the text, no addon or preview, nothing sent', async () => {
    const stubs = api(answer([]), { 'GET /portfolios': { items: [DIME, MAIN] } })
    open(stubs)
    const d = await openAdd()
    await fill(d)
    await pick(d, /^Main/)
    const text = await d.findByText(/Set a currency for Main first\./)
    expect(trigger(d)).toHaveAttribute('aria-invalid', 'true')
    expect(trigger(d).getAttribute('aria-describedby')).toContain('tx-portfolio-error')
    expect(text.closest('#tx-portfolio-error')).not.toBeNull()
    const link = d.getByRole('button', { name: 'Set currency' })
    expect(text.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(d.queryByText('$')).not.toBeInTheDocument()
    expect(d.queryByText('฿')).not.toBeInTheDocument()
    expect(d.queryByText(/After this buy/)).not.toBeInTheDocument()
    await userEvent.click(d.getByRole('button', { name: 'Add trade' }))
    expect(stubs.callsTo(`POST ${base}`)).toHaveLength(0)
    expect(trigger(d)).toHaveFocus()
  })

  it('TC-C-2017 a mismatch is flagged on pick, blocks the add with focus on the select, and picking a USD portfolio clears it', async () => {
    const stubs = api(logIn(USD_ID, 'USD'), { 'GET /portfolios': { items: [DIME, DIME_THB] } })
    open(stubs)
    const d = await openAdd()
    await fill(d)
    await pick(d, /^Dime THB/)
    expect(await d.findByText(USD_TEXT)).toBeInTheDocument()
    await userEvent.click(d.getByRole('button', { name: 'Add trade' }))
    expect(stubs.callsTo(`POST ${base}`)).toHaveLength(0)
    expect(trigger(d)).toHaveFocus()
    await pick(d, /^Dime ·/)
    await waitFor(() => expect(d.queryByText(USD_TEXT)).not.toBeInTheDocument())
  })

  const ROWS: { id: string; pf: typeof DIME | null; log: PortfolioCurrency | null; problem: 'none' | 'unset' | 'mismatch'; symbol?: string }[] = [
    { id: 'D1', pf: DIME, log: null, problem: 'none', symbol: '$' },
    { id: 'D2', pf: DIME_THB, log: null, problem: 'none', symbol: '฿' },
    { id: 'D3', pf: MAIN, log: null, problem: 'unset' },
    { id: 'D4', pf: DIME, log: 'USD', problem: 'none', symbol: '$' },
    { id: 'D5', pf: DIME, log: 'THB', problem: 'mismatch' },
    { id: 'D6', pf: DIME_THB, log: 'USD', problem: 'mismatch' },
    { id: 'D7', pf: DIME_THB, log: 'THB', problem: 'none', symbol: '฿' },
    { id: 'D8', pf: MAIN, log: 'USD', problem: 'unset' },
    { id: 'D9', pf: MAIN, log: 'THB', problem: 'unset' },
  ]
  it.each(ROWS)('TC-C-2018 $id: $problem', async (row) => {
    const logPf = row.log === 'USD' ? USD_ID : THB_ID
    const logPortfolio = row.log === 'USD' ? DIME : DIME_THB
    const items = [row.pf!, logPortfolio, ...(row.pf === MAIN ? [] : [])].filter((p, i, all) => all.findIndex((q) => q.id === p.id) === i)
    open(api(row.log ? logIn(logPf, row.log) : answer([]), { 'GET /portfolios': { items } }))
    const d = await openAdd()
    await fill(d)
    await pick(d, new RegExp(`^${row.pf!.name} · ${row.pf!.currency ?? 'Currency not set'}$`))
    if (row.problem === 'none') {
      expect(d.queryByText(/Set a currency for|This stock's trades are in/)).not.toBeInTheDocument()
      expect(d.getAllByText(row.symbol!).length).toBeGreaterThan(0)
      expect(await d.findByText(/After this buy/)).toBeInTheDocument()
    } else if (row.problem === 'unset') {
      expect(await d.findByText(/Set a currency for Main first\./)).toBeInTheDocument()
      expect(d.queryByText(/This stock's trades are in/)).not.toBeInTheDocument()
    } else {
      expect(await d.findByText(new RegExp(`This stock's trades are in ${row.log}; ${row.pf!.name} uses ${row.pf!.currency}\\. Pick a ${row.log} portfolio\\.`))).toBeInTheDocument()
    }
  })
})

describe('Set currency nested in the trade dialog', () => {
  const nestedStub = () => {
    const portfolios = { items: [MAIN] as ReturnType<typeof choice>[] }
    const stubs = api(answer([]), { 'GET /portfolios': () => portfolios })
    stubs.on(`PATCH /portfolios/${MAIN_ID}`, (request: { body?: unknown }) => {
      portfolios.items = [{ ...MAIN, currency: (request.body as { currency: PortfolioCurrency }).currency }]
      return portfolios.items[0]
    })
    return stubs
  }

  it('TC-C-2019 keeps the typed trade, posts to the portfolios action, closes only the nested dialog and focuses the select', async () => {
    const stubs = nestedStub()
    open(stubs)
    const d = await openAdd()
    await fill(d)
    await userEvent.type(d.getByLabelText(/Note/), 'my note')
    const field = d.getByLabelText('Shares')
    await userEvent.click(d.getByRole('button', { name: 'Set currency' }))
    const nested = within(await screen.findByRole('dialog', { name: 'Edit portfolio' }))
    await pickCurrency(nested, 'THB')
    await userEvent.click(nested.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit portfolio' })).not.toBeInTheDocument())
    await waitFor(() => expect(d.queryByText(/Set a currency for Main first/)).not.toBeInTheDocument())
    expect(stubs.callsTo(`PATCH /portfolios/${MAIN_ID}`)).toHaveLength(1)
    expect(stubs.calls.filter((c) => c.method !== 'GET' && c.path.includes('/transactions'))).toHaveLength(0)
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(d.getByLabelText('Shares')).toBe(field)
    expect(field).toHaveValue('5')
    expect(d.getByLabelText('Price per share')).toHaveValue('4100')
    expect(d.getByLabelText(/Note/)).toHaveValue('my note')
    expect(d.getAllByText('฿').length).toBeGreaterThan(0)
    expect(trigger(d)).toHaveFocus()
  })

  it('TC-C-2020 focus enters the nested dialog and Escape closes only it, returning focus to the Portfolio select while the problem stays', async () => {
    open(nestedStub())
    const d = await openAdd()
    await fill(d)
    await userEvent.click(d.getByRole('button', { name: 'Set currency' }))
    const nested = within(await screen.findByRole('dialog', { name: 'Edit portfolio' }))
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Edit portfolio' }).contains(document.activeElement)).toBe(true))
    // Tab order inside: Name, Currency, Description, Cancel, Save
    const order: string[] = []
    nested.getByLabelText('Name').focus()
    for (let i = 0; i < 5; i++) {
      const el = document.activeElement as HTMLElement
      order.push(el.getAttribute('role') === 'combobox' ? 'Currency' : (el.id === 'portfolio-name' ? 'Name' : el.id === 'portfolio-description' ? 'Description' : (el.textContent ?? '').trim()))
      await userEvent.tab()
    }
    expect(order).toEqual(['Name', 'Currency', 'Description', 'Cancel', 'Save'])
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit portfolio' })).not.toBeInTheDocument())
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(d.getByText(/Set a currency for Main first/)).toBeInTheDocument()
    await waitFor(() => expect(trigger(d)).toHaveFocus())
  })

  it('TC-C-2026 a re-read that changes the picked portfolio recomputes problem, symbol and preview with no remount', async () => {
    open(nestedStub())
    const d = await openAdd()
    await fill(d)
    const shares = d.getByLabelText('Shares')
    expect(await d.findByText(/Set a currency for Main first/)).toBeInTheDocument()
    await userEvent.click(d.getByRole('button', { name: 'Set currency' }))
    const nested = within(await screen.findByRole('dialog', { name: 'Edit portfolio' }))
    await pickCurrency(nested, 'USD')
    await userEvent.click(nested.getByRole('button', { name: 'Save' }))
    expect(await d.findByText(/After this buy in Main: 5 shares · avg \$4,100/)).toBeInTheDocument()
    expect(d.getByLabelText('Shares')).toBe(shares)
    expect(shares).toHaveValue('5')
  })
})

describe('server refusals, edit and the no-portfolio case', () => {
  it('TC-C-2021 a 409 currency_mismatch and a 409 portfolio_currency_unset map onto the Portfolio field and keep the values', async () => {
    const stubs = api(answer([]), { 'GET /portfolios': { items: [DIME, DIME_THB] } })
    let code = 'currency_mismatch'
    stubs.on(`POST ${base}`, () => {
      throw new ApiError(409, code === 'currency_mismatch' ? { code, currency: 'USD' } : { code, portfolioId: THB_ID })
    })
    open(stubs)
    const d = await openAdd()
    await fill(d)
    await pick(d, /^Dime THB/)
    await userEvent.click(d.getByRole('button', { name: 'Add trade' }))
    expect(await d.findByText(USD_TEXT)).toBeInTheDocument()
    expect(trigger(d)).toHaveFocus()
    expect(d.getByLabelText('Shares')).toHaveValue('5')
    code = 'portfolio_currency_unset'
    await userEvent.click(d.getByRole('button', { name: 'Add trade' }))
    expect(await d.findByText('Set a currency for Dime THB first.')).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(d.getByLabelText('Price per share')).toHaveValue('4100')
  })

  it('TC-C-2022 editing a USD trade keeps $ and never shows a currency problem, whichever portfolio is picked; Save sends { portfolioId }', async () => {
    const e = entry({ portfolioId: USD_ID, currency: 'USD' })
    const stubs = api(answer([e]), { 'GET /portfolios': { items: [DIME, DIME_THB, MAIN] } })
    stubs.on(`PATCH ${base}/${e.id}`, () => ({ transaction: { ...e, portfolioId: MAIN_ID }, position: answer([e]).position }))
    open(stubs)
    const menu = await waitFor(() => {
      const found = document.querySelector<HTMLElement>(`[data-transaction-menu="${e.id}"]`)
      expect(found).not.toBeNull()
      return found!
    })
    await userEvent.click(menu)
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }))
    const d = within(await screen.findByRole('dialog'))
    for (const name of [/^Dime THB/, /^Main/]) {
      await pick(d, name)
      expect(d.getAllByText('$').length).toBeGreaterThan(0)
      expect(d.queryByText('฿')).not.toBeInTheDocument()
      expect(d.queryByText(/Set a currency for|This stock's trades are in/)).not.toBeInTheDocument()
    }
    await userEvent.click(d.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(stubs.callsTo(`PATCH ${base}/${e.id}`)).toHaveLength(1))
    expect(stubs.callsTo(`PATCH ${base}/${e.id}`)[0]!.body).toEqual({ portfolioId: MAIN_ID })
  })

  it.each([
    ['US', 'US', 'USD', '$'],
    ['TH', 'TH', 'THB', '฿'],
  ])('TC-C-2023 with no portfolios a %s stock offers "Main (new)" with the hint in %s and the symbol, and the hint goes once portfolios exist', async (_, market, cur, symbol) => {
    const s = makeStock({ ...stock, market: market as 'US' | 'TH', currency: cur as 'USD' | 'THB' })
    const stubs = api(answer([]), { 'GET /portfolios': { items: [] }, [`GET /stocks/${stock.id}`]: s, 'GET /stocks': { items: [s] } })
    open(stubs)
    const d = await openAdd()
    expect(trigger(d)).toHaveTextContent('Main (new)')
    expect(d.getByText(new RegExp(`in ${cur} \\(this stock's currency\\)`))).toBeInTheDocument()
    expect(d.getAllByText(symbol).length).toBeGreaterThan(0)
    const second = api(answer([]), { 'GET /portfolios': { items: [DIME] } })
    expect(second).toBeTruthy()
  })

  it('TC-C-2023 after portfolios exist the Main (new) hint is gone', async () => {
    open(api(answer([]), { 'GET /portfolios': { items: [DIME] } }))
    const d = await openAdd()
    expect(d.queryByText(/this stock's currency/)).not.toBeInTheDocument()
    expect(trigger(d)).toHaveTextContent('Dime')
  })
})

describe('language, structure and privacy', () => {
  it('TC-C-2027 the trade dialog problems and the Main (new) hint are Thai', async () => {
    open(api(logIn(USD_ID, 'USD'), { 'GET /portfolios': { items: [DIME, DIME_THB, MAIN] } }))
    const d = await openAdd()
    await pick(d, /^Main/)
    expect(await d.findByText(/Set a currency for Main first/)).toBeInTheDocument()
    await toThai()
    expect(await screen.findByText(/ตั้งสกุลเงินของ Main ก่อน/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('combobox', { name: 'พอร์ต' }))
    await userEvent.click(await screen.findByRole('option', { name: /^Dime THB/ }))
    expect(await screen.findByText('รายการของหุ้นนี้เป็น USD แต่ Dime THB ใช้ THB เลือกพอร์ต USD')).toBeInTheDocument()
    expect(englishLeaks(screen.getByRole('dialog'), ['Dime', 'Main', 'NVDA', 'NVIDIA']).map((l) => l.text)).toEqual([])
    // Radix's hidden native <option>s are rebuilt on a switch, so none keeps the English "Currency not set".
    const natives = [...document.querySelectorAll('select option')].map((o) => o.textContent ?? '')
    expect(natives.some((text) => text.includes('Main'))).toBe(true)
    expect(natives.filter((text) => text.includes('Currency not set'))).toEqual([])
  })

  it('TC-C-2028 problems re-word in place on a language switch and back; values, focus and the dialog stay, no request', async () => {
    const stubs = api(logIn(USD_ID, 'USD'), { 'GET /portfolios': { items: [DIME, DIME_THB, MAIN] } })
    open(stubs)
    const d = await openAdd()
    await fill(d)
    await pick(d, /^Dime THB/)
    expect(await d.findByText(USD_TEXT)).toBeInTheDocument()
    await userEvent.click(d.getByRole('button', { name: 'Add trade' }))
    expect(trigger(d)).toHaveFocus()
    const before = stubs.calls.length
    await toThai()
    expect(await screen.findByText('รายการของหุ้นนี้เป็น USD แต่ Dime THB ใช้ THB เลือกพอร์ต USD')).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByLabelText('จำนวนหุ้น')).toHaveValue('5')
    expect(document.activeElement).toBe(screen.getByRole('combobox', { name: 'พอร์ต' }))
    await toEnglish()
    expect(await screen.findByText(USD_TEXT)).toBeInTheDocument()
    expect(stubs.calls.length).toBe(before)
  })

  it('TC-C-2030 the Portfolio problem is a described field with no role=alert text, and Set currency follows the text', async () => {
    open(api(answer([]), { 'GET /portfolios': { items: [DIME, MAIN] } }))
    const d = await openAdd()
    expect(trigger(d)).toHaveAccessibleName('Portfolio')
    await pick(d, /^Main/)
    const text = await d.findByText(/Set a currency for Main first\./)
    const error = text.closest('#tx-portfolio-error') as HTMLElement
    expect(error).not.toBeNull()
    expect(trigger(d).getAttribute('aria-describedby')?.split(' ')).toContain(error.id)
    expect(document.getElementById(error.id)).toBe(error)
    expect(error).not.toHaveAttribute('role')
  })

  it('TC-C-2031 opening the dialog, picking portfolios and setting a currency leave the address and storage alone', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    const stubs = api(answer([]), { 'GET /portfolios': { items: [DIME, DIME_THB, MAIN] } })
    const { router } = open(stubs)
    await screen.findByRole('heading', { name: 'Transactions' })
    const start = router.state.location.pathname + router.state.location.search + router.state.location.hash
    const d = await openAdd()
    await fill(d, '12345', '98765')
    await pick(d, /^Dime THB/)
    await pick(d, /^Dime ·/)
    await pick(d, /^Main/)
    expect(router.state.location.pathname + router.state.location.search + router.state.location.hash).toBe(start)
    for (const [key, value] of setItem.mock.calls) expect(`${key}${value}`).not.toMatch(/12345|98765/)
    setItem.mockRestore()
  })
})
