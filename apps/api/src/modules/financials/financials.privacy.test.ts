import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { seedStock } from '../../../test/seed.ts'
import { financialsRepo, type FinancialsRepo } from './financials.service.ts'

const fault = { on: undefined as undefined | 'check' | 'values' }
const repoFaults: Partial<FinancialsRepo> = {
  insertPeriod: (...a: Parameters<FinancialsRepo['insertPeriod']>) => {
    if (fault.on === 'check') {
      const pg = Object.assign(new Error('new row violates check constraint'), { code: '23514', severity: 'ERROR', detail: 'Failing row contains (SENTINELROW, 777777777.1234).' })
      throw new Error('Failed query: insert into app.financial_periods params: SENTINELROW', { cause: pg })
    }
    return financialsRepo.insertPeriod(...a)
  },
  upsertValues: (...a: Parameters<FinancialsRepo['upsertValues']>) => {
    if (fault.on === 'values') throw new Error('generic failure')
    return financialsRepo.upsertValues(...a)
  },
}

const logs: string[] = []
let t: TestApp
beforeAll(async () => {
  t = await buildTestApp(newUserId(), { logStream: { write: (line: string) => void logs.push(line) }, financialsRepo: repoFaults })
})
afterAll(() => t.cleanup())

const call = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: unknown) =>
  t.app.inject({ method, url, ...(payload !== undefined && { payload: payload as object }) })

describe('financials logs and failures', () => {
  it('TC-U-2622 no value, label or note reaches a log line, including on forced database errors', async () => {
    const s = await seedStock(t.handle, t.userId, 'FP2622')
    const body = { statement: 'income', frequency: 'annual', ttm: false, periodEnd: '2025-11-30', fiscalLabel: 'SENTINELROW', sourceNote: 'SENTINELNOTE', retrievedAt: '2026-12-01T00:00:00Z', values: { totalRevenue: '777777777.1234' } }
    logs.length = 0
    const created = await call('POST', `/stocks/${s}/financials/periods`, body)
    const url = `/stocks/${s}/financials/periods/${created.json().id}`
    const patched = await call('PATCH', url, { fiscalLabel: 'SENTINELROW 2', values: { totalRevenue: '777777777.1235' } })
    const read = await call('GET', `/stocks/${s}/financials`)
    const deleted = await call('DELETE', url)
    const restored = await call('POST', `/stocks/${s}/financials/periods/restore`, { entry: deleted.json().snapshot })
    const refused = await call('POST', `/stocks/${s}/financials/periods`, { ...body, values: { notAThing: '777777777.1234' } })
    const clash = await call('POST', `/stocks/${s}/financials/periods`, body)
    fault.on = 'check'
    const violated = await call('POST', `/stocks/${s}/financials/periods`, { ...body, periodEnd: '2024-11-30' })
    fault.on = undefined

    expect([created, patched, read, deleted, restored, refused, clash, violated].map((r) => r.statusCode)).toEqual([201, 200, 200, 200, 201, 400, 409, 500])
    const text = logs.join('\n')
    for (const sentinel of ['777777777', 'SENTINELROW', 'SENTINELNOTE']) expect(text).not.toContain(sentinel)
    expect(violated.payload).not.toMatch(/SENTINEL|777777777/)
    expect(text).toContain('23514')
  })

  it('a failure after the period insert leaves no period, value or new item', async () => {
    const s = await seedStock(t.handle, t.userId, 'FP2622B')
    fault.on = 'values'
    const res = await call('POST', `/stocks/${s}/financials/periods`, { statement: 'income', frequency: 'annual', ttm: false, periodEnd: '2025-11-30', values: { totalRevenue: '1' } })
    fault.on = undefined
    expect(res.statusCode).toBe(500)
    for (const table of ['financial_line_items', 'financial_periods']) {
      expect((await t.handle.pool.query(`select count(*)::int n from app.${table} where stock_id = $1`, [s])).rows).toEqual([{ n: 0 }])
    }
  })
})
