import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadConfig } from '../../config/env.ts'
import { buildTestApp, newUserId, testDatabaseUrl, type TestApp } from '../../../test/db.ts'
import { baseEnv } from '../../../test/env.ts'
import { kit, stringsOf, type Res } from '../../../test/cash-cases.ts'

// Portfolio Cash v1.0 T-008: TC-A-3285 (isolation), 3287 (OpenAPI), 3288 (no value in a log line), 3289 (one 409 body everywhere).
const logs: string[] = []
let t: TestApp
const U = newUserId()
beforeAll(async () => {
  // Trace level: the most a log line can carry.
  const config = loadConfig({ ...baseEnv, DATABASE_URL: testDatabaseUrl, MOCK_USER_ID: U, LOG_LEVEL: 'trace' })
  t = await buildTestApp(U, { now: () => new Date('2026-12-13T10:00:00Z'), config, logStream: { write: (l: string) => void logs.push(l) } })
})
afterAll(() => t.cleanup())
const k = kit(() => t)
const { pool, portfolio, stock, fund, trade, post, list, patch, del, restore, dep, withdrawal, f1, f2, api, apiTrade } = k

describe('TC-A-3285 two-user isolation on every route', () => {
  it('TC-A-3285 another investor sees 404 on every call and none of the cash', async () => {
    const dime = await portfolio(U, 'Dime')
    const adbe = await stock(U)
    await fund(U, dime, 'USD', '1000')
    await trade(U, adbe, dime, 'buy', '2026-12-02', '1', '100')
    const entry = (await post(dime, dep('USD', '5'))).json().entry
    const B = newUserId()
    const b = await t.appFor(B)
    const bp = await portfolio(B, 'Bp')
    await post(bp, dep('THB', '77'), b)
    const before = (await list(dime)).json()
    const stockBefore = (await pool().query('select count(*)::int n from app.share_transactions where portfolio_id = $1', [dime])).rows[0].n

    const calls: [string, Res][] = [
      ['GET', await list(dime, b)],
      ['POST', await post(dime, dep('USD', '1'), b)],
      ['PATCH', await api('PATCH', `/portfolios/${dime}/cash/${entry.id}`, { note: 'x' }, b)],
      ['DELETE', await api('DELETE', `/portfolios/${dime}/cash/${entry.id}`, undefined, b)],
      ['restore', await api('POST', `/portfolios/${dime}/cash/restore`, { entry }, b)],
      ['PATCH under Bp', await api('PATCH', `/portfolios/${bp}/cash/${entry.id}`, { note: 'x' }, b)],
      ['dividend naming A stock', await post(bp, { kind: 'dividend', date: '2026-12-05', stockId: adbe, amount: '1' }, b)],
    ]
    const summaries = (await api('GET', '/portfolios', undefined, b)).json().items as { id: string; cash: { THB: string } }[]
    const backup = (await api('GET', '/exports/backup.json', undefined, b)).json()

    for (const [label, res] of calls) expect([label, res.statusCode, res.json().code]).toEqual([label, 404, 'not_found'])
    expect(summaries.map((s) => s.id)).toEqual([bp])
    expect(summaries[0]?.cash.THB).toBe('77.0000')
    expect(backup.cash.map((c: { portfolioId: string }) => c.portfolioId)).toEqual([bp])
    expect(JSON.stringify(backup)).not.toContain(dime)
    expect((await list(dime)).json()).toEqual(before)
    expect((await pool().query('select count(*)::int n from app.share_transactions where portfolio_id = $1', [dime])).rows[0].n).toBe(stockBefore)
  })
})

