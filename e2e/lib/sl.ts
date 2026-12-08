import { expect, type Locator, type Page } from '@playwright/test'
import { chainKey, type Thesis } from '../../packages/domain/src/index.ts'
import { adminCreateUser, newEmail, openSignedIn, PASSWORD, signedIn } from './kit.ts'

export * from './kit.ts'

/** The API of the supabase-mode pair (what the web proxies `/api` to). */
export const API_ORIGIN = 'http://localhost:3000'
/** The API of the mock-mode pair. */
export const MOCK_API_ORIGIN = 'http://localhost:3100'

export type Seed = Record<string, unknown>
export type SavedHolding = { shares: string | null; averageCost: string | null; costCurrency: 'USD' | 'THB' }
export type SavedStock = { id: string; ticker: string; name: string; market: 'US' | 'TH'; listIds: string[]; holding: SavedHolding | null } & Seed
export type SavedSettings = { concentrationThreshold: number; usdThbRate: string | null; usdThbRateUpdatedAt: string | null }
export type Trade = { id: string; type: 'buy' | 'sell'; date: string; time: string | null; shares: string; price: string; fee: string | null; currency: 'USD' | 'THB'; note: string | null; openingBalance: boolean; seq: number } & Seed
export type TransactionLog = { position: Seed; heldUnknown: boolean; transactions: Trade[] }
export type SavedPortfolio = { id: string; name: string; description: string | null; heldStocks: number; transactions: number; costBasis: { USD: string | null; THB: string | null } }
export type SavedList = { id: string; name: string; stockCount: number }

export type TestUser = { id: string; email: string; password: string }

/** A confirmed `@example.test` user (admin API, no email) with its own prefix. */
export const newUser = (prefix = 'e2e-sl'): Promise<TestUser> => adminCreateUser(newEmail(prefix))

type ChainRef = { chainId?: string; name?: string; position: string | null }
const positionOf = (p: unknown) => (typeof p === 'string' && p !== 'None' ? p : null)

/**
 * The one-chain shorthand of a seed or patch body: `{ valueChain: 'Oil', chainPosition: 'Upstream' }` means the stock's
 * only chain (`valueChain: null` means none). The API takes `chains`; the shorthand keeps older specs readable.
 */
function chainsOf(body: Seed, current?: { chains?: { chainId: string; position: string | null }[] }): Seed {
  const { valueChain, chainPosition, ...rest } = body
  if (valueChain === undefined && chainPosition === undefined) return body
  if (valueChain === undefined) {
    // a position alone moves the stock's first chain
    const kept = (current?.chains ?? []).map((c, i): ChainRef => ({ chainId: c.chainId, position: i === 0 ? positionOf(chainPosition) : c.position }))
    return { ...rest, chains: kept }
  }
  const named = typeof valueChain === 'string' && valueChain.trim() !== ''
  return { ...rest, chains: named ? [{ name: valueChain, position: positionOf(chainPosition) }] : [] }
}

type LegacyHolding = { shares?: string | null; averageCost?: string | null; costCurrency?: 'USD' | 'THB' } | null | undefined
const utcToday = () => new Date().toISOString().slice(0, 10)
const hasAmounts = (h: LegacyHolding): h is { shares: string; averageCost: string; costCurrency?: 'USD' | 'THB' } => !!h && h.shares != null && h.averageCost != null

/**
 * The old one-step `holding` shorthand of a seed body (`{ shares, averageCost, costCurrency }`): since stock-shares the API
 * takes the amounts only as a trade, so a body with both amounts becomes a `firstBuy` dated today (no fee, so the derived
 * average equals `averageCost`), and a body with one amount or none is "held, amount unknown" (`{}`).
 */
