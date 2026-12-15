import type { FastifyInstance } from 'fastify'
import { BackupV12 } from '@investhesis/domain'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { fundFor, seedStock } from '../../../test/seed.ts'

// Portfolios v1.1 T-004: TC-U-2030..2038 (a trade takes its portfolio's currency; backup v8). DB-backed.
let t: TestApp
beforeAll(async () => {
  t = await buildTestApp(newUserId(), { now: () => new Date('2026-12-05T11:00:00Z') })
})
afterAll(() => t.cleanup())

const pool = () => t.handle.pool
const fresh = async () => {
  const id = newUserId()
  return { id, app: await t.appFor(id) }
}
const call = (app: FastifyInstance, method: 'GET' | 'POST' | 'PATCH', url: string, payload?: unknown) =>
  app.inject({ method, url, ...(payload !== undefined && { payload: payload as object }) })
const makePortfolio = async (app: FastifyInstance, name: string, currency: 'USD' | 'THB') =>
  (await call(app, 'POST', '/portfolios', { name, currency })).json().id as string
/** A migrated portfolio: no currency yet. */
const unsetPortfolio = async (user: string, name: string) =>
  (await pool().query('insert into app.portfolios (user_id, name, name_key) values ($1,$2,$3) returning id', [user, name, name.toLowerCase()])).rows[0].id as string
const buy = (extra: Record<string, unknown> = {}) => ({ type: 'buy', date: '2026-12-01', shares: '5', price: '4100', ...extra })
const tradeCount = async (stock: string) => (await pool().query('select count(*)::int n from app.share_transactions where stock_id=$1', [stock])).rows[0].n as number

