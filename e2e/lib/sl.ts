import { expect, type Locator, type Page } from '@playwright/test'
import { chainKey, type Thesis } from '../../packages/domain/src/index.ts'
import { adminCreateUser, newEmail, openSignedIn, PASSWORD, signedIn } from './kit.ts'

export * from './kit.ts'

/** The API of the supabase-mode pair (what the web proxies `/api` to). */
export const API_ORIGIN = `http://localhost:${process.env.E2E_API_PORT ?? '3000'}`
/** The API of the mock-mode pair. */
export const MOCK_API_ORIGIN = 'http://localhost:3100'

export type Seed = Record<string, unknown>
export type SavedHolding = { shares: string | null; averageCost: string | null; costCurrency: 'USD' | 'THB' }
export type SavedStock = { id: string; ticker: string; name: string; market: 'US' | 'TH'; listIds: string[]; holding: SavedHolding | null } & Seed
export type SavedSettings = { concentrationThreshold: number; usdThbRate: string | null; usdThbRateUpdatedAt: string | null }
export type Trade = { id: string; type: 'buy' | 'sell'; date: string; time: string | null; shares: string; price: string; fee: string | null; currency: 'USD' | 'THB'; note: string | null; openingBalance: boolean; seq: number } & Seed
export type TransactionLog = { position: Seed; heldUnknown: boolean; transactions: Trade[] }
export type SavedPortfolio = { id: string; name: string; description: string | null; currency: 'USD' | 'THB' | null; heldStocks: number; transactions: number; costBasis: { USD: string | null; THB: string | null } }
export type SavedList = { id: string; name: string; stockCount: number }
export type CeoRow = { id: string; stockId: string; year: number; ceoName: string; style: string; note: string | null; createdAt: string; updatedAt: string }

/** Portfolio cash (portfolio-cash T-008): one row of a portfolio's cash log, and the log with its two balances. */
export type CashLogRow = { source: 'cash' | 'trade'; id: string; kind: string; date: string; time: string | null; thb: string | null; usd: string | null; balanceThb: string; balanceUsd: string; stock: { id: string; ticker: string; name: string } | null } & Seed
export type CashLog = { balances: { THB: string; USD: string }; entries: CashLogRow[] }
export type CashEntry = { id: string; portfolioId: string; kind: string; date: string; time: string | null; currency: 'USD' | 'THB'; amount: string; rate: string | null; amountReceived: string | null; stockId: string | null; note: string | null; seq: number; createdAt: string; updatedAt: string }
export type CashProblem = { code?: string; status?: number; portfolioId?: string; currency?: string; date?: string; missing?: string; limit?: number; errors?: { path: string; message: string }[] }