function holdingOf(body: Seed): Seed {
  if (!('holding' in body)) return body
  const { holding, ...rest } = body as { holding?: LegacyHolding } & Seed
  if (holding === undefined || holding === null) return rest
  if (hasAmounts(holding)) {
    return { ...rest, firstBuy: { type: 'buy', date: utcToday(), shares: holding.shares, price: holding.averageCost, ...(holding.costCurrency && { currency: holding.costCurrency }) } }
  }
  return { ...rest, holding: {} }
}

/** A stock as read back, plus the derived `valueChain` and `chainPosition` of its first chain (null without one). */
function withFirstChain(stock: SavedStock): SavedStock {
  const first = (stock['chains'] as { name: string; position: string | null }[] | undefined)?.[0]
  return { ...stock, valueChain: first?.name ?? null, chainPosition: first?.position ?? null }
}

/** Calls the real API as `user` (a fresh token per client), for seeding and for reading back what the UI saved. */
export async function apiAs(user: { email: string; password?: string }, origin = API_ORIGIN) {
  const { session } = await signedIn(user.email, user.password ?? PASSWORD)
  const call = async <T>(method: string, path: string, body?: unknown): Promise<{ status: number; body: T }> => {
    const res = await fetch(`${origin}${path}`, {
      method,
      headers: { authorization: `Bearer ${session.access_token}`, ...(body !== undefined && { 'content-type': 'application/json' }) },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    })
    const text = await res.text()
    return { status: res.status, body: (text ? JSON.parse(text) : undefined) as T }
  }
  const must = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    const res = await call<T>(method, path, body)
    if (res.status >= 300) throw new Error(`${method} ${path} -> ${res.status} ${JSON.stringify(res.body)}`)
    return res.body
  }
  return {
    token: session.access_token,
    call,
    stock: async (body: Seed) => {
      const seed = holdingOf(chainsOf(body)) as Seed & { firstBuy?: Seed }
      // Interim until the portfolios helpers (T-010): a first buy names the first portfolio once one exists.
      const first = seed.firstBuy && seed.firstBuy['portfolioId'] === undefined ? (await must<{ items: { id: string }[] }>('GET', '/portfolios')).items[0] : undefined
      const payload = first && seed.firstBuy ? { ...seed, firstBuy: { ...seed.firstBuy, portfolioId: first.id } } : seed
      if (!seed.firstBuy || first) return withFirstChain(await must<SavedStock>('POST', '/stocks', payload))
      // Seeds run in parallel: a sibling may create Main between the read and the write, so retry once naming it.
      const res = await call<SavedStock>('POST', '/stocks', payload)
      if (res.status !== 400) {
        if (res.status >= 300) throw new Error(`POST /stocks -> ${res.status} ${JSON.stringify(res.body)}`)
        return withFirstChain(res.body)
      }
      const main = (await must<{ items: { id: string }[] }>('GET', '/portfolios')).items[0]
      return withFirstChain(await must<SavedStock>('POST', '/stocks', { ...seed, firstBuy: { ...seed.firstBuy, portfolioId: main?.id } }))
    },
    stocks: async () => (await must<{ items: SavedStock[] }>('GET', '/stocks')).items.map(withFirstChain),
    getStock: async (id: string) => withFirstChain(await must<SavedStock>('GET', `/stocks/${id}`)),
    /**
     * PATCH a stock. The old `holding` shorthand still works: `{ holding: {...} }` replaces the log with one buy (or the
     * held-unknown mark), `{ holding: null }` clears the log and the mark.
     */
    patchStock: async (id: string, body: Seed) => {
      const legacy = 'holding' in body
      const { holding, ...plain } = body as { holding?: LegacyHolding } & Seed
      if (legacy) {
        const log = (await must<{ transactions: { id: string }[] }>('GET', `/stocks/${id}/transactions`)).transactions
        for (const e of log) await must('DELETE', `/stocks/${id}/transactions/${e.id}`)
        const current = await must<SavedStock>('GET', `/stocks/${id}`)
        if (current.holding) await must('PATCH', `/stocks/${id}`, { holding: null })
        if (hasAmounts(holding)) {
          // Interim until the portfolios helpers (T-010): name the first portfolio once the investor has one.
          const first = (await must<{ items: { id: string }[] }>('GET', '/portfolios')).items[0]
          await must('POST', `/stocks/${id}/transactions`, { ...(first && { portfolioId: first.id }), type: 'buy', date: utcToday(), shares: holding.shares, price: holding.averageCost, ...(holding.costCurrency && { currency: holding.costCurrency }) })
        } else if (holding !== null && holding !== undefined) await must('PATCH', `/stocks/${id}`, { holding: {} })
      }
      if (legacy && Object.keys(plain).length === 0) return withFirstChain(await must<SavedStock>('GET', `/stocks/${id}`))
      const needsCurrent = plain['valueChain'] === undefined && plain['chainPosition'] !== undefined
      const current = needsCurrent ? await must<SavedStock>('GET', `/stocks/${id}`) : undefined
      return withFirstChain(await must<SavedStock>('PATCH', `/stocks/${id}`, chainsOf(plain, current as { chains?: { chainId: string; position: string | null }[] } | undefined)))
    },
    /** Stock shares: the log of a stock (newest first) with its position, and the four writes. */
    transactions: (stockId: string) => must<TransactionLog>('GET', `/stocks/${stockId}/transactions`),
    addTransaction: async (stockId: string, body: Seed) => {
      // Interim until the portfolios helpers (T-010): name the first portfolio once the investor has one.
      const first = body['portfolioId'] === undefined ? (await must<{ items: { id: string }[] }>('GET', '/portfolios')).items[0] : undefined
      return call<{ transaction: Trade; position: Seed; code?: string }>('POST', `/stocks/${stockId}/transactions`, first ? { ...body, portfolioId: first.id } : body)
    },
    patchTransaction: (stockId: string, id: string, body: Seed) => call<{ transaction: Trade; position: Seed; code?: string }>('PATCH', `/stocks/${stockId}/transactions/${id}`, body),
    deleteTransaction: (stockId: string, id: string) => call<{ snapshot: Trade; position: Seed; code?: string }>('DELETE', `/stocks/${stockId}/transactions/${id}`),
    restoreTransaction: (stockId: string, entry: Trade) => call<{ transaction: Trade; position: Seed; code?: string }>('POST', `/stocks/${stockId}/transactions/restore`, { entry }),
    /** Portfolios: the investor's portfolios in name order, and the writes (raw status and body, so a test can assert 404 and 409). */
    portfolios: async () => (await must<{ items: SavedPortfolio[] }>('GET', '/portfolios')).items,
    addPortfolio: (body: Seed) => call<SavedPortfolio & { code?: string }>('POST', '/portfolios', body),
    patchPortfolio: (id: string, body: Seed) => call<SavedPortfolio & { code?: string }>('PATCH', `/portfolios/${id}`, body),
    deletePortfolio: (id: string) => call<{ snapshot: Seed; code?: string }>('DELETE', `/portfolios/${id}`),
    restorePortfolio: (entry: Seed) => call<SavedPortfolio & { code?: string }>('POST', '/portfolios/restore', { entry }),
    movePortfolio: (from: string, to: string) => call<{ moved: number; stocks: number; code?: string }>('POST', `/portfolios/${from}/move`, { to }),
    deleteStock: (id: string) => must<undefined>('DELETE', `/stocks/${id}`),
    deleteList: (id: string) => must<undefined>('DELETE', `/lists/${id}`),
    settings: () => must<SavedSettings>('GET', '/settings'),
    saveSettings: (body: Seed) => must<SavedSettings>('PATCH', '/settings', body),
    list: (name: string) => must<SavedList>('POST', '/lists', { name }),
    lists: async () => (await must<{ items: SavedList[] }>('GET', '/lists')).items,
    addToList: (listId: string, stockId: string) => must('POST', `/lists/${listId}/stocks`, { stockId }),
    /** Thesis log (thesis-log T-009): the entries of a stock, newest first, as the API sorts them. */
    theses: async (stockId: string) => (await must<{ items: Thesis[] }>('GET', `/stocks/${stockId}/theses`)).items,
    addThesis: (stockId: string, body: Seed) => must<Thesis>('POST', `/stocks/${stockId}/theses`, body),
    patchThesis: (stockId: string, id: string, body: Seed) => must<Thesis>('PATCH', `/stocks/${stockId}/theses/${id}`, body),
    deleteThesis: (stockId: string, id: string) => must<Thesis>('DELETE', `/stocks/${stockId}/theses/${id}`),
    restoreThesis: (stockId: string, entry: Thesis) => must<Thesis>('POST', `/stocks/${stockId}/theses/restore`, { entry }),
    /** Value chains: the chains of the investor, in order. */
    chains: async () => (await must<{ chains: { id: string; name: string }[] }>('GET', '/chains')).chains,
    deleteChain: (id: string) => must<unknown>('DELETE', `/chains/${id}`),
    /**
     * Renames the chain a name stands for (`PATCH /chains/{id}`), answering the raw status and body so a test can assert
     * 404 (no such chain) and 409 (the name is taken) too; `merged` is true when another chain was folded in.
     */
    renameChain: async (body: { from: string; to: string; merge?: boolean }) => {
      const all = (await must<{ chains: { id: string; name: string }[] }>('GET', '/chains')).chains
      const source = all.find((c) => chainKey(c.name) === chainKey(body.from))
      if (!source) return { status: 404, body: { code: 'chain_not_found' } as { name?: string; merged?: boolean } & Seed }
      const res = await call<{ chain?: { name: string }; merged?: unknown } & Seed>('PATCH', `/chains/${source.id}`, { name: body.to, ...(body.merge && { merge: true }) })
      if (res.status >= 300) return { status: res.status, body: res.body as { name?: string; merged?: boolean } & Seed }
      return { status: res.status, body: { ...res.body, name: res.body.chain?.name, merged: res.body.merged != null } as { name?: string; merged?: boolean } & Seed }
    },
    /** A full backup as the API sends it, with the headers (no parsing, so a test can check the bytes). */
    backup: async (kind: 'json' | 'csv', query = '') => {
      const res = await fetch(`${origin}/exports/backup.${kind}${query}`, { headers: { authorization: `Bearer ${session.access_token}` } })
      return { status: res.status, headers: res.headers, text: await res.text() }
    },
    /** The JSON backup, parsed (use `backup` for the raw bytes). */
    backupJson: async () => {
      const res = await fetch(`${origin}/exports/backup.json`, { headers: { authorization: `Bearer ${session.access_token}` } })
      return (await res.json()) as { formatVersion: number; stocks: SavedStock[]; theses: Thesis[] }
    },
  }
}
export type Api = Awaited<ReturnType<typeof apiAs>>

