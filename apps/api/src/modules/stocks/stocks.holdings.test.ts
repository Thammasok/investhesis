import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, withPortfolio, type TestApp } from '../../../test/db.ts'
import { csv } from '../../../test/fixtures/imports/build.ts'
import { filePart, multipart } from '../../../test/multipart.ts'
import { fundFor, seedList, seedMembership, seedStock } from '../../../test/seed.ts'
import { REDACT_PATHS } from '../../lib/logger.ts'

const logs: string[] = []
const capture = { write: (line: string) => void logs.push(line) }

let t: TestApp
let app: FastifyInstance
const V = newUserId()
let appV: FastifyInstance

beforeAll(async () => {
  t = await buildTestApp(newUserId(), { logStream: capture })
  app = t.app
  appV = await t.appFor(V)
  await t.handle.pool.query('alter table app.holdings drop constraint if exists hc_probe')
  await t.handle.pool.query('alter table app.holdings add constraint hc_probe check (average_cost is distinct from 7777.7777) not valid')
})
afterAll(async () => {
  await t.handle.pool.query('alter table app.holdings drop constraint if exists hc_probe')
  await t.cleanup()
})

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE'
/** Trade bodies name the investor's first portfolio once they have one (portfolios T-003). */
async function withPf(a: FastifyInstance, method: Method, url: string, payload: unknown): Promise<unknown> {
  if (method !== 'POST' || typeof payload !== 'object' || payload === null) return payload
  const user = a === app ? t.userId : V
  if (url.endsWith('/transactions')) return funded(user, await withPortfolio(t.handle.pool, user, payload, url.split('/')[2]))
  const firstBuy = (payload as { firstBuy?: unknown }).firstBuy
  if (url === '/stocks' && typeof firstBuy === 'object' && firstBuy !== null) {
    return { ...payload, firstBuy: await funded(user, await withPortfolio(t.handle.pool, user, firstBuy, { currency: (payload as { market?: string }).market === 'TH' ? 'THB' : 'USD' })) }
  }
  return payload
}
/** Since Portfolio Cash a buy needs cash: every buy these tests send is covered by a deposit (straight SQL) into its portfolio first. */
async function funded<T>(user: string, body: T): Promise<T> {
  const { portfolioId, type } = body as { portfolioId?: string; type?: string }
  if (portfolioId === undefined || type !== 'buy') return body
  const { rows } = await t.handle.pool.query('select currency from app.portfolios where id = $1 and user_id = $2', [portfolioId, user])
  if (rows[0]?.currency) await fundFor(t.handle, user, portfolioId, rows[0].currency, '1000000000')
  return body
}
const call = async (a: FastifyInstance, method: Method, url: string, payload?: unknown) => {
  const body = await withPf(a, method, url, payload)
  return a.inject({ method, url, ...(body !== undefined && { payload: body as object }) })
}
const base = (ticker: string, extra: object = {}) => ({ ticker, market: 'US', exchange: 'NASDAQ', name: `${ticker} Inc`, ...extra })
const th = (ticker: string, extra: object = {}) => ({ ticker, market: 'TH', exchange: 'SET', name: `${ticker} Plc`, ...extra })
const create = (body: object, a = app) => call(a, 'POST', '/stocks', body)
const rows = async (sql: string, args: unknown[] = []) => (await t.handle.pool.query(sql, args)).rows
const count = async (sql: string, args: unknown[] = []) => Number((await rows(sql, args))[0].n)
const holdingRows = (userId: string) => count('select count(*) n from app.holdings where user_id = $1', [userId])
const buyOf = (shares: string, price: string, extra: object = {}) => ({ type: 'buy', date: '2026-01-02', shares, price, ...extra })
const UNKNOWN_ID = '0192f0a0-0000-7000-8000-0000000000fe'

