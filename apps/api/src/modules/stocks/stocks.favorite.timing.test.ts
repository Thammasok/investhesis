import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, type TestApp } from '../../../test/db.ts'
import { uuidv7 } from '../../lib/ids.ts'

let t: TestApp
const ids: string[] = []
beforeAll(async () => {
  t = await buildTestApp()
  const rows = Array.from({ length: 1000 }, (_, i) => {
    const id = uuidv7()
    ids.push(id)
    return [id, t.userId, `FT${String(i).padStart(4, '0')}`]
  })
  await t.handle.pool.query(
    `insert into app.stocks (id, user_id, market, exchange, currency, ticker, name)
     select x.id, x.uid, 'US', 'NASDAQ', 'USD', x.ticker, x.ticker
     from unnest($1::uuid[], $2::uuid[], $3::text[]) as x(id, uid, ticker)`,
    [rows.map((r) => r[0]), rows.map((r) => r[1]), rows.map((r) => r[2])],
  )
}, 60_000)
afterAll(() => t.cleanup())

const percentile = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.ceil((p / 100) * xs.length) - 1] ?? Infinity

describe('NFR-001 latency of the favorite write', () => {
  it('TC-A-1789 p95 of 200 PUT /stocks/{id}/favorite with 1,000 stocks is under 300 ms', async () => {
    for (let i = 0; i < 5; i++) await t.app.inject({ method: 'PUT', url: `/stocks/${ids[i]}/favorite`, payload: { favorite: true } })
    const times: number[] = []
    for (let i = 0; i < 200; i++) {
      const start = performance.now()
      const res = await t.app.inject({ method: 'PUT', url: `/stocks/${ids[i * 5]}/favorite`, payload: { favorite: i % 2 === 0 } })
      times.push(performance.now() - start)
      expect(res.statusCode).toBe(200)
    }
    console.log(`NFR-001 PUT favorite: median ${percentile(times, 50).toFixed(1)} ms, p95 ${percentile(times, 95).toFixed(1)} ms, max ${Math.max(...times).toFixed(1)} ms`)
    expect(percentile(times, 95)).toBeLessThan(300)
  }, 60_000)
})
