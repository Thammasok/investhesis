import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { REDACT_PATHS } from '../../lib/logger.ts'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { confirmOf, previewOf, statementJson } from '../../../test/financials.ts'
import { filePart } from '../../../test/multipart.ts'
import { seedStock } from '../../../test/seed.ts'
import { financialsRepo, type FinancialsRepo } from './financials.service.ts'

// Sentinels the logs must never show: a label, a value, a fiscal label, a source note, a file name, a file body and a bad file's text.
const S = { label: 'SENT-LABEL-2691', value: '314159265.3589', fiscal: 'SENT-FISCAL', note: 'SENT-NOTE-2691', file: 'SENT-FILE-NAME-2691', body: 'SENT-BODY-2691', bad: 'SENT-BADTEXT-2691' }
const fault = { on: false }
const faults: Partial<FinancialsRepo> = {
  upsertValues: (...a: Parameters<FinancialsRepo['upsertValues']>) => {
    if (fault.on) throw new Error(`Failed query: insert into app.financial_values params: ${S.value} ${S.label}`, { cause: Object.assign(new Error('check'), { code: '23514', severity: 'ERROR', detail: `Failing row contains (${S.value}, ${S.label}).` }) })
    return financialsRepo.upsertValues(...a)
  },
}

const logs: string[] = []
let t: TestApp
beforeAll(async () => {
  t = await buildTestApp(newUserId(), { logStream: { write: (line: string) => void logs.push(line) }, financialsRepo: faults, now: () => new Date('2026-12-11T00:00:00Z') })
})
afterAll(() => t.cleanup())

const sentinelFile = () =>
  filePart(
    statementJson({
      ticker: 'ADBE',
      statement: 'Income Statement',
      extra: { source: S.note, note: S.body, retrievedAt: '2026-12-11T01:00:00Z' },
      annual: { periods: ['TTM', '2025-11-30'], items: [{ key: 'totalRevenue', label: S.label, values: { TTM: S.value, '2025-11-30': 1 } }] },
    }),
    `${S.file}.json`,
  )

describe('financials logs (TC-A-2691)', () => {
  it('TC-A-2691 SECRET_KEYS redact the values, value, label, fiscalLabel and sourceNote fields at every depth', () => {
    for (const key of ['values', 'value', 'label', 'fiscalLabel', 'sourceNote']) {
      expect(REDACT_PATHS).toEqual(expect.arrayContaining([key, `*.${key}`, `*.*.${key}`]))
    }
  })

  it('TC-A-2691 no sentinel reaches a log line on any route, success or failure', async () => {
    const s = await seedStock(t.handle, t.userId, 'ADBE')
    const other = await seedStock(t.handle, newUserId(), 'ADBE')
    logs.length = 0
    const periods = `/stocks/${s}/financials/periods`
    const body = { statement: 'income', frequency: 'annual', ttm: false, periodEnd: '2025-11-30', fiscalLabel: S.fiscal, sourceNote: S.note, retrievedAt: '2026-12-01T00:00:00Z', values: { totalRevenue: S.value } }
    const results = []

    results.push(await previewOf(t.app, s, [sentinelFile()]))
    results.push(await confirmOf(t.app, s, [sentinelFile()]))
    results.push(await previewOf(t.app, s, [filePart(`{ "ticker": "${S.bad}", ,}`, `${S.file}.json`)]))
    results.push(await confirmOf(t.app, s, [filePart(`{ "ticker": "ADBE", "statement": "${S.bad}" }`, `${S.file}.json`)]))
    results.push(await previewOf(t.app, s, [filePart(Buffer.from(`${S.bad}`.padEnd(1_048_577, ' ')), `${S.file}.json`)]))
    results.push(await previewOf(t.app, other, [sentinelFile()]))
    results.push(await previewOf(t.app, s, [sentinelFile(), sentinelFile(), sentinelFile(), sentinelFile()]))
    const created = await t.app.inject({ method: 'POST', url: periods, payload: { ...body, periodEnd: '2024-11-30' } })
    results.push(created)
    results.push(await t.app.inject({ method: 'POST', url: periods, payload: { ...body, periodEnd: '2024-11-30' } }))
    results.push(await t.app.inject({ method: 'POST', url: periods, payload: { ...body, values: { [S.label]: S.value } } }))
    results.push(await t.app.inject({ method: 'GET', url: `/stocks/${s}/financials` }))
    results.push(await t.app.inject({ method: 'PATCH', url: `${periods}/${created.json().id}`, payload: { fiscalLabel: S.fiscal, values: { totalRevenue: "314159265.3588" } } }))
    const deleted = await t.app.inject({ method: 'DELETE', url: `${periods}/${created.json().id}` })
    results.push(deleted)
    results.push(await t.app.inject({ method: 'POST', url: `${periods}/restore`, payload: { entry: deleted.json().snapshot } }))
    results.push(await t.app.inject({ method: 'GET', url: `/stocks/${other}/financials` }))
    fault.on = true
    const crashed = await t.app.inject({ method: 'POST', url: periods, payload: { ...body, periodEnd: '2020-11-30' } })
    const crashedImport = await confirmOf(t.app, s, [sentinelFile()])
    fault.on = false
    results.push(crashed, crashedImport)
    results.push(await t.app.inject({ method: 'GET', url: '/exports/backup.json' }))

    expect(results.map((r) => r.statusCode)).toEqual([200, 200, 422, 422, 413, 404, 400, 201, 409, 400, 200, 200, 200, 201, 404, 500, 500, 200])
    const text = logs.join('\n')
    for (const [name, sentinel] of Object.entries(S)) expect([name, text.includes(sentinel)]).toEqual([name, false])
    expect(text).not.toContain('314159265')
    const failed = [...results.slice(0, 7), crashed, crashedImport].filter((r) => r.statusCode >= 400)
    for (const r of failed) for (const sentinel of [S.bad, S.body]) expect(r.payload).not.toContain(sentinel)
    expect(logs.length).toBeGreaterThan(0)
  })
})
