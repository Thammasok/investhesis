import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { BackupV11 } from '@investhesis/domain'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { seedStock } from '../../../test/seed.ts'

// CEO Style T-007, TC-A-2478 (TC-A-508 with CEO rows): a CEO row and a stock committed between the reads of the backup.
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

let t: TestApp
beforeAll(async () => {
  t = await buildTestApp()
})
afterAll(() => t.cleanup())

describe('backup snapshot with CEO rows', () => {
  it('TC-A-2478 a stock and its CEO row committed mid-export are in neither part of this backup and both in the next', async () => {
    const user = newUserId()
    const app = await t.appFor(user)
    const early = await seedStock(t.handle, user, 'CSNAP1')
    await t.handle.pool.query("insert into app.ceo_years (user_id, stock_id, year, ceo_name, style) values ($1,$2,2020,'early','operator')", [user, early])
    let late = ''
    midway.run = async () => {
      midway.run = undefined
      late = await seedStock(t.handle, user, 'CSNAP2')
      await t.handle.pool.query("insert into app.ceo_years (user_id, stock_id, year, ceo_name, style) values ($1,$2,2021,'late new stock','other')", [user, late])
      await t.handle.pool.query("insert into app.ceo_years (user_id, stock_id, year, ceo_name, style) values ($1,$2,2022,'late old stock','other')", [user, early])
    }
    const body = BackupV11.parse((await app.inject({ method: 'GET', url: '/exports/backup.json' })).json())
    expect(late).not.toBe('')
    const stockIds = new Set(body.stocks.map((s) => s.id))
    for (const r of body.ceoYears) expect(stockIds.has(r.stockId), `${r.ceoName} has no stock in the file`).toBe(true)
    expect(body.ceoYears.map((r) => r.ceoName)).toEqual(['early'])
    const next = BackupV11.parse((await app.inject({ method: 'GET', url: '/exports/backup.json' })).json())
    expect(next.ceoYears.map((r) => r.ceoName).sort()).toEqual(['early', 'late new stock', 'late old stock'])
  })
})
