import type { FastifyInstance } from 'fastify'
import { parseDecimal, positionsOf, holdingOfPosition, type Transaction } from '@investhesis/domain'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { fundFor, seedStock } from '../../../test/seed.ts'
import { toTransaction } from './transactions.service.ts'
import { listEntries } from './transactions.repository.ts'

let t: TestApp
const U = newUserId()
const V = newUserId()
beforeAll(async () => {
  t = await buildTestApp(U, { now: () => new Date('2026-12-05T11:00:00Z') })
})
afterAll(() => t.cleanup())

const call = (app: FastifyInstance, method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: unknown) =>
  app.inject({ method, url, ...(payload !== undefined && { payload: payload as object }) })
const pool = () => t.handle.pool
/** A USD portfolio holding plenty of USD, since trades through the API need cash. */
const portfolio = async (user: string, name: string): Promise<string> => {
  const id = (await pool().query("insert into app.portfolios (user_id, name, name_key, currency) values ($1,$2,$3,'USD') returning id", [user, name, name.toLowerCase()])).rows[0].id as string
  await fundFor(t.handle, user, id, 'USD', '100000000')
  return id
}
const buy = (extra: Record<string, unknown> = {}) => ({ type: 'buy', date: '2026-01-10', shares: '10', price: '100', ...extra })
const sell = (extra: Record<string, unknown> = {}) => ({ type: 'sell', date: '2026-02-01', shares: '5', price: '1', ...extra })
const post = (s: string, body: unknown, app = t.app) => call(app, 'POST', `/stocks/${s}/transactions`, body)
const holdingRow = async (s: string) =>
  (await pool().query('select shares::text, average_cost::text from app.holdings where stock_id=$1', [s])).rows[0] as { shares: string; average_cost: string } | undefined
const cacheRows = async (s: string) =>
  (await pool().query('select portfolio_id, shares::text from app.portfolio_holdings where stock_id=$1 order by portfolio_id', [s])).rows as { portfolio_id: string; shares: string }[]

