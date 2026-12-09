import { expect, type Locator, type Page } from '@playwright/test'
import { apiAs, newUser, openSignedIn, settled, us, type Api, type SavedStock, type TestUser } from './sl.ts'
import { dialogOf, noSideScroll, toastOf } from './vcm.ts'

export { dialogOf, noSideScroll, toastOf }
export const ZONE = 'Asia/Bangkok'

export type Rel = { id: string; kind: string; fromId: string; toId: string; role: string | null; criticality: string | null; segment: string | null; note: string | null; updatedAt: string }
export type StockRelations = { parties: Record<string, { type: string; name: string; id: string }>; relations: Rel[]; watchPoints: { id: string; text: string; order: number }[] }
export type NewCompany = { newCompany: { name: string; tickerText?: string } }
type Ref = { stockId: string } | { companyId: string } | NewCompany

/** The relation routes of the API, for seeding and for reading back what the UI saved. */
export function relApi(api: Api) {
  const must = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    const res = await api.call<T>(method, path, body)
    if (res.status >= 300) throw new Error(`${method} ${path} -> ${res.status} ${JSON.stringify(res.body)}`)
    return res.body
  }
  return {
    call: api.call,
    add: (kind: 'supplies' | 'competes', from: Ref, to: Ref, extra: Record<string, unknown> = {}) =>
      must<{ relation: Rel; parties: StockRelations['parties'] }>('POST', '/relations', { kind, from, to, ...extra }),
    read: (stockId: string) => must<StockRelations>('GET', `/stocks/${stockId}/relations`),
    all: () => must<{ relations: Rel[]; outsideCounts: Record<string, number> }>('GET', '/relations'),
    companies: async () => (await must<{ companies: { id: string; name: string; relationCount: number }[] }>('GET', '/outside-companies')).companies,
    addPoint: (stockId: string, text: string) => must<{ watchPoint: { id: string; text: string; order: number } }>('POST', `/stocks/${stockId}/watch-points`, { text }),
    preview: (stockId: string, text: string) => api.call<{ entries: { index: number; name: string; outcome: string }[] }>('POST', `/stocks/${stockId}/relations/paste/preview`, { text }),
  }
}
export type RelApi = ReturnType<typeof relApi>

export type SrSeed = { user: TestUser; api: Api; rel: RelApi; stocks: Record<string, SavedStock>; tsmc: string }

/** Dataset SR-A (test-cases.md): the NVDA page of the slice, through the real API. */
export async function seedSrA(user?: TestUser): Promise<SrSeed> {
  const owner = user ?? (await newUser('e2e-sr-a'))
  const api = await apiAs(owner)
  const rel = relApi(api)
  const stocks: Record<string, SavedStock> = {}
  for (const t of ['NVDA', 'MU', 'MSFT', 'META', 'AMD', 'AMZN']) {
    stocks[t] = await api.stock(us(t, { name: t === 'NVDA' ? 'NVIDIA Corporation' : `${t} Inc.`, ...(t === 'NVDA' && { holding: { shares: '10', averageCost: '100', costCurrency: 'USD' } }) }))
  }
  const s = (t: string) => ({ stockId: (stocks[t] as SavedStock).id })
  const tsmc = (await rel.add('supplies', { newCompany: { name: 'TSMC', tickerText: 'TSM / 2330.TW' } }, s('NVDA'), { criticality: 'very_high', role: 'Wafers + CoWoS' })).relation.fromId
  await rel.add('supplies', { newCompany: { name: 'Samsung Electronics', tickerText: '005930.KS' } }, s('NVDA'), { criticality: 'high' })
  await rel.add('supplies', s('MU'), s('NVDA'), { criticality: 'high', role: 'HBM' })
  await rel.add('supplies', s('NVDA'), s('MSFT'), { segment: 'hyperscaler' })
  await rel.add('supplies', s('NVDA'), { newCompany: { name: 'CoreWeave', tickerText: 'CRWV' } }, { segment: 'neocloud', note: '72%' })
  await rel.add('competes', s('AMD'), s('NVDA'))
  await rel.add('supplies', { newCompany: { name: 'ASML' } }, { companyId: tsmc })
  for (const text of ['TSMC CoWoS capacity', 'HBM supply', 'Hyperscaler capex', 'Export controls']) await rel.addPoint((stocks['NVDA'] as SavedStock).id, text)
  return { user: owner, api, rel, stocks, tsmc }
}

/** One user with NVDA only (and MSFT, AMD to relate it to), no relation yet. */
export async function seedBare(prefix = 'e2e-sr'): Promise<SrSeed> {
  const user = await newUser(prefix)
  const api = await apiAs(user)
  const stocks: Record<string, SavedStock> = {}
  for (const t of ['NVDA', 'MSFT', 'AMD']) stocks[t] = await api.stock(us(t, { name: t === 'NVDA' ? 'NVIDIA Corporation' : `${t} Inc.` }))
  return { user, api, rel: relApi(api), stocks, tsmc: '' }
}

export async function openStock(page: Page, seed: { user: TestUser; stocks: Record<string, SavedStock> }, ticker = 'NVDA') {
  await openSignedIn(page, seed.user, `/stocks/${(seed.stocks[ticker] as SavedStock).id}`)
  await expect(section(page).getByRole('heading', { level: 2, name: 'Relations' })).toBeVisible()
  await expect(section(page).locator('[aria-busy="true"]')).toHaveCount(0)
  await settled(page)
}

