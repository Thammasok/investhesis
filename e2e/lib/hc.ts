import type { Page } from '@playwright/test'
import { apiAs, newUser, openSignedIn, settled, th, us, type Api, type SavedList, type SavedStock, type TestUser } from './sl.ts'
import { psql } from '../../scripts/lib/stack.ts'

export type HcSeed = {
  user: TestUser
  api: Api
  core: SavedList
  stocks: Record<'NVDA' | 'MSFT' | 'PTTEP' | 'KBANK' | 'AAPL' | 'JNJ' | 'SCB' | 'ZZZ', SavedStock>
}

/**
 * A Thai stock held at the largest amounts the fields take (99999999999999.9999 shares at 99999999999999.9999, a cost of about
 * 1e28). No deposit can fund that (a cash entry holds 14 digits), so the trade goes in by SQL, as a database restore would, and an
 * edit of a sold-out trade in another portfolio then makes the API rebuild the position caches from the whole log.
 */
export async function seedMaxHolding(api: Api, user: TestUser, ticker: string): Promise<SavedStock> {
  const stock = await api.stock(th(ticker, {}))
  const home = await api.portfolioFor('THB')
  // The caches are rebuilt by a write to the stock, and the total shares cannot take one more, so the write is an edit of a sold-out
  // buy and sell in another portfolio (nothing held there), made before the large trade is inserted.
  const side = (await api.addPortfolio({ name: `Side ${ticker}`, currency: 'THB' })).body
  await api.fund(side.id, 'THB', '1000')
  await api.addTransaction(stock.id, { type: 'buy', date: '2026-01-02', shares: '1', price: '1', portfolioId: side.id })
  const sold = await api.addTransaction(stock.id, { type: 'sell', date: '2026-01-03', shares: '1', price: '1', portfolioId: side.id })
  if (sold.status !== 201) throw new Error(`side sell -> ${sold.status} ${JSON.stringify(sold.body)}`)
  const r = psql(
    `insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency)
     values ('${user.id}', '${stock.id}', '${home.id}', 'buy', '2026-01-01', 99999999999999.9999, 99999999999999.9999, 'THB');`,
  )
  if (r.status !== 0) throw new Error(r.err)
  const synced = await api.patchTransaction(stock.id, sold.body.transaction.id, { price: '2' })
  if (synced.status !== 200) throw new Error(`sync edit -> ${synced.status} ${JSON.stringify(synced.body)}`)
  return api.getStock(stock.id)
}

const held = (shares: string | null, averageCost: string | null, costCurrency?: 'USD' | 'THB') => ({
  holding: { shares, averageCost, ...(costCurrency && { costCurrency }) },
})

/**
 * Dataset HC-A of test-cases.md §5.1 through the real API: eight stocks, five held (one without amounts),
 * list `Core holdings` with NVDA, MSFT and PTTEP, and no settings row (threshold 40, no rate).
 */
export async function seedHoldingsDataset(user?: TestUser): Promise<HcSeed> {
  const owner = user ?? (await newUser('e2e-hc'))
  const api = await apiAs(owner)
  const sector = (gicsSector: string) => ({ gicsSector })
  const stocks = {
    NVDA: await api.stock(us('NVDA', { name: 'NVIDIA Corporation', ...sector('Information Technology'), ...held('10', '100') })),
    MSFT: await api.stock(us('MSFT', { name: 'Microsoft Corporation', ...sector('Information Technology'), ...held('20', '50') })),
    PTTEP: await api.stock(th('PTTEP', { name: 'บมจ. ปตท. สำรวจและผลิตปิโตรเลียม', ...sector('Energy'), setIndustryGroup: 'Resources', ...held('1000', '20.5') })),
    KBANK: await api.stock(th('KBANK', { name: 'ธนาคารกสิกรไทย', ...sector('Financials'), setIndustryGroup: 'Financials', ...held('100', '150') })),
    AAPL: await api.stock(us('AAPL', { name: 'Apple Inc', ...sector('Information Technology'), ...held(null, null) })),
    JNJ: await api.stock(us('JNJ', { name: 'Johnson & Johnson', ...sector('Health Care') })),
    SCB: await api.stock(th('SCB', { name: 'ธนาคารไทยพาณิชย์', ...sector('Financials'), setIndustryGroup: 'Financials' })),
    ZZZ: await api.stock(us('ZZZ', { name: 'No sector Inc' })),
  }
  const core = await api.list('Core holdings')
  for (const t of ['NVDA', 'MSFT', 'PTTEP'] as const) await api.addToList(core.id, stocks[t].id)
  return { user: owner, api, core, stocks }
}

