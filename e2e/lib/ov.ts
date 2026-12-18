import { expect, type Locator, type Page } from '@playwright/test'
import { psql } from '../../scripts/lib/stack.ts'
import { applyTheme } from './vcg.ts'
import { switchInPlace } from './i18n.ts'
import type { Scheme } from './hc.ts'
import { apiAs, newUser, openSignedIn, settled, th, us, type Api, type SavedPortfolio, type SavedStock, type TestUser } from './sl.ts'
import { must } from './ss.ts'

/** The sentinels of TC-E-3181 and TC-E-3195: distinctive amounts and a portfolio name, typed (seeded) by `ov-privacy.spec.ts`, searched for in the API log by `zz-api-logs.spec.ts`. */
export const OV_SENTINEL = { name: 'SENTINEL-OV-NAME-E2E', deposit: '7654321.1234', shares: '4321.5678', price: '98.7654' } as const

const run = (sql: string) => {
  const r = psql(sql)
  if (r.status !== 0) throw new Error(r.err)
}

// ---- the datasets ---------------------------------------------------------------------------------

export type OvA = {
  user: TestUser
  api: Api
  /** Dime (USD), Main (USD), Dime THB (THB). The API lists them in name order: Dime, Dime THB, Main. */
  portfolios: Record<'Dime' | 'Main' | 'DimeThb', SavedPortfolio>
  stocks: Record<'ADBE' | 'AAPL' | 'PTT' | 'KO', SavedStock>
}

const buy = (api: Api, stock: SavedStock, portfolio: SavedPortfolio, date: string, shares: string, price: string, type: 'buy' | 'sell' = 'buy') =>
  must(api.call('POST', `/stocks/${stock.id}/transactions`, { type, portfolioId: portfolio.id, date, shares, price }))

/**
 * Dataset OV-A through the real API, rate 35. Exact deposits (`api.fund`) make the cash the plan's figures; trades are posted with `api.call`
 * (`addTransaction` would add its own large deposit).
 * Dime (USD): ADBE 10 @ 500 in four trades (buy 4, buy 4, sell 2 at the average, buy 4: the average stays 500 and the cash never goes below zero), cost $5,000.00, cash USD 100.
 * Main (USD): ADBE 5 @ 518 in two buys and AAPL 2 @ 200, cost $2,990.00, cash THB 10,000. Dime THB (THB): PTT 1,000 @ 34.5, cash THB 5,500. KO: held, amounts unknown.
 * In THB at 35: invested 314,150, cash 19,000, total 333,150.
 */
export async function seedOvA(user?: TestUser, opts: { rate?: string | null } = {}): Promise<OvA> {
  const owner = user ?? (await newUser('e2e-ov'))
  const api = await apiAs(owner)
  const pf = async (name: string, currency: 'USD' | 'THB') => (await must(api.addPortfolio({ name, currency }))) as SavedPortfolio
  const portfolios = { Dime: await pf('Dime', 'USD'), Main: await pf('Main', 'USD'), DimeThb: await pf('Dime THB', 'THB') }
  const stocks = {
    ADBE: await api.stock(us('ADBE', { name: 'Adobe Inc' })),
    AAPL: await api.stock(us('AAPL', { name: 'Apple Inc' })),
    PTT: await api.stock(th('PTT', { name: 'PTT Public Company' })),
    KO: await api.stock(us('KO', { name: 'Coca-Cola Company', holding: {} })),
  }
  await must(api.fund(portfolios.Dime.id, 'USD', '5100'))
  await buy(api, stocks.ADBE, portfolios.Dime, '2026-11-02', '4', '500')
  await buy(api, stocks.ADBE, portfolios.Dime, '2026-11-03', '4', '500')
  await buy(api, stocks.ADBE, portfolios.Dime, '2026-11-04', '2', '500', 'sell')
  await buy(api, stocks.ADBE, portfolios.Dime, '2026-11-05', '4', '500')
  await must(api.fund(portfolios.Main.id, 'USD', '2990'))
  await must(api.fund(portfolios.Main.id, 'THB', '10000'))
  await buy(api, stocks.ADBE, portfolios.Main, '2026-11-02', '3', '518')
  await buy(api, stocks.ADBE, portfolios.Main, '2026-11-03', '2', '518')
  await buy(api, stocks.AAPL, portfolios.Main, '2026-11-04', '2', '200')
  await must(api.fund(portfolios.DimeThb.id, 'THB', '40000'))
  await buy(api, stocks.PTT, portfolios.DimeThb, '2026-11-02', '1000', '34.5')
  if (opts.rate !== null) await api.saveSettings({ usdThbRate: opts.rate ?? '35' })
  return { user: owner, api, portfolios, stocks }
}