describe('TC-A-3287 OpenAPI contract', () => {
  const ops = [
    ['get', '/portfolios/{id}/cash'],
    ['post', '/portfolios/{id}/cash'],
    ['patch', '/portfolios/{id}/cash/{entryId}'],
    ['delete', '/portfolios/{id}/cash/{entryId}'],
    ['post', '/portfolios/{id}/cash/restore'],
  ] as const
  const specOf = async () => (await t.app.inject({ method: 'GET', url: '/openapi.json' })).json()

  it('TC-A-3287 the five routes are listed with bearerAuth and a 409 problem', async () => {
    const spec = await specOf()

    for (const [method, path] of ops) {
      const op = spec.paths[path]?.[method]
      expect({ op: `${method} ${path}`, security: op?.security }).toEqual({ op: `${method} ${path}`, security: [{ bearerAuth: [] }] })
    }
    for (const [method, path] of ops.filter(([m]) => m !== 'get')) {
      const problem = spec.paths[path][method].responses['409']?.content?.['application/json']?.schema?.properties
      expect({ op: `${method} ${path}`, keys: Object.keys(problem ?? {}) }).toEqual({ op: `${method} ${path}`, keys: expect.arrayContaining(['code', 'portfolioId', 'currency', 'date', 'missing']) })
    }
  })

  // [F-CASH-2] The case expects strict body schemas. The write routes declare their body as `AnyBody` (the spec shows `{}`) and
  // validate in the service with the domain schema, so the spec does not describe the fields. Fixing it removes this `it.fails`.
  it.fails('TC-A-3287 [F-CASH-2] the request body schemas are strict objects', async () => {
    const spec = await specOf()

    for (const [method, path] of ops.filter(([m]) => m !== 'get')) {
      const body = spec.paths[path][method].requestBody?.content?.['application/json']?.schema
      const variants = (body?.oneOf ?? body?.anyOf ?? [body]) as { additionalProperties?: unknown }[]
      for (const v of variants) expect({ op: `${method} ${path}`, strict: v?.additionalProperties }).toEqual({ op: `${method} ${path}`, strict: false })
    }
  })

  // [F-CASH-1] The case expects the five 409 codes to appear in the spec. The 409 response is the shared problem schema
  // (`code` is a plain string and no description or example names a code), so no code is documented. Fixing it removes this `it.fails`.
  it.fails('TC-A-3287 [F-CASH-1] the 409 codes are named in the spec', async () => {
    const text = JSON.stringify(await specOf())

    for (const code of ['insufficient_cash', 'cash_entry_limit', 'cash_entry_exists', 'portfolio_currency_unset', 'dividend_stock_not_in_portfolio']) expect({ code, named: text.includes(code) }).toEqual({ code, named: true })
  })
})

describe('TC-A-3288 no amount, rate, note or balance reaches a log line', () => {
  it('TC-A-3288 sentinels never appear in the log', async () => {
    const dime = await portfolio(U, 'Dime')
    const s = await stock(U)
    await fund(U, dime, 'THB', '90000')
    await fund(U, dime, 'USD', '6000')
    await trade(U, s, dime, 'buy', '2026-12-01', '1', '10')
    const newcomer = newUserId()
    const newcomerApp = await t.appFor(newcomer)
    logs.length = 0

    const sentinelDeposit = await post(dime, { ...dep('USD', '7777.7777'), note: 'SENTINEL-NOTE-3288' })
    const conversion = await post(dime, { kind: 'conversion', date: '2026-12-03', from: 'THB', amount: '4242.4242', rate: '35.123456', note: 'SENTINEL-NOTE-3288' })
    const dividend = await post(dime, { kind: 'dividend', date: '2026-12-04', stockId: s, amount: '7777.7778', note: 'SENTINEL-NOTE-3288' })
    const edited = await patch(dime, sentinelDeposit.json().entry.id, { amount: '7777.7779', note: 'SENTINEL-NOTE-3288' })
    const removed = await del(dime, conversion.json().entry.id)
    const back = await restore(dime, removed.json().snapshot)
    const refused = await post(dime, withdrawal('USD', '9999999.1234', '2026-12-05', { note: 'SENTINEL-NOTE-3288' }))
    const first = await api('POST', '/stocks', { ticker: 'LOG3288', market: 'US', exchange: 'NASDAQ', name: 'Log', firstBuy: { type: 'buy', date: '2026-12-13', shares: '1', price: '1', deposit: '4242.4242' } }, newcomerApp)
    const listed = await list(dime)

    expect([sentinelDeposit, conversion, dividend, edited, removed, back, first, listed].map((r) => r.statusCode)).toEqual([201, 201, 201, 200, 200, 201, 201, 200])
    expect([refused.statusCode, refused.json().code]).toEqual([409, 'insufficient_cash'])
    expect(logs.length).toBeGreaterThan(0)
    const raw = logs.join('\n')
    for (const sentinel of ['7777.7777', '7777.7778', '7777.7779', '35.123456', 'SENTINEL-NOTE-3288', '4242.4242', '9999999.1234']) expect({ sentinel, found: raw.includes(sentinel) }).toEqual({ sentinel, found: false })
    // The values the responses carried (strings only: a logged number such as responseTime can contain any digits by chance).
    const texts = logs.flatMap((l) => stringsOf(JSON.parse(l)))
    const carried = [refused, conversion, removed, back, listed].flatMap((r) => stringsOf([r.json().missing, r.json().balances, r.json().entry?.amountReceived, r.json().snapshot?.amountReceived])).filter((v) => /^\d+\.\d{4}$/.test(v) && v !== '0.0000')
    expect(carried.length).toBeGreaterThan(0)
    for (const value of carried) expect({ value, logged: texts.filter((x) => x.includes(value)) }).toEqual({ value, logged: [] })
    for (const key of ['"missing"', '"balances"', '"amountReceived"']) expect({ key, found: raw.includes(`${key}:"`) }).toEqual({ key, found: false })
  })
})

