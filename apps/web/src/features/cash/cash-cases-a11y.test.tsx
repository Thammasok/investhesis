import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { parseDecimal } from '@investhesis/domain'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { expectNoEnglish } from '@/i18n/cases-helpers'
import { i18n, resources } from '@/i18n/i18n'
import { LITERAL_ALLOWLIST } from '@/i18n/literal-allowlist'
import { scanSource } from '@/i18n/literal-scan'
import enCash from '@/i18n/locales/en/cash'
import thCash from '@/i18n/locales/th/cash'
import { formatMoney } from '@/lib/number-format'
import { renderApp } from '@/test/render-app'
import { makeStock } from '@/test/stock-fixtures'
import { StubApi } from '@/test/stub-api'
import { api as stockApi, open as openStock, answer, section, stock } from '../transactions/test-helpers'
import { ADBE, balancesOf, cashApi, cashRow, openCash, PID, portfolio, threeRows, tradeRow } from './cash-test-helpers'
import { gzipSync } from 'node:zlib'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

// portfolio-cash T-008: the component cases TC-C-3250..3257 (accessibility, Thai, catalogue).
const DATA = ['Dime', 'Adobe', 'Inc', 'ADBE', 'Salary', 'NVDA', 'NVIDIA', 'Corporation', 'PTT']
const POST = `POST /portfolios/${PID}/cash`
const usdDeposit = (amount: string, date = '2026-12-01') => cashRow({ kind: 'deposit', date, currency: 'USD', amount, usd: amount, balanceUsd: amount })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 13, 10, 0, 0))
})
afterEach(() => vi.useRealTimers())

const inDialog = async (name: string | RegExp) => within(await screen.findByRole('dialog', { name }))
const setValue = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } })

