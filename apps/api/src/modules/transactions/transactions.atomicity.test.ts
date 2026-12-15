import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, mainPortfolio, type TestApp } from '../../../test/db.ts'
import { fundFor, seedStock } from '../../../test/seed.ts'

let t: TestApp
const logs: string[] = []
beforeAll(async () => {
  t = await buildTestApp(undefined, {
    logStream: { write: (line: string) => void logs.push(line) },
    transactionsRepo: {
      syncPositions: async () => {
        throw new Error('boom SENTINEL-FAULT')
      },
    },
  })
})
afterAll(() => t.cleanup())

describe('transactions atomicity and logs', () => {
  it('TC-U-1641 a fault rolls back the whole write', async () => {
    const s = await seedStock(t.handle, t.userId, 'SS1641')
    const portfolioId = await mainPortfolio(t.handle.pool, t.userId, 'USD')
    await fundFor(t.handle, t.userId, portfolioId, 'USD', '1000')
    const res = await t.app.inject({ method: 'POST', url: `/stocks/${s}/transactions`, payload: { type: 'buy', portfolioId, date: '2026-01-10', shares: '10', price: '100' } })
    expect(res.statusCode).toBe(500)
    const rows = await t.handle.pool.query('select count(*)::int as n from app.share_transactions where stock_id=$1', [s])
    const holding = await t.handle.pool.query('select count(*)::int as n from app.holdings where stock_id=$1', [s])
    expect([rows.rows[0].n, holding.rows[0].n]).toEqual([0, 0])
  })

  it('no price, fee, share count or note reaches a log line', async () => {
    const s = await seedStock(t.handle, t.userId, 'SS1647')
    logs.length = 0
    await t.app.inject({
      method: 'POST',
      url: `/stocks/${s}/transactions`,
      payload: { type: 'buy', date: '2026-01-10', shares: '777123.5', price: '888456.25', fee: '999789.75', note: 'SENTINEL-NOTE' },
    })
    await t.app.inject({ method: 'POST', url: `/stocks/${s}/transactions`, payload: { type: 'buy', date: '2999-01-01', shares: '777123.5', price: '888456.25', note: 'SENTINEL-NOTE' } })
    const text = logs.join('\n')
    for (const secret of ['777123.5', '888456.25', '999789.75', 'SENTINEL-NOTE']) expect(text).not.toContain(secret)
  })
})
