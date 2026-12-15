import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { fundFor, seedStock } from '../../../test/seed.ts'

// Portfolios v1.0 T-010: TC-A-1937..1939, NFR-001 and NFR-002 (the quiet timing pass).
let t: TestApp
beforeAll(async () => {
  t = await buildTestApp()
})
afterAll(() => t.cleanup())

const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * 0.95) - 1] as number
const timed = async (fn: () => Promise<{ statusCode: number }>, ok: number[]) => {
  const t0 = performance.now()
  const res = await fn()
  expect(ok).toContain(res.statusCode)
  return performance.now() - t0
}

describe('portfolio timings', () => {
  it('TC-A-1937 p95 of create, rename, delete a portfolio and add, edit, delete a trade is under 500 ms (1,000 trades over 10 portfolios)', async () => {
    const id = newUserId()
    const app: FastifyInstance = await t.appFor(id)
    const pool = t.handle.pool
    const ids = (
      await pool.query("insert into app.portfolios (user_id, name, name_key, currency) select $1, 'P'||g, 'p'||g, 'USD' from generate_series(1,10) g returning id", [id])
    ).rows.map((r) => r.id as string)
    const s = await seedStock(t.handle, id, 'PERF1937')
    // The cash check is part of what is timed: every portfolio holds the deposit that its trades (and the ones moved in) need.
    for (const p of ids) await fundFor(t.handle, id, p, 'USD', '99999999999999')
    await pool.query(
      `insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency)
       select $1, $2, (array[${ids.map((x) => `'${x}'::uuid`).join(',')}])[1 + g % 10], 'buy', date '2020-01-01' + g, 1, 10, 'USD' from generate_series(1, 990) g`,
      [id, s],
    )
    const figures: Record<string, number[]> = { create: [], rename: [], del: [], add: [], edit: [], delTrade: [] }
    for (let i = 0; i < 20; i++) {
      let made = { id: '' }
      figures.create?.push(await timed(async () => { const r = await app.inject({ method: 'POST', url: '/portfolios', payload: { currency: 'THB', name: `T${i}` } }); made = r.json(); return r }, [201, 409]))
      figures.rename?.push(await timed(() => app.inject({ method: 'PATCH', url: `/portfolios/${made.id}`, payload: { name: `R${i}` } }), [200]))
      figures.del?.push(await timed(() => app.inject({ method: 'DELETE', url: `/portfolios/${made.id}` }), [200]))
      let entry = { id: '' }
      figures.add?.push(await timed(async () => { const r = await app.inject({ method: 'POST', url: `/stocks/${s}/transactions`, payload: { type: 'buy', date: '2026-02-01', shares: '1', price: '10', portfolioId: ids[i % 10] } }); entry = r.json().transaction ?? entry; return r }, [201]))
      figures.edit?.push(await timed(() => app.inject({ method: 'PATCH', url: `/stocks/${s}/transactions/${entry.id}`, payload: { portfolioId: ids[(i + 1) % 10] } }), [200]))
      figures.delTrade?.push(await timed(() => app.inject({ method: 'DELETE', url: `/stocks/${s}/transactions/${entry.id}` }), [200]))
    }
    const out = Object.fromEntries(Object.entries(figures).map(([k, v]) => [k, Math.round(p95(v))]))
    console.log(`portfolio writes p95 (ms): ${JSON.stringify(out)}`)
    for (const v of Object.values(out)) expect(v).toBeLessThan(500)
  })

  it('TC-A-1938 and TC-A-1939 GET /stocks and GET /portfolios with 200 stocks x 100 trades over 10 portfolios', async () => {
    const id = newUserId()
    const app = await t.appFor(id)
    const pool = t.handle.pool
    const ids = (await pool.query("insert into app.portfolios (user_id, name, name_key, currency) select $1, 'P'||g, 'p'||g, 'USD' from generate_series(1,10) g returning id", [id])).rows.map((r) => r.id as string)
    await pool.query("insert into app.stocks (id, user_id, market, exchange, currency, ticker, name) select gen_random_uuid(), $1,'US','NASDAQ','USD','T'||g,'n' from generate_series(1,200) g", [id])
    await pool.query(
      `insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency)
       select $1, s.id, (array[${ids.map((x) => `'${x}'::uuid`).join(',')}])[1 + g % 10], 'buy', date '2020-01-01' + g, 1, 10 + g % 5, 'USD'
       from (select id from app.stocks where user_id = $1) s, generate_series(1, 100) g`,
      [id],
    )
    // Fill both caches the way the API does: through a write on each stock is too slow, so one SQL pass.
    await pool.query(
      `insert into app.portfolio_holdings (portfolio_id, stock_id, user_id, shares, average_cost, cost_currency)
       select portfolio_id, stock_id, user_id, sum(shares), 12, 'USD' from app.share_transactions where user_id=$1 group by 1,2,3`,
      [id],
    )
    const stocks: number[] = []
    const summaries: number[] = []
    for (let i = 0; i < 20; i++) {
      stocks.push(await timed(() => app.inject({ method: 'GET', url: '/stocks' }), [200]))
      summaries.push(await timed(() => app.inject({ method: 'GET', url: '/portfolios' }), [200]))
    }
    console.log(`GET /stocks p95 ${p95(stocks).toFixed(0)} ms, GET /portfolios p95 ${p95(summaries).toFixed(0)} ms`)
    expect(p95(stocks)).toBeLessThan(500)
    expect(p95(summaries)).toBeLessThan(200)
  })
})
