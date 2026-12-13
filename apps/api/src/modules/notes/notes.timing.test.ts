import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, type TestApp } from '../../../test/db.ts'

let t: TestApp
beforeAll(async () => {
  t = await buildTestApp()
})
afterAll(() => t.cleanup())

const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * 0.95) - 1] ?? Infinity
const text = (n: number) => Array.from({ length: Math.ceil(n / 8) }, (_, i) => `word${i % 97} `).join('').slice(0, n)
const doc = (s: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: s }] }] })

describe('stock notes latency against local Supabase', () => {
  it('TC-A-2814 search answers within 150 ms (p95) and TC-A-2815 writes within 500 ms (p95) at about 5,000 notes', async () => {
    const q = (sql: string, params: unknown[] = []) => t.handle.pool.query(sql, params)
    await q(
      `insert into app.stocks (id, user_id, market, exchange, currency, ticker, name) select gen_random_uuid(), $1, 'US', 'NASDAQ', 'USD', 'T' || g, 'Timing ' || g from generate_series(1, 50) g`,
      [t.userId],
    )
    const stocks = (await q('select id from app.stocks where user_id = $1 order by ticker', [t.userId])).rows.map((r) => r.id as string)
    const body = JSON.stringify(doc(text(2000)))
    await q(
      `insert into app.notes (user_id, stock_id, title, body, body_text, updated_at)
       select $1, (select (array_agg(id order by ticker))[1 + g % 50] from app.stocks where user_id = $1), 'Note ' || g, $2::jsonb, $3 || ' topic' || (g % 20), now() - g * interval '1 minute' from generate_series(1, 4900) g`,
      [t.userId, body, text(2000)],
    )
    const get = async (url: string) => {
      const start = performance.now()
      const res = await t.app.inject({ method: 'GET', url })
      expect(res.statusCode).toBe(200)
      return performance.now() - start
    }
    // a search for one topic matches about 5% of the notes; `q=word` matches every note, which is a list read (400 ms budget)
    const reads = { everything: [] as number[], search: [] as number[], miss: [] as number[], thai: [] as number[], filter: [] as number[], list: [] as number[] }
    for (let i = 0; i < 20; i++) {
      reads.search.push(await get(`/notes?q=topic${i}`))
      reads.miss.push(await get('/notes?q=zzzzqqqq'))
      reads.thai.push(await get(`/notes?q=${encodeURIComponent('กำไร')}`))
      reads.filter.push(await get(`/notes?stockId=${stocks[i]}`))
    }
    for (let i = 0; i < 10; i++) reads.everything.push(await get('/notes?q=word'))
    for (let i = 0; i < 10; i++) reads.list.push(await get('/notes'))
    const writes: number[] = []
    const first = await t.app.inject({ method: 'POST', url: `/stocks/${stocks[0]}/notes`, payload: { title: 'seed', body: doc('x') } })
    const id = first.json().id as string
    for (let i = 0; i < 20; i++) {
      const start = performance.now()
      const created = await t.app.inject({ method: 'POST', url: `/stocks/${stocks[1 + (i % 40)]}/notes`, payload: { title: `t${i}`, body: doc(text(2000)) } })
      writes.push(performance.now() - start)
      const s2 = performance.now()
      const patched = await t.app.inject({ method: 'PATCH', url: `/notes/${id}`, payload: { title: `p${i}`, body: doc(text(1500 + i)) } })
      writes.push(performance.now() - s2)
      expect([created.statusCode, patched.statusCode]).toEqual([201, 200])
    }
    const figures = Object.fromEntries(Object.entries(reads).map(([k, v]) => [k, Math.round(p95(v))]))
    console.log(`TC-A-2814/2864/2865 p95 ms`, JSON.stringify(figures), 'write', Math.round(p95(writes)))
    expect(p95(reads.search)).toBeLessThan(150)
    expect(p95(reads.miss)).toBeLessThan(150)
    expect(p95(reads.thai)).toBeLessThan(150)
    expect(p95(reads.filter)).toBeLessThan(150)
    expect(p95(reads.list)).toBeLessThan(400)
    expect(p95(reads.everything)).toBeLessThan(400)
    expect(p95(writes)).toBeLessThan(500)
  }, 120_000)
})
