import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { percentile, must } from '../../../test/chains.ts'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'

// Value chains v2.0 T-012: TC-A-1350 and TC-A-1351 (NFR-201: p95 under 500 ms on 200 chains, 500 stocks, 2,000 memberships).
let t: TestApp
beforeAll(async () => {
  t = await buildTestApp()
})
afterAll(() => t.cleanup())

const q = (text: string, params: unknown[] = []) => t.handle.pool.query(text, params)

/** VCM-C: 200 chains, 500 stocks, 2,000 memberships (4 per stock) for one user, written in a few statements. */
async function seedVcmC(userId: string) {
  await q(`insert into app.chains (id, user_id, name, name_key, sort_order) select gen_random_uuid(), $1, 'Chain ' || i, 'chain ' || i, i from generate_series(0, 199) i`, [userId])
  await q(`insert into app.stocks (id, user_id, market, exchange, currency, ticker, name) select gen_random_uuid(), $1, 'US', 'NYSE', 'USD', 'V' || i, 'Stock ' || i from generate_series(0, 499) i`, [userId])
  await q(
    `insert into app.chain_stocks (chain_id, stock_id, user_id, position)
     select c.id, s.id, $1, (array['Upstream','Midstream','Downstream',null])[1 + (s.n + k) % 4]
     from (select id, row_number() over (order by ticker) - 1 as n from app.stocks where user_id = $1) s
     cross join generate_series(0, 3) k
     join (select id, row_number() over (order by sort_order) - 1 as n from app.chains where user_id = $1) c on c.n = (s.n * 4 + k) % 200`,
    [userId],
  )
}

const p95s: number[] = []
async function measure(label: string, calls: number, run: (i: number) => Promise<{ statusCode: number }>, ok: number[] = [200, 201]) {
  for (let i = 0; i < 20; i++) await run(-1 - i) // warm-up
  const times: number[] = []
  for (let i = 0; i < calls; i++) {
    const start = performance.now()
    const res = await run(i)
    times.push(performance.now() - start)
    expect(ok).toContain(res.statusCode)
  }
  const p95 = percentile(times, 95)
  console.log(`NFR-201 ${label}: median ${percentile(times, 50).toFixed(1)} ms, p95 ${p95.toFixed(1)} ms, max ${Math.max(...times).toFixed(1)} ms`)
  p95s.push(p95)
  expect(p95).toBeLessThan(500)
  expect(Math.max(...times)).toBeLessThan(Math.max(2 * p95, 250))
}