describe('trade currency from the portfolio', () => {
  it('TC-U-2030 a trade takes its portfolio currency', async () => {
    const { id, app } = await fresh()
    const s = await seedStock(t.handle, id, 'C2030') // a US stock
    const p = await makePortfolio(app, 'Baht', 'THB')
    await fundFor(t.handle, id, p, 'THB', '100000')
    const res = await call(app, 'POST', `/stocks/${s}/transactions`, buy({ portfolioId: p }))
    expect([res.statusCode, res.json().transaction.currency]).toEqual([201, 'THB'])
    expect((await call(app, 'GET', `/stocks/${s}`)).json().holding.costCurrency).toBe('THB')
  })

  it('TC-U-2031 a currency in the body is refused and nothing is written', async () => {
    const { id, app } = await fresh()
    const s = await seedStock(t.handle, id, 'C2031')
    const p = await makePortfolio(app, 'Dime', 'USD')
    const res = await call(app, 'POST', `/stocks/${s}/transactions`, buy({ portfolioId: p, currency: 'USD', shares: '1', price: '10' }))
    expect([res.statusCode, res.json().code, res.json().errors[0].path]).toEqual([400, 'validation_failed', 'currency'])
    expect(await tradeCount(s)).toBe(0)
  })

  it('TC-U-2032 a portfolio without a currency is refused', async () => {
    const { id, app } = await fresh()
    const s = await seedStock(t.handle, id, 'C2032')
    const m = await unsetPortfolio(id, 'Migrated')
    const res = await call(app, 'POST', `/stocks/${s}/transactions`, buy({ portfolioId: m }))
    expect([res.statusCode, res.json().code, res.json().portfolioId]).toEqual([409, 'portfolio_currency_unset', m])
    expect(await tradeCount(s)).toBe(0)
  })

  it('TC-U-2033 one currency per stock still holds', async () => {
    const { id, app } = await fresh()
    const s = await seedStock(t.handle, id, 'C2033')
    const [a, b] = [await makePortfolio(app, 'A', 'USD'), await makePortfolio(app, 'B', 'THB')]
    await fundFor(t.handle, id, a, 'USD', '100000')
    await fundFor(t.handle, id, b, 'THB', '100000')
    expect((await call(app, 'POST', `/stocks/${s}/transactions`, buy({ portfolioId: a }))).statusCode).toBe(201)
    const res = await call(app, 'POST', `/stocks/${s}/transactions`, buy({ portfolioId: b }))
    expect([res.statusCode, res.json().code, res.json().currency]).toEqual([409, 'currency_mismatch', 'USD'])
    expect(await tradeCount(s)).toBe(1)
  })

  it('TC-U-2034 the first trade creates Main in the stock currency', async () => {
    // Since Portfolio Cash only `firstBuy.deposit` can create Main: a trade alone has no cash to start from.
    const { app } = await fresh()
    const res = await call(app, 'POST', '/stocks', { ticker: 'T2034', market: 'TH', exchange: 'SET', name: 'T2034', firstBuy: buy({ shares: '100', price: '35', deposit: '3500' }) })
    const first = (await call(app, 'GET', `/stocks/${res.json().id}/transactions`)).json().transactions[0]
    expect([res.statusCode, first.currency]).toEqual([201, 'THB'])
    const items = (await call(app, 'GET', '/portfolios')).json().items
    expect(items.map((p: { name: string; currency: string }) => [p.name, p.currency])).toEqual([['Main', 'THB']])
  })

  it('TC-U-2035 firstBuy on POST /stocks follows the portfolio', async () => {
    const { id, app } = await fresh()
    const p = await makePortfolio(app, 'Dime', 'USD')
    await fundFor(t.handle, id, p, 'USD', '100000')
    const m = await unsetPortfolio(id, 'Migrated')
    const body = (ticker: string, portfolioId: string) => ({ ticker, market: 'TH', exchange: 'SET', name: ticker, firstBuy: buy({ portfolioId, price: '35' }) })
    const ok = await call(app, 'POST', '/stocks', body('F2035A', p))
    expect(ok.statusCode).toBe(201)
    expect((await call(app, 'GET', `/stocks/${ok.json().id}/transactions`)).json().transactions[0].currency).toBe('USD')
    const bad = await call(app, 'POST', '/stocks', body('F2035B', m))
    expect([bad.statusCode, bad.json().code]).toEqual([409, 'portfolio_currency_unset'])
    const json = (await call(app, 'GET', '/stocks')).json() as { ticker: string }[] | { items: { ticker: string }[] }
    const rows = Array.isArray(json) ? json : json.items
    expect(rows.map((r) => r.ticker)).toEqual(['F2035A'])
  })

  it('TC-U-2036 editing or moving a trade keeps its currency', async () => {
    const { id, app } = await fresh()
    const s = await seedStock(t.handle, id, 'C2036')
    const [a, b] = [await makePortfolio(app, 'A', 'USD'), await makePortfolio(app, 'B', 'THB')]
    const m = await unsetPortfolio(id, 'Migrated')
    for (const p of [a, b, m]) await fundFor(t.handle, id, p, 'USD', '100000')
    const x = (await call(app, 'POST', `/stocks/${s}/transactions`, buy({ portfolioId: a }))).json().transaction.id
    const toB = await call(app, 'PATCH', `/stocks/${s}/transactions/${x}`, { portfolioId: b })
    expect([toB.statusCode, toB.json().transaction.currency]).toEqual([200, 'USD'])
    const toM = await call(app, 'PATCH', `/stocks/${s}/transactions/${x}`, { portfolioId: m, price: '11' })
    expect([toM.statusCode, toM.json().transaction.currency, toM.json().transaction.portfolioId]).toEqual([200, 'USD', m])
  })

  it('TC-U-2037 a trade patch with currency is refused', async () => {
    const { id, app } = await fresh()
    const s = await seedStock(t.handle, id, 'C2037')
    const p = await makePortfolio(app, 'A', 'USD')
    await fundFor(t.handle, id, p, 'USD', '100000')
    const x = (await call(app, 'POST', `/stocks/${s}/transactions`, buy({ portfolioId: p }))).json().transaction.id
    const res = await call(app, 'PATCH', `/stocks/${s}/transactions/${x}`, { currency: 'THB' })
    expect([res.statusCode, res.json().code, res.json().errors[0].path]).toEqual([400, 'validation_failed', 'currency'])
  })

  it('TC-U-2038 the backup is v8 with portfolio currencies', async () => {
    const { id, app } = await fresh()
    await makePortfolio(app, 'P', 'USD')
    await unsetPortfolio(id, 'M')
    const res = await call(app, 'GET', '/exports/backup.json')
    const body = BackupV12.parse(res.json())
    expect(body.formatVersion).toBe(12)
    expect(body.portfolios.map((p) => [p.name, p.currency])).toEqual([['M', null], ['P', 'USD']])
  })
})
