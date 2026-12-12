import ExcelJS from 'exceljs'
import { BackupV11, EXPORT_COLUMNS } from '@investhesis/domain'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { seedStock } from '../../../test/seed.ts'
import { filePart, multipart } from '../../../test/multipart.ts'

// CEO Style T-007: TC-A-2477 (backup v9), TC-A-2479 (CSV column), TC-A-2480 (import ignores ceo_style).
let t: TestApp
const U = newUserId()
const V = newUserId()
beforeAll(async () => {
  t = await buildTestApp(U)
})
afterAll(() => t.cleanup())

const row = (app: TestApp['app'], stockId: string, b: Record<string, unknown>) =>
  app.inject({ method: 'POST', url: `/stocks/${stockId}/ceo-years`, payload: { ceoName: 'Jane Doe', ...b } as object })

describe('backup v9 and the CSV carry the CEO rows', () => {
  it('TC-A-2477 ceoYears are the caller\'s only, ordered by stock then year descending, no user id, no stock ceoStyle', async () => {
    const appV = await t.appFor(V)
    const [nvda, ptt, aapl] = [await seedStock(t.handle, U, 'CX1'), await seedStock(t.handle, U, 'CX2'), await seedStock(t.handle, U, 'CX3')]
    const msft = await seedStock(t.handle, V, 'CXV')
    await row(t.app, nvda, { year: 2021, style: 'founder_led' })
    await row(t.app, nvda, { year: 2024, style: 'turnaround', note: 'Cut costs.' })
    await row(t.app, nvda, { year: 2023, style: 'turnaround' })
    await row(t.app, ptt, { year: 2022, style: 'operator' })
    await row(appV, msft, { year: 2020, ceoName: 'SENTINEL-V-NAME', style: 'other' })
    const res = await t.app.inject({ method: 'GET', url: '/exports/backup.json' })
    expect(res.statusCode).toBe(200)
    expect(res.payload).not.toContain('SENTINEL-V-NAME')
    const body = BackupV11.parse(res.json())
    expect(body.formatVersion).toBe(11)
    expect(body.ceoYears.map((r) => [r.stockId, r.year])).toEqual(
      [...[nvda, ptt].sort().flatMap((s) => (s === nvda ? [2024, 2023, 2021] : [2022]).map((y) => [s, y]))],
    )
    for (const r of body.ceoYears) {
      expect(Object.keys(r).sort()).toEqual(['ceoName', 'createdAt', 'id', 'note', 'stockId', 'style', 'updatedAt', 'year'])
    }
    expect(res.payload).not.toMatch(new RegExp(`"user_?[iI]d"`))
    expect(body.stocks.every((s) => !('ceoStyle' in s))).toBe(true)
    expect(body.stocks.map((s) => s.id)).toContain(aapl)
    // a user with no rows
    const empty = await (await t.appFor(newUserId())).inject({ method: 'GET', url: '/exports/backup.json' })
    expect(BackupV11.parse(empty.json()).ceoYears).toEqual([])
  })

  it('TC-A-2479 the CSV has 27 columns with ceo_style once, canonical keys, BOM and CRLF, quoting intact', async () => {
    const user = newUserId()
    const app = await t.appFor(user)
    const a = await seedStock(t.handle, user, 'CXA')
    const b = await seedStock(t.handle, user, 'CXB')
    await seedStock(t.handle, user, 'CXC')
    await t.handle.pool.query("update app.stocks set name = 'Comma, Inc.' where id = $1", [b])
    await row(app, a, { year: 2021, style: 'founder_led' })
    await row(app, a, { year: 2024, style: 'turnaround' })
    await row(app, b, { year: 2022, style: 'operator' })
    const res = await app.inject({ method: 'GET', url: '/exports/backup.csv' })
    expect(res.payload.startsWith('﻿')).toBe(true)
    const lines = res.payload.slice(1).split('\r\n').filter(Boolean)
    const head = (lines[0] ?? '').split(',')
    expect(head).toHaveLength(27)
    expect(head).toEqual([...EXPORT_COLUMNS])
    expect(head.filter((c) => c === 'ceo_style')).toHaveLength(1)
    const at = head.indexOf('ceo_style')
    const styleOf = (ticker: string) => {
      const line = lines.find((l) => l.startsWith(ticker)) ?? ''
      // the Comma stock is quoted, so read from the end where the column is a fixed distance away
      const cells = (line.match(/("([^"]|"")*"|[^,]*)(,|$)/g) ?? []).map((c) => c.replace(/,$/, ''))
      return cells[at]
    }
    expect([styleOf('CXA'), styleOf('CXB'), styleOf('CXC')]).toEqual(['turnaround', 'operator', ''])
    expect(lines.find((l) => l.startsWith('CXB'))).toContain('"Comma, Inc."')
  })

  it('TC-A-2480 an import file with a ceo_style column warns about nothing, writes no CEO row and leaves existing rows', async () => {
    const user = newUserId()
    const app = await t.appFor(user)
    const existing = await seedStock(t.handle, user, 'CXE')
    await row(app, existing, { year: 2024, style: 'visionary' })
    const header = ['market', 'ticker', 'exchange', 'name', 'ceo_style']
    const rows = [['US', 'CXI1', 'NASDAQ', 'One', 'turnaround'], ['US', 'CXI2', 'NASDAQ', 'Two', 'operator'], ['US', 'CXE', 'NASDAQ', 'Existing renamed', 'operator']]
    const csv = [header, ...rows].map((r) => r.join(',')).join('\r\n') + '\r\n'
    const wb = new ExcelJS.Workbook()
    wb.addWorksheet('s').addRows([header, ...rows])
    const xlsx = Buffer.from(await wb.xlsx.writeBuffer())
    for (const [file, name] of [[csv, 'a.csv'], [xlsx, 'a.xlsx']] as const) {
      const preview = await app.inject({ method: 'POST', url: '/imports/preview', ...multipart([filePart(file, name)]) })
      expect(preview.statusCode).toBe(200)
      expect(preview.json().headerWarnings).toEqual([])
      expect(preview.json().ignoredColumns.filter((c: string) => c === 'ceo_style')).toEqual(['ceo_style'])
    }
    for (const mode of ['skip', 'update']) {
      const res = await app.inject({ method: 'POST', url: '/imports', ...multipart([{ name: 'duplicateMode', value: mode }, { name: 'newListName', value: `Imp ${mode}` }, filePart(csv, 'a.csv')]) })
      expect([mode, res.statusCode < 300 ? 'ok' : res.payload]).toEqual([mode, 'ok'])
    }
    const stocks = (await app.inject({ method: 'GET', url: '/stocks' })).json().items as { ticker: string; ceoStyle: string | null }[]
    expect(stocks.filter((s) => s.ticker.startsWith('CXI')).map((s) => s.ceoStyle)).toEqual([null, null])
    expect(stocks.find((s) => s.ticker === 'CXE')?.ceoStyle).toBe('visionary')
    const { rows: n } = await t.handle.pool.query('select count(*)::int n from app.ceo_years where user_id = $1', [user])
    expect(n[0].n).toBe(1)
  })
})
