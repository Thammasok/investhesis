import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { fundFor } from '../../../test/seed.ts'

// Portfolios v1.0 T-004 NFR-001: a move of 1,000 transactions over 50 stocks, p95 under 1 s (quiet timing pass).
let t: TestApp
beforeAll(async () => {
  t = await buildTestApp()
})
afterAll(() => t.cleanup())

describe('portfolio move timing', () => {
  it('TC-A-1963 p95 of moving 1,000 transactions over 50 stocks is under 1 s and the invariant holds', async () => {
    const xs: number[] = []
    for (let run = 0; run < 10; run++) {
      const id = newUserId()
      const app = await t.appFor(id)
      const pool = t.handle.pool
      const [from, to] = (await pool.query("insert into app.portfolios (user_id, name, name_key, currency) values ($1,'From','from','USD'),($1,'To','to','USD') returning id", [id])).rows.map((r) => r.id as string)
      // A move checks the target's cash too (part of what is timed): 'To' holds the deposit the 1,000 moved trades need.
      await fundFor(t.handle, id, to as string, 'USD', '99999999999999')
      await pool.query(
        "insert into app.stocks (id, user_id, market, exchange, currency, ticker, name) select gen_random_uuid(), $1,'US','NASDAQ','USD','T'||g,'n' from generate_series(1,50) g",
        [id],
      )
      await pool.query(
        `insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency)
         select $1, s.id, $2, 'buy', date '2025-01-01' + g, 1, 10 + (g % 7), 'USD'
         from (select id from app.stocks where user_id = $1) s, generate_series(1, 20) g`,
        [id, from],
      )
      const t0 = performance.now()
      const res = await app.inject({ method: 'POST', url: `/portfolios/${from}/move`, payload: { to } })
      xs.push(performance.now() - t0)
      expect([res.statusCode, res.json()]).toEqual([200, { moved: 1000, stocks: 50 }])
      const cache = (await pool.query('select count(*)::int n, count(distinct portfolio_id)::int p from app.portfolio_holdings where user_id=$1', [id])).rows[0]
      expect(cache).toEqual({ n: 50, p: 1 })
      const total = (await pool.query('select count(*)::int n from app.holdings where user_id=$1 and shares = 20', [id])).rows[0].n
      expect(total).toBe(50)
    }
    const p95 = [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * 0.95) - 1] as number
    console.log(`portfolio move 1,000 tx / 50 stocks: p95 ${p95.toFixed(0)} ms`)
    expect(p95).toBeLessThan(1000)
  })
})
