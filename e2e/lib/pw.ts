import type { Locator, Page } from '@playwright/test'
import { apiAs, newUser, openSignedIn, settled, th, us, type Api, type SavedPortfolio, type SavedStock, type TestUser } from './sl.ts'

/** Dataset PW-A: Dime holds 11 stocks worth 4,940.50 THB at cost (rate 35; THB costs include a 1.50 fee each): NVDA 1,400, PTT 901.50, AAPL 875, CPALL 601.50, MSFT 350, AOT 301.50, AMD 175, SCB 151.50 and Other (BDMS, KBANK, ADVANC) 184.50; 53 trades. */
/** The note on one trade of dataset PW-A: a sentinel the privacy case looks for in the API log. */
export const PW_NOTE_SENTINEL = 'PW-SENTINEL-NOTE-2213'

export type PwSeed = {
  user: TestUser
  api: Api
  /** Dime (USD, 11 held stocks), Sold (everything sold), Greenbacks (USD only) and Empty (no trades). */
  portfolios: Record<'Dime' | 'Sold' | 'Greenbacks' | 'Empty', SavedPortfolio>
  stocks: Record<string, SavedStock>
}

const created = async <T>(res: Promise<{ status: number; body: T }>): Promise<T> => {
  const r = await res
  if (r.status >= 300) throw new Error(`pw seed call -> ${r.status} ${JSON.stringify(r.body)}`)
  return r.body
}

// Costs (price x shares) in THB-equivalent order: the eight largest are slices, the last three land in Other.
const THB = [['PTT', 900], ['CPALL', 600], ['AOT', 300], ['SCB', 150], ['BDMS', 90], ['KBANK', 60], ['ADVANC', 30]] as const
const USD = [['NVDA', 40], ['AAPL', 25], ['MSFT', 10], ['AMD', 5]] as const

/**
 * Dataset PW-A through the real API: portfolio "Dime" (USD) holding 11 stocks (4 USD, and 7 THB stocks bought in a
 * THB portfolio and moved in, as PF-A does), one sold-out stock, about 60 trades some with a time, fee or note;
 * "Sold" (bought and sold out), "Greenbacks" (USD only) and an empty portfolio. `rate: false` leaves the USD/THB rate unset.
 */
export async function seedPwA(opts: { rate?: boolean; user?: TestUser } = {}): Promise<PwSeed> {
  const owner = opts.user ?? (await newUser('e2e-pw'))
  const api = await apiAs(owner)
  const portfolios = {
    Dime: await created(api.addPortfolio({ name: 'Dime', currency: 'USD' })),
    Sold: await created(api.addPortfolio({ name: 'Sold', currency: 'USD' })),
    Greenbacks: await created(api.addPortfolio({ name: 'Greenbacks', currency: 'USD' })),
    Empty: await created(api.addPortfolio({ name: 'Empty', currency: 'USD' })),
  }
  const baht = await created(api.addPortfolio({ name: 'PW THB', currency: 'THB' }))
  const stocks: Record<string, SavedStock> = {}
  const buy = (ticker: string, portfolioId: string, body: Record<string, unknown>) =>
    created(api.addTransaction(stocks[ticker]!.id, { type: 'buy', date: '2026-01-10', portfolioId, ...body }))
  for (const [t] of THB) stocks[t] = await api.stock(th(t, { name: `${t} Public Company` }))
  for (const [t] of USD) stocks[t] = await api.stock(us(t, { name: `${t} Incorporated` }))
  stocks['OLD'] = await api.stock(us('OLD', { name: 'Sold Out Inc' }))
  stocks['GRN'] = await api.stock(us('GRN', { name: 'Green Inc' }))
  let day = 1
  const date = () => `2026-02-${String(((day++ - 1) % 27) + 1).padStart(2, '0')}`
  for (const [t, cost] of THB) {
    // Five buys of 6 shares per stock (cost = 30 x price), one with a time and the last with a fee and a note.
    for (let i = 0; i < 5; i++) await buy(t, baht.id, { shares: '6', price: String(cost / 30), date: date(), ...(i === 1 && { time: '10:30' }), ...(i === 4 && { fee: '1.50', note: `${t} add` }) })
  }
  await created(api.movePortfolio(baht.id, portfolios.Dime.id))
  await created(api.deletePortfolio(baht.id))
  for (const [t, cost] of USD) {
    for (let i = 0; i < 4; i++) await buy(t, portfolios.Dime.id, { shares: '5', price: String(cost / 20), date: date(), ...(i === 0 && { time: '09:15' }), ...(i === 3 && { note: t === 'NVDA' ? PW_NOTE_SENTINEL : `${t} add` }) })
  }
  await buy('OLD', portfolios.Dime.id, { shares: '4', price: '10', date: '2026-03-01' })
  await created(api.addTransaction(stocks['OLD']!.id, { type: 'sell', shares: '4', price: '12', date: '2026-03-20', portfolioId: portfolios.Dime.id }))
  await buy('OLD', portfolios.Sold.id, { shares: '2', price: '10', date: '2026-04-01' })
  await created(api.addTransaction(stocks['OLD']!.id, { type: 'sell', shares: '2', price: '9', date: '2026-04-02', portfolioId: portfolios.Sold.id }))
  await buy('GRN', portfolios.Greenbacks.id, { shares: '3', price: '20', date: '2026-04-03' })
  if (opts.rate !== false) await api.saveSettings({ usdThbRate: '35' })
  return { user: owner, api, portfolios, stocks }
}

