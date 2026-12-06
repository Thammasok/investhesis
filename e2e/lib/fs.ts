import type { Page } from '@playwright/test'
import { apiAs, newUser, openSignedIn, settled, us, type Api, type SavedStock, type TestUser } from './sl.ts'

export type FsSeed = { user: TestUser; api: Api; stocks: Record<'AAPL' | 'MSFT' | 'NVDA' | 'JNJ', SavedStock> }

/** Dataset FS-A: four stocks, MSFT and NVDA starred through the real API. */
export async function seedFsA(user?: TestUser): Promise<FsSeed> {
  const owner = user ?? (await newUser('e2e-fs'))
  const api = await apiAs(owner)
  const stocks = {
    AAPL: await api.stock(us('AAPL', { name: 'Apple Inc' })),
    MSFT: await api.stock(us('MSFT', { name: 'Microsoft Corporation' })),
    NVDA: await api.stock(us('NVDA', { name: 'NVIDIA Corporation' })),
    JNJ: await api.stock(us('JNJ', { name: 'Johnson & Johnson' })),
  }
  await setFavorite(api, stocks.MSFT.id, true)
  await setFavorite(api, stocks.NVDA.id, true)
  return { user: owner, api, stocks }
}

/** `PUT /stocks/{id}/favorite`, failing the test on anything but a 200. */
export async function setFavorite(api: Api, id: string, favorite: boolean) {
  const res = await api.call<{ id: string; favorite: boolean }>('PUT', `/stocks/${id}/favorite`, { favorite })
  if (res.status !== 200) throw new Error(`PUT favorite -> ${res.status}`)
  return res.body
}

export const starOf = (page: Page, ticker: string) => page.getByRole('button', { name: `Favorite ${ticker}`, exact: true })

export async function openFs(page: Page, user: TestUser, path = '/stocks') {
  await openSignedIn(page, user, path)
  await settled(page)
}