describe('transactions with portfolios', () => {
  it('TC-U-1930 first trade without portfolios creates Main', async () => {
    const a = newUserId()
    const app = await t.appFor(a)
    // Since Portfolio Cash the first trade can only create Main with a deposit in `firstBuy`.
    const res = await call(app, 'POST', '/stocks', { ticker: 'PF1930', market: 'US', exchange: 'NASDAQ', name: 'PF1930', firstBuy: buy({ deposit: '1000' }) })
    expect(res.statusCode).toBe(201)
    const pf = (await pool().query('select id, name from app.portfolios where user_id=$1', [a])).rows
    expect(pf.map((r) => r.name)).toEqual(['Main'])
    const log = (await call(app, 'GET', `/stocks/${res.json().id}/transactions`)).json()
    expect(log.transactions[0].portfolioId).toBe(pf[0].id)
    expect(log.positions).toHaveLength(1)
  })

  it('TC-U-1931 portfolioId is required once portfolios exist', async () => {
    const s = await seedStock(t.handle, U, 'PF1931')
    await portfolio(U, 'Dime')
    const res = await post(s, buy())
    expect([res.statusCode, res.json().errors?.[0]?.path]).toEqual([400, 'portfolioId'])
    expect((await pool().query('select count(*)::int n from app.share_transactions where stock_id=$1', [s])).rows[0].n).toBe(0)
  })

  it('TC-U-1932 another user\'s portfolio is not found', async () => {
    const s = await seedStock(t.handle, U, 'PF1932')
    const p2 = await portfolio(V, 'Theirs')
    const res = await post(s, buy({ portfolioId: p2 }))
    expect([res.statusCode, res.json().code, res.json().field]).toEqual([404, 'not_found', 'portfolioId'])
    // a user with no portfolio that names one is refused the same way
    const a = newUserId()
    const s2 = await seedStock(t.handle, a, 'PF1932B')
    const none = await post(s2, buy({ portfolioId: p2 }), await t.appFor(a))
    expect([none.statusCode, none.json().field]).toEqual([404, 'portfolioId'])
  })

  it('TC-U-1933 a sell is checked against its own portfolio', async () => {
    const a = newUserId()
    const app = await t.appFor(a)
    const [dime, sbito] = [await portfolio(a, 'Dime'), await portfolio(a, 'Sbito')]
    const s = await seedStock(t.handle, a, 'PF1933')
    expect((await post(s, buy({ portfolioId: dime }), app)).statusCode).toBe(201)
    const res = await post(s, sell({ portfolioId: sbito }), app)
    expect([res.statusCode, res.json().code, res.json().portfolioId, res.json().date]).toEqual([409, 'negative_position', sbito, '2026-02-01'])
  })

  it('TC-U-1934 moving a buy away from a portfolio a sell depends on is refused', async () => {
    const a = newUserId()
    const app = await t.appFor(a)
    const [dime, sbito] = [await portfolio(a, 'Dime'), await portfolio(a, 'Sbito')]
    const s = await seedStock(t.handle, a, 'PF1934')
    const b = (await post(s, buy({ portfolioId: dime }), app)).json().transaction
    await post(s, sell({ portfolioId: dime, shares: '4' }), app)
    const res = await call(app, 'PATCH', `/stocks/${s}/transactions/${b.id}`, { portfolioId: sbito })
    expect([res.statusCode, res.json().portfolioId, res.json().date]).toEqual([409, dime, '2026-02-01'])
    const row = (await pool().query('select portfolio_id from app.share_transactions where id=$1', [b.id])).rows[0]
    expect(row.portfolio_id).toBe(dime)
  })

  it('TC-U-1935 both caches follow a portfolio change', async () => {
    const a = newUserId()
    const app = await t.appFor(a)
    const [dime, sbito] = [await portfolio(a, 'Dime'), await portfolio(a, 'Sbito')]
    const s = await seedStock(t.handle, a, 'PF1935')
    await post(s, buy({ portfolioId: dime }), app)
    const moved = (await post(s, buy({ portfolioId: sbito, shares: '5', price: '120', date: '2026-01-11' }), app)).json().transaction
    expect((await cacheRows(s)).length).toBe(2)
    const res = await call(app, 'PATCH', `/stocks/${s}/transactions/${moved.id}`, { portfolioId: dime })
    expect(res.statusCode).toBe(200)
    expect(await holdingRow(s)).toEqual({ shares: '15.0000', average_cost: '106.6667' })
    expect(await cacheRows(s)).toEqual([{ portfolio_id: dime, shares: '15.0000' }])
    expect(res.json().positions.map((p: { portfolioId: string }) => p.portfolioId)).toEqual([dime])
  })

  it('TC-U-1936 GET /stocks carries held portfolios only, in name order', async () => {
    const a = newUserId()
    const app = await t.appFor(a)
    const [dime, main, sbito] = [await portfolio(a, 'Dime'), await portfolio(a, 'Main'), await portfolio(a, 'Sbito')]
    const s = await seedStock(t.handle, a, 'PF1936')
    await post(s, buy({ portfolioId: sbito }), app)
    await post(s, buy({ portfolioId: dime, shares: '2', date: '2026-01-11' }), app)
    await post(s, buy({ portfolioId: main, shares: '3', date: '2026-01-12' }), app)
    await post(s, sell({ portfolioId: main, shares: '3', date: '2026-01-13' }), app)
    const stock = (await call(app, 'GET', '/stocks')).json().items.find((x: { id: string }) => x.id === s)
    expect(stock.portfolios.map((p: { portfolioId: string }) => p.portfolioId)).toEqual([dime, sbito])
    expect(stock.portfolios[0]).toEqual({ portfolioId: dime, shares: '2.0000', averageCost: '100.0000', costCurrency: 'USD' })
    expect(stock.holding.shares).toBe('12.0000')
    const one = (await call(app, 'GET', `/stocks/${s}`)).json()
    expect(one.portfolios).toHaveLength(2)
  })

  it('TC-U-1937 GET transactions returns positions per portfolio, sold-out included', async () => {
    const a = newUserId()
    const app = await t.appFor(a)
    const [dime, main, sbito] = [await portfolio(a, 'Dime'), await portfolio(a, 'Main'), await portfolio(a, 'Sbito')]
    const s = await seedStock(t.handle, a, 'PF1937')
    await post(s, buy({ portfolioId: sbito }), app)
    await post(s, buy({ portfolioId: dime, shares: '2', date: '2026-01-11' }), app)
    await post(s, buy({ portfolioId: main, shares: '3', date: '2026-01-12' }), app)
    await post(s, sell({ portfolioId: main, shares: '3', date: '2026-01-13' }), app)
    const body = (await call(app, 'GET', `/stocks/${s}/transactions`)).json()
    expect(body.positions.map((p: { portfolioId: string }) => p.portfolioId)).toEqual([dime, main, sbito])
    expect(body.positions[1].position.soldOut).toBe(true)
    expect(body.position.shares).toBe('12')
    expect(body.transactions.every((x: { portfolioId: string }) => typeof x.portfolioId === 'string')).toBe(true)
  })

  it('TC-U-1938 restore into a deleted portfolio is portfolio_gone', async () => {
    const a = newUserId()
    const app = await t.appFor(a)
    const [dime, sbito] = [await portfolio(a, 'Dime'), await portfolio(a, 'Sbito')]
    const s = await seedStock(t.handle, a, 'PF1938')
    await post(s, buy({ portfolioId: dime }), app)
    const second = (await post(s, buy({ portfolioId: sbito, date: '2026-01-11' }), app)).json().transaction
    const del = (await call(app, 'DELETE', `/stocks/${s}/transactions/${second.id}`)).json()
    expect(del.snapshot.portfolioId).toBe(sbito)
    await pool().query('delete from app.cash_entries where portfolio_id=$1', [sbito]) // the test's own deposit
    await pool().query('delete from app.portfolios where id=$1', [sbito])
    const res = await call(app, 'POST', `/stocks/${s}/transactions/restore`, { entry: del.snapshot })
    expect([res.statusCode, res.json().code]).toEqual([409, 'portfolio_gone'])
  })

  it('TC-U-1939 POST /stocks with firstBuy and no portfolio creates Main atomically', async () => {
    const a = newUserId()
    const app = await t.appFor(a)
    const ok = await call(app, 'POST', '/stocks', { ticker: 'PF1939', market: 'US', exchange: 'NASDAQ', name: 'x', firstBuy: buy({ deposit: '1000' }) })
    expect(ok.statusCode).toBe(201)
    expect((await pool().query('select name from app.portfolios where user_id=$1', [a])).rows.map((r) => r.name)).toEqual(['Main'])
    expect(ok.json().portfolios).toHaveLength(1)

    const b = newUserId()
    const appB = await t.appFor(b)
    await pool().query('alter table app.portfolio_holdings drop constraint if exists pf_probe')
    await pool().query('alter table app.portfolio_holdings add constraint pf_probe check (average_cost is distinct from 4242.4242) not valid')
    try {
      const res = await call(appB, 'POST', '/stocks', { ticker: 'PF1939B', market: 'US', exchange: 'NASDAQ', name: 'x', firstBuy: buy({ price: '4242.4242', deposit: '50000' }) })
      expect(res.statusCode).toBe(500)
    } finally {
      await pool().query('alter table app.portfolio_holdings drop constraint if exists pf_probe')
    }
    const count = async (sql: string) => Number((await pool().query(sql, [b])).rows[0].n)
    expect([
      await count('select count(*) n from app.stocks where user_id=$1'),
      await count('select count(*) n from app.share_transactions where user_id=$1'),
      await count('select count(*) n from app.portfolios where user_id=$1'),
      await count('select count(*) n from app.holdings where user_id=$1'),
    ]).toEqual([0, 0, 0, 0])
  })
})

