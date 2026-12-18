import { expect, type Locator, type Page } from '@playwright/test'
import { psql } from '../../scripts/lib/stack.ts'
import { apiAs, newUser, openSignedIn, settled, th, us, type Api, type CashEntry, type SavedPortfolio, type SavedStock, type TestUser } from './sl.ts'
import { pickDate } from './ss.ts'

/** The note on one entry of dataset CASH-A: a sentinel the privacy case looks for in the API log. */
export const CASH_NOTE_SENTINEL = 'SENTINEL-NOTE-E3218'

/** A write through the API that must succeed. */
export async function ok<T extends { status: number; body: unknown }>(res: Promise<T>): Promise<T['body']> {
  const r = await res
  if (r.status >= 300) throw new Error(`cash seed call -> ${r.status} ${JSON.stringify(r.body)}`)
  return r.body
}

/** Today in the machine's own zone, as the browser's `localToday` reads it (the tests and the browser share the machine). */
export function localToday(offsetDays = 0): string {
  const d = new Date()
  d.setDate(d.getDate() + offsetDays)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export type CashSeed = {
  user: TestUser
  api: Api
  /**
   * Dime USD (USD): deposit THB 112,500 (28 Nov, note), a conversion THB 100,000 at 35.2 (30 Nov), buy ADBE 5 x 506 (1 Dec), sell 1 x 520 fee 1 (3 Dec), dividend ADBE 12.40 (5 Dec); balances THB 12,500.00 and USD 842.3091.
   * Dime THB (THB): deposit 200,000 (20 Nov) and buy PTT 100 x 35 (25 Nov). Empty (USD): nothing. Lean (USD): USD 310.25, no trades.
   * F1 (USD): deposit 1,000 (1 Dec), buy ADBE 1 x 800 (10 Dec): the deposit is needed. Profit (USD): the fixture whose sell funds a withdrawal (X: buy 1 x 800 on 2 Dec, sell 1 x 1,000 on 3 Dec, withdrawal 1,000 on 4 Dec).
   */
  portfolios: Record<'DimeUsd' | 'DimeThb' | 'Empty' | 'Lean' | 'F1' | 'Profit', SavedPortfolio>
  stocks: Record<'ADBE' | 'PTT' | 'X', SavedStock>
  /** The cash entries of Dime USD by name. */
  entries: Record<'salary' | 'conversion' | 'dividend', CashEntry>
  f1: { deposit: CashEntry }
}

const trade = (api: Api, stock: SavedStock, portfolioId: string, body: Record<string, unknown>) =>
  ok(api.call('POST', `/stocks/${stock.id}/transactions`, { type: 'buy', portfolioId, ...body }))

/**
 * Dataset CASH-A through the real API. Nothing here goes through `addTransaction`: it would add its own large deposit, and these
 * portfolios need exact balances.
 */
export async function seedCashA(user?: TestUser): Promise<CashSeed> {
  const owner = user ?? (await newUser('e2e-cash'))
  const api = await apiAs(owner)
  const pf = async (name: string, currency: 'USD' | 'THB') => (await ok(api.addPortfolio({ name, currency }))) as SavedPortfolio
  const portfolios = {
    DimeUsd: await pf('Dime USD', 'USD'),
    DimeThb: await pf('Dime THB', 'THB'),
    Empty: await pf('Empty', 'USD'),
    Lean: await pf('Lean', 'USD'),
    F1: await pf('F1', 'USD'),
    Profit: await pf('Profit', 'USD'),
  }
  const stocks = {
    ADBE: await api.stock(us('ADBE', { name: 'Adobe Inc' })),
    PTT: await api.stock(th('PTT', { name: 'PTT Public Company' })),
    X: await api.stock(us('XPRO', { name: 'Xpro Holdings' })),
  }
  const dime = portfolios.DimeUsd.id
  const salary = (await ok(api.addCash(dime, { kind: 'deposit', date: '2026-11-28', currency: 'THB', amount: '112500', note: CASH_NOTE_SENTINEL }))).entry
  const conversion = (await ok(api.addCash(dime, { kind: 'conversion', date: '2026-11-30', from: 'THB', amount: '100000', rate: '35.2' }))).entry
  await trade(api, stocks.ADBE, dime, { date: '2026-12-01', shares: '5', price: '506' })
  await trade(api, stocks.ADBE, dime, { type: 'sell', date: '2026-12-03', shares: '1', price: '520', fee: '1' })
  const dividend = (await ok(api.addCash(dime, { kind: 'dividend', date: '2026-12-05', stockId: stocks.ADBE.id, amount: '12.40' }))).entry

  await ok(api.addCash(portfolios.DimeThb.id, { kind: 'deposit', date: '2026-11-20', currency: 'THB', amount: '200000' }))
  await trade(api, stocks.PTT, portfolios.DimeThb.id, { date: '2026-11-25', shares: '100', price: '35' })

  await ok(api.addCash(portfolios.Lean.id, { kind: 'deposit', date: '2026-11-20', currency: 'USD', amount: '310.25' }))

  const f1Deposit = (await ok(api.addCash(portfolios.F1.id, { kind: 'deposit', date: '2026-12-01', currency: 'USD', amount: '1000' }))).entry
  await trade(api, stocks.ADBE, portfolios.F1.id, { date: '2026-12-10', shares: '1', price: '800' })

  await ok(api.addCash(portfolios.Profit.id, { kind: 'deposit', date: '2026-12-01', currency: 'USD', amount: '800' }))
  await trade(api, stocks.X, portfolios.Profit.id, { date: '2026-12-02', shares: '1', price: '800' })
  await trade(api, stocks.X, portfolios.Profit.id, { type: 'sell', date: '2026-12-03', shares: '1', price: '1000' })
  await ok(api.addCash(portfolios.Profit.id, { kind: 'withdrawal', date: '2026-12-04', currency: 'USD', amount: '1000' }))

  return { user: owner, api, portfolios, stocks, entries: { salary, conversion, dividend }, f1: { deposit: f1Deposit } }
}

export type CashSeedB = { user: TestUser; api: Api; portfolioId: string; stockId: string }

/**
 * Dataset CASH-B by SQL (it is only read and written through the UI afterwards): one USD portfolio with 1,000 buys of 1 share at 1.00
 * over 20 stocks and 1,000 deposits of 100.00, so the balance is large and every save runs the ledger over 2,000 rows.
 */
export async function seedCashB(): Promise<CashSeedB> {
  const user = await newUser('e2e-cash-perf')
  const api = await apiAs(user)
  const portfolio = (await ok(api.addPortfolio({ name: 'Big', currency: 'USD' }))) as SavedPortfolio
  const run = (sql: string) => {
    const r = psql(sql)
    if (r.status !== 0) throw new Error(r.err)
  }
  run(`insert into app.stocks (id, user_id, market, exchange, currency, ticker, name)
       select gen_random_uuid(), '${user.id}', 'US', 'NASDAQ', 'USD', 'B' || g, 'Big stock ' || g from generate_series(1, 20) g;`)
  run(`insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency, created_at, updated_at)
       select '${user.id}', s.id, '${portfolio.id}', 'buy', date '2025-01-01' + g, 1, 1, 'USD', '2026-01-01', '2026-01-01'
       from (select id from app.stocks where user_id = '${user.id}') s, generate_series(1, 50) g;`)
  run(`insert into app.cash_entries (user_id, portfolio_id, kind, entry_date, currency, amount, created_at, updated_at)
       select '${user.id}', '${portfolio.id}', 'deposit', date '2024-12-01' + (g % 300), 'USD', 100, '2026-01-01', '2026-01-01' from generate_series(1, 1000) g;`)
  const stockId = (await api.stocks())[0]!.id
  return { user, api, portfolioId: portfolio.id, stockId }
}

// ---- opening a page ------------------------------------------------------------------------------

export async function openCash(page: Page, user: TestUser, portfolioId: string, search = '') {
  await openSignedIn(page, user, `/portfolios/${portfolioId}?tab=cash${search}`)
  await settled(page)
  await expect(page.getByRole('heading', { level: 2, name: 'Cash', exact: true })).toBeVisible()
  await expect(cashCard(page).getByRole('term').first()).toBeVisible()
}

/** The Cash card of the tab. */
export const cashCard = (page: Page): Locator => page.locator('[data-slot="card"]').filter({ has: page.locator('[data-cash-heading]') })
export const balanceOf = (page: Page, currency: 'THB' | 'USD'): Locator => cashCard(page).locator('dt', { hasText: new RegExp(`^${currency}$`) }).locator('xpath=following-sibling::dd[1]')
export const action = (page: Page, name: 'Deposit' | 'Withdraw' | 'Convert' | 'Dividend'): Locator => cashCard(page).getByRole('group', { name: 'Cash actions' }).getByRole('button', { name, exact: true })
export const cashTable = (page: Page, portfolio: string): Locator => page.getByRole('table', { name: `Cash entries of ${portfolio}` })
/** The data rows of the log (the header row is left out). */
export const logRows = (page: Page, portfolio: string): Locator => cashTable(page, portfolio).getByRole('row').filter({ hasNot: page.getByRole('columnheader') })
export const rowWith = (page: Page, portfolio: string, text: string | RegExp): Locator => logRows(page, portfolio).filter({ hasText: text })
export const menuOfEntry = (page: Page, id: string): Locator => page.locator(`[data-cash-menu="${id}"]`)

// ---- the entry dialog ----------------------------------------------------------------------------

export const entryDialog = (page: Page): Locator => page.getByRole('dialog', { name: /^(Add cash entry|Edit (deposit|withdrawal|conversion|dividend|opening cash))$/ })
export const deleteDialog = (page: Page): Locator => page.getByRole('alertdialog')

export type EntryFields = {
  kind?: 'Deposit' | 'Withdraw' | 'Convert' | 'Dividend'
  /** A deposit or withdrawal currency, or the currency a conversion pays. */
  currency?: 'THB' | 'USD'
  date?: string
  time?: string
  amount?: string
  rate?: string
  /** A dividend's stock, by ticker. */
  stock?: string
  note?: string
}

/** Types into the open entry dialog; it does not submit. */
export async function fillEntry(dialog: Locator, f: EntryFields) {
  if (f.kind) await dialog.getByRole('radio', { name: f.kind, exact: true }).click()
  if (f.currency) {
    const converting = (await dialog.getByRole('radio', { name: /→/ }).count()) > 0
    await dialog.getByRole('radio', { name: converting ? (f.currency === 'THB' ? 'THB → USD' : 'USD → THB') : f.currency, exact: true }).click()
  }
  if (f.date) await pickDate(dialog, f.date)
  if (f.time) await dialog.locator('#cash-time').fill(f.time)
  if (f.stock) {
    await dialog.locator('#cash-stock').click()
    await dialog.page().getByRole('option', { name: new RegExp(`^${f.stock} `) }).click()
    await expect(dialog.page().getByRole('listbox')).toHaveCount(0)
  }
  if (f.amount !== undefined) await dialog.locator('#cash-amount').fill(f.amount)
  if (f.rate !== undefined) await dialog.locator('#cash-rate').fill(f.rate)
  if (f.note !== undefined) await dialog.locator('#cash-note').fill(f.note)
}

export const submitEntry = (dialog: Locator): Locator => dialog.locator('button[type="submit"]')

/** Opens the dialog of an action button, fills it and submits it; the dialog is closed when this returns. */
export async function addEntry(page: Page, name: 'Deposit' | 'Withdraw' | 'Convert' | 'Dividend', f: EntryFields) {
  await action(page, name).click()
  const dialog = entryDialog(page)
  await dialog.waitFor()
  await fillEntry(dialog, f)
  await submitEntry(dialog).click()
  await expect(dialog).toHaveCount(0)
}

/** Opens the row menu of an entry and picks Edit or Delete…. */
export async function rowAction(page: Page, id: string, item: 'Edit' | 'Delete…') {
  await menuOfEntry(page, id).click()
  await page.getByRole('menuitem', { name: item, exact: true }).click()
}

export const toastText = (page: Page, text: string | RegExp): Locator => page.locator('[data-sonner-toast]').filter({ hasText: text })

/**
 * Alt+T moves focus into the toast region and Tab then reaches the toast's Undo action. The hotkey is ignored while the toast is
 * still mounting, so a miss starts again once the toast has settled (as `sl-lists.spec.ts` does).
 */
export async function focusUndo(page: Page) {
  const undo = page.locator('[data-sonner-toast]').getByRole('button', { name: 'Undo' })
  const isFocused = () => undo.evaluate((el) => el === document.activeElement)
  for (let attempt = 0; attempt < 3 && !(await isFocused()); attempt++) {
    await expect(undo).toBeVisible()
    await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
    await page.keyboard.press('Alt+T')
    for (let i = 0; i < 4 && !(await isFocused()); i++) await page.keyboard.press('Tab')
  }
  await expect(undo).toBeFocused()
}

// ---- the trade dialog and the first-buy card -----------------------------------------------------

export async function openStockTrades(page: Page, user: TestUser, stockId: string) {
  await openSignedIn(page, user, `/stocks/${stockId}?tab=transactions`)
  await settled(page)
}

export const tradeDialogOf = (page: Page): Locator => page.getByRole('dialog').filter({ has: page.getByLabel('Price per share') })

/** Opens Add trade on a stock page, and picks the portfolio by the start of its name. */
export async function openAddTrade(page: Page, portfolio?: string): Promise<Locator> {
  await page.getByRole('button', { name: /^Add (trade|buy)$/ }).first().click()
  const dialog = tradeDialogOf(page)
  await dialog.waitFor()
  if (portfolio) {
    await dialog.getByRole('combobox', { name: 'Portfolio' }).click()
    await page.getByRole('option', { name: new RegExp(`^${portfolio}`) }).click()
    await expect(page.getByRole('listbox')).toHaveCount(0)
  }
  return dialog
}

/** The polite cash line under the amounts of the trade dialog. */
export const cashLine = (dialog: Locator): Locator => dialog.getByText(/^Cash on /)

/** Opens More actions > Delete on a stock page and presses Delete in the confirm. */
export async function confirmStockDelete(page: Page) {
  await page.getByRole('button', { name: 'More actions' }).click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true }).click()
}