/** OV-D: OV-A with no saved rate. */
export const seedOvD = (user?: TestUser) => seedOvA(user, { rate: null })

/** Empty portfolios (THB), by name, with a THB deposit each (`amounts` of 0 or missing: none). */
export async function seedPortfolios(names: string[], amounts: number[] = [], currency: 'USD' | 'THB' = 'THB', user?: TestUser) {
  const owner = user ?? (await newUser('e2e-ov'))
  const api = await apiAs(owner)
  const list: SavedPortfolio[] = []
  for (const [i, name] of names.entries()) {
    const p = (await must(api.addPortfolio({ name, currency }))) as SavedPortfolio
    list.push(p)
    if ((amounts[i] ?? 0) > 0) await must(api.fund(p.id, currency, String(amounts[i])))
  }
  return { user: owner, api, portfolios: list }
}

/** Dataset OV-B1 (rounding, THB only, no rate, no cash): A holds X 1,225 @ 1, B holds Y 8,775 @ 1 (total 10,000: 12.25 and 87.75). */
export async function seedOvB1() {
  const { user, api, portfolios } = await seedPortfolios(['A', 'B'])
  const [a, b] = portfolios as [SavedPortfolio, SavedPortfolio]
  const x = await api.stock(th('XAA', { name: 'X Holdings' }))
  const y = await api.stock(th('YBB', { name: 'Y Holdings' }))
  await must(api.fund(a.id, 'THB', '1225'))
  await must(api.fund(b.id, 'THB', '8775'))
  await buy(api, x, a, '2026-11-02', '1225', '1')
  await buy(api, y, b, '2026-11-02', '8775', '1')
  return { user, api, portfolios: { A: a, B: b } }
}

/** Dataset OV-C1 (average cost): Z (THB) 1 @ 1.0001 in A and 1 @ 1.0002 in B, no cash left, no rate. */
export async function seedOvC1() {
  const { user, api, portfolios } = await seedPortfolios(['A', 'B'])
  const [a, b] = portfolios as [SavedPortfolio, SavedPortfolio]
  const z = await api.stock(th('ZZZ', { name: 'Z Holdings' }))
  await must(api.fund(a.id, 'THB', '1.0001'))
  await must(api.fund(b.id, 'THB', '1.0002'))
  await buy(api, z, a, '2026-11-02', '1', '1.0001')
  await buy(api, z, b, '2026-11-02', '1', '1.0002')
  return { user, api }
}

/** Dataset OV-C5: US stock W 1,000 @ 1.0000 (cost $1,000.00) at rate 34.528105 (THB 34,528.105), no cash left. */
export async function seedOvC5() {
  const { user, api, portfolios } = await seedPortfolios(['U'], [], 'USD')
  const [u] = portfolios as [SavedPortfolio]
  const w = await api.stock(us('WWW', { name: 'W Holdings' }))
  await must(api.fund(u.id, 'USD', '1000'))
  await buy(api, w, u, '2026-11-02', '1000', '1')
  await api.saveSettings({ usdThbRate: '34.528105' })
  return { user, api }
}

/** Dataset OV-E2: nine THB portfolios E1..E9 with cash 90, 80, ..., 10 (total 450). */
export const seedOvE2 = () =>
  seedPortfolios(
    Array.from({ length: 9 }, (_, i) => `E${i + 1}`),
    Array.from({ length: 9 }, (_, i) => 90 - i * 10),
  )

/** Dataset OV-E3 by SQL: 50 THB portfolios P01..P50 with cash 1..50 (total 1,275). */
export async function seedOvE3() {
  const user = await newUser('e2e-ov-e3')
  const api = await apiAs(user)
  run(`insert into app.portfolios (user_id, name, name_key, currency)
       select '${user.id}', 'P' || lpad(g::text, 2, '0'), 'p' || lpad(g::text, 2, '0'), 'THB' from generate_series(1, 50) g;
       insert into app.cash_entries (user_id, portfolio_id, kind, entry_date, currency, amount, created_at, updated_at)
       select '${user.id}', p.id, 'deposit', date '2025-12-01', 'THB', substr(p.name, 2)::int, '2026-01-01', '2026-01-01' from app.portfolios p where p.user_id = '${user.id}';`)
  return { user, api }
}

