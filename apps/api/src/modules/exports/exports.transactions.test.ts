import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { BackupV12, EXPORT_COLUMNS } from '@investhesis/domain'
import { buildTestApp, newUserId, withPortfolio, type TestApp } from '../../../test/db.ts'
import { fundFor } from '../../../test/seed.ts'

let t: TestApp
const V = newUserId()
beforeAll(async () => {
  t = await buildTestApp(newUserId(), { now: () => new Date('2026-12-05T11:00:00Z') })
})
afterAll(() => t.cleanup())

const post = async (url: string, payload: unknown, app = t.app) => {
  const user = app === t.app ? t.userId : V
  const p = payload as { firstBuy?: object }
  const body = url.endsWith('/transactions')
    ? await withPortfolio(t.handle.pool, user, payload, url.split('/')[2])
    : p.firstBuy
      ? { ...p, firstBuy: await withPortfolio(t.handle.pool, user, p.firstBuy, { currency: (p as { market?: string }).market === 'TH' ? 'THB' : 'USD' }) }
      : payload
  // A buy needs cash: fund the named portfolio in the currency it holds before the call.
  const named = (url.endsWith('/transactions') ? body : (body as { firstBuy?: object }).firstBuy) as { portfolioId?: string } | undefined
  if (named?.portfolioId) {
    const { rows } = await t.handle.pool.query('select currency from app.portfolios where id = $1', [named.portfolioId])
    await fundFor(t.handle, user, named.portfolioId, (rows[0]?.currency ?? 'USD') as 'USD' | 'THB', '1000000')
  }
  return app.inject({ method: 'POST', url, payload: body as object })
}
const stock = async (ticker: string, extra: object = {}, app = t.app) =>
  (await post('/stocks', { ticker, market: 'US', exchange: 'NASDAQ', name: `${ticker} Inc`, ...extra }, app)).json()
const buy = (shares: string, price: string, extra: object = {}) => ({ type: 'buy', date: '2026-01-10', shares, price, ...extra })

describe('backup version 6 and the CSV', () => {
  it('TC-U-1655 the backup carries the log, in order, with no user id', async () => {
    const s = await stock('B1655', { firstBuy: buy('10', '100') })
    await post(`/stocks/${s.id}/transactions`, { type: 'sell', date: '2026-03-01', shares: '4', price: '120', time: '14:30', note: 'trim' })
    await t.handle.pool.query("update app.share_transactions set opening_balance = true where stock_id = $1 and type = 'buy'", [s.id])
    const other = await stock('B1655X', { firstBuy: buy('1', '1') }, await t.appFor(V))
    const res = await t.app.inject('/exports/backup.json')
    const body = BackupV12.parse(res.json())
    expect(body.formatVersion).toBe(12)
    const mine = body.transactions.filter((e) => e['stockId'] === s.id)
    expect(mine.map((e) => e['type'])).toEqual(['buy', 'sell'])
    expect(mine[0]).toMatchObject({ openingBalance: true, time: null, shares: '10.0000' })
    expect(mine[1]).toMatchObject({ time: '14:30', note: 'trim', openingBalance: false })
    expect(body.transactions.some((e) => e['stockId'] === other.id)).toBe(false)
    expect(res.payload).not.toContain(t.userId)
    expect(res.payload).not.toContain('"seq"')
  })

  it('TC-U-1656 the CSV keeps its derived columns and its columns', async () => {
    const s = await stock('C1656', { firstBuy: buy('10', '100') })
    await post(`/stocks/${s.id}/transactions`, buy('10', '120'))
    const csv = (await t.app.inject('/exports/backup.csv')).payload.replace(/^﻿/, '')
    const [header, ...rows] = csv.split('\r\n')
    const cols = (header as string).split(',')
    expect(cols).toEqual([...EXPORT_COLUMNS]) // 24 when the plan was written; Favorites added two
    const row = rows.find((r) => r.startsWith('C1656,') || r.includes(',C1656,')) as string
    const cells = row.split(',')
    expect(cells[cols.indexOf('held')]).toBe('yes')
    expect(cells[cols.indexOf('shares')]).toBe('20.0000')
    expect(cells[cols.indexOf('average_cost')]).toBe('110.0000')
    expect(cells[cols.indexOf('cost_currency')]).toBe('USD')
  })

  it('GET /stocks keeps its holding shape for held, held-unknown and not-held stocks', async () => {
    const held = await stock('SH1', { firstBuy: buy('3', '2.5') })
    const unknown = await stock('SH2', { holding: {} })
    const none = await stock('SH3')
    const get = async (id: string) => (await t.app.inject(`/stocks/${id}`)).json().holding
    expect(await get(held.id)).toEqual({ shares: '3.0000', averageCost: '2.5000', costCurrency: 'USD' })
    expect(await get(unknown.id)).toEqual({ shares: null, averageCost: null, costCurrency: 'USD' })
    expect(await get(none.id)).toBeNull()
    const listed = (await t.app.inject('/stocks')).json().items as { id: string; holding: unknown }[]
    expect(listed.find((x) => x.id === held.id)?.holding).toEqual(await get(held.id))
  })
})
