import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, type TestApp } from '../../../test/db.ts'

let t: TestApp
beforeAll(async () => {
  t = await buildTestApp()
})
afterAll(() => t.cleanup())

const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * 0.95) - 1] ?? Infinity

describe('NFR-301 relations latency against local Supabase', () => {
  it('TC-A-1546 reads and single writes answer within 300 ms at 500 stocks, 500 companies and 2,000 relations', async () => {
    const userId = t.userId
    const q = (text: string, params: unknown[] = []) => t.handle.pool.query(text, params)
    await q(
      `insert into app.stocks (id, user_id, market, exchange, currency, ticker, name) select gen_random_uuid(), $1, 'US', 'NASDAQ', 'USD', 'S' || g, 'Stock ' || g from generate_series(1, 500) g`,
      [userId],
    )
    await q(`insert into app.outside_companies (id, user_id, name, name_key) select gen_random_uuid(), $1, 'Company ' || g, 'company ' || g from generate_series(1, 500) g`, [userId])
    const stocks = (await q('select id from app.stocks where user_id = $1 order by ticker', [userId])).rows.map((r) => r.id as string)
    const companies = (await q('select id from app.outside_companies where user_id = $1 order by name_key', [userId])).rows.map((r) => r.id as string)
    const hub = stocks[0] as string
    // The hub has 100 direct relations (50 suppliers, 50 customers); the rest spread over other stocks.
    for (let i = 0; i < 100; i++) {
      await q(`insert into app.stock_relations (id, user_id, kind, ${i < 50 ? 'from_company_id, to_stock_id' : 'from_stock_id, to_company_id'}) values (gen_random_uuid(), $1, 'supplies', $2, $3)`, [
        userId,
        ...(i < 50 ? [companies[i], hub] : [hub, companies[i]]),
      ])
    }
    await q(
      `insert into app.stock_relations (id, user_id, kind, from_company_id, to_stock_id) select gen_random_uuid(), $1, 'supplies', $2::uuid, s.id from unnest($3::uuid[]) s(id) limit 1900`,
      [userId, companies[100], stocks.slice(1, 500)],
    )
    await q(
      `insert into app.stock_relations (id, user_id, kind, from_stock_id, to_stock_id) select gen_random_uuid(), $1, 'supplies', a.id, b.id from unnest($2::uuid[]) with ordinality a(id, n) join unnest($2::uuid[]) with ordinality b(id, n) on b.n = a.n % 499 + 2 where a.n > 1 limit 1800`,
      [userId, stocks],
    )

    const post = async (body: object) => t.app.inject({ method: 'POST', url: '/relations', payload: body })
    const times: Record<string, number[]> = { read: [], add: [], edit: [], delete: [], restore: [] }
    const timed = async <T>(kind: string, run: () => Promise<T>): Promise<T> => {
      const start = performance.now()
      const out = await run()
      times[kind]?.push(performance.now() - start)
      return out
    }
    for (let i = 0; i < 30; i++) {
      await timed('read', () => t.app.inject({ method: 'GET', url: `/stocks/${hub}/relations` }))
      const added = await timed('add', () => post({ kind: 'supplies', from: { stockId: stocks[1 + i] }, to: { companyId: companies[200 + i] } }))
      const id = added.json().relation.id as string
      await timed('edit', () => t.app.inject({ method: 'PATCH', url: `/relations/${id}`, payload: { note: `n${i}` } }))
      const deleted = await timed('delete', () => t.app.inject({ method: 'DELETE', url: `/relations/${id}` }))
      await timed('restore', () => t.app.inject({ method: 'POST', url: '/relations/restore', payload: { snapshot: deleted.json().snapshot } }))
    }
    for (const [kind, xs] of Object.entries(times)) {
      console.log(`NFR-301 relations ${kind}: p95 ${p95(xs).toFixed(1)} ms over ${xs.length}`)
      expect(p95(xs) < 300, `${kind} p95 ${p95(xs).toFixed(1)} ms`).toBe(true)
    }
  }, 120_000)
})