export const us = (ticker: string, extra: Seed = {}): Seed => ({ ticker, market: 'US', exchange: 'NASDAQ', name: `${ticker} Inc.`, ...extra })
export const th = (ticker: string, extra: Seed = {}): Seed => ({ ticker, market: 'TH', exchange: 'SET', name: `บริษัท ${ticker}`, ...extra })

/** A new user, signed in on `path`, with an API client for seeding. */
export async function signedInUser(page: Page, path = '/stocks', prefix = 'e2e-sl') {
  const user = await newUser(prefix)
  const api = await apiAs(user)
  if (path) {
    await openSignedIn(page, user, path)
    await page.waitForLoadState('networkidle')
  }
  return { user, api }
}

/** Waits until the page has settled (no request in flight), so a late reload cannot wipe typed input. */
export const settled = (page: Page) => page.waitForLoadState('networkidle')

export const h1 = (page: Page) => page.getByRole('heading', { level: 1 })
/** The total count under the page title. The result line under the toolbar repeats it, so text alone is ambiguous. */
export const headerCount = (page: Page, text: string) =>
  page.locator('header').filter({ has: h1(page) }).getByText(text, { exact: true })

export const toast = (page: Page, text: string | RegExp) => page.locator('[data-sonner-toast]').filter({ hasText: text })

