import type { Locator, Page } from '@playwright/test'
import { apiAs, newUser, openSignedIn, settled, us, th, type Api, type SavedPortfolio, type SavedStock, type TestUser } from './sl.ts'

export type PfSeed = {
  user: TestUser
  api: Api
  /** Dime, SBITO and the empty Main of dataset PF-A. */
  portfolios: Record<'Dime' | 'SBITO' | 'Main', SavedPortfolio>
  /** AAPL: Dime 10 @ 100 and SBITO 10 @ 111; NVDA sold out in Dime; PTT (THB) in SBITO. */
  stocks: Record<'AAPL' | 'NVDA' | 'PTT', SavedStock>
}

const created = async <T>(res: Promise<{ status: number; body: T }>): Promise<T> => {
  const r = await res
  if (r.status >= 300) throw new Error(`portfolio call -> ${r.status} ${JSON.stringify(r.body)}`)
  return r.body
}

/** Dataset PF-A through the real API (rate 35 saved so THB totals show). */
export async function seedPfA(user?: TestUser): Promise<PfSeed> {
  const owner = user ?? (await newUser('e2e-pf'))
  const api = await apiAs(owner)
  const portfolios = {
    Dime: await created(api.addPortfolio({ name: 'Dime', description: 'US broker', currency: 'USD' })),
    SBITO: await created(api.addPortfolio({ name: 'SBITO', currency: 'USD' })),
    Main: await created(api.addPortfolio({ name: 'Main', currency: 'USD' })),
  }
  const stocks = {
    AAPL: await api.stock(us('AAPL', { name: 'Apple Inc' })),
    NVDA: await api.stock(us('NVDA', { name: 'NVIDIA Corporation' })),
    PTT: await api.stock(th('PTT', { name: 'PTT Public Company' })),
  }
  const trade = (stock: SavedStock, portfolio: SavedPortfolio, body: Record<string, unknown>) =>
    created(api.addTransaction(stock.id, { type: 'buy', date: '2026-01-10', portfolioId: portfolio.id, ...body }))
  await trade(stocks.AAPL, portfolios.Dime, { shares: '10', price: '100' })
  await trade(stocks.AAPL, portfolios.SBITO, { shares: '10', price: '111', date: '2026-01-11' })
  await trade(stocks.NVDA, portfolios.Dime, { shares: '5', price: '50' })
  await trade(stocks.NVDA, portfolios.Dime, { type: 'sell', shares: '5', price: '60', date: '2026-02-01' })
  // A trade takes its currency from its portfolio, so PTT (THB) is bought in a THB portfolio and then moved into SBITO
  // (a move keeps the trade's currency): SBITO holds USD and THB trades, as in dataset PF-A.
  const baht = await created(api.addPortfolio({ name: 'SBITO THB', currency: 'THB' }))
  await trade(stocks.PTT, baht, { shares: '100', price: '35' })
  await created(api.movePortfolio(baht.id, portfolios.SBITO.id))
  await created(api.removeEmptied(baht.id))
  await api.saveSettings({ usdThbRate: '35' })
  return { user: owner, api, portfolios, stocks }
}

export async function openPf(page: Page, user: TestUser, path = '/portfolios?tab=portfolios') {
  await openSignedIn(page, user, path)
  await settled(page)
}

/** A portfolio card on `/portfolios`, found by its heading. */
export const cardOf = (page: Page, name: string): Locator =>
  page.locator('[data-slot="card"]:visible').filter({ has: page.getByRole('heading', { level: 2, name, exact: true }) }).first()
export const menuOf = (page: Page, name: string) => page.getByRole('button', { name: `Actions for ${name}`, exact: true })