/*
 * Stock shares v1.0 (T-004) rewrote this file to the new contract: amounts come only from the trade log,
 * `holding` takes `{}` or null, and POST /stocks takes `firstBuy`. Retired Holdings v1.0 ids and what replaces them:
 *   TC-U-430 -> TC-U-1650        TC-U-431 -> TC-U-1651        TC-A-407 -> TC-U-1652, TC-U-1654
 *   TC-A-408 -> TC-U-1653        TC-U-432 / TC-A-410 -> TC-U-1653   TC-U-433 / TC-A-411 -> TC-U-1654
 *   TC-A-406 / TC-A-405 -> TC-U-1650 (currency, exact strings)       TC-A-409 -> TC-U-1651 (atomic create)
 *   TC-A-420 -> TC-A-420 (concurrent marks)   TC-U-435 / TC-A-401, TC-A-404 / TC-A-414, TC-A-412, TC-U-434 / TC-A-413,
 *   TC-A-422..424, TC-A-426 keep their ids on the new path.
 */
describe('POST /stocks with firstBuy or holding', () => {
  it('TC-U-1650 creates a stock with a first buy in one call', async () => {
    const list = await seedList(t.handle, t.userId, 'L1650')
    const res = await create(base('NVDA', { listIds: [list], firstBuy: buyOf('5', '200') }))
    expect(res.statusCode).toBe(201)
    expect(res.json().holding).toEqual({ shares: '5.0000', averageCost: '200.0000', costCurrency: 'USD' })
    const log = (await call(app, 'GET', `/stocks/${res.json().id}/transactions`)).json()
    expect(log.transactions).toHaveLength(1)
    expect(log.transactions[0]).toMatchObject({ type: 'buy', shares: '5.0000', price: '200.0000', currency: 'USD' })
    const thb = await create(th('PTT1650', { firstBuy: buyOf('100', '34.5') }))
    expect(thb.json().holding).toEqual({ shares: '100.0000', averageCost: '34.5000', costCurrency: 'THB' })
  })

  it('TC-U-1651 a bad first buy creates nothing', async () => {
    const bad = await create(base('B1651', { firstBuy: buyOf('0', '1') }))
    expect(bad.statusCode).toBe(400)
    expect(bad.json().errors.map((e: { path: string }) => e.path)).toEqual(['firstBuy.shares'])
    const future = await create(base('B1651', { firstBuy: buyOf('1', '1', { date: '2999-01-01' }) }))
    expect(future.json().errors.map((e: { path: string }) => e.path)).toEqual(['firstBuy.date'])
    expect(await count("select count(*) n from app.stocks where user_id = $1 and ticker = 'B1651'", [t.userId])).toBe(0)
  })

  it('TC-U-1652 firstBuy with holding, or a first buy that sells, is refused', async () => {
    const both = await create(base('B1652', { holding: {}, firstBuy: buyOf('1', '1') }))
    expect([both.statusCode, both.json().errors.map((e: { path: string }) => e.path)]).toEqual([400, ['firstBuy']])
    const sell = await create(base('B1652', { firstBuy: buyOf('1', '1', { type: 'sell' }) }))
    expect([sell.statusCode, sell.json().errors.map((e: { path: string }) => e.path)]).toEqual([400, ['firstBuy.type']])
    expect(await count("select count(*) n from app.stocks where user_id = $1 and ticker = 'B1652'", [t.userId])).toBe(0)
  })

  it('TC-A-408 holding omitted, null and {}', async () => {
    const [omitted, nul, unknown] = [await create(base('H1')), await create(base('H2', { holding: null })), await create(base('H3', { holding: {} }))]
    expect([omitted.json().holding, nul.json().holding]).toEqual([null, null])
    expect(unknown.json().holding).toEqual({ shares: null, averageCost: null, costCurrency: 'USD' })
  })

  it('TC-U-1654 amounts are refused on create', async () => {
    const res = await create(base('A1654', { holding: { shares: '10', averageCost: '5' } }))
    expect(res.statusCode).toBe(400)
    expect(res.json().errors.map((e: { path: string }) => e.path).sort()).toEqual(['holding.averageCost', 'holding.shares'])
  })

  it('TC-A-403 the owner never comes from the body', async () => {
    const res = await create(base('O403', { userId: V, firstBuy: buyOf('1', '1') }))
    expect(res.statusCode).toBe(400)
    expect(res.json().errors.map((e: { path: string }) => e.path)).toEqual(['userId'])
  })
})