export const section = (page: Page): Locator => page.locator('[data-relations-section]')
export const entry = (page: Page, name: string | RegExp): Locator => section(page).locator('li[data-relation-entry]').filter({ hasText: name })
export const menuBtn = (page: Page, name: string, role: string): Locator => page.getByRole('button', { name: `Actions for ${name} as a ${role}`, exact: true })
export const groupHeading = (page: Page, name: RegExp | string): Locator => section(page).getByRole('heading', { level: 3, name })
export const relationsHeading = (page: Page): Locator => section(page).getByRole('heading', { level: 2 })
export const addRelation = (page: Page): Locator => section(page).getByRole('button', { name: 'Add relation', exact: true }).first()
export const pasteButton = (page: Page): Locator => section(page).getByRole('button', { name: 'Paste JSON', exact: true }).first()
export const watchMenu = (page: Page, n: number): Locator => page.getByRole('button', { name: `Actions for watch point ${n}`, exact: true })
export const watchTexts = (page: Page) => page.locator('[data-watch-point] p').allTextContents()

/** Chooses an item of a Radix menu opened from `button`. */
export async function chooseItem(page: Page, button: Locator, item: string) {
  await button.click()
  await page.getByRole('menuitem', { name: item, exact: true }).click()
}

/** Picks a stock or company in the party combobox of the open dialog; `typed` narrows the list first. */
export async function pickParty(page: Page, option: string | RegExp, typed?: string) {
  await dialogOf(page).getByRole('combobox', { name: 'Company' }).click()
  if (typed !== undefined) await page.getByPlaceholder('Search stocks or type a name').fill(typed)
  await page.getByRole('option', { name: option }).first().click()
}

/** Opens Add relation, chooses the kind and the party, fills the optional fields and presses Add. */
export async function addViaUi(page: Page, spec: { kind: 'Supplier' | 'Customer' | 'Competitor'; stock?: string; party: string | RegExp; typed?: string; ticker?: string; role?: string; criticality?: string; segment?: string; note?: string }) {
  await addRelation(page).click()
  const d = dialogOf(page)
  await expect(d.getByRole('heading', { name: 'Add relation' })).toBeVisible()
  await d.getByRole('radio', { name: new RegExp(`^${spec.kind} of`) }).click()
  await pickParty(page, spec.party, spec.typed)
  if (spec.ticker) await d.getByLabel('Ticker (optional)').fill(spec.ticker)
  if (spec.role) await d.getByLabel(/^What .* supplies|^What it supplies/).fill(spec.role)
  if (spec.criticality) {
    await d.getByRole('combobox', { name: 'Criticality' }).click()
    await page.getByRole('option', { name: spec.criticality, exact: true }).click()
  }
  if (spec.segment) {
    await d.getByRole('combobox', { name: 'Segment' }).click()
    await page.getByRole('option', { name: spec.segment, exact: true }).click()
  }
  if (spec.note) await d.getByLabel('Note (optional)').fill(spec.note)
  await d.getByRole('button', { name: 'Add', exact: true }).click()
}

export const overflowing = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll<HTMLElement>('main *')].filter((el) => !el.closest('[data-slot="data-table"]') && el.getBoundingClientRect().right > document.documentElement.clientWidth + 1 && getComputedStyle(el).position !== 'fixed').map((el) => `${el.tagName}.${String(el.className).slice(0, 40)}`).slice(0, 5))

/** The chain "AI & Semis" with MU (upstream), NVDA (midstream), MSFT (downstream) and the relations of TC-U-1509. */
export async function seedChainRel(): Promise<SrSeed> {
  const user = await newUser('e2e-sr-chain')
  const api = await apiAs(user)
  const rel = relApi(api)
  const stocks: Record<string, SavedStock> = {}
  const chain = (valueChain: string, chainPosition: string) => ({ valueChain, chainPosition })
  stocks['MU'] = await api.stock(us('MU', { name: 'Micron', ...chain('AI & Semis', 'Upstream') }))
  stocks['NVDA'] = await api.stock(us('NVDA', { name: 'NVIDIA Corporation', ...chain('AI & Semis', 'Midstream') }))
  stocks['MSFT'] = await api.stock(us('MSFT', { name: 'Microsoft', ...chain('AI & Semis', 'Downstream') }))
  stocks['XOM'] = await api.stock(us('XOM', { name: 'Exxon', ...chain('AI & Semis', 'Downstream') }))
  stocks['AMD'] = await api.stock(us('AMD', { name: 'AMD Inc.' }))
  const id = (t: string) => ({ stockId: (stocks[t] as SavedStock).id })
  await rel.add('supplies', id('MU'), id('NVDA'), { criticality: 'medium', role: 'HBM' })
  await rel.add('supplies', id('NVDA'), id('MSFT'), { criticality: 'very_high' })
  await rel.add('competes', id('AMD'), id('NVDA'))
  await rel.add('supplies', { newCompany: { name: 'TSMC' } }, id('NVDA'))
  await rel.add('supplies', { newCompany: { name: 'Samsung Electronics' } }, id('NVDA'))
  return { user, api, rel, stocks, tsmc: '' }
}

export const graphRegion = (page: Page): Locator => page.getByRole('region', { name: /^Graph of / })
export const relSwitch = (page: Page): Locator => page.getByRole('switch', { name: 'Show relations' })