/**
 * Held stocks by SQL (OV-F): `count` THB stocks S001..S<count>, each 10 @ (100 + n) in `portfolioId` (all distinct costs, ordered by n),
 * with a deposit before the trades so the cash is exactly zero.
 */
export function addHeldStocksSql(user: TestUser, portfolioId: string, count: number) {
  const cost = 10 * (100 * count + (count * (count + 1)) / 2)
  run(`insert into app.stocks (id, user_id, market, exchange, currency, ticker, name)
       select gen_random_uuid(), '${user.id}', 'TH', 'SET', 'THB', 'S' || lpad(g::text, 3, '0'), 'Stock S' || lpad(g::text, 3, '0') from generate_series(1, ${count}) g;
       insert into app.cash_entries (user_id, portfolio_id, kind, entry_date, currency, amount, created_at, updated_at)
       values ('${user.id}', '${portfolioId}', 'deposit', date '2025-12-01', 'THB', ${cost}, '2026-01-01', '2026-01-01');
       insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency, created_at, updated_at)
       select '${user.id}', s.id, '${portfolioId}', 'buy', date '2026-01-01', 10, 100 + substr(s.ticker, 2)::int, 'THB', '2026-01-01', '2026-01-01'
       from app.stocks s where s.user_id = '${user.id}' and s.ticker ~ '^S[0-9]{3}$';
       insert into app.portfolio_holdings (portfolio_id, stock_id, user_id, shares, average_cost, cost_currency)
       select '${portfolioId}', s.id, '${user.id}', 10, 100 + substr(s.ticker, 2)::int, 'THB' from app.stocks s where s.user_id = '${user.id}' and s.ticker ~ '^S[0-9]{3}$';`)
}

/** Dataset OV-F<count>: one THB portfolio "Main" holding `count` stocks by SQL. */
export async function seedOvF(count: number) {
  const { user, api, portfolios } = await seedPortfolios(['Main'])
  const main = portfolios[0]!
  if (count > 0) addHeldStocksSql(user, main.id, count)
  return { user, api, main }
}

/** The OV-BIG figures the test checks: the Total in THB (whole baht) at rate 35. */
export function ovBigTotal(): bigint {
  let positions = 0n
  for (let n = 1; n <= 500; n++) positions += BigInt(2 * 10 * (10 + (n % 97))) * (n <= 250 ? 35n : 1n)
  return positions + 25n * 1000n * 35n + 25n * 1000n
}

/**
 * Dataset OV-BIG by SQL: 50 portfolios P01..P50 (odd = USD, even = THB), 500 stocks S001..S500 (1..250 US, 251..500 Thai), 1,000 trades and
 * positions: each stock is held in two portfolios of its own currency (so every row merges two lines), 10 shares @ (10 + n mod 97), cash 1,000
 * left in each portfolio in its currency (a deposit of 1,000 plus the cost of its buys), rate 35. (The case says portfolios `n mod 50` and `(n + 17) mod 50`;
 * a US stock cannot be bought in a THB portfolio, so the pairs here are the portfolios of the stock's currency.)
 */
export async function seedOvBig() {
  const user = await newUser('e2e-ov-big')
  const api = await apiAs(user)
  const u = user.id
  const pn = `'P' || lpad(((((n + off) % 25) * 2) + case when s.market = 'US' then 1 else 2 end)::text, 2, '0')`
  run(`insert into app.portfolios (user_id, name, name_key, currency)
         select '${u}', 'P' || lpad(g::text, 2, '0'), 'p' || lpad(g::text, 2, '0'), case when g % 2 = 1 then 'USD' else 'THB' end from generate_series(1, 50) g;
       insert into app.stocks (id, user_id, market, exchange, currency, ticker, name)
         select gen_random_uuid(), '${u}', case when g <= 250 then 'US' else 'TH' end, case when g <= 250 then 'NASDAQ' else 'SET' end,
                case when g <= 250 then 'USD' else 'THB' end, 'S' || lpad(g::text, 3, '0'), 'Stock S' || lpad(g::text, 3, '0') from generate_series(1, 500) g;
       insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency, created_at, updated_at)
         select '${u}', s.id, p.id, 'buy', date '2026-01-01' + (n % 300), 10, 10 + (n % 97), s.currency, '2026-01-01', '2026-01-01'
         from (select id, market, currency, substr(ticker, 2)::int n from app.stocks where user_id = '${u}') s
         cross join (values (0), (8)) k(off)
         join app.portfolios p on p.user_id = '${u}' and p.name = ${pn};
       insert into app.portfolio_holdings (portfolio_id, stock_id, user_id, shares, average_cost, cost_currency)
         select t.portfolio_id, t.stock_id, '${u}', t.shares, t.price, t.currency from app.share_transactions t where t.user_id = '${u}';
       insert into app.cash_entries (user_id, portfolio_id, kind, entry_date, currency, amount, created_at, updated_at)
         select '${u}', p.id, 'deposit', date '2025-12-01', p.currency, 1000 + coalesce((select sum(t.shares * t.price) from app.share_transactions t where t.portfolio_id = p.id), 0), '2026-01-01', '2026-01-01'
         from app.portfolios p where p.user_id = '${u}';`)
  await api.saveSettings({ usdThbRate: '35' })
  return { user, api }
}

