import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { fundFor, seedStock } from '../../../test/seed.ts'

// Portfolio currency v1.1 T-008: TC-A-2028, p95 of a trade add and a portfolio patch with 50 portfolios (the cap; the plan said 100). Quiet timing pass.
let t: TestApp
beforeAll(async () => {
  t = await buildTestApp(undefined, { now: () => new Date('2026-12-05T11:00:00Z') })
})
afterAll(() => t.cleanup())
const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * 0.95) - 1] as number

describe('portfolio currency timing', () => {
  it('TC-A-2028 p95 of trade add and portfolio patch with 50 portfolios stays under 500 ms', async () => {
    const id = newUserId()
    const app = await t.appFor(id)
    const ids: string[] = []
    for (let i = 0; i < 50; i++) ids.push((await app.inject({ method: 'POST', url: '/portfolios', payload: { name: `P${i}`, currency: i % 2 ? 'USD' : 'THB' } })).json().id)
    await fundFor(t.handle, id, ids[1] as string, 'USD', '99999999999999')
    const add: number[] = []
    const patch: number[] = []
    for (let i = 0; i < 20; i++) {
      const s = await seedStock(t.handle, id, `TM${i}`)
      let t0 = performance.now()
      const res = await app.inject({ method: 'POST', url: `/stocks/${s}/transactions`, payload: { type: 'buy', date: '2026-12-01', shares: '1', price: '1', portfolioId: ids[1] } })
      add.push(performance.now() - t0)
      expect(res.statusCode).toBe(201)
      t0 = performance.now()
      const upd = await app.inject({ method: 'PATCH', url: `/portfolios/${ids[2]}`, payload: { currency: i % 2 ? 'USD' : 'THB' } })
      patch.push(performance.now() - t0)
      expect(upd.statusCode).toBe(200)
    }
    console.log(`portfolio currency p95 (ms): ${JSON.stringify({ add: p95(add), patch: p95(patch) })}`)
    expect(p95(add)).toBeLessThan(500)
    expect(p95(patch)).toBeLessThan(500)
  })
})