// ---- requests ------------------------------------------------------------------------------------

/** The API calls the page sends from now on (path without `/api`), to check that a change of tab or page sends none. */
export function apiRequests(page: Page): () => string[] {
  const seen: string[] = []
  page.on('request', (r) => {
    const url = new URL(r.url())
    if (url.pathname.startsWith('/api/')) seen.push(`${r.method()} ${url.pathname.replace(/^\/api/, '')}`)
  })
  return () => seen
}

/** True when the page has no page-level sideways scroll. */
export const overflowOf = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

// ---- screen states (axe at 1280 px in four variants, 360 px) --------------------------------------

export type CashState = { name: string; fresh?: boolean; modal?: boolean; run: (page: Page, c: CashSeed) => Promise<void> }

const at = (which: keyof CashSeed['portfolios']) => (p: Page, c: CashSeed) => openCash(p, c.user, c.portfolios[which].id)
const dialogOpen = (kind: 'Deposit' | 'Withdraw' | 'Convert' | 'Dividend', which: keyof CashSeed['portfolios'] = 'DimeUsd') => async (p: Page, c: CashSeed) => {
  await at(which)(p, c)
  await action(p, kind).click()
  await entryDialog(p).waitFor()
}
/** Add trade on ADBE with the 5 x 506 of case 3239 typed into the Lean portfolio (USD 310.25). */
const leanTrade = async (p: Page, c: CashSeed) => {
  await openStockTrades(p, c.user, c.stocks.ADBE.id)
  const dialog = await openAddTrade(p, 'Lean')
  await dialog.getByLabel('Shares').fill('5')
  await dialog.getByLabel('Price per share').fill('506')
  await expect(dialog.getByText(/Not enough USD: 2,219\.75 short\./)).toBeVisible()
}

