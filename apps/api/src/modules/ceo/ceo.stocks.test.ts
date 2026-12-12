import type { FastifyInstance } from 'fastify'
import { BackupV11, EXPORT_COLUMNS } from '@investhesis/domain'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { seedStock } from '../../../test/seed.ts'
import { filePart, multipart } from '../../../test/multipart.ts'

let t: TestApp
const U = newUserId()

beforeAll(async () => {
  t = await buildTestApp(U)
})
afterAll(() => t.cleanup())

const call = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: unknown, app: FastifyInstance = t.app) =>
  app.inject({ method, url, ...(payload !== undefined && { payload: payload as object }) })
const year = (stockId: string, y: number, style: string) => call('POST', `/stocks/${stockId}/ceo-years`, { year: y, ceoName: 'Jane Doe', style })

describe('ceoStyle on stocks, exports and imports', () => {
  it('TC-U-2420 ceoStyle is the latest year\'s style and follows adds and deletes', async () => {
    const s = await seedStock(t.handle, U, 'CS2420')
    expect((await call('GET', `/stocks/${s}`)).json().ceoStyle).toBeNull()
    await year(s, 2021, 'founder_led')
    const late = (await year(s, 2024, 'turnaround')).json()
    expect((await call('GET', `/stocks/${s}`)).json().ceoStyle).toBe('turnaround')
    const listed = (await call('GET', '/stocks')).json().items ?? (await call('GET', '/stocks')).json()
    expect((listed as { id: string; ceoStyle: string }[]).find((x) => x.id === s)?.ceoStyle).toBe('turnaround')
    await call('DELETE', `/stocks/${s}/ceo-years/${late.id}`)
    expect((await call('GET', `/stocks/${s}`)).json().ceoStyle).toBe('founder_led')
  })

  it('TC-U-2421 ceoStyle is refused as an unknown key on POST and PATCH /stocks', async () => {
    const s = await seedStock(t.handle, U, 'CS2421')
    const patch = await call('PATCH', `/stocks/${s}`, { ceoStyle: 'operator' })
    expect(patch.statusCode).toBe(400)
    expect(patch.json().code).toBe('validation_failed')
    expect(patch.json().errors.map((e: { path: string }) => e.path)).toEqual(['ceoStyle'])
    const create = await call('POST', '/stocks', { market: 'US', ticker: 'CS2421B', exchange: 'NASDAQ', name: 'X', ceoStyle: 'operator' })
    expect(create.statusCode).toBe(400)
    expect(create.json().errors.map((e: { path: string }) => e.path)).toEqual(['ceoStyle'])
    // a PATCH of another field on a stock that has a style still works (the merge drops the derived key)
    await year(s, 2024, 'operator')
    expect((await call('PATCH', `/stocks/${s}`, { name: 'Renamed' })).statusCode).toBe(200)
  })

  it('TC-U-2422 backup v9 carries ceoYears by stock id then year descending and no user id', async () => {
    const a = await seedStock(t.handle, U, 'CS2422A')
    const b = await seedStock(t.handle, U, 'CS2422B')
    await year(a, 2020, 'operator')
    await year(a, 2023, 'visionary')
    await year(b, 2022, 'other')
    const res = await call('GET', '/exports/backup.json')
    const body = BackupV11.parse(res.json())
    expect(body.formatVersion).toBe(11)
    const mine = body.ceoYears.filter((r) => [a, b].includes(r.stockId))
    const expected = [...mine].sort((x, y) => (x.stockId < y.stockId ? -1 : x.stockId > y.stockId ? 1 : y.year - x.year))
    expect(mine).toEqual(expected)
    expect(mine.filter((r) => r.stockId === a).map((r) => r.year)).toEqual([2023, 2020])
    for (const row of body.ceoYears) expect(row).not.toHaveProperty('userId')
    expect(body.stocks.every((s) => !('ceoStyle' in s))).toBe(true)
  })

  it('TC-U-2423 the CSV has ceo_style and an import of it ignores the column without a warning', async () => {
    const s = await seedStock(t.handle, U, 'CS2423')
    await year(s, 2024, 'financial_engineer')
    const csv = (await call('GET', '/exports/backup.csv')).payload.replace(/^﻿/, '')
    const [head, ...rows] = csv.split('\r\n')
    const cols = (head ?? '').split(',')
    expect(cols).toEqual([...EXPORT_COLUMNS])
    const at = cols.indexOf('ceo_style')
    expect(rows.some((r) => r.includes('CS2423') && r.split(',')[at] === 'financial_engineer')).toBe(true)
    const res = await t.app.inject({ method: 'POST', url: '/imports/preview', ...multipart([filePart(csv, 'x.csv')]) })
    expect(res.statusCode).toBe(200)
    const out = res.json()
    expect(out.headerWarnings).toEqual([])
    expect(out.ignoredColumns.filter((c: string) => c === 'ceo_style')).toEqual(['ceo_style'])
  })
})
