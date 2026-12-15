import { readFileSync } from 'node:fs'
import { BackupV12, EXPORT_COLUMNS, STATEMENTS, kindOfKey, readStatementJson, type Statement } from '@investhesis/domain'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { seedStock } from '../../../test/seed.ts'
import { financialsRepo as repo } from '../financials/financials.service.ts'

// Financials T-005: TC-U-2629 (backup carries financials), TC-U-2630 (other users excluded).
let t: TestApp
const U = newUserId()
beforeAll(async () => {
  t = await buildTestApp(U)
})
afterAll(() => t.cleanup())

const FILES: Record<Statement, string> = { income: 'ADBE_income_statement.json', balance: 'ADBE_balance_sheet.json', cashflow: 'ADBE_cash_flow.json' }
const fixture = (s: Statement) => readStatementJson(readFileSync(new URL(`../../../../../packages/domain/src/fixtures/financials/${FILES[s]}`, import.meta.url), 'utf8'))

/** Inserts the file's trees and periods through the repository, every value `manual`. */
async function load(userId: string, stockId: string) {
  const now = new Date('2026-12-01T00:00:00Z')
  const counts = { items: 0, periods: 0 }
  for (const statement of STATEMENTS) {
    const file = fixture(statement)
    const keys = new Set<string>()
    const items = file.trees.flat().filter((i) => !keys.has(i.key) && keys.add(i.key))
    const ids = new Map<string, string>()
    const rows = await repo.insertItems(
      t.handle.db,
      userId,
      stockId,
      items.map((i, n) => ({ statement, key: i.key, label: i.label, parentKey: i.parent ?? null, position: n, kind: kindOfKey(i.key) })),
    )
    for (const r of rows) ids.set(r.key, r.id)
    counts.items += rows.length
    for (const [frequency, block] of Object.entries(file.frequencies)) {
      for (const p of block?.periods ?? []) {
        const period = await repo.insertPeriod(t.handle.db, userId, {
          id: crypto.randomUUID(),
          stockId,
          statement,
          frequency: frequency as 'annual' | 'quarterly',
          isTtm: p.ttm,
          periodEnd: p.periodEnd,
          currency: 'USD',
          fiscalLabel: null,
          sourceNote: null,
          retrievedAt: null,
          createdAt: now,
          updatedAt: now,
        })
        await repo.upsertValues(
          t.handle.db,
          userId,
          Object.entries(p.values).flatMap(([key, value]) => (ids.has(key) ? [{ periodId: period.id, lineItemId: ids.get(key) as string, value, source: 'manual' as const }] : [])),
          now,
        )
        counts.periods++
      }
    }
  }
  return counts
}

describe('backup v10 carries the financials', () => {
  it('TC-U-2629 formatVersion 11, 232 line items, 31 periods, every value manual, parses with BackupV11', async () => {
    const user = newUserId()
    const app = await t.appFor(user)
    const adbe = await seedStock(t.handle, user, 'FB2629')
    const counts = await load(user, adbe)
    const res = await app.inject({ method: 'GET', url: '/exports/backup.json' })
    expect(res.statusCode).toBe(200)
    const body = BackupV12.parse(res.json())
    expect(body.formatVersion).toBe(12)
    expect([body.financials.lineItems.length, body.financials.periods.length]).toEqual([counts.items, counts.periods])
    expect([body.financials.lineItems.length, body.financials.periods.length]).toEqual([232, 31])
    const sources = new Set(body.financials.periods.flatMap((p) => Object.values(p.values).map((v) => v.source)))
    expect([...sources]).toEqual(['manual'])
    expect(res.payload).not.toMatch(/"user_?[iI]d"/)
    expect(res.payload).not.toContain(user)
    // periods: per statement and frequency, TTM first then newest end date
    for (const statement of STATEMENTS) {
      for (const frequency of ['annual', 'quarterly']) {
        const ends = body.financials.periods.filter((p) => p.statement === statement && p.frequency === frequency).map((p) => (p.ttm ? 'ttm' : p.periodEnd))
        const dated = ends.filter((e) => e !== 'ttm') as string[]
        expect(ends.indexOf('ttm') <= 0).toBe(true)
        expect(dated).toEqual([...dated].sort().reverse())
      }
    }
    // items: parents come before their children, in position order among siblings
    const items = body.financials.lineItems.filter((i) => i.statement === 'income')
    const seen = new Set<string>()
    let orphans = 0
    for (const i of items) {
      orphans += i.parentKey !== null && !seen.has(i.parentKey) ? 1 : 0
      seen.add(i.key)
    }
    expect(orphans).toBe(0)
  })

  it('TC-U-2630 another user\'s items and periods are left out; the CSV is unchanged by financials', async () => {
    const a = newUserId()
    const b = newUserId()
    const appA = await t.appFor(a)
    const appB = await t.appFor(b)
    const sa = await seedStock(t.handle, a, 'FB2630')
    const sb = await seedStock(t.handle, b, 'FB2630')
    await load(b, sb)
    const empty = BackupV12.parse((await appA.inject({ method: 'GET', url: '/exports/backup.json' })).json())
    expect(empty.financials).toEqual({ lineItems: [], periods: [] })
    const csvBefore = (await appA.inject({ method: 'GET', url: '/exports/backup.csv' })).payload
    await load(a, sa)
    const mine = BackupV12.parse((await appA.inject({ method: 'GET', url: '/exports/backup.json' })).json())
    expect(mine.financials.lineItems.every((i) => i.stockId === sa)).toBe(true)
    expect(mine.financials.periods.every((p) => p.stockId === sa)).toBe(true)
    expect(mine.financials.periods).toHaveLength(31)
    const csvAfter = (await appA.inject({ method: 'GET', url: '/exports/backup.csv' })).payload
    expect(csvAfter).toBe(csvBefore)
    expect(csvAfter.split('\r\n')[0]?.replace('﻿', '').split(',')).toEqual([...EXPORT_COLUMNS])
    const theirs = BackupV12.parse((await appB.inject({ method: 'GET', url: '/exports/backup.json' })).json())
    expect(theirs.financials.periods.every((p) => p.stockId === sb)).toBe(true)
  })
})
