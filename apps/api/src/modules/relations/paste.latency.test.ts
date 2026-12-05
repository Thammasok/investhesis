import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { seedStock } from '../../../test/seed.ts'

let t: TestApp
beforeAll(async () => {
  t = await buildTestApp()
})
afterAll(() => t.cleanup())

describe('paste latency', () => {
  it('TC-U-1542 saving a paste of 200 entries answers within 1 s (p95 of 10 runs, logged)', async () => {
    // 150 suppliers (the per-party limit) and 50 tier-2 entries that supply the first of them.
    const text = JSON.stringify({
      suppliers: Array.from({ length: 150 }, (_, i) => ({ name: `Supplier ${i}`, ticker: `S${i}`, role: 'Parts', criticality: 'medium' })),
      tier2_suppliers: Array.from({ length: 50 }, (_, i) => ({ name: `Tier2 ${i}`, ticker: `T${i}`, relation: 'sells to Supplier 0' })),
      edges_to_watch: ['one', 'two'],
    })
    const times: number[] = []
    for (let run = 0; run < 10; run++) {
      const userId = newUserId()
      const app = await t.appFor(userId)
      const stock = await seedStock(t.handle, userId, 'NVDA')
      const choices = Array.from({ length: 200 }, (_, index) => ({ index, include: true, ...(index >= 150 && { tier2Customers: ['entry:0'] }) }))
      const started = performance.now()
      const res = await app.inject({ method: 'POST', url: `/stocks/${stock}/relations/paste`, payload: { text, choices, includeWatchPoints: true } })
      times.push(performance.now() - started)
      expect(res.statusCode).toBe(201)
      expect(res.json()).toMatchObject({ added: 200, companiesCreated: 200, watchPointsAdded: 2, skipped: 0 })
    }
    times.sort((a, b) => a - b)
    const p95 = times[Math.ceil(times.length * 0.95) - 1] ?? Infinity
    console.log(`paste of 200 entries: p95 ${p95.toFixed(0)} ms (median ${times[5]?.toFixed(0)} ms)`)
    expect(p95).toBeLessThan(1000)
  }, 60_000)
})
