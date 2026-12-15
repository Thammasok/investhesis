import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, mainPortfolio, newUserId, type TestApp } from '../../../test/db.ts'
import { fundFor, seedStock } from '../../../test/seed.ts'

let t: TestApp
beforeAll(async () => {
  t = await buildTestApp(undefined, { now: () => new Date('2026-12-05T11:00:00Z') })
})
afterAll(() => t.cleanup())

const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * 0.95) - 1] as number

describe('transactions timing', () => {
  it('p95 of POST, PATCH and DELETE on a stock with 1,000 entries is under 500 ms', async () => {
    const s = await seedStock(t.handle, t.userId, 'SS1699')
    await t.handle.pool.query(
      `insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency)
       select $1, $2, $3, 'buy', date '2025-01-01' + (g % 300), 1, 10 + (g % 7), 'USD' from generate_series(1, 980) g`,
      [t.userId, s, await mainPortfolio(t.handle.pool, t.userId)],
    )
    const timed = async (fn: () => Promise<{ statusCode: number }>) => {
      const t0 = performance.now()
      const res = await fn()
      expect(res.statusCode).toBeLessThan(300)
      return performance.now() - t0
    }
    const portfolioId = await mainPortfolio(t.handle.pool, t.userId)
    // The cash check is part of what is timed: the 980 rows above are not checked but they spend, so one deposit covers them.
    await fundFor(t.handle, t.userId, portfolioId, 'USD', '99999999999999')
    const post: number[] = []
    const patch: number[] = []
    const del: number[] = []
    for (let i = 0; i < 15; i++) {
      let id = ''
      post.push(
        await timed(async () => {
          const r = await t.app.inject({ method: 'POST', url: `/stocks/${s}/transactions`, payload: { type: 'buy', date: '2026-06-01', shares: '2', price: '12.5', portfolioId } })
          id = r.json().transaction.id
          return r
        }),
      )
      patch.push(await timed(() => t.app.inject({ method: 'PATCH', url: `/stocks/${s}/transactions/${id}`, payload: { shares: '3' } })))
      del.push(await timed(() => t.app.inject({ method: 'DELETE', url: `/stocks/${s}/transactions/${id}` })))
    }
    const figures = { post: p95(post), patch: p95(patch), delete: p95(del) }
    console.log(`transactions p95 (ms): ${JSON.stringify(figures)}`)
    for (const v of Object.values(figures)) expect(v).toBeLessThan(500)
  })

  it('GET /stocks with 200 stocks x 100 entries over 10 portfolios answers within 500 ms p95', async () => {
    const u = newUserId()
    const app = await t.appFor(u)
    const pf: string[] = []
    for (let i = 0; i < 10; i++) {
      pf.push((await t.handle.pool.query("insert into app.portfolios (user_id, name, name_key, currency) values ($1,$2,$3,'USD') returning id", [u, `P${i}`, `p${i}`])).rows[0].id)
    }
    for (let n = 0; n < 200; n++) {
      const s = await seedStock(t.handle, u, `GS${n}`)
      await t.handle.pool.query(
        `insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency)
         select $1, $2, ($3::uuid[])[1 + (g % 10)], 'buy', date '2025-01-01' + (g % 300), 1, 10 + (g % 7), 'USD' from generate_series(1, 100) g`,
        [u, s, pf],
      )
      await t.handle.pool.query(
        `insert into app.portfolio_holdings (portfolio_id, stock_id, user_id, shares, average_cost, cost_currency)
         select p, $2, $1, 10, 12, 'USD' from unnest($3::uuid[]) p`,
        [u, s, pf],
      )
    }
    const xs: number[] = []
    for (let i = 0; i < 10; i++) {
      const t0 = performance.now()
      const res = await app.inject({ method: 'GET', url: '/stocks' })
      xs.push(performance.now() - t0)
      expect(res.statusCode).toBe(200)
      expect(res.json().items[0].portfolios).toHaveLength(10)
    }
    console.log(`GET /stocks (200 x 100 over 10 portfolios): p95 ${p95(xs).toFixed(1)} ms`)
    expect(p95(xs)).toBeLessThan(500)
  })
})
