import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { BackupV11, EXPORT_COLUMNS } from '@investhesis/domain'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { confirmOf, importAdbe, threeFiles } from '../../../test/financials.ts'
import { seedStock } from '../../../test/seed.ts'

// Financials T-010, TC-A-2694: the backup with the real import path (the three ADBE files), the ownership scope, the order, and one snapshot.
const midway = vi.hoisted(() => ({ run: undefined as undefined | (() => Promise<void>) }))
vi.mock('../lists/lists.repository.ts', async (original) => {
  const real = await original<typeof import('../lists/lists.repository.ts')>()
  return {
    ...real,
    listMembershipsForUser: async (...args: Parameters<typeof real.listMembershipsForUser>) => {
      await midway.run?.()
      return real.listMembershipsForUser(...args)
    },
  }
})

const logs: string[] = []
let t: TestApp
beforeAll(async () => {
  t = await buildTestApp(newUserId(), { logStream: { write: (line: string) => void logs.push(line) } })
})
afterAll(() => t.cleanup())

const backup = async (app: { inject: TestApp['app']['inject'] }) => (await app.inject({ method: 'GET', url: '/exports/backup.json' })).json()

describe('backup v10 with imported financials (TC-A-2694)', () => {
  it('TC-A-2694 the three ADBE files give 232 items, 31 periods and 2,096 values with sources and provenance, ordered, without a user id', async () => {
    const user = newUserId()
    const app = await t.appFor(user)
    const other = newUserId()
    const appOther = await t.appFor(other)
    const adbe = await seedStock(t.handle, user, 'ADBE')
    const second = await seedStock(t.handle, user, 'AAPL')
    await importAdbe(app, adbe)
    await app.inject({ method: 'POST', url: `/stocks/${second}/financials/periods`, payload: { statement: 'income', frequency: 'annual', ttm: false, periodEnd: '2025-09-30', fiscalLabel: 'FY25', values: { totalRevenue: '5' } } })
    const theirs = await seedStock(t.handle, other, 'ADBE')
    await importAdbe(appOther, theirs)
    await t.handle.pool.query("update app.financial_values set source = 'provider' where period_id = (select id from app.financial_periods where stock_id = $1 and statement = 'income' and frequency = 'annual' and is_ttm limit 1) and line_item_id = (select id from app.financial_line_items where stock_id = $1 and key = 'totalRevenue')", [adbe])

    const res = await app.inject({ method: 'GET', url: '/exports/backup.json' })
    const body = BackupV11.parse(res.json())

    expect(body.formatVersion).toBe(11)
    const own = body.financials.periods.filter((p) => p.stockId === adbe)
    expect([body.financials.lineItems.filter((i) => i.stockId === adbe).length, own.length]).toEqual([232, 31])
    expect(own.reduce((n, p) => n + Object.keys(p.values).length, 0)).toBe(2096)
    expect(body.financials.periods.filter((p) => p.stockId === second)).toHaveLength(1)
    expect(body.financials.periods.some((p) => p.stockId === theirs)).toBe(false)
    expect(body.financials.lineItems.some((i) => i.stockId === theirs)).toBe(false)
    const ttm = own.find((p) => p.statement === 'income' && p.frequency === 'annual' && p.ttm)
    expect(ttm?.values['totalRevenue']).toEqual({ value: '25970000000', source: 'provider' })
    expect(ttm).toMatchObject({ sourceNote: 'https://finance.yahoo.com/quote/ADBE/financials/', retrievedAt: '2026-12-11T01:24:32.289Z' })
    expect(body.financials.periods.find((p) => p.stockId === second)?.fiscalLabel).toBe('FY25')
    expect(res.payload).not.toMatch(/"user_?[iI]d"/)
    expect(res.payload).not.toContain(user)

    const stockOrder = body.financials.periods.map((p) => p.stockId)
    expect(stockOrder).toEqual([...stockOrder].sort())
    const adbePeriods = body.financials.periods.filter((p) => p.stockId === adbe)
    for (const statement of ['income', 'balance', 'cashflow']) {
      for (const frequency of ['annual', 'quarterly']) {
        const ends = adbePeriods.filter((p) => p.statement === statement && p.frequency === frequency).map((p) => (p.ttm ? 'ttm' : (p.periodEnd as string)))
        const dated = ends.filter((e) => e !== 'ttm')
        expect([statement, frequency, ends.indexOf('ttm') <= 0, dated]).toEqual([statement, frequency, true, [...dated].sort().reverse()])
      }
    }
    const rank = ['income', 'balance', 'cashflow']
    const statementOrder = body.financials.lineItems.filter((i) => i.stockId === adbe).map((i) => rank.indexOf(i.statement))
    expect(statementOrder).toEqual([...statementOrder].sort((a, b) => a - b))
    expect(((await app.inject({ method: 'GET', url: '/exports/backup.csv' })).payload.split('\r\n')[0] ?? '').replace('﻿', '').split(',')).toEqual([...EXPORT_COLUMNS])
  })

  it('TC-A-2694 a period committed mid-export is in neither part of this backup and in the next; no sentinel reaches a log line', async () => {
    const user = newUserId()
    const app = await t.appFor(user)
    const early = await seedStock(t.handle, user, 'ADBE')
    await confirmOf(app, early, threeFiles().slice(0, 1))
    const before = BackupV11.parse(await backup(app)).financials.periods.length
    let late = ''
    midway.run = async () => {
      midway.run = undefined
      late = await seedStock(t.handle, user, 'MIDWAY')
      await t.handle.pool.query("insert into app.financial_periods (user_id, stock_id, statement, frequency, period_end, currency) values ($1, $2, 'income', 'annual', '2020-01-01', 'USD')", [user, late])
      await t.handle.pool.query("insert into app.financial_periods (user_id, stock_id, statement, frequency, period_end, currency) values ($1, $2, 'income', 'annual', '2019-01-01', 'USD')", [user, early])
    }
    logs.length = 0
    const mid = BackupV11.parse(await backup(app))
    expect(late).not.toBe('')
    expect(mid.financials.periods).toHaveLength(before)
    const stockIds = new Set(mid.stocks.map((s) => s.id))
    for (const p of mid.financials.periods) expect(stockIds.has(p.stockId)).toBe(true)
    expect(BackupV11.parse(await backup(app)).financials.periods).toHaveLength(before + 2)
    const text = logs.join('\n')
    expect(text).not.toContain('25970000')
    expect(text).not.toContain('Total Revenue')
  })
})
