import type { InjectOptions } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, type TestApp } from '../../../test/db.ts'
import { seedStock } from '../../../test/seed.ts'

let t: TestApp
beforeAll(async () => {
  t = await buildTestApp()
})
afterAll(() => t.cleanup())

const percentile = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.ceil((p / 100) * xs.length) - 1] ?? Infinity

describe('NFR-001 ceo years latency against local Supabase', () => {
  it('TC-U-2416 p95 of POST, PATCH and DELETE with 40 rows is under 300 ms', async () => {
    const s = await seedStock(t.handle, t.userId, 'CYLAT')
    const times: Record<string, number[]> = { POST: [], PATCH: [], DELETE: [], GET: [] }
    const run = async (kind: string, req: InjectOptions) => {
      const start = performance.now()
      const res = await t.app.inject(req)
      ;(times[kind] ??= []).push(performance.now() - start)
      expect(res.statusCode).toBeLessThan(400)
      return res
    }
    const ids: string[] = []
    for (let i = 0; i < 40; i++) {
      const res = await run('POST', { method: 'POST', url: `/stocks/${s}/ceo-years`, payload: { year: 1985 + i, ceoName: 'Jane Doe', style: 'operator', note: 'n'.repeat(1000) } })
      ids.push(res.json().id)
    }
    for (let i = 0; i < 40; i++) await run('PATCH', { method: 'PATCH', url: `/stocks/${s}/ceo-years/${ids[i]}`, payload: { ceoName: `Name ${i}` } })
    for (let i = 0; i < 40; i++) await run('GET', { method: 'GET', url: `/stocks/${s}/ceo-years` })
    for (let i = 0; i < 40; i++) await run('DELETE', { method: 'DELETE', url: `/stocks/${s}/ceo-years/${ids[i]}` })
    for (const [label, xs] of Object.entries(times)) {
      console.log(`NFR-001 ceo ${label}: median ${percentile(xs, 50).toFixed(1)} ms, p95 ${percentile(xs, 95).toFixed(1)} ms, max ${Math.max(...xs).toFixed(1)} ms`)
      expect(percentile(xs, 95)).toBeLessThan(300)
    }
  })
})