/** Opens `/concentration` (or another path) as the user and waits for the page to settle. */
export async function openAs(page: Page, user: TestUser, path = '/concentration') {
  await openSignedIn(page, user, path)
  await settled(page)
}

/** Value of the Share cell of a group row. */
export const groupRow = (page: Page, label: string) => page.getByRole('row').filter({ has: page.getByRole('button', { name: `Show stocks in ${label}`, exact: true }) })

export const scopeSelect = (page: Page) => page.getByRole('combobox', { name: 'Scope' })
export const lensSelect = (page: Page) => page.getByRole('combobox', { name: 'Group by' })

/** Picks an option of a Radix select on the Concentration page (by combobox name). */
export async function pickOption(page: Page, control: 'Scope' | 'Group by', option: string | RegExp) {
  await page.getByRole('combobox', { name: control }).click()
  // A string matches from the start of the name: "Style" must not also pick "CEO style".
  const name = typeof option === 'string' ? new RegExp(`^${option.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) : option
  await page.getByRole('option', { name }).click()
}

export const measureRadio = (page: Page, name: 'Count' | 'Value at cost') => page.getByRole('radio', { name })

/** The Holding card of the stock page. */
export const holdingCard = (page: Page) => page.locator('[data-slot="card"]').filter({ has: page.getByRole('heading', { level: 2, name: 'Holding' }) })

export const DATE_TODAY = () => new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

/** Records whether any mouse or touch pointer ever went down on the page (keyboard-only journeys must leave it false). */
export async function trackPointer(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __pointer: boolean }
    w.__pointer = false
    for (const type of ['pointerdown', 'mousedown', 'touchstart']) addEventListener(type, () => (w.__pointer = true), true)
  })
}
export const pointerUsed = (page: Page) => page.evaluate(() => (window as unknown as { __pointer?: boolean }).__pointer === true)

/** The Held-column text of a stocks-table row. */
export const stockRow = (page: Page, ticker: string) => page.getByRole('row').filter({ has: page.getByRole('link', { name: ticker, exact: true }) })

export type Scheme = 'light' | 'dark'
export const SCHEMES: Scheme[] = ['light', 'dark']

/** Sets both the media preference and the `.dark` class by hand (ui-theme v1.0 added a real switch; this stays for the older walkers and works with it: System follows the media, the class is the same one the store sets). */
export async function applyScheme(page: Page, scheme: Scheme) {
  await page.emulateMedia({ colorScheme: scheme })
  await page.evaluate((dark) => document.documentElement.classList.toggle('dark', dark), scheme === 'dark')
  // Colour transitions are over once the page's own colours have been the same for ten frames.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let last = ''
        let same = 0
        const tick = () => {
          const now = getComputedStyle(document.body).backgroundColor + getComputedStyle(document.body).color
          same = now === last ? same + 1 : 0
          last = now
          if (same >= 10) resolve()
          else requestAnimationFrame(tick)
        }
        tick()
      }),
  )
  // The body has no transition but controls do (150 ms): wait for every running animation that ends (an infinite spinner or pulse never finishes), then two frames.
  await page.evaluate(async () => {
    await Promise.all(document.getAnimations().filter((a) => Number.isFinite(a.effect?.getComputedTiming().endTime ?? 0)).map((a) => a.finished.catch(() => undefined)))
    await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
  })
}
