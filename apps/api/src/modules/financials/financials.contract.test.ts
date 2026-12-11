import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { STARTER_TREES, STATEMENTS, readStatementJson } from '@investhesis/domain'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { previewOf } from '../../../test/financials.ts'
import { filePart } from '../../../test/multipart.ts'
import { seedStock } from '../../../test/seed.ts'

let t: TestApp
beforeAll(async () => {
  t = await buildTestApp(newUserId())
})
afterAll(() => t.cleanup())

const get = (url: string) => t.app.inject({ method: 'GET', url })

describe('financials templates and OpenAPI (TC-A-2690)', () => {
  it.each(STATEMENTS)('TC-A-2690 the %s templates: JSON with the starter tree and no values, CSV with a header and one row per starter item', async (statement) => {
    const json = await get(`/financials/template.json?statement=${statement}`)
    const csv = await get(`/financials/template.csv?statement=${statement}`)

    expect([json.statusCode, csv.statusCode]).toEqual([200, 200])
    expect(json.headers['content-disposition']).toBe(`attachment; filename="investhesis-financials-${statement}-template.json"`)
    expect(csv.headers['content-disposition']).toBe(`attachment; filename="investhesis-financials-${statement}-template.csv"`)
    const read = readStatementJson(json.body)
    expect(read.errors).toEqual([])
    expect(read.statement).toBe(statement)
    expect(read.trees[0]?.map((i) => i.key)).toEqual(STARTER_TREES[statement].map((i) => i.key))
    for (const frequency of Object.values(read.frequencies)) expect(frequency?.periods.every((p) => Object.keys(p.values).length === 0)).toBe(true)
    const lines = csv.body.replace('﻿', '').split('\r\n').filter(Boolean)
    expect(lines[0]).toBe('key,label,parent,TTM')
    expect(lines).toHaveLength(STARTER_TREES[statement].length + 1)
  })

  it('TC-A-2690 a bad statement is 400; both templates import with no values and no errors once the ticker is set', async () => {
    expect((await get('/financials/template.json?statement=equity')).statusCode).toBe(400)
    expect((await get('/financials/template.csv?statement=equity')).statusCode).toBe(400)
    // Pinned: a missing statement is the income template, not a 400.
    expect(readStatementJson((await get('/financials/template.json')).body).statement).toBe('income')

    const s = await seedStock(t.handle, t.userId, 'ADBE')
    const json = (await get('/financials/template.json?statement=balance')).body.replace('"TICKER"', '"ADBE"')
    const fromJson = (await previewOf(t.app, s, [filePart(json, 'template.json')])).json()
    expect([fromJson.errors, fromJson.files[0].errors, fromJson.totals.valuesAdded]).toEqual([[], [], 0])
    const csv = (await get('/financials/template.csv?statement=cashflow')).body
    const parts = [filePart(csv, 'template.csv'), { name: 'csv.0.statement', value: 'cashflow' }, { name: 'csv.0.frequency', value: 'annual' }]
    const fromCsv = (await previewOf(t.app, s, parts)).json()
    expect([fromCsv.errors, fromCsv.files[0].errors, fromCsv.totals.valuesAdded]).toEqual([[], [], 0])
  })

  it('TC-A-2690 /openapi.json lists the seven financials operations, the two templates and BackupV10', async () => {
    const doc = (await get('/openapi.json')).json()
    const ops: [string, string][] = [
      ['/stocks/{stockId}/financials', 'get'],
      ['/stocks/{stockId}/financials/periods', 'post'],
      ['/stocks/{stockId}/financials/periods/{periodId}', 'patch'],
      ['/stocks/{stockId}/financials/periods/{periodId}', 'delete'],
      ['/stocks/{stockId}/financials/periods/restore', 'post'],
      ['/stocks/{stockId}/financials/import/preview', 'post'],
      ['/stocks/{stockId}/financials/import', 'post'],
      ['/financials/template.json', 'get'],
      ['/financials/template.csv', 'get'],
    ]
    for (const [path, method] of ops) expect(doc.paths[path]?.[method]?.security, `${method} ${path}`).toEqual([{ bearerAuth: [] }])
    expect(doc.paths['/stocks/{stockId}/financials/import/preview'].post.responses['200']).toBeDefined()
    type Schema = { $ref?: string; properties: Record<string, Schema>; const?: unknown; enum?: unknown[] }
    const resolve = (schema: Schema): Schema => (schema.$ref ? doc.components.schemas[schema.$ref.split('/').pop() as string] : schema)
    const backup = resolve(doc.paths['/exports/backup.json'].get.responses['200'].content['application/json'].schema)
    expect(Object.keys(backup.properties)).toEqual(expect.arrayContaining(['financials', 'formatVersion']))
    const version = resolve(backup.properties['formatVersion'] as Schema)
    expect(version.const ?? version.enum?.[0]).toBe(10)
    expect(Object.keys(resolve(backup.properties['financials'] as Schema).properties)).toEqual(['lineItems', 'periods'])
  })
})
