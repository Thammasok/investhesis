import { expect, type Locator, type Page } from '@playwright/test'
import { apiAs, newUser, openSignedIn, settled, us, type Api, type SavedPortfolio, type SavedStock, type TestUser } from './sl.ts'
import { relApi } from './sr.ts'

/** Dataset ST-A: one held stock with 55 trades in two portfolios, 3 thesis entries, 2 relations, 3 CEO years, 2 lists and a chain; KO has nothing. */
export type StTab = 'Overview' | 'Transactions' | 'CEO history' | 'Financials'

export type StSeed = {
  user: TestUser
  api: Api
  adbe: SavedStock
  ko: SavedStock
  portfolios: Record<'Main' | 'Alt', SavedPortfolio>
}

const created = async <T>(res: Promise<{ status: number; body: T }>): Promise<T> => {
  const r = await res
  if (r.status >= 300) throw new Error(`st seed call -> ${r.status} ${JSON.stringify(r.body)}`)
  return r.body
}

export async function seedStA(user?: TestUser): Promise<StSeed> {
  const owner = user ?? (await newUser('e2e-st'))
  const api = await apiAs(owner)
  const portfolios = {
    Main: await created(api.addPortfolio({ name: 'Main', currency: 'USD' })),
    Alt: await created(api.addPortfolio({ name: 'Alt', currency: 'USD' })),
  }
  const adbe = await api.stock(us('ADBE', { name: 'Adobe Inc.', valueChain: 'Creative software', chainPosition: 'Midstream' }))
  const ko = await api.stock(us('KO', { name: 'Coca-Cola Company' }))
  const day = (i: number) => `2026-${String(1 + Math.floor(i / 28)).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`
  // 52 buys in Main (one a day), 3 in Alt: two pages of 50.
  for (let i = 0; i < 52; i++) await created(api.addTransaction(adbe.id, { type: 'buy', date: day(i), shares: '1', price: String(100 + i), portfolioId: portfolios.Main.id }))
  for (let i = 0; i < 3; i++) await created(api.addTransaction(adbe.id, { type: 'buy', date: day(60 + i), shares: '2', price: String(200 + i), portfolioId: portfolios.Alt.id }))
  for (const [i, note] of ['First reason', 'Second reason', 'Third reason'].entries()) await api.addThesis(adbe.id, { type: 'update', date: `2026-11-${String(10 + i)}`, note })
  for (const [year, name] of [[2025, 'Shantanu Narayen'], [2024, 'Shantanu Narayen'], [2023, 'Shantanu Narayen']] as const) await api.addCeoYear(adbe.id, { year, ceoName: name, style: 'operator' })
  const rel = relApi(api)
  await rel.add('supplies', { newCompany: { name: 'TSMC', tickerText: '2330.TW' } }, { stockId: adbe.id }, { criticality: 'high' })
  await rel.add('competes', { stockId: ko.id }, { stockId: adbe.id })
  await api.saveSettings({ usdThbRate: '35' }) // the Weights ring needs a rate for a USD stock
  for (const name of ['Core', 'Watching']) await api.addToList((await api.list(name)).id, adbe.id)
  return { user: owner, api, adbe, ko, portfolios }
}

export async function openSt(page: Page, user: TestUser, id: string, search = '') {
  await openSignedIn(page, user, `/stocks/${id}${search}`)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await settled(page)
}

export const tabList = (page: Page): Locator => page.getByRole('tablist', { name: /^(Stock sections|ส่วนของหุ้น)$/ })
export const tabOf = (page: Page, name: StTab): Locator => page.getByRole('tab', { name })
export const panelOf = (page: Page, name: StTab): Locator => page.getByRole('tabpanel', { name, includeHidden: true })
export const heading = (page: Page, name: string): Locator => page.getByRole('heading', { level: 2, name, exact: true })
export const tabParam = (page: Page) => new URL(page.url()).searchParams.get('tab')
export const pageOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

/** The API requests a page makes after a point in time. */
export function apiRequests(page: Page): () => string[] {
  const seen: string[] = []
  page.on('request', (r) => {
    if (r.url().includes('/api/')) seen.push(`${r.method()} ${new URL(r.url()).pathname}`)
  })
  return () => seen
}

export type StState = { name: string; fresh?: boolean; modal?: boolean; run: (page: Page, c: StSeed) => Promise<void> }
const at = (search = '') => (p: Page, c: StSeed) => openSt(p, c.user, c.adbe.id, search)

export const ST_STATES: StState[] = [
  { name: 'overview', run: at() },
  { name: 'transactions', run: at('?tab=transactions') },
  { name: 'ceo', run: at('?tab=ceo') },
  { name: 'financials', run: at('?tab=financials') },
  {
    name: 'trade-dialog',
    modal: true,
    run: async (p, c) => {
      await at('?tab=transactions')(p, c)
      await p.getByRole('button', { name: /^Add (trade|buy)$/ }).first().click()
      await p.getByRole('dialog').waitFor()
    },
  },
  {
    name: 'ceo-dialog',
    modal: true,
    run: async (p, c) => {
      await at('?tab=ceo')(p, c)
      await p.getByRole('button', { name: /^(Add year|เพิ่มปี)$/ }).first().click()
      await p.getByRole('dialog').waitFor()
    },
  },
  {
    name: 'thesis-dialog',
    modal: true,
    run: async (p, c) => {
      await at()(p, c)
      await p.getByRole('button', { name: 'Add entry', exact: true }).click()
      await p.getByRole('dialog').waitFor()
    },
  },
  {
    name: 'delete-dialog-from-transactions',
    modal: true,
    run: async (p, c) => {
      await at('?tab=transactions')(p, c)
      await p.getByRole('button', { name: /^(More actions|การดำเนินการเพิ่มเติม)$/ }).click()
      await p.getByRole('menuitem', { name: /^(Delete|ลบ)/ }).click()
      await p.getByRole('alertdialog').waitFor()
    },
  },
  { name: 'bad-tab', run: at('?tab=dividends') },
]
