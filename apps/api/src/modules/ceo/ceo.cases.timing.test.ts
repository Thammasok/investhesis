import type { InjectOptions } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { seedStock } from '../../../test/seed.ts'

// CEO Style T-007, the quiet pass: TC-A-2485 (writes with 40 rows on the stock) and TC-A-2486 (GET /stocks with the style).
let t: TestApp
beforeAll(async () => {
  t = await buildTestApp()
})
afterAll(() => t.cleanup())

const percentile = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.ceil((p / 100) * xs.length) - 1] ?? Infinity
const q = (text: string, params: unknown[] = []) => t.handle.pool.query(text, params)

describe('NFR-001 CEO style timing against local Supabase', () => {
  it('TC-A-2485 p95 of 100 POST, PATCH and DELETE+restore with 39 rows already on the stock is under 300 ms', async () => {
    const times: Record<string, number[]> = { POST: [], PATCH: [], DELETE: [], RESTORE: [] }
    const time = async (kind: string, req: InjectOptions) => {
      const start = performance.now()
      const res = await t.app.inject(req)
      times[kind]?.push(performance.now() - start)
      expect(res.statusCode).toBeLessThan(400)
      return res
    }
    const ids: [string, string][] = []
    for (let i = 0; i < 100; i++) {
      const s = await seedStock(t.handle, t.userId, `CT${i}`)
      await q(
        "insert into app.ceo_years (user_id, stock_id, year, ceo_name, style, note) select $1, $2, 1985 + g, repeat('n', 100), 'operator', repeat('x', 1000) from generate_series(0, 38) g",
        [t.userId, s],
      )
      const res = await time('POST', { method: 'POST', url: `/stocks/${s}/ceo-years`, payload: { year: 2024, ceoName: 'Jane Doe', style: 'turnaround', note: 'n' } })
      ids.push([s, res.json().id])
    }
    for (const [s, id] of ids) await time('PATCH', { method: 'PATCH', url: `/stocks/${s}/ceo-years/${id}`, payload: { ceoName: 'Renamed' } })
    for (const [s, id] of ids) {
      const del = await time('DELETE', { method: 'DELETE', url: `/stocks/${s}/ceo-years/${id}` })
      await time('RESTORE', { method: 'POST', url: `/stocks/${s}/ceo-years/restore`, payload: { entry: del.json().snapshot } })
    }
    for (const [label, xs] of Object.entries(times)) {
      console.log(`TC-A-2485 ceo ${label}: median ${percentile(xs, 50).toFixed(1)} ms, p95 ${percentile(xs, 95).toFixed(1)} ms, max ${Math.max(...xs).toFixed(1)} ms`)
      expect(percentile(xs, 95)).toBeLessThan(300)
    }
  }, 120_000)

  it('TC-A-2486 GET /stocks over 500 stocks and 2,000 CEO rows stays under the 500 ms limit and probes the index', async () => {
    const user = newUserId()
    const app = await t.appFor(user)
    await q(
      `insert into app.stocks (id, user_id, market, exchange, currency, ticker, name)
       select gen_random_uuid(), $1, 'US', 'NASDAQ', 'USD', 'GC' || g, 'Stock ' || g from generate_series(1, 500) g`,
      [user],
    )
    await q(
      `insert into app.ceo_years (user_id, stock_id, year, ceo_name, style)
       select $1, s.id, 2020 + y, 'Name', 'operator' from app.stocks s, generate_series(0, 3) y where s.user_id = $1`,
      [user],
    )
    await q('analyze app.ceo_years')
    expect((await q('select count(*)::int n from app.ceo_years where user_id = $1', [user])).rows[0].n).toBe(2000)
    await app.inject({ method: 'GET', url: '/stocks' })
    const times: number[] = []
    for (let i = 0; i < 50; i++) {
      const start = performance.now()
      const res = await app.inject({ method: 'GET', url: '/stocks' })
      times.push(performance.now() - start)
      expect(res.json().items).toHaveLength(500)
    }
    console.log(`TC-A-2486 GET /stocks (500 stocks, 2,000 CEO rows): median ${percentile(times, 50).toFixed(1)} ms, p95 ${percentile(times, 95).toFixed(1)} ms`)
    expect(percentile(times, 95)).toBeLessThan(500)

    const one = (await q('select id from app.stocks where user_id = $1 limit 1', [user])).rows[0].id
    const plan = (
      await q(
        `explain select cy.style from app.ceo_years cy where cy.stock_id = '${one}' and cy.user_id = '${user}' order by cy.year desc limit 1`,
      )
    ).rows
      .map((r) => r['QUERY PLAN'] as string)
      .join('\n')
    expect(plan).toMatch(/Index/)
    expect(plan).not.toMatch(/Seq Scan/)
  }, 120_000)
})