describe('PATCH /stocks/{id} with holding', () => {
  it('TC-U-1653 held-unknown only with an empty log', async () => {
    const s1 = (await create(base('S1653A'))).json()
    const s2 = (await create(base('S1653B', { firstBuy: buyOf('1', '1') }))).json()
    const marked = await call(app, 'PATCH', `/stocks/${s1.id}`, { holding: {} })
    expect(marked.json().holding).toEqual({ shares: null, averageCost: null, costCurrency: 'USD' })
    expect((await call(app, 'PATCH', `/stocks/${s1.id}`, { holding: null })).json().holding).toBeNull()
    const blocked = await call(app, 'PATCH', `/stocks/${s2.id}`, { holding: {} })
    expect([blocked.statusCode, blocked.json().code]).toEqual([409, 'has_transactions'])
    const clear = await call(app, 'PATCH', `/stocks/${s2.id}`, { holding: null })
    expect([clear.statusCode, clear.json().code]).toEqual([409, 'has_transactions'])
    expect((await call(app, 'GET', `/stocks/${s2.id}`)).json().holding.shares).toBe('1.0000')
  })

  it('TC-U-1654 amounts are no longer accepted on PATCH, and holding cannot sneak into StockPatch', async () => {
    const s = (await create(base('S1654'))).json()
    const res = await call(app, 'PATCH', `/stocks/${s.id}`, { holding: { shares: '10', averageCost: '5' } })
    expect(res.statusCode).toBe(400)
    expect(res.json().code).toBe('validation_failed')
    expect(res.json().errors.map((e: { path: string }) => e.path).sort()).toEqual(['holding.averageCost', 'holding.shares'])
    const mixed = await call(app, 'PATCH', `/stocks/${s.id}`, { style: 'Growth', holding: { shares: '1' } })
    expect(mixed.statusCode).toBe(400)
    expect((await call(app, 'GET', `/stocks/${s.id}`)).json().style).not.toBe('Growth')
  })

  it('TC-A-420 concurrent marks leave one consistent row', async () => {
    const s = (await create(base('S420'))).json()
    const bodies = [...Array.from({ length: 10 }, () => ({ holding: {} })), ...Array.from({ length: 3 }, () => ({ holding: null }))]
    const results = await Promise.all(bodies.map((b) => call(app, 'PATCH', `/stocks/${s.id}`, b)))
    expect(results.map((r) => r.statusCode)).toEqual(bodies.map(() => 200))
    expect(await count('select count(*) n from app.holdings where stock_id = $1', [s.id])).toBeLessThanOrEqual(1)
  })
})

describe('isolation', () => {
  it('TC-U-435 and TC-A-401 another user cannot read, mark or clear a holding', async () => {
    const s = (await create(base('S435', { firstBuy: buyOf('7351.2468', '9182.7364') }))).json()
    const pttep = (await create(th('PTTEP435'))).json()
    const mine = (await create(base('AAPL435', { firstBuy: buyOf('1', '1') }), appV)).json()
    const never = await call(appV, 'GET', `/stocks/${UNKNOWN_ID}`)
    const strip = (r: Awaited<ReturnType<typeof call>>) => ({ ...r.json(), requestId: undefined, detail: undefined })
    for (const [method, url, payload] of [
      ['GET', `/stocks/${s.id}`],
      ['PATCH', `/stocks/${s.id}`, { holding: null }],
      ['PATCH', `/stocks/${pttep.id}`, { holding: {} }],
    ] as [Method, string, object?][]) {
      const res = await call(appV, method, url, payload)
      expect(res.statusCode).toBe(404)
      expect(strip(res)).toEqual(strip(never))
    }
    const list = (await call(appV, 'GET', '/stocks')).json().items
    expect(list.map((x: { id: string }) => x.id)).toEqual([mine.id])
    const lu = await seedList(t.handle, t.userId, 'LU435')
    expect((await create(base('S435', { listIds: [lu], firstBuy: buyOf('5', '2') }), appV)).statusCode).toBe(404)
    expect(await count("select count(*) n from app.stocks where user_id = $1 and ticker = 'S435'", [V])).toBe(0)
    expect((await call(app, 'GET', `/stocks/${s.id}`)).json().holding).toEqual({ shares: '7351.2468', averageCost: '9182.7364', costCurrency: 'USD' })
    expect((await call(app, 'GET', `/stocks/${pttep.id}`)).json().holding).toBeNull()
  })
})

