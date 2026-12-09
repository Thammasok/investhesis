import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { seedStock } from '../../../test/seed.ts'

let t: TestApp
beforeAll(async () => {
  t = await buildTestApp(newUserId(), { now: () => new Date('2026-12-05T11:00:00Z') })
})
afterAll(() => t.cleanup())

const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * 0.95) - 1] as number

describe('GET /portfolios/{id}/transactions timing', () => {
  it('TC-U-2200 TC-A-2203 p95 with 5,000 trades over 100 stocks is under 300 ms', async () => {
    const pool = t.handle.pool
    const pf = (await pool.query("insert into app.portfolios (user_id, name, name_key, currency) values ($1,'Big','big','USD') returning id", [t.userId])).rows[0].id as string
    const ids: string[] = []
    for (let i = 0; i < 100; i++) ids.push(await seedStock(t.handle, t.userId, `T${i}`))
    await pool.query(
      `insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency)
       select $1, ($2::uuid[])[1 + (g % 100)], $3, 'buy', date '2024-01-01' + (g % 700), 1, 10, 'USD' from generate_series(1, 5000) g`,
      [t.userId, ids, pf],
    )
    const times: number[] = []
    for (let i = 0; i < 20; i++) {
      const t0 = performance.now()
      const res = await t.app.inject({ method: 'GET', url: `/portfolios/${pf}/transactions` })
      times.push(performance.now() - t0)
      expect(res.statusCode).toBe(200)
      expect(res.json().transactions).toHaveLength(5000)
    }
    const p = p95(times)
    console.log(`portfolio trades p95 ${p.toFixed(0)} ms`)
    expect(p).toBeLessThan(300)
  })
})