// ---- the page --------------------------------------------------------------------------------------

export const OVERVIEW_NAME = /^(Overview|ภาพรวม)$/
export const section = (page: Page): Locator => page.getByRole('region', { name: OVERVIEW_NAME })
export const byPortfolio = (page: Page, name = 'Split of the total by portfolio'): Locator => section(page).getByRole('table', { name })
export const byCurrency = (page: Page, name = 'Split of the total by currency and market'): Locator => section(page).getByRole('table', { name })
export const HOLDINGS = 'Combined holdings of all portfolios'
export const holdingsTable = (page: Page, name = HOLDINGS): Locator => page.getByRole('table', { name })
export const holdingsBox = (page: Page, name = HOLDINGS): Locator => page.getByRole('region', { name })
export const rowsOf = (table: Locator): Promise<string[][]> =>
  table.locator('tbody > tr').evaluateAll((rows) => rows.map((r) => [...r.querySelectorAll('td')].map((c) => (c.textContent ?? '').replace(/\s+/g, ' ').trim())))
/** The tickers of the holdings rows, in order (the ticker link, not the portfolio name under it). */
export const tickersOf = (table: Locator): Promise<string[]> =>
  table.locator('tbody > tr:has(td)').evaluateAll((rows) => rows.flatMap((r) => (r.querySelector('td a')?.textContent ? [r.querySelector('td a')!.textContent!.trim()] : [])))
/** The summary figure under a term of the overview (`US stocks`, `USD cash`, ...), by the text of its dt. */
export const ownFigure = (page: Page, term: string): Locator => section(page).locator('dt', { hasText: new RegExp(`^${term}$`) }).locator('xpath=following-sibling::dd[1]')
/** The big Total figure of the summary card. */
export const totalOf = (page: Page): Locator => section(page).locator('p', { hasText: /^(Total|รวมทั้งหมด)$/ }).first().locator('xpath=following-sibling::p[1]')
export const sortHeader = (page: Page, column: string): Locator => holdingsTable(page).getByRole('button', { name: `Sort by ${column}` })
export const noticeOf = (page: Page): Locator => section(page).getByRole('note')
export const ringBoxes = (page: Page): Locator => section(page).getByRole('figure')
export const ringSvgs = (page: Page): Locator => section(page).locator('figure svg.recharts-surface')

/** Opens `/portfolios` signed in and waits for the Overview (and, when `rings`, both rings drawn). */
export async function openOverview(page: Page, user: TestUser, { search = '', rings = true }: { search?: string; rings?: boolean } = {}) {
  await openSignedIn(page, user, `/portfolios${search}`)
  await settled(page)
  await expect(section(page)).toBeVisible()
  if (rings) await expect(ringSvgs(page)).toHaveCount(2)
}

/** The tab of `/portfolios` by name; both panels stay mounted, so a test must switch before it reads the other one. */
export const tabOfPortfolios = (page: Page, name: 'Overview' | 'Portfolios'): Locator => page.getByRole('tablist', { name: 'Portfolio sections' }).getByRole('tab', { name })
export async function showPortfolios(page: Page) {
  await tabOfPortfolios(page, 'Portfolios').click()
  await expect(tabOfPortfolios(page, 'Portfolios')).toHaveAttribute('aria-selected', 'true')
}
export async function showOverview(page: Page) {
  await tabOfPortfolios(page, 'Overview').click()
  await expect(tabOfPortfolios(page, 'Overview')).toHaveAttribute('aria-selected', 'true')
  await expect(section(page)).toBeVisible()
}

