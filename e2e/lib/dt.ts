import { expect, type Locator, type Page } from '@playwright/test'
import { apiAs, newUser, openSignedIn, settled, th, us, type Api, type SavedPortfolio, type SavedStock, type TestUser } from './sl.ts'
import { setFavorite } from './fs.ts'
import { must } from './ss.ts'

// (The size and hidden-column states write device prefs only, which live in the test's own browser context, so no state is `fresh`.)
// Data-tables dataset (docs/features/data-tables/v1.0/test-cases.md, Step 3). One user per test: DT-A is the stock table
// (T001..T0nn: US then TH, exchanges, sizes and styles cycling, every 10th a favorite), DT-C is the same stocks held in
// the portfolio "Main" (shares i+1, average cost 1.5..10.5), DT-D is one stock "TRD" with a trade a day in two portfolios.

export const SIZES = ['Mega', 'Large', 'Mid', 'Small', 'Micro'] as const
export const STYLES = ['Growth', 'Value', 'Dividend', 'Quality'] as const
export const LONG_NAME = 'N'.repeat(64)

export type DtOptions = { stocks?: number; trades?: number; held?: boolean }
export type DtSeed = {
  user: TestUser
  api: Api
  stocks: SavedStock[]
  main: SavedPortfolio
  alt: SavedPortfolio
  trader: SavedStock
  /** What each stock was saved with, by ticker (the oracle of the sort cases). */
  spec: Record<string, { size: string | null; style: string | null; exchange: string; name: string; averageCost: string; shares: string }>
}

const pad = (n: number, width = 3) => String(n).padStart(width, '0')
const batches = async <T>(items: T[], size: number, fn: (item: T, index: number) => Promise<unknown>) => {
  for (let i = 0; i < items.length; i += size) await Promise.all(items.slice(i, i + size).map((x, j) => fn(x, i + j)))
}

export async function seedDt(opts: DtOptions = {}, owner?: TestUser): Promise<DtSeed> {
  const n = opts.stocks ?? 120
  const trades = opts.trades ?? 120
  const user = owner ?? (await newUser('e2e-dt'))
  const api = await apiAs(user)
  const main = (await must(api.addPortfolio({ name: 'Main', currency: 'THB' }))) as SavedPortfolio
  const alt = (await must(api.addPortfolio({ name: 'Alt', currency: 'THB' }))) as SavedPortfolio
  const spec: DtSeed['spec'] = {}
  const bodies = Array.from({ length: n }, (_, i) => {
    const ticker = `T${pad(i + 1)}`
    const us_ = i < n / 2
    const size = i % 4 === 3 ? null : SIZES[i % 5]!
    const style = i % 4 === 2 ? null : STYLES[i % 4]!
    const exchange = us_ ? (i % 2 ? 'NASDAQ' : 'NYSE') : i % 2 ? 'SET' : 'mai'
    const name = i === 6 ? LONG_NAME : i === 7 ? 'บริษัท ทดสอบ จำกัด (มหาชน)' : `Company ${pad(i + 1)}`
    spec[ticker] = { size, style, exchange, name, averageCost: `${(i % 10) + 1}.5000`, shares: `${i + 1}.0000` }
    const extra = { name, exchange, ...(size && { size }), ...(style && { style }) }
    return us_ ? us(ticker, extra) : th(ticker, extra)
  })
  const stocks: SavedStock[] = new Array(n)
  await batches(bodies, 20, async (b, i) => {
    stocks[i] = await api.stock(b)
  })
  // Every 10th is a favorite.
  await batches(stocks.filter((_, i) => i % 10 === 9), 20, (s) => setFavorite(api, s.id, true))
  if (opts.held !== false)
    await batches(stocks, 20, (s, i) => must(api.addTransaction(s.id, { type: 'buy', date: '2026-01-10', shares: String(i + 1), price: `${(i % 10) + 1}.5`, portfolioId: main.id })))
  await api.list('Alpha')
  const trader = await api.stock(us('TRD', { name: 'Trader Inc' }))
  const days = Array.from({ length: trades }, (_, i) => i)
  await batches(days, 10, (i) =>
    must(
      api.addTransaction(trader.id, {
        type: i % 12 === 11 ? 'sell' : 'buy',
        date: new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10),
        shares: i % 12 === 11 ? '1' : String(2 + (i % 7)),
        price: `${10 + (i % 13)}.25`,
        portfolioId: i % 2 ? alt.id : main.id,
        ...(i % 10 === 0 ? { fee: '1.5' } : {}),
        ...(i === 5 ? { note: 'x'.repeat(500) } : {}),
      }),
    ),
  )
  return { user, api, stocks, main, alt, trader, spec }
}

export const openDt = async (page: Page, user: TestUser, path: string) => {
  await openSignedIn(page, user, path)
  await settled(page)
}

// ---- geometry --------------------------------------------------------------------------------------

/** The scroll box of the nth data table on the page. */
export const boxOf = (page: Page, nth = 0): Locator => page.locator('[data-slot="data-table"]').nth(nth)
/**
 * The holdings table of `/portfolios/:id`. The page also has the Trades card (portfolios v1.2), whose table comes first,
 * so `boxOf(page)` is the trades there; the holdings box is named by its caption.
 */