describe('TC-A-1350 operation timing on VCM-C', () => {
  it('TC-A-1350 every chain operation has p95 under 500 ms on 200 chains and 2,000 memberships', async () => {
    const userId = newUserId()
    const app = await t.appFor(userId)
    await seedVcmC(userId)
    const chains = ((await app.inject({ url: '/chains' })).json().chains as { id: string }[])
    const stocks = ((await app.inject({ url: '/stocks' })).json().items as { id: string }[])
    const empty = chains.slice(150) // used for add and remove
    await q('delete from app.chain_stocks where chain_id = any($1)', [empty.map((c) => c.id)])

    // delete one chain below the limit so creates fit
    await app.inject({ method: 'DELETE', url: `/chains/${must(chains[0]).id}` })
    await measure('create then delete a chain', 100, async (i) => {
      const made = await app.inject({ method: 'POST', url: '/chains', payload: { name: `Timing ${i}` } })
      if (made.statusCode === 201) await app.inject({ method: 'DELETE', url: `/chains/${made.json().id}` })
      return made
    })
    await measure('rename a chain', 100, (i) => app.inject({ method: 'PATCH', url: `/chains/${must(chains[1]).id}`, payload: { name: `Renamed ${i}` } }))
    await measure('edit a description', 100, (i) => app.inject({ method: 'PATCH', url: `/chains/${must(chains[2]).id}`, payload: { description: `d${i}` } }))
    await measure('move a chain', 100, (i) => app.inject({ method: 'POST', url: `/chains/${must(chains[3]).id}/move`, payload: { direction: i % 2 ? 'up' : 'down' } }))
    await measure('delete and restore a chain of 20 members', 100, async (i) => {
      const target = must(chains[20 + (Math.abs(i) % 5)])
      const gone = await app.inject({ method: 'DELETE', url: `/chains/${target.id}` })
      if (gone.statusCode !== 200) return gone
      return app.inject({ method: 'POST', url: '/chains/restore', payload: gone.json() })
    })
    await measure('add 200 stocks in one call', 100, async (i) => {
      const target = must(empty[Math.abs(i) % empty.length])
      const res = await app.inject({ method: 'POST', url: `/chains/${target.id}/stocks`, payload: { stockIds: stocks.slice(0, 200).map((s) => s.id), position: 'Upstream' } })
      await app.inject({ method: 'POST', url: `/chains/${target.id}/stocks/remove`, payload: { stockIds: stocks.slice(0, 200).map((s) => s.id) } })
      return res
    })
    await measure('add, move and remove one stock', 100, async (i) => {
      const target = must(empty[0])
      const add = await app.inject({ method: 'POST', url: `/chains/${target.id}/stocks`, payload: { stockIds: [must(stocks[300 + (Math.abs(i) % 100)]).id], position: null } })
      const move = await app.inject({ method: 'PATCH', url: `/chains/${target.id}/stocks/${must(stocks[300 + (Math.abs(i) % 100)]).id}`, payload: { position: 'Upstream' } })
      await app.inject({ method: 'DELETE', url: `/chains/${target.id}/stocks/${must(stocks[300 + (Math.abs(i) % 100)]).id}` })
      return move.statusCode === 200 ? add : move
    })
    await measure('GET /chains', 100, () => app.inject({ url: '/chains' }))
    await measure('GET /stocks', 100, () => app.inject({ url: '/stocks' }))
    expect(p95s).toHaveLength(9)
    expect(p95s.every((p) => p < 500)).toBe(true)
  }, 300_000)
})

describe('TC-A-1351 merging two chains of 200 stocks', () => {
  it('TC-A-1351 a merge with 100 shared stocks moves the other 100, reports the overlap and is under 500 ms at p95', async () => {
    const times: number[] = []
    for (let run = 0; run < 30; run++) {
      const userId = newUserId()
      const app = await t.appFor(userId)
      const [a, b] = ['A', 'B'].map((n, i) => ({ n, order: i }))
      await q(`insert into app.chains (id, user_id, name, name_key, sort_order) select gen_random_uuid(), $1, 'M' || i, 'm' || i, i from generate_series(0, 1) i`, [userId])
      await q(`insert into app.stocks (id, user_id, market, exchange, currency, ticker, name) select gen_random_uuid(), $1, 'US', 'NYSE', 'USD', 'S' || i, 'S' || i from generate_series(0, 299) i`, [userId])
      await q(
        `insert into app.chain_stocks (chain_id, stock_id, user_id, position)
         select c.id, s.id, $1, case when c.name = 'M1' then 'Midstream' else 'Upstream' end
         from (select id, row_number() over (order by ticker) - 1 as n from app.stocks where user_id = $1) s
         join app.chains c on c.user_id = $1
         where (c.name = 'M0' and s.n < 200) or (c.name = 'M1' and s.n >= 100)`,
        [userId],
      )
      const ids = (await app.inject({ url: '/chains' })).json().chains as { id: string; name: string }[]
      const start = performance.now()
      const res = await app.inject({ method: 'PATCH', url: `/chains/${must(ids[0]).id}`, payload: { name: 'M1', merge: true } })
      times.push(performance.now() - start)
      expect(res.statusCode).toBe(200)
      expect(res.json().merged).toMatchObject({ moved: 100, overlap: 100 })
      const kept = (await q(`select count(*)::int as n from app.chain_stocks where chain_id = $1 and position = 'Midstream'`, [must(ids[1]).id])).rows[0].n
      expect(kept).toBe(200)
      void a
      void b
    }
    console.log(`NFR-201 merge 200+200: p95 ${percentile(times, 95).toFixed(1)} ms`)
    expect(percentile(times, 95)).toBeLessThan(500)
  }, 120_000)
})
