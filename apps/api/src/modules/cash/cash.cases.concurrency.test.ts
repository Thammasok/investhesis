import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { kit } from '../../../test/cash-cases.ts'

// Portfolio Cash v1.0 T-008: TC-A-3275..3281, parallel writes and the 5,000-entry limit, on the real database.
let t: TestApp
const U = newUserId()
beforeAll(async () => {
  t = await buildTestApp(U, { now: () => new Date('2026-12-13T10:00:00Z') })
})
afterAll(() => t.cleanup())
const k = kit(() => t)
const { pool, portfolio, stock, fund, trade, post, list, del, withdrawal, count, apiTrade, api } = k

const bulk = (user: string, p: string, n: number) =>
  pool().query("insert into app.cash_entries (user_id, portfolio_id, kind, entry_date, currency, amount) select $1, $2, 'deposit', date '2026-01-01', 'USD', 1 from generate_series(1, $3::int)", [user, p, n])

describe('TC-A-3275..3279 parallel writes', () => {
  it('TC-A-3275 two withdrawals race (20 times, same outcome)', async () => {
    for (let i = 0; i < 20; i++) {
      const p = await portfolio(U, 'Race', 'THB')
      await fund(U, p, 'THB', '100')

      const both = await Promise.all([1, 2].map(() => post(p, withdrawal('THB', '60', '2026-12-02'))))

      expect(both.map((r) => r.statusCode).sort(), `round ${i}`).toEqual([201, 409])
      expect(both.find((r) => r.statusCode === 409)?.json().code).toBe('insufficient_cash')
      expect((await list(p)).json().balances.THB, `round ${i}`).toBe('40.0000')
    }
  })

  it('TC-A-3276 a buy races a withdrawal', async () => {
    for (let i = 0; i < 5; i++) {
      const [p, s] = [await portfolio(U, 'Race'), await stock(U)]
      await fund(U, p, 'USD', '1000')

      const res = await Promise.all([apiTrade(s, p, 'buy', '2026-12-02', '1', '700'), post(p, withdrawal('USD', '700', '2026-12-02'))])

      expect(res.map((r) => r.statusCode).sort()).toEqual([201, 409])
      const rows = (await list(p)).json().entries as { balanceUsd: string }[]
      for (const row of rows) expect(row.balanceUsd.startsWith('-')).toBe(false)
      expect(rows[0]?.balanceUsd).toBe('300.0000')
    }
  })

  it('TC-A-3277 deleting a deposit races a buy', async () => {
    // The case seeds a buy of 600 against deposits of 500 and 500, but then each delete alone leaves 500 < 600 and both are refused.
    // A buy of 400 makes either delete fit alone and both together fail, which is the race the case describes.
    for (let i = 0; i < 5; i++) {
      const [p, s] = [await portfolio(U, 'Race'), await stock(U)]
      const [a, b] = [await fund(U, p, 'USD', '500'), await fund(U, p, 'USD', '500')]
      await trade(U, s, p, 'buy', '2026-12-05', '1', '400')

      const res = await Promise.all([del(p, a), del(p, b)])

      expect(res.map((r) => r.statusCode).sort()).toEqual([200, 409])
      expect(res.find((r) => r.statusCode === 409)?.json().code).toBe('insufficient_cash')
      expect((await list(p)).json().balances.USD).toBe('100.0000')
    }
  })

  it('TC-A-3278 trade delete takes the lock (ADR-003)', async () => {
    const [p, s] = [await portfolio(U, 'Race'), await stock(U)]
    await fund(U, p, 'USD', '800')
    await trade(U, s, p, 'buy', '2026-12-02', '1', '800')
    const sell = await trade(U, s, p, 'sell', '2026-12-05', '1', '500')
    await pool().query("insert into app.cash_entries (user_id, portfolio_id, kind, entry_date, currency, amount) values ($1,$2,'withdrawal','2026-12-06','USD',500)", [U, p])

    const [deleted, added] = await Promise.all([api('DELETE', `/stocks/${s}/transactions/${sell}`), post(p, k.dep('USD', '1', '2026-12-03'))])

    expect([deleted.statusCode, deleted.json().code]).toEqual([409, 'insufficient_cash'])
    expect(added.statusCode).toBe(201)
    const rows = (await list(p)).json().entries as { balanceUsd: string }[]
    for (const row of rows) expect(row.balanceUsd.startsWith('-')).toBe(false)
  })

  it('TC-A-3279 writes to two portfolios of one user and two users', async () => {
    const other = newUserId()
    const otherApp = await t.appFor(other)
    const [a, b, c] = [await portfolio(U, 'A', 'THB'), await portfolio(U, 'B', 'THB'), await portfolio(other, 'C', 'THB')]
    for (const [user, p] of [[U, a], [U, b], [other, c]] as const) await fund(user, p, 'THB', '100')

    const res = await Promise.all([post(a, withdrawal('THB', '100', '2026-12-02')), post(b, withdrawal('THB', '100', '2026-12-02')), post(c, withdrawal('THB', '100', '2026-12-02'), otherApp)])

    expect(res.map((r) => r.statusCode)).toEqual([201, 201, 201])
  })
})

describe('TC-A-3280..3281 the limit of 5,000 entries', () => {
  it('TC-A-3280 the 5,001st entry', async () => {
    const p = await portfolio(U, 'Full')
    await bulk(U, p, 5000)

    const res = await post(p, k.dep('USD', '1'))

    expect(res.statusCode).toBe(409)
    expect(res.json()).toMatchObject({ code: 'cash_entry_limit', limit: 5000 })
    expect(await count('cash_entries', 'portfolio_id = $1', p)).toBe(5000)
  })

  it('TC-A-3281 the 5,000th is allowed', async () => {
    const p = await portfolio(U, 'Almost')
    await bulk(U, p, 4999)

    const last = await post(p, k.dep('USD', '1'))
    const over = await post(p, k.dep('USD', '1'))

    expect(last.statusCode).toBe(201)
    expect([over.statusCode, over.json().code]).toEqual([409, 'cash_entry_limit'])
    expect(await count('cash_entries', 'portfolio_id = $1', p)).toBe(5000)
  })
})