/** The 14 states of test-cases.md `TC-E-3230..3243`. None of them writes (every submit is refused), so none is `fresh`; `audit-states` proves it. */
export const CASH_STATES: CashState[] = [
  { name: 'cash-filled', run: at('DimeUsd') },
  { name: 'cash-empty', run: at('Empty') },
  {
    name: 'cash-error',
    run: async (p, c) => {
      await p.route(/\/api\/portfolios\/[^/]+\/cash(\?.*)?$/, (route) => route.abort())
      await openSignedIn(p, c.user, `/portfolios/${c.portfolios.DimeUsd.id}?tab=cash`)
      await expect(p.getByRole('alert').filter({ hasText: "Cash couldn't be loaded." })).toBeVisible()
    },
  },
  {
    name: 'deposit-error',
    modal: true,
    run: async (p, c) => {
      await dialogOpen('Deposit')(p, c)
      await submitEntry(entryDialog(p)).click()
      await expect(entryDialog(p).locator('#cash-amount-error')).toBeVisible()
    },
  },
  {
    name: 'withdraw-live-problem',
    modal: true,
    run: async (p, c) => {
      await dialogOpen('Withdraw')(p, c)
      await fillEntry(entryDialog(p), { currency: 'THB', amount: '60000' })
      await expect(entryDialog(p).locator('#cash-amount-error')).toContainText('short')
    },
  },
  {
    name: 'convert-error',
    modal: true,
    run: async (p, c) => {
      await dialogOpen('Convert')(p, c)
      await fillEntry(entryDialog(p), { amount: '1000', rate: '0' })
      await submitEntry(entryDialog(p)).click()
      await expect(entryDialog(p).locator('#cash-rate-error')).toBeVisible()
    },
  },
  {
    name: 'dividend-error',
    modal: true,
    run: async (p, c) => {
      await dialogOpen('Dividend')(p, c)
      await fillEntry(entryDialog(p), { amount: '5' })
      await submitEntry(entryDialog(p)).click()
      await expect(entryDialog(p).locator('#cash-stock-error')).toBeVisible()
    },
  },
  {
    name: 'delete-confirm',
    modal: true,
    run: async (p, c) => {
      await at('DimeUsd')(p, c)
      await rowAction(p, c.entries.dividend.id, 'Delete…')
      await deleteDialog(p).waitFor()
    },
  },
  {
    name: 'delete-refused',
    modal: true,
    run: async (p, c) => {
      await at('F1')(p, c)
      await rowAction(p, c.f1.deposit.id, 'Delete…')
      await deleteDialog(p).getByRole('button', { name: 'Delete', exact: true }).click()
      await expect(deleteDialog(p).getByRole('alert')).toContainText('Deleting it leaves USD short by 800.00')
    },
  },
  { name: 'trade-cash-problem', modal: true, run: leanTrade },
  {
    name: 'nested-add-cash',
    modal: true,
    run: async (p, c) => {
      await leanTrade(p, c)
      await tradeDialogOf(p).getByRole('button', { name: 'Add cash' }).click()
      await entryDialog(p).waitFor()
    },
  },
  {
    name: 'first-buy-deposit',
    run: async (p) => {
      const u = await newUser('e2e-cash-fb')
      await openSignedIn(p, u, '/stocks/new')
      await settled(p)
      await p.getByRole('radio', { name: 'US', exact: true }).click()
      await p.locator('#stock-ticker').fill('ZFB')
      await p.locator('#stock-name').fill('First Buy Inc')
      await p.getByRole('checkbox', { name: 'I already hold this stock' }).check()
      await p.getByRole('radio', { name: /I know the trade/ }).check()
      await p.getByLabel('Shares').fill('10')
      await p.getByLabel('Price per share').fill('120')
      await expect(p.getByLabel('Deposit')).toHaveValue('1200')
    },
  },
  {
    name: 'portfolio-card-balances',
    run: async (p, c) => {
      await openSignedIn(p, c.user, '/portfolios?tab=portfolios')
      await settled(p)
      await expect(p.getByText('฿12,500.00 · $842.31')).toBeVisible()
    },
  },
  {
    name: 'delete-stock-refused',
    modal: true,
    run: async (p, c) => {
      await openSignedIn(p, c.user, `/stocks/${c.stocks.X.id}`)
      await settled(p)
      await confirmStockDelete(p)
      await expect(p.getByRole('alertdialog').getByRole('alert')).toContainText('short by')
    },
  },
]