/** Opens a stock-form select by its field id and picks an option. */
export async function choose(page: Page, field: string, option: string) {
  await page.locator(`#stock-${field}`).click()
  await page.getByRole('option', { name: option, exact: true }).click()
}

export type FormSpec = {
  market: 'US' | 'TH'
  ticker: string
  exchange: string
  name: string
  indexes?: string[]
  selects?: Record<string, string>
  themes?: string[]
  lists?: string[]
}

/** Fills the Add stock form (does not submit). */
export async function fillStockForm(page: Page, spec: FormSpec) {
  await page.getByRole('radio', { name: spec.market, exact: true }).click()
  await page.locator('#stock-ticker').fill(spec.ticker)
  await choose(page, 'exchange', spec.exchange)
  await page.locator('#stock-name').fill(spec.name)
  for (const index of spec.indexes ?? []) await page.getByRole('checkbox', { name: index, exact: true }).check()
  for (const [field, option] of Object.entries(spec.selects ?? {})) await choose(page, field, option)
  for (const theme of spec.themes ?? []) {
    await page.getByRole('textbox', { name: 'Add theme' }).fill(theme)
    await page.getByRole('textbox', { name: 'Add theme' }).press('Enter')
  }
  for (const list of spec.lists ?? []) await page.getByRole('checkbox', { name: list, exact: true }).check()
}

