import type { Locator, Page } from '@playwright/test'
import { apiAs, newUser, openSignedIn, settled, th, us, type Api, type SavedStock, type TestUser, type Trade } from './sl.ts'
import { psql } from '../../scripts/lib/stack.ts'

export type SsSeed = {
  user: TestUser
  api: Api
  /** AAPL holds P3 of test-cases.md (10 shares, average 103.6667), MSFT is not held, PTTEP is held with no amount. */
  stocks: Record<'AAPL' | 'MSFT' | 'PTTEP' | 'SOLD', SavedStock>
  log: Trade[]
}

/** Dataset SS-A (and SOLD from SS-B) through the real API. */
export async function seedSsA(user?: TestUser): Promise<SsSeed> {
  const owner = user ?? (await newUser('e2e-ss'))
  const api = await apiAs(owner)
  const stocks = {
    AAPL: await api.stock(us('AAPL', { name: 'Apple Inc' })),
    MSFT: await api.stock(us('MSFT', { name: 'Microsoft Corporation' })),
    PTTEP: await api.stock(th('PTTEP', { name: 'บมจ. ปตท. สำรวจและผลิตปิโตรเลียม', holding: {} })),
    SOLD: await api.stock(us('SOLD', { name: 'Sold Out Inc' })),
  }
  const log: Trade[] = []
  for (const body of [
    { type: 'buy', date: '2026-01-10', shares: '10', price: '100' },
    { type: 'buy', date: '2026-02-01', shares: '5', price: '110', fee: '5' },
    { type: 'sell', date: '2026-03-01', shares: '5', price: '120', fee: '1.5', note: 'trim' },
  ]) log.push((await must(api.addTransaction(stocks.AAPL.id, body))).transaction)
  await must(api.addTransaction(stocks.SOLD.id, { type: 'buy', date: '2026-01-10', shares: '10', price: '100' }))
  await must(api.addTransaction(stocks.SOLD.id, { type: 'sell', date: '2026-02-10', shares: '10', price: '90' }))
  return { user: owner, api, stocks, log }
}

/** A write through the API that must succeed. */
export async function must<T extends { status: number; body: unknown }>(res: Promise<T>): Promise<T['body']> {
  const r = await res
  if (r.status >= 300) throw new Error(`transaction call -> ${r.status} ${JSON.stringify(r.body)}`)
  return r.body
}

export async function openStock(page: Page, user: TestUser, id: string, path = '') {
  // Position and the trade log are on the Transactions tab (stock-detail-tabs R-2).
  const url = path.startsWith('?') ? `/stocks/${id}?tab=transactions&${path.slice(1)}` : `/stocks/${id}?tab=transactions${path}`
  await openSignedIn(page, user, url)
  await settled(page)
}

const card = (page: Page, heading: string) =>
  page.locator('[data-slot="card"]:visible').filter({ has: page.getByRole('heading', { name: heading, exact: true }) }).first()
export const positionCard = (page: Page) => card(page, 'Position')
export const transactionsCard = (page: Page) => card(page, 'Transactions')
export const tradeDialog = (page: Page) => page.getByRole('dialog')
export const addTradeButton = (page: Page) => transactionsCard(page).getByRole('button', { name: /^Add (trade|buy)$/ }).first()
export const rowMenu = (page: Page, tradeId: string) => page.locator(`[data-transaction-menu="${tradeId}"]:visible`)

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** Picks a `YYYY-MM-DD` day in the dialog's Date Picker: opens the calendar, pages to the month, presses the day. */
export async function pickDate(dialog: Locator, date: string) {
  const page = dialog.page()
  const [year, month, day] = date.split('-').map(Number) as [number, number, number]
  await dialog.getByLabel('Date').click()
  const grid = page.getByRole('grid')
  await grid.waitFor()
  for (let i = 0; i < 240; i++) {
    const [name, y] = ((await grid.getAttribute('aria-label')) ?? '').split(' ')
    const gap = year * 12 + month - (Number(y) * 12 + MONTHS.indexOf(name!) + 1)
    if (gap === 0) break
    await page.getByRole('button', { name: gap < 0 ? /previous month/i : /next month/i }).click()
  }
  await page.getByRole('button', { name: new RegExp(`${MONTHS[month - 1]} ${day}(st|nd|rd|th), ${year}$`) }).click()
  await grid.waitFor({ state: 'detached' })
}

/** Types a trade into the open dialog. */
export async function fillTrade(dialog: Locator, t: { type?: 'Buy' | 'Sell'; date?: string; time?: string; portfolio?: string; shares: string; price: string; fee?: string; note?: string }) {
  if (t.type) await dialog.getByRole('radio', { name: t.type }).click()
  if (t.portfolio) {
    await dialog.getByRole('combobox', { name: 'Portfolio' }).click()
    await dialog.page().getByRole('option', { name: t.portfolio }).click()
  }
  if (t.date) await pickDate(dialog, t.date)
  if (t.time) await dialog.getByLabel('Time').fill(t.time)
  await dialog.getByLabel('Shares').fill(t.shares)
  await dialog.getByLabel('Price per share').fill(t.price)
  if (t.fee) await dialog.getByLabel('Fee').fill(t.fee)
  if (t.note) await dialog.getByLabel('Note').fill(t.note)
}

/** Opens Add trade, types the trade and presses the submit button. */
export async function addTrade(page: Page, t: Parameters<typeof fillTrade>[1]) {
  await addTradeButton(page).click()
  const dialog = tradeDialog(page)
  await fillTrade(dialog, t)
  await dialog.getByRole('button', { name: 'Add trade' }).click()
  return dialog
}

