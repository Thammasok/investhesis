import { emptyFinancials } from './financials-fixtures'
import { ApiError, type ApiClient, type DownloadedFile, type RequestOptions } from '@/lib/api-client'

type Request = { method: string; path: string; body: unknown; params?: Record<string, string> }
type Handler = (request: Request) => unknown | Promise<unknown>

/**
 * A scripted `ApiClient` for page tests. Routes are keyed `"METHOD /path"` (query string ignored when
 * no key includes it). A value that is not a function is returned as is; an unscripted request is a 404
 * so a stray call is visible. Every request is recorded in `calls`.
 */
const EMPTY_POSITION = { shares: '0.0000', averageCost: null, costBasis: null, minBuyPrice: null, maxBuyPrice: null, count: 0, firstDate: null, lastDate: null, currency: null, soldOut: false }

export class StubApi {
  readonly calls: Request[] = []
  private readonly handlers = new Map<string, Handler>()

  constructor(routes: Record<string, unknown> = {}) {
    // A user with no portfolio, unless a test scripts one (portfolios T-003 bridge).
    this.on('GET /portfolios', { items: [] })
    // Unless a test scripts it, the investor has no stocks (the /portfolios loader reads them with the portfolios).
    this.on('GET /stocks', { items: [] })
    this.on('GET /me', { id: 'user-1', email: 'investor@example.com', displayName: null })
    // Like the API: a patch answers the settings with the changed fields laid over the defaults.
    this.on('PATCH /settings', (request: Request) => ({ ...DEFAULT_SETTINGS, ...(request.body as object) }))
    // Unless a test scripts it, the chains are what the stocks' memberships say (no description, no empty chain).
    this.on('GET /chains', async (request: Request) => {
      const stocks = await this.handlers.get('GET /stocks')?.(request)
      const byId = new Map<string, { id: string; name: string; description: null; order: number; stockCount: number; createdAt: string; updatedAt: string }>()
      for (const stock of (stocks as { items?: { chains?: { chainId: string; name: string; order: number }[] }[] } | undefined)?.items ?? []) {
        for (const c of stock.chains ?? []) {
          const entry = byId.get(c.chainId) ?? { id: c.chainId, name: c.name, description: null, order: c.order, stockCount: 0, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }
          entry.stockCount += 1
          byId.set(c.chainId, entry)
        }
      }
      // Memberships of the same order keep the order they were first seen in.
      const first = [...byId.values()]
      return { chains: first.map((c, i) => ({ c, i })).sort((a, b) => a.c.order - b.c.order || a.i - b.i).map(({ c }, order) => ({ ...c, order })) }
    })
    // Unless a test scripts it, a star press is answered with the value it asked for (like the API).
    this.on('PUT /stocks/:id/favorite', (request: Request) => ({ id: request.params?.['id'], favorite: (request.body as { favorite: boolean }).favorite }))
    // Unless a test scripts it, a stock has no trades and is not held.
    this.on('GET /stocks/:id/transactions', { position: EMPTY_POSITION, heldUnknown: false, transactions: [] })
    // Unless a test scripts it, a portfolio has no trades (the page streams them in next to its other reads).
    this.on('GET /portfolios/:id/transactions', { transactions: [] })
    // Unless a test scripts it, a portfolio is funded: one huge deposit in each currency long ago, so a trade or a first buy
    // meets no cash problem (portfolio-cash FR-010). A test of cash scripts its own log.
    this.on('GET /portfolios/:id/cash', fundedCash())
    // Unless a test scripts it, a stock has no relations (so a page test does not meet a second failed section).
    this.on('GET /stocks/:id/relations', { parties: {}, relations: [], watchPoints: [] })
    // Unless a test scripts it, a stock has no notes (so a page test does not meet a failed section).
    this.on('GET /stocks/:id/notes', { items: [] })
    // Unless a test scripts it, a stock has no CEO history (so a page test does not meet a failed section).
    this.on('GET /stocks/:id/ceo-years', { items: [] })
    // Unless a test scripts it, a stock has no financials (so a page test does not meet a failed section).
    this.on('GET /stocks/:id/financials', emptyFinancials())
    // Unless a test scripts it, the investor has no relations between stocks (the /chains loader reads them with the page).
    this.on('GET /relations', { relations: [], outsideCounts: {} })
    for (const [key, value] of Object.entries(routes)) this.on(key, value)
  }

