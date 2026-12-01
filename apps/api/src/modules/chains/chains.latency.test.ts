import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, type TestApp } from '../../../test/db.ts'
import { joinChain } from '../../../test/chains.ts'
import { seedStock } from '../../../test/seed.ts'

let t: TestApp
beforeAll(async () => {
  t = await buildTestApp()
})
afterAll(() => t.cleanup())

const percentile = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.ceil((p / 100) * xs.length) - 1] ?? Infinity

describe('NFR-002 chain rename latency against local Supabase', () => {
  it('TC-U-923 (NFR-002) p95 of a rename over 200 stocks is under 500 ms', async () => {
    for (let i = 0; i < 200; i++) {
      const id = await seedStock(t.handle, t.userId, `CL${i}`)
      await joinChain(t.handle, t.userId, id, i % 2 ? 'Chain A' : 'chain a', null)
    }
    const times: number[] = []
    for (let i = 0; i < 30; i++) {
      const [from, to] = i % 2 ? ['Name B', 'Name A'] : [i === 0 ? 'chain a' : 'Name A', 'Name B']
      const start = performance.now()
      const res = await t.app.inject({ method: 'POST', url: '/chains/rename', payload: { from, to, merge: true } })
      times.push(performance.now() - start)
      expect(res.statusCode).toBe(200)
    }
    console.log(`NFR-002 chain rename: median ${percentile(times, 50).toFixed(1)} ms, p95 ${percentile(times, 95).toFixed(1)} ms, max ${Math.max(...times).toFixed(1)} ms`)
    expect(percentile(times, 95)).toBeLessThan(500)
  })

  it('TC-A-924 (NFR-002) p95 of 20 renames of 200 stocks and of 20 merges of 100 + 100 is under 500 ms', async () => {
    const { newUserId } = await import('../../../test/db.ts')
    const userId = newUserId()
    const app = await t.appFor(userId)
    for (let i = 0; i < 200; i++) {
      const id = await seedStock(t.handle, userId, `TL${i}`)
      await joinChain(t.handle, userId, id, ['AI & Semis', 'ai & semis', 'Ai & Semis'][i % 3] as string, null)
    }
    const send = async (payload: object) => {
      const start = performance.now()
      const res = await app.inject({ method: 'POST', url: '/chains/rename', payload })
      const ms = performance.now() - start
      expect(res.statusCode).toBe(200)
      return { ms, body: res.json() }
    }
    const renames: number[] = []
    let from = 'AI & Semis'
    for (let i = 0; i < 20; i++) {
      const to = i % 2 === 0 ? 'Name B' : 'Name A'
      const { ms, body } = await send({ from, to })
      renames.push(ms)
      expect(body.changed).toBe(200)
      from = to
    }
    // Merges: split the 200 stocks into two chains of 100, then merge them back, twenty times.
    const merges: number[] = []
    for (let i = 0; i < 20; i++) {
      // Two chains of 100 stocks each (set-based, so the timing is the rename's alone).
      await t.handle.pool.query('delete from app.chains where user_id = $1', [userId])
      await t.handle.pool.query("insert into app.chains (id, user_id, name, name_key, sort_order) values (gen_random_uuid(), $1, 'Left', 'left', 0), (gen_random_uuid(), $1, 'Right', 'right', 1)", [userId])
      await t.handle.pool.query(
        `insert into app.chain_stocks (chain_id, stock_id, user_id)
         select c.id, s.id, s.user_id from app.stocks s join app.chains c on c.user_id = s.user_id
         and c.name = case when (substring(s.ticker from 3))::int < 100 then 'Left' else 'Right' end where s.user_id = $1`,
        [userId],
      )
      const { ms, body } = await send({ from: 'Left', to: 'Right', merge: true })
      merges.push(ms)
      expect(body).toMatchObject({ changed: 100, merged: true })
    }
    console.log(
      `NFR-002 TC-A-924 rename of 200: median ${percentile(renames, 50).toFixed(1)} ms, p95 ${percentile(renames, 95).toFixed(1)} ms; ` +
        `merge 100+100: median ${percentile(merges, 50).toFixed(1)} ms, p95 ${percentile(merges, 95).toFixed(1)} ms`,
    )
    expect(percentile(renames, 95)).toBeLessThan(500)
    expect(percentile(merges, 95)).toBeLessThan(500)
  })
})
