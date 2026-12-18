import { expect, type Locator, type Page } from '@playwright/test'
import { psql } from '../../scripts/lib/stack.ts'
import { apiAs, newUser, openSignedIn, settled, th, us, type Api, type SavedPortfolio, type SavedStock, type TestUser } from './sl.ts'
import { must } from './ss.ts'

export type PcSeed = {
  user: TestUser
  api: Api
  /** Dime USD (USD, trades), Dime THB (THB, trades) and the migrated Main (currency NULL by SQL, 3 trades in USD and THB). */
  portfolios: Record<'DimeUsd' | 'DimeThb' | 'Main', SavedPortfolio>
  /** AAPL: USD log in Dime USD. PTT: THB log in Dime THB. NVDA: no trades. SOLD: sold out in Dime USD. MU and CPALL: trades in Main. */
  stocks: Record<'AAPL' | 'PTT' | 'NVDA' | 'SOLD' | 'MU' | 'CPALL', SavedStock>
}

/** Portfolio-currency dataset PC-A through the real API; Main is made currency NULL through SQL, as the migration leaves it. */
export async function seedPcA(user?: TestUser): Promise<PcSeed> {
  const owner = user ?? (await newUser('e2e-pc'))
  const api = await apiAs(owner)
  const pf = async (name: string, currency: 'USD' | 'THB') => (await must(api.addPortfolio({ name, currency }))) as SavedPortfolio
  const DimeUsd = await pf('Dime USD', 'USD')
  const DimeThb = await pf('Dime THB', 'THB')
  const Main = await pf('Main', 'USD')
  const stocks = {
    AAPL: await api.stock(us('AAPL', { name: 'Apple Inc' })),
    PTT: await api.stock(th('PTT', { name: 'PTT Public Company' })),
    NVDA: await api.stock(us('NVDA', { name: 'NVIDIA Corporation' })),
    SOLD: await api.stock(us('SOLD', { name: 'Sold Out Inc' })),
    MU: await api.stock(us('MU', { name: 'Micron Technology' })),
    CPALL: await api.stock(th('CPALL', { name: 'CP All' })),
  }
  const trade = (stock: SavedStock, portfolio: SavedPortfolio, body: Record<string, unknown>) =>
    must(api.addTransaction(stock.id, { type: 'buy', date: '2026-01-10', portfolioId: portfolio.id, ...body }))
  await trade(stocks.AAPL, DimeUsd, { shares: '10', price: '100' })
  await trade(stocks.PTT, DimeThb, { shares: '100', price: '35' })
  await trade(stocks.SOLD, DimeUsd, { shares: '10', price: '100' })
  await trade(stocks.SOLD, DimeUsd, { type: 'sell', shares: '10', price: '90', date: '2026-02-10' })
  await trade(stocks.MU, Main, { shares: '4', price: '80' })
  await trade(stocks.MU, Main, { shares: '1', price: '85', date: '2026-01-12' })
  // CPALL is a THB trade: bought in a THB portfolio, then moved into Main (a move keeps the trade's currency).
  const tmp = await pf('Tmp THB', 'THB')
  await trade(stocks.CPALL, tmp, { shares: '200', price: '60' })
  await must(api.movePortfolio(tmp.id, Main.id))
  await must(api.removeEmptied(tmp.id))
  setCurrencyNull(Main.id)
  return { user: owner, api, portfolios: { DimeUsd, DimeThb, Main: { ...Main, currency: null } }, stocks }
}

export function setCurrencyNull(portfolioId: string) {
  const r = psql(`update app.portfolios set currency = null where id = '${portfolioId}';`)
  if (r.status !== 0) throw new Error(r.err)
}

export async function openPc(page: Page, user: TestUser, path = '/portfolios?tab=portfolios') {
  await openSignedIn(page, user, path)
  await settled(page)
}

export const cardOf = (page: Page, name: string): Locator =>
  page.locator('[data-slot="card"]:visible').filter({ has: page.getByRole('heading', { level: 2, name, exact: true }) }).first()
export const menuOf = (page: Page, name: string) => page.getByRole('button', { name: `Actions for ${name}`, exact: true })
export const badgeOf = (page: Page, id: string) => page.locator(`[data-portfolio-currency="${id}"]:visible`).first()
export const newDialog = (page: Page) => page.getByRole('dialog', { name: 'New portfolio' })
export const editDialog = (page: Page) => page.getByRole('dialog', { name: 'Edit portfolio' })
/** The portfolio dialog's Currency combobox (a Popover + Command picker, one tab stop). */
export const currencyBox = (dialog: Locator) => dialog.getByRole('combobox', { name: 'Currency', exact: true })
/** Opens the Currency list, picks one option and waits for the list to close (focus returns to the combobox). */
export async function pickCurrency(dialog: Locator, currency: 'USD' | 'THB') {
  await currencyBox(dialog).click()
  const page = dialog.page()
  await page.getByRole('option', { name: currency, exact: true }).click()
  await expect(page.getByRole('listbox')).toHaveCount(0)
}

