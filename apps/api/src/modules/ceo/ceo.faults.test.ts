import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { REDACT_PATHS } from '../../lib/logger.ts'
import { buildApp } from '../../app.ts'
import { loadConfig } from '../../config/env.ts'
import { baseEnv } from '../../../test/env.ts'
import { buildTestApp, type TestApp } from '../../../test/db.ts'
import { seedStock } from '../../../test/seed.ts'
import { filePart, multipart } from '../../../test/multipart.ts'

// CEO Style T-007: TC-A-2481 (no text in logs, any failure) and TC-A-2483 (a failing write leaves no partial row).
type Fault = 'generic' | 'check' | 'after-write' | undefined
const fault = vi.hoisted(() => ({ on: undefined as Fault, onlyRestore: false }))
vi.mock('./ceo.repository.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('./ceo.repository.ts')>()
  const boom = (): never => {
    if (fault.on === 'check') {
      // What Drizzle throws: a wrapper whose message lists the query parameters, around the Postgres error.
      const pg = Object.assign(new Error('new row violates check constraint'), { code: '23514', severity: 'ERROR', detail: 'Failing row contains (SENTINEL-CEO-NAME, SENTINEL-CEO-NOTE).' })
      throw new Error('Failed query: insert into app.ceo_years params: 2024,SENTINEL-CEO-NAME,SENTINEL-CEO-NOTE', { cause: pg })
    }
    throw new Error('generic failure')
  }
  return {
    ...real,
    insertCeoYear: (...a: Parameters<typeof real.insertCeoYear>) => (fault.on ? boom() : real.insertCeoYear(...a)),
    updateCeoYear: (...a: Parameters<typeof real.updateCeoYear>) => (fault.on ? boom() : real.updateCeoYear(...a)),
    deleteCeoYear: (...a: Parameters<typeof real.deleteCeoYear>) => (fault.on ? boom() : real.deleteCeoYear(...a)),
  }
})

const logs: string[] = []
let t: TestApp
beforeAll(async () => {
  t = await buildTestApp(undefined, { logStream: { write: (line: string) => void logs.push(line) } })
})
afterAll(() => t.cleanup())

const S1 = 'SENTINEL-CEO-NAME'
const S2 = 'SENTINEL-CEO-NOTE'
const call = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: unknown) =>
  t.app.inject({ method, url, ...(payload !== undefined && { payload: payload as object }) })
const rowsOf = async (stockId: string) => (await t.handle.pool.query('select id, updated_at from app.ceo_years where stock_id = $1 order by year', [stockId])).rows

describe('ceo logs and failures', () => {
  it('TC-A-2481 no sentinel, body or pg detail is logged for writes, an import and forced failures; the keys are redacted', async () => {
    const s = await seedStock(t.handle, t.userId, 'CF2481')
    logs.length = 0
    const body = { year: 2024, ceoName: S1, style: 'operator', note: S2 }
    const created = await call('POST', `/stocks/${s}/ceo-years`, body)
    const patched = await call('PATCH', `/stocks/${s}/ceo-years/${created.json().id}`, { note: `${S2}!` })
    const deleted = await call('DELETE', `/stocks/${s}/ceo-years/${created.json().id}`)
    const restored = await call('POST', `/stocks/${s}/ceo-years/restore`, { entry: deleted.json().snapshot })
    const csv = `market,ticker,name,exchange,ceo_style\r\nUS,CF2481I,Imported,NASDAQ,${S1}\r\n`
    const imported = await t.app.inject({ method: 'POST', url: '/imports', ...multipart([{ name: 'duplicateMode', value: 'skip' }, filePart(csv, 'x.csv')]) })
    expect([created, patched, deleted, restored].map((r) => r.statusCode)).toEqual([201, 200, 200, 201])
    expect(imported.statusCode).toBeLessThan(500)

    const failures = []
    for (const mode of ['check', 'generic'] as const) {
      fault.on = mode
      failures.push(
        await call('POST', `/stocks/${s}/ceo-years`, { ...body, year: 2023 }),
        await call('PATCH', `/stocks/${s}/ceo-years/${created.json().id}`, { ceoName: `${S1} x` }),
        await call('DELETE', `/stocks/${s}/ceo-years/${created.json().id}`),
        await call('POST', `/stocks/${s}/ceo-years/restore`, { entry: { ...deleted.json().snapshot, id: '0192f0a0-0000-7000-8000-0000000024f1', year: 2001 } }),
      )
      fault.on = undefined
    }
    for (const res of failures) {
      expect(res.statusCode).toBe(500)
      expect(res.payload).not.toContain('SENTINEL')
      expect(res.json().requestId).toBeTruthy()
    }
    const text = logs.join('\n')
    expect(text).not.toContain('SENTINEL')
    expect(text).not.toContain('Failing row contains')
    expect(REDACT_PATHS).toEqual(expect.arrayContaining(['ceoName', 'note', '*.ceoName', '*.note']))
  })

  it('TC-A-2483 a failing write leaves no partial row and no updated_at change; a down database is 503', async () => {
    const s = await seedStock(t.handle, t.userId, 'CF2483')
    const row = (await call('POST', `/stocks/${s}/ceo-years`, { year: 2022, ceoName: 'Jane', style: 'other' })).json()
    const before = await rowsOf(s)
    fault.on = 'generic'
    const create = await call('POST', `/stocks/${s}/ceo-years`, { year: 2023, ceoName: 'A', style: 'other' })
    const patch = await call('PATCH', `/stocks/${s}/ceo-years/${row.id}`, { ceoName: 'Changed' })
    const del = await call('DELETE', `/stocks/${s}/ceo-years/${row.id}`)
    const restore = await call('POST', `/stocks/${s}/ceo-years/restore`, { entry: { ...row, id: '0192f0a0-0000-7000-8000-0000000024f2', year: 2000 } })
    fault.on = undefined
    for (const res of [create, patch, del, restore]) expect([500, 503]).toContain(res.statusCode)
    expect(await rowsOf(s)).toEqual(before)
    const listed = (await call('GET', `/stocks/${s}/ceo-years`)).json().items
    expect(listed).toEqual([row])

    const config = loadConfig({ ...baseEnv })
    const down = await buildApp({ config, resolveIdentity: async () => ({ userId: t.userId, email: undefined, displayName: undefined }), logStream: { write() {} } })
    const res = await down.inject({ method: 'POST', url: `/stocks/${s}/ceo-years`, payload: { year: 2023, ceoName: 'A', style: 'other' } })
    await down.close()
    expect([res.statusCode, res.json().code]).toEqual([503, 'db_unavailable'])
    expect(await rowsOf(s)).toEqual(before)
  })
})