describe('reads and lifecycle', () => {
  it('TC-A-404 and TC-A-414 every read carries the right holding, once', async () => {
    const list = await seedList(t.handle, t.userId, 'L404')
    for (let i = 0; i < 12; i++) {
      const extra = i % 3 === 0 ? { holding: {} } : i % 3 === 1 ? { firstBuy: buyOf(`${i}.0001`, '2') } : {}
      const s = (await create(base(`R${String(i).padStart(2, '0')}`, extra))).json()
      await seedMembership(t.handle, t.userId, list, s.id)
    }
    const all = (await call(app, 'GET', '/stocks')).json().items as { id: string; ticker: string; holding: { shares: string | null } | null }[]
    const inList = (await call(app, 'GET', `/stocks?listId=${list}`)).json().items as typeof all
    expect(inList).toHaveLength(12)
    expect(new Set(all.map((s) => s.id)).size).toBe(all.length)
    for (const s of inList) {
      const i = Number(s.ticker.slice(1))
      const expected = i % 3 === 0 ? { shares: null, averageCost: null, costCurrency: 'USD' } : i % 3 === 1 ? { shares: `${i}.0001`, averageCost: '2.0000', costCurrency: 'USD' } : null
      expect(s.holding).toEqual(expected)
    }
  })

  it('TC-A-412 holdings are independent of lists and cascade with the stock', async () => {
    const s = (await create(base('S412', { firstBuy: buyOf('4', '2') }))).json()
    const [l, m] = [await seedList(t.handle, t.userId, 'L412'), await seedList(t.handle, t.userId, 'M412')]
    await seedMembership(t.handle, t.userId, l, s.id)
    await seedMembership(t.handle, t.userId, m, s.id)
    const holding = () => call(app, 'GET', `/stocks/${s.id}`).then((r) => r.json().holding)
    const original = await holding()
    await call(app, 'DELETE', `/lists/${l}/stocks/${s.id}`)
    expect(await holding()).toEqual(original)
    await call(app, 'POST', `/lists/${l}/stocks`, { stockId: s.id })
    await call(app, 'DELETE', `/lists/${m}`)
    await call(app, 'PATCH', `/stocks/${s.id}`, { style: 'Growth' })
    expect(await holding()).toEqual(original)
    expect((await call(app, 'DELETE', `/stocks/${s.id}`)).statusCode).toBe(204)
    expect(await count('select count(*) n from app.holdings where stock_id = $1', [s.id])).toBe(0)
    expect(await count('select count(*) n from app.share_transactions where stock_id = $1', [s.id])).toBe(0)
    expect((await create(base('S412'))).json().holding).toBeNull()
  })

  it('TC-U-434 and TC-A-413 an import update keeps the holding and the log', async () => {
    const aapl = (await create(base('AAPL', { name: 'Apple', firstBuy: buyOf('10', '150') }))).json()
    const file = csv(['ticker', 'market', 'exchange', 'name', 'style'], [['AAPL', 'US', 'NASDAQ', 'Apple', 'Value'], ['NEWIMP', 'US', 'NASDAQ', 'New']])
    const before = await holdingRows(t.userId)
    for (const duplicateMode of ['skip', 'update']) {
      const res = await app.inject({
        method: 'POST',
        url: '/imports',
        ...multipart([{ name: 'duplicateMode', value: duplicateMode }, { name: 'newListName', value: `imp-${duplicateMode}` }, filePart(file, 'h.csv')]),
      })
      expect(res.statusCode).toBe(200)
    }
    const got = (await call(app, 'GET', `/stocks/${aapl.id}`)).json()
    expect(got.style).toBe('Value')
    expect(got.holding).toEqual({ shares: '10.0000', averageCost: '150.0000', costCurrency: 'USD' })
    expect(await holdingRows(t.userId)).toBe(before)
    expect(await count('select count(*) n from app.share_transactions where stock_id = $1', [aapl.id])).toBe(1)
  })
})

