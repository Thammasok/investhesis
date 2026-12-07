import { expect, type Locator, type Page } from '@playwright/test'
import { chainCard, chainMenu, chainTitles, laneIn, openChains, ZONE } from './vc.ts'
import { apiAs, newUser, th, us, type Api, type SavedStock, type TestUser } from './sl.ts'

export { chainCard, chainMenu, chainTitles, laneIn, openChains, ZONE }

/** The managed chain of the API, as `GET /chains` answers it. */
export type ApiChain = { id: string; name: string; description: string | null; order: number; stockCount: number }
type Position = 'Upstream' | 'Midstream' | 'Downstream' | 'Integrated' | null

/** The chain routes of the API through a signed-in client (value-chains v2.0 T-012 helpers). */
export function chainApi(api: Api) {
  const must = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    const res = await api.call<T>(method, path, body)
    if (res.status >= 300) throw new Error(`${method} ${path} -> ${res.status} ${JSON.stringify(res.body)}`)
    return res.body
  }
  return {
    chains: async () => (await must<{ chains: ApiChain[] }>('GET', '/chains')).chains,
    createChain: (name: string, description?: string) => must<ApiChain>('POST', '/chains', { name, ...(description !== undefined && { description }) }),
    patchChain: (id: string, body: Record<string, unknown>) => api.call<{ chain: ApiChain; merged: unknown }>('PATCH', `/chains/${id}`, body),
    moveChain: (id: string, direction: 'up' | 'down') => must<{ order: number }>('POST', `/chains/${id}/move`, { direction }),
    deleteChain: (id: string) => must<{ chain: { id: string }; members: unknown[] }>('DELETE', `/chains/${id}`),
    restoreChain: (snapshot: unknown) => api.call('POST', '/chains/restore', snapshot),
    addStocks: (id: string, stockIds: string[], position: Position = null) => api.call<{ added: string[]; alreadyIn: string[] }>('POST', `/chains/${id}/stocks`, { stockIds, position }),
    removeStocks: (id: string, stockIds: string[]) => api.call<{ removed: number }>('POST', `/chains/${id}/stocks/remove`, { stockIds }),
    patchMembership: (id: string, stockId: string, position: Position) => api.call('PATCH', `/chains/${id}/stocks/${stockId}`, { position }),
  }
}
export type ChainApi = ReturnType<typeof chainApi>

export type VcmSeed = {
  user: TestUser
  api: Api
  chains: ChainApi
  /** Chain ids by name. */
  id: Record<string, string>
  stocks: Record<string, SavedStock>
}

export const VCM = { ai: 'AI & Semis', oil: 'Oil & Gas', gaming: 'Gaming', ev: 'EV Batteries' } as const
const usd = (shares: string, cost: string) => ({ holding: { shares, averageCost: cost, costCurrency: 'USD' } })
const thb = (shares: string | null, cost: string | null) => ({ holding: { shares, averageCost: cost, costCurrency: 'THB' } })

/**
 * Dataset VCM-A of the v2.0 test-cases.md through the real API: four chains in a saved order (EV Batteries empty),
 * NVDA in two chains, twelve stocks, rate 36.500000. AI & Semis has 6 stocks, 4 held.
 */