describe('TC-C-3250 cash in Thai', () => {
  it('TC-C-3250 the tab, every dialog kind, the edit and delete dialogs have no English and use the Thai words', async () => {
    await i18n.changeLanguage('th')
    const log = threeRows()
    log.entries.push(cashRow({ kind: 'opening', date: '2026-01-02', currency: 'USD', amount: '2000.0000', usd: '2000.0000', balanceUsd: '2000.0000' }))
    openCash(cashApi(balancesOf([...log.entries, tradeRow({ kind: 'sell', stock: ADBE })])))
    await screen.findByRole('table', { name: 'รายการเงินสดของ Dime' })
    expect(screen.getByRole('tab', { name: 'เงินสด' })).toBeInTheDocument()
    expect(screen.getAllByText('เงินสดตั้งต้น').length).toBeGreaterThan(0)
    expect(screen.getAllByText('28 พ.ย. 2026').length).toBeGreaterThan(0)
    await expectNoEnglish('cash tab', DATA)
    for (const name of ['ฝากเงิน', 'ถอนเงิน', 'แลกเงิน', 'เงินปันผล']) {
      await userEvent.click(screen.getByRole('button', { name }))
      const dialog = await screen.findByRole('dialog')
      if (name === 'แลกเงิน') {
        expect(within(dialog).getByText('บาทต่อ 1 USD')).toBeInTheDocument()
        await userEvent.type(within(dialog).getByLabelText(/^จำนวนที่จ่าย|^จำนวน/), '1000')
        await userEvent.type(within(dialog).getByLabelText(/^อัตรา/), '35.2')
        expect(await within(dialog).findByText(/^ได้รับ \$28\.41$/)).toBeInTheDocument()
      }
      await expectNoEnglish(`dialog ${name}`, DATA)
      await userEvent.click(within(dialog).getByRole('button', { name: 'ยกเลิก' }))
      await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    }
    await userEvent.click(screen.getByRole('button', { name: /^การดำเนินการของเงินสดตั้งต้น/ }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'แก้ไข' }))
    await screen.findByRole('dialog', { name: 'แก้ไขเงินสดตั้งต้น' })
    await expectNoEnglish('edit opening', DATA)
    await userEvent.click(screen.getByRole('button', { name: 'ยกเลิก' }))
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await userEvent.click(screen.getByRole('button', { name: /^การดำเนินการของฝากเงิน/ }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'ลบ…' }))
    await screen.findByRole('alertdialog')
    await expectNoEnglish('delete', DATA)
  })

  it('TC-C-3250 a Thai withdrawal problem carries the currency and the amount (final wording is the translator pass)', async () => {
    await i18n.changeLanguage('th')
    openCash(cashApi(balancesOf([usdDeposit('310.2500')])))
    await userEvent.click(await screen.findByRole('button', { name: 'ถอนเงิน' }))
    const d = within(await screen.findByRole('dialog'))
    await userEvent.click(d.getByRole('radio', { name: 'USD' }))
    await userEvent.type(d.getByLabelText(/^จำนวน/), '400')
    const problem = await vi.waitFor(() => {
      const el = document.getElementById('cash-amount-error')
      expect(el).not.toBeNull()
      return el as HTMLElement
    })
    expect(problem.textContent).toContain('USD')
    expect(problem.textContent).toContain('89.75')
    expect(problem.textContent).toContain('13 ธ.ค. 2026')
    await expectNoEnglish('withdraw problem', DATA)
  })

  it('TC-C-3250 the trade dialog with a shortfall has no English and names Add cash in Thai', async () => {
    const api = stockApi(answer([]), { 'GET /portfolios': { items: [{ id: PID, name: 'Dime', description: null, currency: 'USD', transactions: 0 }] }, [`GET /portfolios/${PID}/cash`]: balancesOf([usdDeposit('310.2500')]) })
    openStock(api)
    const addTrade = await vi.waitFor(() => {
      const button = within(section()).getAllByRole('button', { name: /Add (trade|buy)/ })[0]!
      expect(button).not.toHaveAttribute('aria-disabled', 'true')
      return button
    })
    await i18n.changeLanguage('th')
    await userEvent.click(addTrade)
    const d = within(await screen.findByRole('dialog'))
    await userEvent.type(document.getElementById('tx-shares') as HTMLElement, '5')
    await userEvent.type(document.getElementById('tx-price') as HTMLElement, '506')
    const add = await d.findByRole('button', { name: 'เพิ่มเงินสด' })
    expect(add).toBeInTheDocument()
    const problem = document.getElementById('tx-cash-error') as HTMLElement
    expect(problem.textContent).toContain('USD')
    expect(problem.textContent).toContain('2,219.75')
    await expectNoEnglish('trade dialog', [...DATA, stock.ticker])
  })

  it('TC-C-3250 the first-buy card reads in Thai when the language is switched under it', async () => {
    const created = makeStock({ ticker: 'NVDA', name: 'NVIDIA Corporation' })
    const user = userEvent.setup()
    renderApp('/stocks/new', new StubApi({ 'GET /portfolios': { items: [] }, 'GET /lists': { items: [] }, 'GET /stocks': { items: [] }, 'POST /stocks': created }))
    await screen.findByRole('dialog', { name: 'Add stock' })
    await user.click(screen.getByRole('checkbox', { name: 'I already hold this stock' }))
    await user.type(screen.getByRole('textbox', { name: /^Shares/ }), '10')
    await user.type(screen.getByRole('textbox', { name: /^Price per share/ }), '120')
    await i18n.changeLanguage('th')
    const deposit = document.getElementById('stock-buyDeposit') as HTMLElement
    expect(deposit).toBeInTheDocument()
    expect(screen.getByText('เงินสดที่ฝากเข้า Main ก่อนซื้อรายการนี้')).toBeInTheDocument()
    expect(document.querySelector('label[for="stock-buyDeposit"]')).toHaveTextContent('ฝากเงิน')
  })
})

describe('TC-C-3251..3252 catalogue and money', () => {
  const placeholders = (text: string) => [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort()
  const flat = (o: object, p = ''): [string, string][] => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' && v !== null ? flat(v, `${p}${k}.`) : [[`${p}${k}`, String(v)] as [string, string]]))

  it('TC-C-3251 every cash key exists in en and th with the same placeholders', () => {
    const en = new Map(flat(enCash))
    const th = new Map(flat(thCash))
    expect([...th.keys()].sort()).toEqual([...en.keys()].sort())
    for (const [key, text] of en) expect([key, placeholders(th.get(key) ?? '')]).toEqual([key, placeholders(text)])
  })

  it('TC-C-3251 the literal scan finds no English literal in the cash code, the trade cash line and the first-buy card', () => {
    const SRC = join(import.meta.dirname, '..', '..')
    const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]))
    const files = [...walk(join(SRC, 'features/cash')), join(SRC, 'features/transactions/components/trade-cash.tsx'), join(SRC, 'features/stocks/first-buy-cash.ts')].filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && !/test-helpers/.test(f))
    const rel = (f: string) => relative(SRC, f).split(sep).join('/')
    const found = files.flatMap((f) => scanSource(readFileSync(f, 'utf8'), rel(f)).map((x) => `${rel(f)}:${x.line} ${x.text}`))
    const allowed = new Set(LITERAL_ALLOWLIST.map((a: { file: string }) => a.file))
    expect(found.filter((x) => !allowed.has(x.split(':')[0] as string))).toEqual([])
    expect(files.length).toBeGreaterThan(10)
  })

  it('TC-C-3251 the gzipped catalogues stay at or under 72 kB (the size is logged)', () => {
    let total = 0
    for (const bundle of Object.values(resources)) for (const c of Object.values(bundle)) total += gzipSync(JSON.stringify(c)).length
    console.log(`TC-C-3251 catalogues ${total} B gzip, limit ${72 * 1024} B`)
    expect(total).toBeLessThanOrEqual(72 * 1024)
  })

  it.each([['en'], ['th']] as const)('TC-C-3252 formatMoney in %s: same digits and grouping, two places, half up, the right symbol', async (lng) => {
    await i18n.changeLanguage(lng)
    const money = (text: string, currency: 'THB' | 'USD') => formatMoney((text.startsWith('-') ? -1n : 1n) * (parseDecimal(text.replace('-', ''), 4) as bigint), 4, currency)
    expect(money('12500.0000', 'THB')).toBe('฿12,500.00')
    expect(money('-2219.7500', 'USD')).toBe('-$2,219.75')
    expect(money('0.0000', 'USD')).toBe('$0.00')
    expect(money('0.0049', 'USD')).toBe('$0.00')
    expect(money('0.0050', 'USD')).toBe('$0.01')
    expect(money('0.0050', 'THB')).toBe('฿0.01')
  })

  it('TC-C-3252 the balances on the Cash tab have the same digits in Thai', async () => {
    await i18n.changeLanguage('th')
    openCash(cashApi({ balances: { THB: '12500.0000', USD: '0.0049' }, entries: threeRows().entries }))
    expect(await screen.findByText('฿12,500.00')).toBeInTheDocument()
    expect(screen.getByText('$0.00')).toBeInTheDocument()
  })
})