describe('privacy in logs', () => {
  const sentinels = ['7351.2468', '9182.7364', '7777.7777']

  it('TC-A-422 no trade or holding value reaches a log line', async () => {
    logs.length = 0
    const created = await create(base('LOG422', { firstBuy: buyOf('7351.2468', '9182.7364', { fee: '4455.6677', note: 'SENTINEL-NOTE' }) }))
    const id = created.json().id
    const responses = [
      created,
      await call(app, 'PATCH', `/stocks/${id}`, { holding: { shares: '7351.2468' } }),
      await create(base('LOG422B', { listIds: [await seedList(t.handle, V, 'LV422')], firstBuy: buyOf('7351.2468', '1') })),
      await call(app, 'GET', '/stocks'),
    ]
    expect(responses.map((r) => r.statusCode)).toEqual([201, 400, 404, 200])
    const text = logs.join('\n')
    for (const s of [...sentinels.slice(0, 2), '4455.6677', 'SENTINEL-NOTE']) expect(text).not.toContain(s)
    for (const r of responses.slice(1, 3)) for (const s of sentinels) expect(r.payload).not.toContain(s)
  })

  it('TC-A-423 a logged database error has no row values', async () => {
    logs.length = 0
    const stock = (await create(base('LOG423'))).json()
    const posted = await create(base('LOG423B', { firstBuy: buyOf('7351.2468', '7777.7777') }))
    const added = await call(app, 'POST', `/stocks/${stock.id}/transactions`, buyOf('7351.2468', '7777.7777'))
    expect([posted.statusCode, added.statusCode]).toEqual([500, 500])
    for (const r of [posted, added]) {
      expect(r.json().code).toBe('internal')
      // The whole sentinel values, not four digits of them: a request id or an epoch-millisecond `time` can hold "7777" by chance.
      expect(r.payload).not.toMatch(/7777\.7777|7351\.2468/)
    }
    const errors = logs.map((l) => JSON.parse(l)).filter((l) => l.msg === 'request failed')
    expect(errors).toHaveLength(2)
    for (const line of errors) {
      expect(line.err).toMatchObject({ code: '23514', constraint: 'hc_probe', table: 'holdings' })
      expect(JSON.stringify(line)).not.toMatch(/Failing row|7777\.7777|7351\.2468/)
      expect(line.err).not.toHaveProperty('detail')
      expect(line.err).not.toHaveProperty('where')
    }
  })

  it('TC-A-424 redaction lists the wire names and drops the stale one', () => {
    for (const k of ['averageCost', 'usdThbRate', 'holding', 'shares', 'price', 'fee', 'firstBuy', 'transaction']) expect(REDACT_PATHS).toContain(k)
    expect(REDACT_PATHS.some((p) => p.includes('costBasis'))).toBe(false)
  })
})

describe('OpenAPI', () => {
  it('TC-A-426 documents holding on Stock and the new request bodies', async () => {
    const spec = (await app.inject('/openapi.json')).json()
    const post = JSON.stringify(spec.paths['/stocks'].post.requestBody.content['application/json'].schema)
    expect(post).toContain('holding')
    const ok = JSON.stringify(spec.paths['/stocks/{id}'].get.responses['200'])
    expect(ok).toContain('holding')
    expect(ok).toContain('averageCost')
    expect(JSON.stringify(spec)).not.toMatch(/"(shares|averageCost)":\{"type":"number"/)
  })
})

describe('seeded stock without a holding', () => {
  it('reads as null', async () => {
    const id = await seedStock(t.handle, t.userId, 'SEED1')
    expect((await call(app, 'GET', `/stocks/${id}`)).json().holding).toBeNull()
  })
})
