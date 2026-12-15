import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'

// Portfolio Cash v1.0 T-003 NFR-001: adding an entry to a portfolio with 1,000 trades and 1,000 entries, p95 under 500 ms (quiet timing pass).
let t: TestApp
beforeAll(async () => {
  t = await buildTestApp(undefined, { now: () => new Date('2026-12-13T10:00:00Z') })
})
afterAll(() => t.cleanup())

describe('cash write timing', () => {
  it('TC-U-3229 p95 of POST with 1,000 trades and 1,000 entries in the portfolio is under 500 ms', async () => {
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
    await pool.query(
      "insert into app.cash_entries (user_id, portfolio_id, kind, entry_date, currency, amount) select $1, $2, 'deposit', date '2024-12-01' + (g % 300), 'USD', 100 from generate_series(1, 1000) g",
      [id, portfolio],
    )

    const xs: number[] = []
    for (let i = 0; i < 20; i++) {
      const t0 = performance.now()
      const res = await app.inject({ method: 'POST', url: `/portfolios/${portfolio}/cash`, payload: { kind: 'deposit', date: '2026-12-01', currency: 'USD', amount: '1' } })
      xs.push(performance.now() - t0)
      expect(res.statusCode).toBe(201)
    }
    const p95 = [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * 0.95) - 1] as number
    console.log(`cash POST, 1,000 trades and 1,000 entries: p95 ${p95.toFixed(0)} ms`)
    expect(p95).toBeLessThan(500)
  })
})