/** The API calls (method and path without `/api`) the page sends from now on. */
export function apiCalls(page: Page): () => string[] {
  const seen: string[] = []
  page.on('request', (r) => {
    const url = new URL(r.url())
    if (url.pathname.startsWith('/api/')) seen.push(`${r.method()} ${url.pathname.replace(/^\/api/, '')}`)
  })
  return () => seen
}

/** The ring chunk, blocked or allowed. */
export const RING_CHUNK = /components\/ring\/portfolio-ring\.tsx/
export const blockRing = (page: Page) => page.route(RING_CHUNK, (route) => route.abort())

// ---- screen states (axe at 1280 px in four variants, 360 px) ------------------------------------------

export type OvStates = {
  /** The users the states read; `a` is OV-A with a rate. */
  a: OvA
  noRate: OvA
  unknown: { user: TestUser }
  one: { user: TestUser }
  cashOnly: { user: TestUser }
  zero: { user: TestUser }
  user: TestUser
}

/** One seed for the walkers: a user per state family. None of the states writes, so none is `fresh`. */
export async function seedOvStates(): Promise<OvStates> {
  const [a, noRate, unknown, one, cashOnly, zero] = await Promise.all([
    seedOvA(),
    seedOvD(),
    (async () => {
      const s = await seedPortfolios(['Empty one', 'Empty two'])
      await s.api.stock(us('KO', { name: 'Coca-Cola Company', holding: {} }))
      return s
    })(),
    (async () => {
      const s = await seedPortfolios(['Dime'], [], 'USD')
      const adbe = await s.api.stock(us('ADBE', { name: 'Adobe Inc' }))
      await must(s.api.fund(s.portfolios[0]!.id, 'USD', '5100'))
      await buy(s.api, adbe, s.portfolios[0]!, '2026-11-02', '10', '500')
      await s.api.saveSettings({ usdThbRate: '35' })
      return s
    })(),
    seedPortfolios(['Cash one', 'Cash two'], [100]),
    seedPortfolios(['Empty one', 'Empty two']),
  ])
  return { a, noRate, unknown, one, cashOnly, zero, user: a.user }
}

export type OvState = { name: string; fresh?: boolean; viewport?: { width: number; height: number }; run: (page: Page, c: OvStates) => Promise<void> }

const at = (who: (c: OvStates) => TestUser, { rings = true }: { rings?: boolean } = {}) => (p: Page, c: OvStates) => openOverview(p, who(c), { rings })

export const OV_STATES: OvState[] = [
  { name: 'overview-full', run: at((c) => c.a.user) },
  { name: 'overview-no-rate', run: at((c) => c.noRate.user) },
  { name: 'overview-held-unknown', run: async (p, c) => { await openOverview(p, c.unknown.user, { rings: false }); await expect(noticeOf(p)).toBeVisible() } },
  { name: 'overview-one-portfolio', run: at((c) => c.one.user) },
  { name: 'overview-cash-only', run: async (p, c) => { await openOverview(p, c.cashOnly.user); await expect(holdingsTable(p)).toHaveCount(0) } },
  { name: 'overview-total-zero', run: async (p, c) => { await openOverview(p, c.zero.user, { rings: false }); await expect(section(p).getByText('Nothing to split yet')).toHaveCount(2) } },
  {
    name: 'overview-ring-failed',
    run: async (p, c) => {
      await blockRing(p)
      await openOverview(p, c.a.user, { rings: false })
      await expect(section(p).getByText('The chart could not load.')).toHaveCount(2)
    },
  },
  {
    name: 'overview-row-expanded',
    run: async (p, c) => {
      await openOverview(p, c.a.user)
      await holdingsTable(p).getByRole('button', { name: 'Show portfolios of ADBE' }).click()
      await expect(holdingsTable(p).getByRole('button', { name: 'Hide portfolios of ADBE' })).toHaveAttribute('aria-expanded', 'true')
    },
  },
  { name: 'overview-360', viewport: { width: 360, height: 740 }, run: async (p, c) => { await p.setViewportSize({ width: 360, height: 740 }); await openOverview(p, c.a.user) } },
]

/** Puts the page in the variant of a walker: `light`, `dark`, `th-light` or `th-dark`. */
export async function inVariant(page: Page, variant: string | undefined) {
  if (String(variant).startsWith('th')) await switchInPlace(page, 'th')
  await applyTheme(page, (String(variant).endsWith('dark') ? 'dark' : 'light') as Scheme)
}