export const holdingsBox = (page: Page): Locator => page.getByRole('region', { name: /^Stocks held in / })
/** The Columns button of the holdings table (the Trades card's comes first on the page). */
export const holdingsColumnsButton = (page: Page): Locator => page.getByRole('button', { name: 'Columns' }).last()
export const headOf = (box: Locator, name: string | RegExp): Locator => box.getByRole('columnheader', { name })
export const bodyRowsOf = (box: Locator): Locator => box.locator('tbody > tr')

export async function scrollBoxTo(box: Locator, left: number) {
  await box.evaluate((el, x) => {
    el.scrollLeft = x
    el.dispatchEvent(new Event('scroll'))
  }, left)
  await box.page().evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
}

export const lefts = (locators: Locator[]) => Promise.all(locators.map(async (l) => Math.round((await l.boundingBox())?.x ?? NaN)))

/** The page scrolls sideways when the document is wider than the viewport. */
export const pageOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

/** Column text of the visible rows, by column index. */
export const columnTexts = async (box: Locator, index: number) => bodyRowsOf(box).evaluateAll((rows, i) => rows.map((r) => (r.querySelectorAll('td')[i as number]?.textContent ?? '').trim()), index)

export const paginationOf = (page: Page) => page.getByRole('navigation', { name: /^Pages of/ })
export const rowsPerPage = (page: Page) => page.getByRole('combobox', { name: 'Rows per page' })
export const columnsButton = (page: Page) => page.getByRole('button', { name: 'Columns' }).first()
export const sortBy = (page: Page, column: string) => page.getByRole('button', { name: `Sort by ${column}` }).first()

export async function pickRowsPerPage(page: Page, size: 25 | 50 | 100) {
  await rowsPerPage(page).click()
  await page.getByRole('option', { name: String(size), exact: true }).click()
  await expect(page.getByRole('listbox')).toHaveCount(0)
}

export async function toggleColumn(page: Page, name: string) {
  await columnsButton(page).click()
  await page.getByRole('menuitemcheckbox', { name, exact: true }).click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)
}

/** API requests (not the page's own assets) from now on. */
export function apiRequests(page: Page): () => string[] {
  const seen: string[] = []
  page.on('request', (r) => {
    const u = new URL(r.url())
    if (u.origin !== new URL(page.url() || 'http://localhost').origin || u.pathname.startsWith('/api/')) seen.push(`${r.method()} ${u.pathname}`)
  })
  return () => seen
}

export const PREFS_KEY = 'investhesis.dataTable'
export const prefs = (page: Page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null') as { v: number; pageSize?: number; hidden?: Record<string, string[]> } | null, PREFS_KEY)

// ---- screen states (axe, widths) ------------------------------------------------------------------

export type DtState = { name: string; fresh?: boolean; modal?: boolean; run: (page: Page, c: DtSeed) => Promise<void> }

const stocksAt = (search = '') => (p: Page, c: DtSeed) => openDt(p, c.user, `/stocks${search}`)
const holdingsAt = (search = '') => (p: Page, c: DtSeed) => openDt(p, c.user, `/portfolios/${c.main.id}${search}`)
const tradesAt = (search = '') => (p: Page, c: DtSeed) => openDt(p, c.user, `/stocks/${c.trader.id}?tab=transactions${search ? `&${search.slice(1)}` : ''}`)
const scrolled = (inner: (p: Page, c: DtSeed) => Promise<void>, box: (p: Page) => Locator = boxOf) => async (p: Page, c: DtSeed) => {
  await inner(p, c)
  await scrollBoxTo(box(p), 400)
}
const menuOpen = (inner: (p: Page, c: DtSeed) => Promise<void>, button: (p: Page) => Locator = columnsButton) => async (p: Page, c: DtSeed) => {
  await inner(p, c)
  await button(p).click()
  await p.getByRole('menu').waitFor()
}

export const DT_STATES: DtState[] = [
  { name: 'dt-stocks-scrolled', run: scrolled(stocksAt()) },
  { name: 'dt-stocks-page-2', run: stocksAt('?page=2') },
  { name: 'dt-stocks-last-page', run: stocksAt('?page=3') },
  { name: 'dt-stocks-columns-menu', modal: true, run: menuOpen(stocksAt()) },
  { name: 'dt-stocks-sort-size', run: stocksAt('?sort=size') },
  { name: 'dt-stocks-size-100', run: async (p, c) => { await stocksAt()(p, c); await pickRowsPerPage(p, 100) } },
  { name: 'dt-stocks-columns-hidden', run: async (p, c) => { await stocksAt()(p, c); await toggleColumn(p, 'Sector'); await toggleColumn(p, 'Style') } },
  { name: 'dt-holdings-scrolled', run: scrolled(holdingsAt(), holdingsBox) },
  { name: 'dt-holdings-sort-cost', run: holdingsAt('?sort=averageCost') },
  { name: 'dt-holdings-columns-menu', modal: true, run: menuOpen(holdingsAt(), holdingsColumnsButton) },
  { name: 'dt-transactions-scrolled', run: scrolled(tradesAt()) },
  { name: 'dt-transactions-page-3', run: tradesAt('?tpage=3') },
  { name: 'dt-transactions-sort-value', run: tradesAt('?tsort=value') },
  { name: 'dt-transactions-columns-menu', modal: true, run: menuOpen(tradesAt()) },
  { name: 'dt-lists', run: (p, c) => openDt(p, c.user, '/lists') },
  { name: 'dt-concentration-expanded', run: async (p, c) => { await openDt(p, c.user, '/concentration?lens=gicsSector'); await p.getByRole('button', { name: /^Show stocks in / }).first().click() } },
]
