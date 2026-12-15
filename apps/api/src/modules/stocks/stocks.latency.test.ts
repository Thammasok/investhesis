import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, mainPortfolio, type TestApp } from '../../../test/db.ts'
import { fundFor } from '../../../test/seed.ts'

let t: TestApp
beforeAll(async () => {
  t = await buildTestApp()
})
afterAll(() => t.cleanup())

const percentile = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.ceil((p / 100) * xs.length) - 1] ?? Infinity

async function series(n: number, run: (i: number) => Promise<number>): Promise<number[]> {
  const times: number[] = []
  for (let i = 0; i < n; i++) {
    const start = performance.now()
    const status = await run(i)
    times.push(performance.now() - start)
    expect(status).toBeLessThan(400)
  }
  return times
}

describe('NFR-001 latency against local Supabase', () => {
  it('TC-A-125 p95 of 50 sequential POST /stocks and PATCH /stocks/{id} is under 500 ms', async () => {
    const body = (tk: string) => ({
      ticker: tk,
      market: 'US',
      exchange: 'NASDAQ',
      name: 'NVIDIA Corporation',
      indexMembership: ['S&P 500', 'Nasdaq-100'],
      gicsSector: 'Information Technology',
      chains: [{ name: 'AI', position: 'Midstream' }],
      size: 'Large',
      style: 'Growth',
      economicCycle: 'Sensitive',
      lynchType: 'Fast Grower',
      lifeCycle: 'Growth',
      customers: ['B2B'],
      revenueTypes: ['Product sale'],
      moat: 'Switching cost',
      themes: ['AI', 'Semiconductors'],
      volatility: 'High',
    })
    const post = (tk: string) => t.app.inject({ method: 'POST', url: '/stocks', payload: body(tk) })
    for (let i = 0; i < 5; i++) await post(`WARM${i}`)

    const ids: string[] = []
    const posts = await series(50, async (i) => {
      const res = await post(`LAT${i}`)
      ids.push(res.json().id)
      return res.statusCode
    })
    const patches = await series(50, async (i) =>
      (await t.app.inject({ method: 'PATCH', url: `/stocks/${ids[i]}`, payload: { style: 'Value', themes: ['AI'] } })).statusCode,
    )
    for (const [label, xs] of [['POST', posts], ['PATCH', patches]] as const) {
      console.log(`NFR-001 ${label}: min ${Math.min(...xs).toFixed(1)} ms, median ${percentile(xs, 50).toFixed(1)} ms, p95 ${percentile(xs, 95).toFixed(1)} ms, max ${Math.max(...xs).toFixed(1)} ms`)
      expect(percentile(xs, 95)).toBeLessThan(500)
    }
  }, 60_000)
})

describe('NFR-002 holding writes against local Supabase', () => {
  it('TC-A-421 p95 of 50 sequential holding PATCH, clear and POST is under 500 ms', async () => {
    const ids: string[] = []
    for (let i = 0; i < 50; i++) {
      const res = await t.app.inject({ method: 'POST', url: '/stocks', payload: { ticker: `HLD${i}`, market: 'US', exchange: 'NASDAQ', name: 'Held' } })
      ids.push(res.json().id)
    }
    const patch = (i: number, holding: unknown) => t.app.inject({ method: 'PATCH', url: `/stocks/${ids[i]}`, payload: { holding } as object })
    const sets = await series(50, async (i) => (await patch(i, {})).statusCode)
    const clears = await series(50, async (i) => (await patch(i, null)).statusCode)
    const portfolioId = await mainPortfolio(t.handle.pool, t.userId)
    // 50 buys of 1 share at 2: a buy needs cash since Portfolio Cash
    await fundFor(t.handle, t.userId, portfolioId, 'USD', '1000')
    const posts = await series(50, async (i) =>
      (await t.app.inject({ method: 'POST', url: '/stocks', payload: { ticker: `HPOST${i}`, market: 'US', exchange: 'NASDAQ', name: 'Held', firstBuy: { type: 'buy', date: '2026-01-02', shares: '1', price: '2', portfolioId } } })).statusCode,
    )
    for (const [label, xs] of [['PATCH holding', sets], ['PATCH clear', clears], ['POST with holding', posts]] as const) {
      console.log(`NFR-002 ${label}: min ${Math.min(...xs).toFixed(1)} ms, median ${percentile(xs, 50).toFixed(1)} ms, p95 ${percentile(xs, 95).toFixed(1)} ms, max ${Math.max(...xs).toFixed(1)} ms`)
      expect(percentile(xs, 95)).toBeLessThan(500)
    }
  }, 60_000)
})

describe('NFR-001 reading stocks with their chains', () => {
  it('TC-U-1430 p95 of GET /stocks over 500 stocks in 2,000 memberships is under 500 ms', async () => {
    const { newUserId } = await import('../../../test/db.ts')
    const userId = newUserId()
    const app = await t.appFor(userId)
    const q = (text: string, params: unknown[] = []) => t.handle.pool.query(text, params)
    await q(
      `insert into app.stocks (id, user_id, market, exchange, currency, ticker, name)
       select gen_random_uuid(), $1, 'US', 'NASDAQ', 'USD', 'GC' || g, 'Stock ' || g from generate_series(1, 500) g`,
      [userId],
    )
    await q(`insert into app.chains (id, user_id, name, name_key, sort_order) select gen_random_uuid(), $1, 'Chain ' || g, 'chain ' || g, g - 1 from generate_series(1, 20) g`, [userId])
    // Four chains per stock: 2,000 memberships.
    await q(
      `insert into app.chain_stocks (chain_id, stock_id, user_id, position)
       select c.id, s.id, $1, 'Midstream' from (select id, row_number() over (order by ticker) as n from app.stocks where user_id = $1) s
       join (select id, sort_order from app.chains where user_id = $1) c on c.sort_order % 20 in (s.n % 20, (s.n + 5) % 20, (s.n + 10) % 20, (s.n + 15) % 20)`,
      [userId],
    )
    expect((await q('select count(*)::int as n from app.chain_stocks where user_id = $1', [userId])).rows[0]?.n).toBe(2000)
    await app.inject({ method: 'GET', url: '/stocks' })
    const times = await series(30, async () => {
      const res = await app.inject({ method: 'GET', url: '/stocks' })
      expect(res.json().items).toHaveLength(500)
      return res.statusCode
    })
    console.log(`NFR-001 GET /stocks (500 stocks, 2,000 memberships): median ${percentile(times, 50).toFixed(1)} ms, p95 ${percentile(times, 95).toFixed(1)} ms`)
    expect(percentile(times, 95)).toBeLessThan(500)
  }, 60_000)
})
