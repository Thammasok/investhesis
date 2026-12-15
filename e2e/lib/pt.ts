import type { Locator, Page } from '@playwright/test'
import { openPw, ringCard, type PwSeed } from './pw.ts'

export { openPw, ringCard, seedPwA, legendOf } from './pw.ts'

/** The tabs of `/portfolios/:id` (portfolios v1.3). Names are English: Thai specs find them by role and position. */
export const tabList = (page: Page): Locator => page.getByRole('tablist')
export const stocksTab = (page: Page): Locator => page.getByRole('tab', { name: 'Stocks' })
export const weightsTab = (page: Page): Locator => page.getByRole('tab', { name: 'Weights' })
export const cashTab = (page: Page): Locator => page.getByRole('tab', { name: 'Cash' })
export const holdings = (page: Page): Locator => page.getByRole('table', { name: 'Stocks held in Dime' })

export type PtState = { name: string; fresh?: boolean; modal?: boolean; run: (page: Page, c: PwSeed) => Promise<void> }
const at = (which: keyof PwSeed['portfolios'], search = '') => (p: Page, c: PwSeed) => openPw(p, c.user, `/portfolios/${c.portfolios[which].id}${search}`)

export const PT_STATES: PtState[] = [
  { name: 'tabs-stocks', run: at('Dime') },
  { name: 'tabs-stocks-searched', run: at('Dime', '?q=nvda') },
  { name: 'tabs-weights', run: at('Dime', '?tab=weights') },
  { name: 'tabs-weights-other-open', run: async (p, c) => { await at('Dime', '?tab=weights')(p, c); await ringCard(p).getByRole('button', { name: /^Other/ }).click() } },
  { name: 'tabs-bad-tab', run: at('Dime', '?tab=trades') },
  { name: 'tabs-none-sold-out', run: at('Sold') },
]