/** The migration's own conversion statement, limited to one user, for specs that seed holdings rows without a log. */
export function seedLegacyHolding(userId: string, stockId: string, shares: string | null, averageCost: string | null, currency: 'USD' | 'THB' = 'USD') {
  const r = psql(
    `insert into app.holdings (stock_id, user_id, shares, average_cost, cost_currency) values ('${stockId}', '${userId}', ${shares ?? 'null'}, ${averageCost ?? 'null'}, '${currency}');`,
  )
  if (r.status !== 0) throw new Error(r.err)
}
export function runMigrationInsert(userId: string) {
  const r = psql(
    `insert into app.portfolios (user_id, name, name_key) values ('${userId}', 'Main', 'main') on conflict (user_id, name_key) do nothing;
     insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency, opening_balance)
     select h.user_id, h.stock_id, (select p.id from app.portfolios p where p.user_id = h.user_id and p.name_key = 'main'), 'buy', current_date, h.shares, h.average_cost, h.cost_currency, true from app.holdings h
     where h.user_id = '${userId}' and h.shares is not null and h.average_cost is not null
       and not exists (select 1 from app.share_transactions t where t.stock_id = h.stock_id);`,
  )
  if (r.status !== 0) throw new Error(r.err)
}

// ---- screen states (axe, 360 px) ------------------------------------------------------------------

export type SsState = { name: string; fresh?: boolean; run: (page: Page, c: SsSeed) => Promise<void> }

const stockUrl = (c: SsSeed, t: keyof SsSeed['stocks']) => `/stocks/${c.stocks[t].id}?tab=transactions`
const go = (path: (c: SsSeed) => string) => async (page: Page, c: SsSeed) => {
  await page.goto(path(c))
  await settled(page)
}
const openAdd = async (page: Page, c: SsSeed) => {
  await go((s) => stockUrl(s, 'MSFT'))(page, c)
  await addTradeButton(page).click()
  await tradeDialog(page).waitFor()
}

/** The 17 states of test-cases.md §Screen states; writing states are `fresh`. */
export const SS_STATES: SsState[] = [
  { name: 'position-not-held', run: go((c) => stockUrl(c, 'MSFT')) },
  { name: 'position-figures', run: go((c) => stockUrl(c, 'AAPL')) },
  { name: 'position-held-unknown', run: go((c) => stockUrl(c, 'PTTEP')) },
  { name: 'position-sold-out', run: go((c) => stockUrl(c, 'SOLD')) },
  { name: 'transactions-empty', run: go((c) => stockUrl(c, 'MSFT')) },
  { name: 'transactions-filled', run: go((c) => stockUrl(c, 'AAPL')) },
  { name: 'add-dialog', run: openAdd },
  {
    name: 'add-dialog-preview',
    run: async (page, c) => {
      await go((s) => stockUrl(s, 'AAPL'))(page, c)
      await addTradeButton(page).click()
      await fillTrade(tradeDialog(page), { type: 'Sell', date: '2026-04-01', shares: '4', price: '120' })
      await tradeDialog(page).getByRole('status').waitFor()
    },
  },
  {
    name: 'add-dialog-negative',
    fresh: true,
    run: async (page, c) => {
      await go((s) => stockUrl(s, 'AAPL'))(page, c)
      await addTradeButton(page).click()
      await fillTrade(tradeDialog(page), { type: 'Sell', date: '2026-04-01', shares: '11', price: '1' })
      await tradeDialog(page).getByRole('button', { name: 'Add trade' }).click()
      await tradeDialog(page).locator('[aria-invalid="true"]').first().waitFor()
    },
  },
  {
    name: 'edit-dialog',
    run: async (page, c) => {
      await go((s) => stockUrl(s, 'AAPL'))(page, c)
      await rowMenu(page, c.log[0]!.id).click()
      await page.getByRole('menuitem', { name: 'Edit' }).click()
      await tradeDialog(page).waitFor()
    },
  },
  {
    name: 'delete-confirm',
    run: async (page, c) => {
      await go((s) => stockUrl(s, 'AAPL'))(page, c)
      await rowMenu(page, c.log[2]!.id).click()
      await page.getByRole('menuitem', { name: 'Delete…' }).click()
      await page.getByRole('alertdialog').waitFor()
    },
  },
  {
    name: 'row-menu-open',
    run: async (page, c) => {
      await go((s) => stockUrl(s, 'AAPL'))(page, c)
      await rowMenu(page, c.log[2]!.id).click()
      await page.getByRole('menu').waitFor()
    },
  },
  { name: 'add-stock-first-buy', run: go(() => '/stocks/new') },
  {
    name: 'add-stock-first-buy-errors',
    run: async (page) => {
      await page.goto('/stocks/new')
      await page.getByRole('checkbox', { name: 'I already hold this stock' }).check()
      await page.getByRole('radio', { name: /I know the trade/ }).check()
      await page.getByRole('button', { name: 'Save stock' }).click()
      await page.locator('[aria-invalid="true"]').first().waitFor()
    },
  },
  { name: 'edit-stock-no-holding', run: go((c) => `${stockUrl(c, 'AAPL')}/edit`) },
  { name: 'stocks-held-column', run: go(() => '/stocks') },
  { name: 'stock-page-loading-error', run: go((c) => stockUrl(c, 'SOLD')) },
]