  on(route: string, handler: unknown): this {
    this.handlers.set(route, typeof handler === 'function' ? (handler as Handler) : () => handler)
    return this
  }

  /** Requests made to `"METHOD /path"`. */
  callsTo(route: string): Request[] {
    return this.calls.filter((c) => `${c.method} ${c.path}` === route)
  }

  private async handle(method: string, path: string, opts?: RequestOptions): Promise<unknown> {
    const request: Request = { method, path, body: opts?.body }
    this.calls.push(request)
    let handler = this.handlers.get(`${method} ${path}`) ?? this.handlers.get(`${method} ${path.split('?')[0]}`)
    // A route with `:name` segments (`"PATCH /chains/:id"`) matches by shape; its values arrive in `request.params`.
    if (!handler) {
      const parts = path.split('?')[0]!.split('/')
      for (const [key, candidate] of this.handlers) {
        const [m, pattern] = key.split(' ')
        if (m !== method || !pattern?.includes(':')) continue
        const want = pattern.split('/')
        if (want.length !== parts.length) continue
        const params: Record<string, string> = {}
        if (want.every((w, i) => (w.startsWith(':') ? ((params[w.slice(1)] = parts[i]!), true) : w === parts[i]))) {
          request.params = params
          handler = candidate
          break
        }
      }
    }
    if (!handler) throw new ApiError(404, { code: 'not_found', detail: `no stub for ${method} ${path}` })
    return handler(request)
  }

  client(): ApiClient {
    const call = <T>(method: string) => (path: string, opts?: RequestOptions) => this.handle(method, path, opts) as Promise<T>
    return {
      request: <T>(method: string, path: string, opts?: RequestOptions) => this.handle(method, path, opts) as Promise<T>,
      // Scripted like the rest, as `"DOWNLOAD /path"`; unscripted is a 404 (an ApiError).
      download: (path: string, opts?: RequestOptions) => this.handle('DOWNLOAD', path, opts) as Promise<DownloadedFile>,
      get: call('GET'),
      post: call('POST'),
      put: call('PUT'),
      patch: call('PATCH'),
      delete: call('DELETE'),
    }
  }
}

const HUGE = '1000000000.0000'
const deposit = (id: string, currency: 'THB' | 'USD', seq: number) => ({
  source: 'cash', id, kind: 'deposit', date: '2000-01-01', time: null, currency, amount: HUGE, rate: null, amountReceived: null, stock: null, note: null, seq,
  createdAt: '2000-01-01T00:00:00.000Z', updatedAt: '2000-01-01T00:00:00.000Z',
  thb: currency === 'THB' ? HUGE : null, usd: currency === 'USD' ? HUGE : null,
  balanceThb: HUGE, balanceUsd: currency === 'USD' ? HUGE : '0.0000',
})
/** `GET /portfolios/:id/cash` of a portfolio with more cash than any test spends. */
export const fundedCash = () => ({ balances: { THB: HUGE, USD: HUGE }, entries: [deposit('00000000-0000-4000-8000-0000000f0002', 'USD', 2), deposit('00000000-0000-4000-8000-0000000f0001', 'THB', 1)] })

/** What `GET /settings` answers for a user with no settings row (design.md §Settings). */
export const DEFAULT_SETTINGS = { concentrationThreshold: 40, usdThbRate: null, usdThbRateUpdatedAt: null, language: null, theme: null }

/** An API where the user has no stocks and no lists: enough for tests that only need a page to land on. */
export function emptyApi(): StubApi {
  return new StubApi({ 'GET /stocks': { items: [] }, 'GET /lists': { items: [] }, 'GET /settings': DEFAULT_SETTINGS, 'GET /portfolios': { items: [] } })
}

/** A promise a test settles itself, for a request that must stay pending (a handler may return it). */
export function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}
