import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, type TestApp } from '../../../test/db.ts'
import { doc, sizedDoc } from '../../../test/notes.ts'

let t: TestApp
let stocks: string[] = []
let noteIds: string[] = []
beforeAll(async () => {
  t = await buildTestApp()
  const q = (sql: string, params: unknown[] = []) => t.handle.pool.query(sql, params)
  await q(
    `insert into app.stocks (id, user_id, market, exchange, currency, ticker, name) select gen_random_uuid(), $1, 'US', 'NASDAQ', 'USD', 'C' || g, 'Cases ' || g from generate_series(1, 50) g`,
    [t.userId],
  )
  stocks = (await q('select id from app.stocks where user_id = $1 order by ticker', [t.userId])).rows.map((r) => r.id as string)
  const text = Array.from({ length: 250 }, (_, i) => `word${i % 97} `).join('').slice(0, 2000)
  // one of 20 topic words per note: a search for one topic matches about 5% of the notes, as a real search does
  await q(
    `insert into app.notes (user_id, stock_id, title, body, body_text, updated_at)
     select $1, (select (array_agg(id order by ticker))[1 + g % 50] from app.stocks where user_id = $1), 'Case ' || g, $2::jsonb, $3 || ' topic' || (g % 20), now() - g * interval '1 minute' from generate_series(1, 4900) g`,
    [t.userId, JSON.stringify(doc(text)), text],
  )
  noteIds = (await q('select id from app.notes where user_id = $1 order by updated_at desc limit 40', [t.userId])).rows.map((r) => r.id as string)
  await q('analyze app.notes')
}, 120_000)
afterAll(() => t.cleanup())

const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * 0.95) - 1] ?? Infinity
const timed = async (method: 'GET' | 'POST' | 'PATCH', url: string, payload?: unknown, want = 200) => {
  const start = performance.now()
  const res = await t.app.inject({ method, url, ...(payload !== undefined && { payload: payload as object }) })
  const ms = performance.now() - start
  expect([url, res.statusCode]).toEqual([url, want])
  return ms
}

describe('stock notes timing on about 5,000 notes (NT-C: 4,900 seeded, the limit is 5,000)', () => {
  it('TC-A-2864: the list is under 400 ms and one note under 100 ms (p95)', async () => {
    const list: number[] = []
    const one: number[] = []
    for (let i = 0; i < 20; i++) list.push(await timed('GET', '/notes'))
    for (let i = 0; i < 40; i++) one.push(await timed('GET', `/notes/${noteIds[i]}`))
    console.log('TC-A-2864 p95 ms', JSON.stringify({ list: Math.round(p95(list)), one: Math.round(p95(one)) }))
    expect(p95(list)).toBeLessThan(400)
    expect(p95(one)).toBeLessThan(100)
  })

  it('TC-A-2865: the stock filter is under 150 ms and the stock list of 100 notes under 200 ms (p95)', async () => {
    const filter: number[] = []
    const stockList: number[] = []
    for (let i = 0; i < 40; i++) filter.push(await timed('GET', `/notes?stockId=${stocks[i % 50]}`))
    for (let i = 0; i < 40; i++) stockList.push(await timed('GET', `/stocks/${stocks[i % 50]}/notes`))
    console.log('TC-A-2865 p95 ms', JSON.stringify({ filter: Math.round(p95(filter)), stockList: Math.round(p95(stockList)) }))
    expect(p95(filter)).toBeLessThan(150)
    expect(p95(stockList)).toBeLessThan(200)
  })

  it('TC-A-2866: searches are under 150 ms, the largest allowed writes under 500 ms, the list uses notes_user_order', async () => {
    const reads = { none: [] as number[], some: [] as number[], thai: [] as number[] }
    for (let i = 0; i < 20; i++) {
      reads.none.push(await timed('GET', '/notes?q=zzzzqqqq'))
      reads.some.push(await timed('GET', `/notes?q=topic${i}`))
      reads.thai.push(await timed('GET', `/notes?q=${encodeURIComponent('กำไรสุทธิ')}`))
    }
    // `q=word` matches every note, so it returns the whole list: it has the list budget, not the search budget
    const every: number[] = []
    for (let i = 0; i < 10; i++) every.push(await timed('GET', '/notes?q=word'))
    const big = sizedDoc(150_000)
    const writes: number[] = []
    const first = (await t.app.inject({ method: 'POST', url: `/stocks/${stocks[0]}/notes`, payload: { title: 'w', body: doc('x') } })).json().id as string
    for (let i = 0; i < 10; i++) {
      writes.push(await timed('POST', `/stocks/${stocks[1 + i]}/notes`, { title: `big ${i}`, body: big }, 201))
      writes.push(await timed('PATCH', `/notes/${first}`, { title: `p${i}`, body: i % 2 ? big : doc('y') }))
    }
    const figures = Object.fromEntries(Object.entries(reads).map(([k, v]) => [k, Math.round(p95(v))]))
    console.log('TC-A-2866 p95 ms', JSON.stringify(figures), 'writes', Math.round(p95(writes)))
    for (const v of Object.values(reads)) expect(p95(v)).toBeLessThan(150)
    expect(p95(every)).toBeLessThan(400)
    expect(p95(writes)).toBeLessThan(500)
    // At 4,900 rows the planner prefers a seq scan and a sort for a full list (cheaper than 4,900 index probes), so the
    // plan is read with seq scans, bitmap scans and sorts off: the index must be usable for the order the list asks for.
    const client = await t.handle.pool.connect()
    try {
      await client.query('begin')
      await client.query('set local enable_seqscan = off')
      await client.query('set local enable_bitmapscan = off')
      await client.query('set local enable_sort = off')
      const { rows } = await client.query(
        `explain select n.id from app.notes n where n.user_id = $1 order by n.pinned desc, n.updated_at desc, n.id desc`,
        [t.userId],
      )
      await client.query('rollback')
      expect(rows.map((r) => r['QUERY PLAN']).join('\n')).toContain('notes_user_order')
    } finally {
      client.release()
    }
  }, 120_000)
})