describe('TC-A-3289 a 409 insufficient_cash body is the same on every route', () => {
  // One string per call: the first property that is wrong, or 'ok', so a failure names the route.
  const shape = (res: Res): string => {
    const body = res.json()
    const checks: [string, boolean][] = [
      ['status', res.statusCode === 409],
      ['content-type', String(res.headers['content-type']).includes('application/problem+json')],
      ['code', body.code === 'insufficient_cash'],
      ['portfolioId', /^[0-9a-f-]{36}$/.test(body.portfolioId ?? '')],
      ['currency', ['USD', 'THB'].includes(body.currency)],
      ['date', /^\d{4}-\d{2}-\d{2}$/.test(body.date ?? '')],
      ['missing', /^\d+\.\d{4}$/.test(body.missing ?? '')],
      ['requestId', typeof body.requestId === 'string'],
    ]
    return checks.find(([, ok]) => !ok)?.[0] ?? 'ok'
  }

  it('TC-A-3289 ten routes raise the same problem', async () => {
    const one = await f1(U)
    const two = await f1(U)
    const conv = await f2(U)
    // restore of a cash entry: a withdrawal deleted, then its cash spent.
    const r = { p: await portfolio(U, 'R'), s: await stock(U) }
    await fund(U, r.p, 'USD', '1000')
    const w = (await post(r.p, withdrawal('USD', '200', '2026-12-05'))).json().entry.id
    await trade(U, r.s, r.p, 'buy', '2026-12-10', '1', '800')
    const snapshot = (await del(r.p, w)).json().snapshot
    await apiTrade(r.s, r.p, 'buy', '2026-12-12', '1', '200')
    // restore of a trade: a buy deleted, its cash withdrawn.
    const rt = await f1(U)
    const removedBuy = await api('DELETE', `/stocks/${rt.s}/transactions/${rt.buy}`)
    await post(rt.p, withdrawal('USD', '1000', '2026-12-11'))
    // delete a stock, and a move.
    const sd = { p: await portfolio(U, 'SD'), s: await stock(U) }
    await fund(U, sd.p, 'USD', '800')
    await trade(U, sd.s, sd.p, 'buy', '2026-12-02', '1', '800')
    await trade(U, sd.s, sd.p, 'sell', '2026-12-05', '1', '1200')
    await pool().query("insert into app.cash_entries (user_id, portfolio_id, kind, entry_date, currency, amount) values ($1,$2,'withdrawal','2026-12-06','USD',1200)", [U, sd.p])
    const mv = await f1(U)
    const target = await portfolio(U, 'Target')
    const newcomer = newUserId()
    const newcomerApp = await t.appFor(newcomer)

    const responses: [string, Res][] = [
      ['cash POST', await post(one.p, withdrawal('USD', '300', '2026-12-05'))],
      ['cash PATCH', await patch(one.p, one.deposit, { amount: '700' })],
      ['cash DELETE', await del(two.p, two.deposit)],
      ['cash restore', await restore(r.p, snapshot)],
      ['trade POST', await apiTrade(conv.s, conv.p, 'buy', '2026-12-11', '1', '99999')],
      ['trade PATCH', await api('PATCH', `/stocks/${two.s}/transactions/${two.buy}`, { shares: '2' })],
      ['trade restore', await api('POST', `/stocks/${rt.s}/transactions/restore`, { entry: removedBuy.json().snapshot })],
      ['POST /stocks', await api('POST', '/stocks', { ticker: 'ISO3289', market: 'US', exchange: 'NASDAQ', name: 'x', firstBuy: { type: 'buy', date: '2026-12-13', shares: '1', price: '1' } }, newcomerApp)],
      ['DELETE /stocks', await api('DELETE', `/stocks/${sd.s}`)],
      ['move', await api('POST', `/portfolios/${mv.p}/move`, { to: target })],
    ]

    for (const [label, res] of responses) expect({ label, shape: shape(res) }).toEqual({ label, shape: 'ok' })
  })
})