export async function seedVcmA(user?: TestUser): Promise<VcmSeed> {
  const owner = user ?? (await newUser('e2e-vcm'))
  const api = await apiAs(owner)
  const chains = chainApi(api)
  const id: Record<string, string> = {}
  for (const [name, description] of [[VCM.ai, 'Compute, memory and the equipment that makes them.\nSecond line.\nThird line.'], [VCM.oil, undefined], [VCM.gaming, undefined], [VCM.ev, undefined]] as const) {
    id[name] = (await chains.createChain(name, description)).id
  }
  const at = (name: string, position: Position) => ({ chainId: id[name], position })
  const stocks: Record<string, SavedStock> = {}
  const save = async (ticker: string, body: Record<string, unknown>) => (stocks[ticker] = await api.stock(body))
  await save('NVDA', us('NVDA', { name: 'NVIDIA Corporation', ...usd('10', '100.00'), chains: [at(VCM.ai, 'Upstream'), at(VCM.gaming, 'Midstream')] }))
  await save('TSM', us('TSM', { name: 'Taiwan Semiconductor', exchange: 'NYSE', ...thb('200', '100.00'), chains: [at(VCM.ai, 'Midstream')] }))
  await save('ASML', us('ASML', { name: 'ASML Holding', chains: [at(VCM.ai, 'Upstream')] }))
  await save('MSFT', us('MSFT', { name: 'Microsoft Corporation', ...thb(null, null), chains: [at(VCM.ai, 'Downstream')] }))
  await save('INTC', us('INTC', { name: 'Intel Corporation', chains: [at(VCM.ai, 'Integrated')] }))
  await save('AMAT', us('AMAT', { name: 'Applied Materials', ...usd('1', '50.00'), chains: [at(VCM.ai, 'Integrated')] }))
  await save('PTT', th('PTT', { name: 'PTT Public Company', ...thb('100', '400.00'), chains: [at(VCM.oil, 'Midstream')] }))
  await save('PTTEP', th('PTTEP', { name: 'PTT Exploration', chains: [at(VCM.oil, 'Upstream')] }))
  await save('BCP', th('BCP', { name: 'Bangchak', chains: [at(VCM.oil, null)] }))
  await save('GAME', us('GAME', { name: 'Game Studio', chains: [at(VCM.gaming, 'Downstream')] }))
  await save('AAPL', us('AAPL', { name: 'Apple Inc' }))
  await save('KO', us('KO', { name: 'Coca-Cola' }))
  await api.saveSettings({ usdThbRate: '36.500000' })
  return { user: owner, api, chains, id, stocks }
}

// ---- locators ------------------------------------------------------------------------------

export const newChainButton = (page: Page) => page.getByRole('button', { name: 'New chain' }).first()
export const dialogOf = (page: Page) => page.getByRole('dialog')
export const headingOf = (page: Page, id: string): Locator => page.locator(`[data-chain-heading="${id}"]`)
export const menuOf = (page: Page, id: string): Locator => page.locator(`[data-chain-menu="${id}"]`)
export const areaHeading = (page: Page, chainId: string, area: string): Locator => page.locator(`[data-area-heading="${chainId}:${area}"]`)
export const entryOf = (page: Page, chainId: string, stockId: string): Locator => page.locator(`[data-stock-entry="${chainId}:${stockId}"]`)
export const toastOf = (page: Page, text: string | RegExp): Locator => page.locator('[data-sonner-toast]').filter({ hasText: text })

/** A chain's `⋯` menu item. */
export async function chooseFromMenu(page: Page, title: string, item: string) {
  await chainMenu(page, title).click()
  await page.getByRole('menuitem', { name: item }).click()
}

/** Types into a chain dialog and presses its main button. */
export async function fillChainDialog(page: Page, fields: { name?: string; description?: string }) {
  const dialog = dialogOf(page)
  if (fields.name !== undefined) await dialog.getByRole('textbox', { name: 'Name' }).fill(fields.name)
  if (fields.description !== undefined) await dialog.getByRole('textbox', { name: 'Description (optional)' }).fill(fields.description)
}

/** What a page shows as the focused element: its tag, role and name (or `body`). */
export async function focused(page: Page): Promise<string> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null
    if (!el || el === document.body) return 'body'
    return `${el.tagName.toLowerCase()}:${el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 60) ?? ''}`
  })
}

export const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)

export async function expectChainOrder(page: Page, names: string[]) {
  await expect.poll(() => chainTitles(page)).toEqual(names)
}

/**
 * Adds a chain to the stock form through the Add chain dialog (the form's rows no longer open an inline picker).
 * `pick` names a chain in the list, `create` types a new name and takes its Create option, neither takes the first one.
 */
export async function addChain(page: Page, card: Locator, how: { pick?: string | RegExp; create?: string; position?: string } = {}): Promise<void> {
  await card.getByRole('button', { name: 'Add chain' }).click()
  const dialog = page.getByRole('dialog', { name: 'Add chain' })
  await expect(dialog).toBeVisible()
  if (how.create) {
    await dialog.getByPlaceholder('Search or type a new chain').fill(how.create)
    await dialog.getByRole('option', { name: new RegExp(`^Create “${how.create}”`) }).click()
  } else if (how.pick) await dialog.getByRole('option', { name: how.pick }).click()
  else await dialog.getByRole('option').first().click()
  if (how.position) {
    await dialog.getByRole('combobox', { name: 'Position' }).click()
    await page.getByRole('option', { name: how.position, exact: true }).click()
  }
  await dialog.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(dialog).toHaveCount(0)
}
