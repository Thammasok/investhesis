import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'

// Portfolio Cash v1.0 T-008: TC-A-3294, p95 of saves in one portfolio with 1,000 trades and 1,000 entries (NFR-001; quiet timing pass).
let t: TestApp
beforeAll(async () => {
  t = await buildTestApp(undefined, { now: () => new Date('2026-12-13T10:00:00Z') })
})
afterAll(() => t.cleanup())

const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * 0.95) - 1] as number

describe('cash save timing', () => {
  it('TC-A-3294 p95 of 40 deposits, 40 buys and 40 entry edits is under 500 ms each', async () => {
    const id = newUserId()
    const app = await t.appFor(id)
    const pool = t.handle.pool
    const portfolio = (await pool.query("insert into app.portfolios (user_id, name, name_key, currency) values ($1,'Big','big','USD') returning id", [id])).rows[0].id as string
    await pool.query("insert into app.stocks (id, user_id, market, exchange, currency, ticker, name) select gen_random_uuid(), $1,'US','NASDAQ','USD','T'||g,'n' from generate_series(1,20) g", [id])
    await pool.query(
      `insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency)
       select $1, s.id, $2, 'buy', date '2025-01-01' + g, 1, 10, 'USD' from (select id from app.stocks where user_id = $1) s, generate_series(1, 50) g`,
      [id, portfolio],
    )
    await pool.query("insert into app.cash_entries (user_id, portfolio_id, kind, entry_date, currency, amount) select $1, $2, 'deposit', date '2024-12-01' + (g % 300), 'USD', 100 from generate_series(1, 1000) g", [id, portfolio])
    const stockId = (await pool.query('select id from app.stocks where user_id = $1 limit 1', [id])).rows[0].id as string
    const entryId = (await pool.query("select id from app.cash_entries where portfolio_id = $1 order by seq limit 1", [portfolio])).rows[0].id as string

    const timed = async (n: number, call: (i: number) => Promise<{ statusCode: number }>, ok: number) => {
      const xs: number[] = []
      for (let i = 0; i < n; i++) {
        const t0 = performance.now()
        const res = await call(i)
        xs.push(performance.now() - t0)
        expect(res.statusCode).toBe(ok)
      }
      return p95(xs)
    }
    const deposits = await timed(40, () => app.inject({ method: 'POST', url: `/portfolios/${portfolio}/cash`, payload: { kind: 'deposit', date: '2026-12-01', currency: 'USD', amount: '1' } }), 201)
    const buys = await timed(40, () => app.inject({ method: 'POST', url: `/stocks/${stockId}/transactions`, payload: { type: 'buy', date: '2026-12-02', shares: '1', price: '1', portfolioId: portfolio } }), 201)
    const edits = await timed(40, (i) => app.inject({ method: 'PATCH', url: `/portfolios/${portfolio}/cash/${entryId}`, payload: { amount: String(101 + i) } }), 200)

    console.log(`cash, 1,000 trades and 1,000 entries: p95 POST deposit ${deposits.toFixed(0)} ms, POST buy ${buys.toFixed(0)} ms, PATCH entry ${edits.toFixed(0)} ms`)
    expect(deposits).toBeLessThan(500)
    expect(buys).toBeLessThan(500)
    expect(edits).toBeLessThan(500)
  })
})