/** Opens Edit portfolio from a card's menu. */
export async function openEdit(page: Page, name: string) {
  await menuOf(page, name).click()
  await page.getByRole('menuitem', { name: /^Edit…/ }).click()
  await editDialog(page).waitFor()
  return editDialog(page)
}

/** Requests other than GET, collected from now on. */
export function writes(page: Page): () => string[] {
  const seen: string[] = []
  page.on('request', (r) => {
    if (r.method() !== 'GET') seen.push(`${r.method()} ${new URL(r.url()).pathname}`)
  })
  return () => seen
}

// ---- screen states (axe, 360 px) ------------------------------------------------------------------

export type PcState = { name: string; fresh?: boolean; modal?: boolean; run: (page: Page, c: PcSeed) => Promise<void> }

const tradeBase = async (page: Page, c: PcSeed, stock: keyof PcSeed['stocks'] = 'NVDA') => {
  await openPc(page, c.user, `/stocks/${c.stocks[stock].id}?tab=transactions`)
  await page.getByRole('button', { name: /^Add (trade|buy)$/ }).first().click()
  await page.getByRole('dialog').waitFor()
}
const pick = async (page: Page, name: RegExp) => {
  await page.getByRole('dialog').getByRole('combobox', { name: 'Portfolio' }).click()
  await page.getByRole('option', { name }).click()
}

export const PC_STATES: PcState[] = [
  { name: 'portfolios-not-set-card', run: (p, c) => openPc(p, c.user) },
  { name: 'detail-not-set', run: (p, c) => openPc(p, c.user, `/portfolios/${c.portfolios.Main.id}`) },
  { name: 'new-empty', modal: true, run: async (p, c) => { await openPc(p, c.user); await p.getByRole('button', { name: 'New portfolio' }).first().click(); await newDialog(p).waitFor() } },
  { name: 'new-currency-error', modal: true, run: async (p, c) => { await openPc(p, c.user); await p.getByRole('button', { name: 'New portfolio' }).first().click(); await newDialog(p).getByLabel('Name').fill('X'); await newDialog(p).getByRole('button', { name: 'Create' }).click(); await newDialog(p).getByText('Choose a currency.').waitFor() } },
  { name: 'edit-locked', modal: true, run: async (p, c) => { await openPc(p, c.user); await openEdit(p, 'Dime USD') } },
  { name: 'edit-not-set', modal: true, run: async (p, c) => { await openPc(p, c.user); await openEdit(p, 'Main') } },
  { name: 'edit-empty', fresh: true, modal: true, run: async (p, c) => { await c.api.addPortfolio({ name: 'Empty', currency: 'USD' }); await openPc(p, c.user); await openEdit(p, 'Empty') } },
  { name: 'trade-default', modal: true, run: (p, c) => tradeBase(p, c) },
  { name: 'trade-not-set-problem', modal: true, run: async (p, c) => { await tradeBase(p, c); await pick(p, /^Main/); await p.getByText(/Set a currency for Main first/).waitFor() } },
  { name: 'trade-mismatch-problem', modal: true, run: async (p, c) => { await tradeBase(p, c, 'AAPL'); await pick(p, /^Dime THB/); await p.getByText(/trades are in USD/).waitFor() } },
  { name: 'trade-nested-edit', modal: true, run: async (p, c) => { await tradeBase(p, c); await pick(p, /^Main/); await p.getByRole('dialog').getByRole('button', { name: 'Set currency' }).click(); await editDialog(p).waitFor() } },
  { name: 'first-buy-not-set', run: async (p, c) => { await openPc(p, c.user, '/stocks/new'); await p.getByRole('checkbox', { name: 'I already hold this stock' }).check(); await p.getByRole('radio', { name: /I know the trade/ }).check(); await p.getByLabel('Portfolio').click(); await p.getByRole('option', { name: /^Main/ }).click(); await p.getByText(/Set a currency for Main first/).waitFor() } },
  { name: 'first-buy-main-new', run: async (p) => { const u = await newUser('e2e-pc-mn'); await openPc(p, u, '/stocks/new'); await p.getByRole('checkbox', { name: 'I already hold this stock' }).check(); await p.getByRole('radio', { name: /I know the trade/ }).check(); await p.getByText(/created with this trade/).waitFor() } },
  { name: 'trade-thb-symbol', modal: true, run: async (p, c) => { await tradeBase(p, c); await pick(p, /^Dime THB/); await p.getByRole('dialog').getByText('฿').first().waitFor() } },
]