export const saveStock = (page: Page) => page.getByRole('button', { name: 'Save stock' })

/** The Classification card's value for a lens label, e.g. `lens(page, 'Style')`. */
export const lens = (page: Page, label: string): Locator =>
  page.locator('dt', { hasText: new RegExp(`^${label}$`) }).locator('xpath=following-sibling::dd[1]')

/** True when the page has no page-level horizontal scroll. */
export async function noHorizontalScroll(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
}

/** The code points of a string, to compare Thai text without normalisation. */
export const codePoints = (s: string) => [...s].map((c) => c.codePointAt(0))

export { expect }

// ---- import wizard -------------------------------------------------------------------------

/** Chooses a file in the import wizard's hidden input. */
export async function pickFile(page: Page, name: string, body: Buffer | string, mimeType = 'application/octet-stream') {
  await page.locator('input[type="file"]').setInputFiles({ name, mimeType, buffer: Buffer.isBuffer(body) ? body : Buffer.from(body) })
}

/** Picks the "Add to list" target in step 2 (an existing list or `New list…`). */
export async function chooseTarget(page: Page, option: string) {
  await page.locator('#import-target').click()
  await page.getByRole('option', { name: option, exact: true }).click()
}

export const importButton = (page: Page) => page.getByRole('button', { name: /^Import \d/ })

/** The summary line of step 3, e.g. `4 created · 0 skipped · 0 updated · 0 failed`. */
export const summaryLine = (page: Page) => page.getByRole('status').filter({ hasText: 'created' })

export async function previewCounts(page: Page): Promise<string[]> {
  await expect(page.getByRole('heading', { name: 'Review' })).toBeVisible()
  return page.locator('[data-slot="badge"]').filter({ hasText: /^\d+ (new|duplicate|error)$/ }).allTextContents()
}

/**
 * An arrow key that lasts long enough for Radix's roving focus: it moves focus on a timer after keydown
 * and only checks the radio while the key is still down, which `keyboard.press` (instant keyup) misses.
 */
export async function arrow(page: Page, key: 'ArrowRight' | 'ArrowLeft' | 'ArrowDown' | 'ArrowUp') {
  await page.keyboard.down(key)
  await page.waitForTimeout(60)
  await page.keyboard.up(key)
}