describe('the cache invariant', () => {
  it('TC-U-1939a holdings = total and portfolio_holdings = held rows after 200 random writes over 3 portfolios', async () => {
    const a = newUserId()
    const app = await t.appFor(a)
    const pfs = [await portfolio(a, 'A1'), await portfolio(a, 'B1'), await portfolio(a, 'C1')]
    let seed = 1940
    const rnd = (k: number) => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff
      return seed % k
    }
    let ops = 0
    for (let n = 0; n < 40; n++) {
      const s = await seedStock(t.handle, a, `INV${n}`)
      for (let i = 0; i < 5; i++, ops++) {
        const log = (await listEntries(t.handle.db, a, s)).map(toTransaction) as Transaction[]
        const kind = rnd(4)
        const pf = pfs[rnd(3)]
        if (kind <= 1 || log.length === 0) {
          await post(s, rnd(3) === 0 ? sell({ portfolioId: pf, shares: String(1 + rnd(5)), date: `2026-03-${10 + rnd(15)}` }) : buy({ portfolioId: pf, shares: String(1 + rnd(9)), price: String(1 + rnd(300)), date: `2026-02-${10 + rnd(15)}` }), app)
        } else if (kind === 2) {
          const target = log[rnd(log.length)] as Transaction
          await call(app, 'PATCH', `/stocks/${s}/transactions/${target.id}`, { portfolioId: pf })
        } else {
          const target = log[rnd(log.length)] as Transaction
          await call(app, 'DELETE', `/stocks/${s}/transactions/${target.id}`)
        }
        const now = (await listEntries(t.handle.db, a, s)).map(toTransaction) as Transaction[]
        const { byPortfolio, total } = positionsOf(now)
        const want = holdingOfPosition(total)
        const h = await holdingRow(s)
        const dec = (v: string | null | undefined) => (v == null ? null : parseDecimal(v, 4))
        expect(dec(h?.shares)).toBe(dec(want?.shares))
        expect(dec(h?.average_cost)).toBe(dec(want?.averageCost))
        const wantRows = [...byPortfolio].filter(([, p]) => holdingOfPosition(p)).map(([id, p]) => [id, dec(holdingOfPosition(p)?.shares)]).sort()
        expect((await cacheRows(s)).map((r) => [r.portfolio_id, dec(r.shares)]).sort()).toEqual(wantRows)
      }
    }
    expect(ops).toBe(200)
  })
})