describe('TC-C-3253..3257 live lines, names, keyboard', () => {
  // The preview line (aria-live="polite") is rendered on every keystroke (cash-entry-dialog.tsx); the case wants it to speak
  // once, 300 ms after the last key. Pinned as F-CASH-6.
  it.fails('TC-C-3253 [F-CASH-6] the polite region updates once, 300 ms after the last key and not at 299 ms', async () => {
    openCash(cashApi(balancesOf([usdDeposit('310.2500')])))
    await userEvent.click(await screen.findByRole('button', { name: 'Deposit' }))
    const d = within(await screen.findByRole('dialog'))
    const region = document.querySelector('form p[aria-live="polite"]') as HTMLElement
    // From here on every timer is the test's (the dialog is open; the finders above needed real ones)
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, 13, 10, 0, 0))
    const seen: string[] = []
    new MutationObserver(() => seen.push(region.textContent ?? '')).observe(region, { childList: true, characterData: true, subtree: true })
    const amount = d.getByLabelText('Amount')
    for (const text of ['5', '50', '500']) {
      setValue(amount, text)
      await vi.advanceTimersByTimeAsync(100)
    }
    // 100 ms after the last key: nothing has been spoken yet
    expect(seen).toEqual([])
    await vi.advanceTimersByTimeAsync(199)
    expect(seen).toEqual([])
    await vi.advanceTimersByTimeAsync(1)
    expect(seen).toHaveLength(1)
  })

  it('TC-C-3254 names and relations: caption, row menu name, Amount aria-invalid and aria-describedby, disabled actions keep focus, the dl has two figures', async () => {
    // Arrange: the tab with a deposit; then an empty one
    const deposit = cashRow({ kind: 'deposit', date: '2026-11-28', currency: 'THB', amount: '100.0000', thb: '100.0000', balanceThb: '100.0000' })
    const first = openCash(cashApi(balancesOf([deposit])))
    await screen.findByRole('table', { name: 'Cash entries of Dime' })
    expect(screen.getByRole('button', { name: 'Actions for deposit 28 Nov 2026' })).toBeInTheDocument()
    expect(screen.getByText('฿100.00').closest('dl')?.querySelectorAll('dt')).toHaveLength(2)
    await userEvent.click(screen.getByRole('button', { name: 'Withdraw' }))
    const d = within(await screen.findByRole('dialog'))
    await userEvent.click(d.getByRole('radio', { name: 'THB' }))
    await userEvent.type(d.getByLabelText('Amount'), '500')
    const amount = d.getByLabelText('Amount')
    await vi.waitFor(() => expect(amount).toHaveAttribute('aria-invalid', 'true'))
    expect(amount.getAttribute('aria-describedby')?.split(' ')).toContain('cash-amount-error')
    first.unmount()
    // Disabled actions keep focus
    openCash(cashApi(balancesOf([])))
    const withdraw = await screen.findByRole('button', { name: 'Withdraw' })
    withdraw.focus()
    expect(withdraw).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(withdraw)
    expect(withdraw).toHaveFocus()
  })

  it('TC-C-3256 keyboard order of the tab: tab list, Deposit, Withdraw, Convert, Dividend, Columns, row menus, pagination', async () => {
    // Arrange: 60 deposits, so the pagination shows
    const rows = Array.from({ length: 60 }, (_, i) => cashRow({ kind: 'deposit', date: '2026-11-28', currency: 'THB', amount: `${i + 1}.0000`, thb: `${i + 1}.0000`, balanceThb: `${i + 1}.0000` }))
    openCash(cashApi(balancesOf(rows)))
    await screen.findByRole('table', { name: 'Cash entries of Dime' })
    const cash = screen.getByRole('tab', { name: 'Cash' })
    cash.focus()
    // Act
    const order: string[] = []
    for (let i = 0; i < 70; i++) {
      await userEvent.tab()
      const el = document.activeElement as HTMLElement
      const label = el.getAttribute('aria-label') || el.textContent?.trim() || el.id
      order.push(el.getAttribute('role') === 'tabpanel' ? 'panel' : el.hasAttribute('data-cash-menu') ? 'menu' : el.closest('nav') ? 'pagination' : label)
      if (order.at(-1) === 'pagination') break
    }
    // Assert
    expect(order.slice(0, 6)).toEqual(['panel', 'Deposit', 'Withdraw', 'Convert', 'Dividend', 'Columns'])
    expect(order.slice(6, 7)).toEqual(['menu'])
    expect(order.at(-1)).toBe('pagination')
    expect(order.filter((o) => o === 'menu').length).toBeGreaterThan(40)
  })

  it('TC-C-3256 dialog order: Kind, Date, Time, Pay, Amount paid, Rate, Note, Cancel, Convert; Escape returns focus to the opener', async () => {
    openCash(cashApi(balancesOf([cashRow({ kind: 'deposit', date: '2026-11-28', currency: 'THB', amount: '100000.0000', thb: '100000.0000', balanceThb: '100000.0000' })])))
    const opener = await screen.findByRole('button', { name: 'Convert' })
    await userEvent.click(opener)
    await screen.findByRole('dialog')
    const order: string[] = []
    const name = (el: HTMLElement) => (el.id.startsWith('cash-kind') ? 'Kind' : el.id.startsWith('cash-currency') ? 'Pay' : el.id === 'cash-date' ? 'Date' : el.id === 'cash-time' ? 'Time' : el.id === 'cash-amount' ? 'Amount' : el.id === 'cash-rate' ? 'Rate' : el.id === 'cash-note' ? 'Note' : (el.textContent ?? '').trim())
    order.push(name(document.activeElement as HTMLElement))
    for (let i = 0; i < 8; i++) {
      await userEvent.tab()
      order.push(name(document.activeElement as HTMLElement))
    }
    expect(order).toEqual(['Kind', 'Date', 'Time', 'Pay', 'Amount', 'Rate', 'Note', 'Cancel', 'Convert'])
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(opener).toHaveFocus()
  })

  const NO_CURRENCY = () => cashApi(balancesOf([tradeRow({ kind: 'buy', usd: '-100.0000', balanceUsd: '900.0000' }), usdDeposit('1000.0000')]), { [POST]: { entry: cashRow(), balances: { THB: '0', USD: '0' } } }, portfolio({ currency: null }))

  it('TC-C-3257 (as built) Set currency closes the dividend dialog and opens the portfolio edit dialog on its currency', async () => {
    openCash(NO_CURRENCY())
    const opener = await screen.findByRole('button', { name: 'Dividend' })
    await userEvent.click(opener)
    const d = await inDialog('Add cash entry')
    await userEvent.click(d.getByRole('button', { name: 'Set currency' }))
    expect(await screen.findByRole('dialog', { name: /^Edit/ })).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Add cash entry' })).not.toBeInTheDocument()
  })

  // The case expects a nested "Set currency" dialog over the dividend dialog, the typed values kept and focus returned to
  // the field that opened it. The product replaces the dividend dialog by the portfolio's own Edit dialog (cash-tab.tsx
  // onSetCurrency), so the typed note is lost. Pinned as F-CASH-7.
  it.fails('TC-C-3257 [F-CASH-7] Set currency opens a nested dialog and the typed values stay', async () => {
    openCash(NO_CURRENCY())
    await userEvent.click(await screen.findByRole('button', { name: 'Dividend' }))
    const d = await inDialog('Add cash entry')
    await userEvent.type(d.getByLabelText('Note'), 'keep me')
    await userEvent.click(d.getByRole('button', { name: 'Set currency' }))
    await screen.findByRole('dialog', { name: /^Edit/ })
    expect(document.getElementById('cash-note')).toHaveValue('keep me')
  })
})
