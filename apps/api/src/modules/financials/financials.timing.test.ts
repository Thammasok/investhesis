import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, type TestApp } from '../../../test/db.ts'
import { seedFinC } from '../../../test/financials.ts'
import { seedStock } from '../../../test/seed.ts'

let t: TestApp
beforeAll(async () => {
  t = await buildTestApp()
})
afterAll(() => t.cleanup())

const percentile = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.ceil((p / 100) * xs.length) - 1] ?? Infinity

describe('NFR-001 financials read against local Supabase (quiet pass)', () => {
  it('TC-A-2699 p95 of 30 reads of dataset FIN-C (120 items, 10A + 20Q + TTM, three statements) is under 300 ms and the body under 1 MB', async () => {
    const s = await seedStock(t.handle, t.userId, 'FINC')
    await seedFinC(t.handle, t.userId, s)
    const read = () => t.app.inject({ method: 'GET', url: `/stocks/${s}/financials` })
    const first = await read()
    expect(first.statusCode).toBe(200)
    const times: number[] = []
    for (let i = 0; i < 30; i++) {
      const start = performance.now()
      const res = await read()
      times.push(performance.now() - start)
      expect(res.statusCode).toBe(200)
    }
    const size = Buffer.byteLength(first.payload)
    type Block = { values: Record<string, (string | null)[]> }
    const statements = Object.values(first.json().statements) as { annual: Block; quarterly: Block }[]
    const values = statements.flatMap((st) => [st.annual, st.quarterly]).flatMap((b) => Object.values(b.values)).flat().filter((v) => v !== null).length
    console.log(`NFR-001 financials read (${values} values, ${(size / 1024).toFixed(0)} KB): median ${percentile(times, 50).toFixed(1)} ms, p95 ${percentile(times, 95).toFixed(1)} ms, max ${Math.max(...times).toFixed(1)} ms`)
    expect(values).toBeGreaterThan(9000)
    expect(size).toBeLessThan(1024 * 1024)
    expect(percentile(times, 95)).toBeLessThan(300)
  })
})