export async function openPw(page: Page, user: TestUser, path: string) {
  await openSignedIn(page, user, path)
  await settled(page)
}

/** The ring card, the trades card and the holdings table of `/portfolios/:id`. */
export const ringCard = (page: Page): Locator => page.locator('[data-slot="card"]').filter({ has: page.getByRole('heading', { level: 2, name: 'Weights' }) })
export const tradesCard = (page: Page): Locator => page.locator('[data-slot="card"]').filter({ has: page.getByRole('heading', { level: 2, name: 'Trades' }) })
export const legendOf = (page: Page): Locator => ringCard(page).getByRole('list').first()
export const centreOf = (page: Page): Locator => page.getByTestId('ring-centre')

export type PwState = { name: string; fresh?: boolean; modal?: boolean; run: (page: Page, c: PwSeed) => Promise<void> }
const at = (which: keyof PwSeed['portfolios'], search = '') => (p: Page, c: PwSeed) => openPw(p, c.user, `/portfolios/${c.portfolios[which].id}${search}`)

export const PW_STATES: PwState[] = [
  { name: 'ring-default', run: at('Dime') },
  { name: 'ring-active', run: async (p, c) => { await at('Dime')(p, c); await legendOf(p).getByRole('link').first().focus() } },
  { name: 'ring-other-open', run: async (p, c) => { await at('Dime')(p, c); await ringCard(p).getByRole('button', { name: /^Other/ }).click() } },
  { name: 'ring-sold-out', run: at('Sold') },
  { name: 'ring-trades-sorted', run: at('Dime', '?tsort=stock&tdir=asc&tpage=2') },
  { name: 'ring-columns-menu', modal: true, run: async (p, c) => { await at('Dime')(p, c); await tradesCard(p).getByRole('button', { name: 'Columns' }).click(); await p.getByRole('menu').waitFor() } },
  { name: 'ring-columns-hidden', run: async (p, c) => { await at('Dime')(p, c); await tradesCard(p).getByRole('button', { name: 'Columns' }).click(); await p.getByRole('menuitemcheckbox', { name: 'Note', exact: true }).click(); await p.keyboard.press('Escape') } },
  { name: 'ring-left-out', fresh: true, run: async (p, c) => { await c.api.saveSettings({ usdThbRate: null }); await at('Dime')(p, c) } },
  { name: 'ring-no-weights', fresh: true, run: async (p, c) => { await c.api.saveSettings({ usdThbRate: null }); await at('Greenbacks')(p, c) } },
]
