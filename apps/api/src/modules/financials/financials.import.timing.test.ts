import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { filePart, multipart } from '../../../test/multipart.ts'
import { seedStock } from '../../../test/seed.ts'

const dir = new URL('../../../../../packages/domain/src/fixtures/financials/', import.meta.url)
const names = ['ADBE_income_statement.json', 'ADBE_balance_sheet.json', 'ADBE_cash_flow.json']

let t: TestApp
const U = newUserId()
beforeAll(async () => {
  t = await buildTestApp(U)
})
afterAll(() => t.cleanup())

describe('financials import timing', () => {
  it('TC-U-2623 TC-A-2699 the preview of the three ADBE files answers in under 1 s (median of 5)', async () => {
    const s = await seedStock(t.handle, U, 'ADBE')
    const m = multipart(names.map((n) => filePart(readFileSync(new URL(n, dir), 'utf8'), n)))
    const run = async () => {
      const started = performance.now()
      const res = await t.app.inject({ method: 'POST', url: `/stocks/${s}/financials/import/preview`, payload: m.payload, headers: m.headers })
      expect(res.statusCode).toBe(200)
      return performance.now() - started
    }
    await run()
    const times = [await run(), await run(), await run(), await run(), await run()]
    const median = [...times].sort((a, b) => a - b)[2] as number
    console.log(`financials preview, 3 ADBE files: ${times.map((x) => x.toFixed(0)).join(', ')} ms, median ${median.toFixed(0)} ms`)
    expect(median).toBeLessThan(1000)
    expect(Math.max(...times)).toBeLessThan(1000)
  })
})