export type SavedAiConnection = { provider: string; model: string; keyHint: string; active: boolean; check: { status: string; checkedAt: string } | null; createdAt: string; updatedAt: string }
export type TestUser = { id: string; email: string; password: string }
export type NoteDoc = { type: 'doc'; content: Seed[] }
export type SavedNoteSummary = { id: string; stockId: string; stock: { ticker: string; name: string; market: 'US' | 'TH' }; title: string; excerpt: string; pinned: boolean; createdAt: string; updatedAt: string }
export type SavedNote = SavedNoteSummary & { body: NoteDoc }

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
const marketCurrency = (market: unknown): 'USD' | 'THB' => (market === 'TH' ? 'THB' : 'USD')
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
    // `currency` is not a trade field any more: `stock()` uses it to pick a portfolio of that currency, then drops it.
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
  type Created = { id: string }
  const portfolioFor = async (currency: 'USD' | 'THB'): Promise<SavedPortfolio> => {
    // Seeds run in parallel: a sibling may create the same name between the read and the write, so read again and retry.
    for (let attempt = 0; attempt < 5; attempt++) {
      const items = (await must<{ items: SavedPortfolio[] }>('GET', '/portfolios')).items
      const hit = items.find((p) => p.currency === currency)
      if (hit) return hit
      const name = items.some((p) => p.name === 'Main') ? `Main ${currency}` : 'Main'
      const res = await call<SavedPortfolio & Created>('POST', '/portfolios', { name, currency })
      if (res.status < 300) return res.body
      if (res.status !== 409) throw new Error(`POST /portfolios -> ${res.status} ${JSON.stringify(res.body)}`)
    }
    throw new Error(`no ${currency} portfolio after 5 tries`)
  }
  /**
   * Since Portfolio Cash a buy needs cash. A test that is not about cash gets one large deposit per portfolio the first
   * time a trade goes there (dated 2000-01-01, before any trade); `fund` is the exact one for a test that is.
   */
  // The promise is kept, so seeds that add trades in parallel all wait for the one deposit.
  const funded = new Map<string, Promise<void>>()
  const fund = (portfolioId: string, currency: 'USD' | 'THB', amount: string, date = '2000-01-01') =>
    call<{ entry: Seed; balances: Seed; code?: string }>('POST', `/portfolios/${portfolioId}/cash`, { kind: 'deposit', date, currency, amount })
  const fundCurrency = (portfolioId: string, currency: 'USD' | 'THB'): Promise<void> => {
    const key = `${portfolioId}:${currency}`
    const done = funded.get(key)
    if (done) return done
    const started = must('POST', `/portfolios/${portfolioId}/cash`, { kind: 'deposit', date: '2000-01-01', currency, amount: '99999999999999' }).then(() => undefined)
    funded.set(key, started)
    return started
  }
  /** Deletes the cash entries of a portfolio (the trades of a portfolio that is about to be deleted have been moved out). */
  const clearCash = async (portfolioId: string): Promise<void> => {
    const { entries } = await must<{ entries: { source: string; id: string }[] }>('GET', `/portfolios/${portfolioId}/cash`)
    for (const e of entries.filter((x) => x.source === 'cash')) await must('DELETE', `/portfolios/${portfolioId}/cash/${e.id}`)
    for (const k of ['USD', 'THB']) funded.delete(`${portfolioId}:${k}`)
  }
  /** Both currencies, one after the other: two deposits made together would be stored in whichever order they arrive, and a backup is compared byte for byte. */
  const fundBoth = async (portfolioId: string): Promise<void> => {
    await fundCurrency(portfolioId, 'USD')
    await fundCurrency(portfolioId, 'THB')
  }
  const fundOnce = async (portfolioId: string, currency?: 'USD' | 'THB'): Promise<void> => {
    const own = currency ?? (await must<{ items: SavedPortfolio[] }>('GET', '/portfolios')).items.find((p) => p.id === portfolioId)?.currency
    if (own) await fundCurrency(portfolioId, own)
  }
  /** A trade body with the portfolio of its currency named (and funded) and the `currency` key (not a trade field any more) dropped. */
  const inPortfolio = async (trade: Seed, stockCurrency: 'USD' | 'THB'): Promise<Seed> => {
    const { currency, ...rest } = trade
    if (rest['portfolioId'] !== undefined) {
      await fundOnce(rest['portfolioId'] as string)
      return rest
    }
    const portfolio = await portfolioFor((currency as 'USD' | 'THB' | undefined) ?? stockCurrency)
    await fundOnce(portfolio.id, portfolio.currency ?? undefined)
    return { ...rest, portfolioId: portfolio.id }
  }
  return {
    token: session.access_token,
    call,
    stock: async (body: Seed) => {
      const seed = holdingOf(chainsOf(body)) as Seed & { firstBuy?: Seed }
      if (!seed.firstBuy) return withFirstChain(await must<SavedStock>('POST', '/stocks', seed))
      const { firstBuy } = seed
      const payload = { ...seed, firstBuy: await inPortfolio(firstBuy, marketCurrency(seed['market'])) }
      return withFirstChain(await must<SavedStock>('POST', '/stocks', payload))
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
          const buy = { type: 'buy', date: utcToday(), shares: holding.shares, price: holding.averageCost, ...(holding.costCurrency && { currency: holding.costCurrency }) }
          await must('POST', `/stocks/${id}/transactions`, await inPortfolio(buy, current.market === 'TH' ? 'THB' : 'USD'))
        } else if (holding !== null && holding !== undefined) await must('PATCH', `/stocks/${id}`, { holding: {} })
      }
      if (legacy && Object.keys(plain).length === 0) return withFirstChain(await must<SavedStock>('GET', `/stocks/${id}`))
      const needsCurrent = plain['valueChain'] === undefined && plain['chainPosition'] !== undefined
      const current = needsCurrent ? await must<SavedStock>('GET', `/stocks/${id}`) : undefined
      return withFirstChain(await must<SavedStock>('PATCH', `/stocks/${id}`, chainsOf(plain, current as { chains?: { chainId: string; position: string | null }[] } | undefined)))
    },
    /** Stock shares: the log of a stock (newest first) with its position, and the four writes. */
    transactions: (stockId: string) => must<TransactionLog>('GET', `/stocks/${stockId}/transactions`),
    /**
     * Add a trade. The API takes the trade's currency from the portfolio (portfolio-currency v1.1), so a body without a
     * `portfolioId` goes to `portfolioFor(currency)`: the legacy `currency` key if the body has one, else the stock's own.
     * A body that names a portfolio is sent as is, minus `currency`.
     */
    addTransaction: async (stockId: string, body: Seed) => {
      const named = body['portfolioId'] !== undefined
      const want = typeof body['currency'] === 'string' ? (body['currency'] as 'USD' | 'THB') : named ? undefined : (await must<SavedStock>('GET', `/stocks/${stockId}`))['currency'] as 'USD' | 'THB'
      const { currency: _currency, ...rest } = body
      const portfolioId = named ? (rest['portfolioId'] as string) : (await portfolioFor(want as 'USD' | 'THB')).id
      await fundOnce(portfolioId)
      const payload = named ? rest : { ...rest, portfolioId }
      return call<{ transaction: Trade; position: Seed; code?: string }>('POST', `/stocks/${stockId}/transactions`, payload)
    },
    /** An edit that names another portfolio gets that portfolio funded in both currencies first (the trade keeps its currency). */
    patchTransaction: async (stockId: string, id: string, body: Seed) => {
      if (typeof body['portfolioId'] === 'string') await fundBoth(body['portfolioId'])
      return call<{ transaction: Trade; position: Seed; code?: string }>('PATCH', `/stocks/${stockId}/transactions/${id}`, body)
    },
    deleteTransaction: (stockId: string, id: string) => call<{ snapshot: Trade; position: Seed; code?: string }>('DELETE', `/stocks/${stockId}/transactions/${id}`),
    restoreTransaction: (stockId: string, entry: Trade) => call<{ transaction: Trade; position: Seed; code?: string }>('POST', `/stocks/${stockId}/transactions/restore`, { entry }),
    /** Portfolios: the investor's portfolios in name order, and the writes (raw status and body, so a test can assert 404 and 409). */
    portfolios: async () => (await must<{ items: SavedPortfolio[] }>('GET', '/portfolios')).items,
    /** Create a portfolio; the currency is required by the API and defaults to THB here. */
    addPortfolio: (body: Seed) => call<SavedPortfolio & { code?: string }>('POST', '/portfolios', { currency: 'THB', ...body }),
    /** A portfolio of this currency: the first one the investor has, else a new one ("Main", then "Main USD" / "Main THB"). */
    portfolioFor,
    /** An exact deposit (raw status and body); `addTransaction` and `stock` fund by themselves. */
    fund,
    /** The large 2000-01-01 deposit `addTransaction` makes, in the portfolio's own currency (or the one named), once per portfolio. */
    fundFor: fundOnce,
    /** Portfolio cash: the log (newest first, with balances) and the four writes, answering the raw status and body so a test can assert 400, 404 and 409. */
    cash: (portfolioId: string) => must<CashLog>('GET', `/portfolios/${portfolioId}/cash`),
    addCash: (portfolioId: string, body: Seed) => call<{ entry: CashEntry; balances: { THB: string; USD: string } } & CashProblem>('POST', `/portfolios/${portfolioId}/cash`, body),
    patchCash: (portfolioId: string, entryId: string, body: Seed) => call<{ entry: CashEntry; balances: { THB: string; USD: string } } & CashProblem>('PATCH', `/portfolios/${portfolioId}/cash/${entryId}`, body),
    deleteCash: (portfolioId: string, entryId: string) => call<{ snapshot: CashEntry; balances: { THB: string; USD: string } } & CashProblem>('DELETE', `/portfolios/${portfolioId}/cash/${entryId}`),
    restoreCash: (portfolioId: string, entry: Seed) => call<{ entry: CashEntry; balances: { THB: string; USD: string } } & CashProblem>('POST', `/portfolios/${portfolioId}/cash/restore`, { entry }),
    /** For a test that moves trades through the page: the target needs the cash of the trades it receives (any currency). */
    fundBoth,
    clearCash,
    patchPortfolio: (id: string, body: Seed) => call<SavedPortfolio & { code?: string }>('PATCH', `/portfolios/${id}`, body),
    /**
     * A portfolio the seed has emptied of trades (moved them away) but that still holds its funding: a portfolio with a cash
     * entry is not empty, so the entries go first. Tests of the delete rule itself call `deletePortfolio`.
     */
    removeEmptied: async (id: string) => {
      await clearCash(id)
      return call<{ snapshot: Seed; code?: string }>('DELETE', `/portfolios/${id}`)
    },
    deletePortfolio: (id: string) => call<{ snapshot: Seed; code?: string }>('DELETE', `/portfolios/${id}`),
    restorePortfolio: (entry: Seed) => call<SavedPortfolio & { code?: string }>('POST', '/portfolios/restore', { entry }),
    /** A move checks the cash of the target too (the moved trades keep their currency), so the target gets both currencies first. */
    movePortfolio: async (from: string, to: string) => {
      await fundBoth(to)
      return call<{ moved: number; stocks: number; code?: string }>('POST', `/portfolios/${from}/move`, { to })
    },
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
    /** CEO history (ceo-style T-007): the rows of a stock, newest year first, and the writes (answering the raw status too). */
    ceoYears: async (stockId: string) => (await must<{ items: CeoRow[] }>('GET', `/stocks/${stockId}/ceo-years`)).items,
    addCeoYear: (stockId: string, body: Seed) => must<CeoRow>('POST', `/stocks/${stockId}/ceo-years`, body),
    patchCeoYear: (stockId: string, id: string, body: Seed) => must<CeoRow>('PATCH', `/stocks/${stockId}/ceo-years/${id}`, body),
    deleteCeoYear: async (stockId: string, id: string) => (await must<{ snapshot: CeoRow }>('DELETE', `/stocks/${stockId}/ceo-years/${id}`)).snapshot,
    restoreCeoYear: (stockId: string, entry: CeoRow) => must<CeoRow>('POST', `/stocks/${stockId}/ceo-years/restore`, { entry }),
    /** Financials: the read, the import (multipart: `scale`, `currency`, then files) and the period writes. */
    financials: (stockId: string) => must<Seed>('GET', `/stocks/${stockId}/financials`),
    importFinancials: async (stockId: string, files: { name: string; text: string }[], fields: Record<string, string> = {}, preview = false) => {
      const form = new FormData()
      for (const [k, v] of Object.entries(fields)) form.append(k, v)
      for (const f of files) form.append('file', new Blob([f.text], { type: f.name.endsWith('.csv') ? 'text/csv' : 'application/json' }), f.name)
      const res = await fetch(`${origin}/stocks/${stockId}/financials/import${preview ? '/preview' : ''}`, { method: 'POST', headers: { authorization: `Bearer ${session.access_token}` }, body: form })
      const text = await res.text()
      return { status: res.status, body: (text ? JSON.parse(text) : undefined) as Seed }
    },
    addPeriod: (stockId: string, body: Seed) => call<Seed>('POST', `/stocks/${stockId}/financials/periods`, body),
    patchPeriod: (stockId: string, id: string, body: Seed) => call<Seed>('PATCH', `/stocks/${stockId}/financials/periods/${id}`, body),
    deletePeriod: (stockId: string, id: string) => call<{ snapshot: Seed }>('DELETE', `/stocks/${stockId}/financials/periods/${id}`),
    restorePeriod: (stockId: string, entry: Seed) => call<Seed>('POST', `/stocks/${stockId}/financials/periods/restore`, { entry }),
    /** Stock notes (stock-notes T-008): the reads and the writes, answering the raw status and body so a test can assert 400, 404 and 409. */
    notes: async (query = '') => (await must<{ items: SavedNoteSummary[]; total: number }>('GET', `/notes${query}`)),
    stockNotes: async (stockId: string) => (await must<{ items: SavedNoteSummary[] }>('GET', `/stocks/${stockId}/notes`)).items,
    note: (id: string) => call<SavedNote & { code?: string }>('GET', `/notes/${id}`),
    addNote: (stockId: string, body: Seed) => call<SavedNote & { code?: string; scope?: string; limit?: number }>('POST', `/stocks/${stockId}/notes`, body),
    patchNote: (id: string, body: Seed) => call<SavedNote & { code?: string }>('PATCH', `/notes/${id}`, body),
    pinNote: (id: string, pinned: boolean) => call<{ id: string; pinned: boolean; code?: string }>('PUT', `/notes/${id}/pin`, { pinned }),
    deleteNote: (id: string) => call<{ snapshot: SavedNote; code?: string }>('DELETE', `/notes/${id}`),
    restoreNote: (entry: Seed) => call<SavedNote & { code?: string }>('POST', '/notes/restore', { entry }),
    /** AI provider connections (ai-providers T-007): the raw status and body, so a test can assert 400, 404, 429 and 503 too. */
    aiConnections: () => call<{ available: boolean; connections: SavedAiConnection[] }>('GET', '/ai/connections'),
    saveAiConnection: (provider: string, body: Seed) => call<SavedAiConnection & { code?: string }>('PUT', `/ai/connections/${provider}`, body),
    checkAi: (provider: string) => call<SavedAiConnection & { code?: string }>('POST', `/ai/connections/${provider}/check`),
    setActiveAi: (provider: string) => call<{ connections: SavedAiConnection[]; code?: string }>('PUT', '/ai/active', { provider }),
    removeAi: (provider: string) => call<undefined>('DELETE', `/ai/connections/${provider}`),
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
      return (await res.json()) as { formatVersion: number; stocks: SavedStock[]; theses: Thesis[]; ceoYears: CeoRow[]; notes: (SavedNote & { text: string })[] }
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
