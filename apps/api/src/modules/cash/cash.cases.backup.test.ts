import { BackupV12 } from '@investhesis/domain'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { kit } from '../../../test/cash-cases.ts'

// Portfolio Cash v1.0 T-008: TC-A-3290..3293 (backup v12 and the unchanged CSV) and TC-A-3295 (exact arithmetic).
let t: TestApp
const U = newUserId()
beforeAll(async () => {
  t = await buildTestApp(U, { now: () => new Date('2026-12-13T10:00:00Z') })
})
afterAll(() => t.cleanup())
const k = kit(() => t)
const { pool, portfolio, stock, fund, trade, post, list, dep, withdrawal, api } = k

/** A user with its own app, so the backup holds only what the case wrote. */
const investor = async () => {
  const id = newUserId()
  return { id, app: await t.appFor(id) }
}
const backupOf = async (app: Awaited<ReturnType<typeof investor>>['app']) => {
  const res = await api('GET', '/exports/backup.json', undefined, app)
  expect(res.statusCode).toBe(200)
  return res.json()
}

describe('TC-A-3290..3293 backup', () => {
  it('TC-A-3290 backup v12 carries cash, not trades', async () => {
    const { id, app } = await investor()
    const [p, s] = [await portfolio(id, 'Dime'), await stock(id)]
    await fund(id, p, 'THB', '200000')
    await post(p, { kind: 'conversion', date: '2026-12-02', from: 'THB', amount: '100000', rate: '35.2' }, app)
    await trade(id, s, p, 'buy', '2026-12-03', '1', '100')
    await trade(id, s, p, 'buy', '2026-12-04', '1', '100')
    await trade(id, s, p, 'sell', '2026-12-05', '1', '50')
    await post(p, { kind: 'dividend', date: '2026-12-06', stockId: s, amount: '2.5' }, app)
    await pool().query("insert into app.cash_entries (user_id, portfolio_id, kind, entry_date, currency, amount) values ($1,$2,'opening','2026-11-01','USD',5)", [id, p])

    const raw = await backupOf(app)
    const backup = BackupV12.parse(raw)

    expect(backup.formatVersion).toBe(12)
    expect(backup.cash).toHaveLength(4)
    expect(backup.cash.map((c) => c.kind).sort()).toEqual(['conversion', 'deposit', 'dividend', 'opening'])
    expect(backup.cash.some((c) => (c.kind as string) === 'buy' || (c.kind as string) === 'sell')).toBe(false)
    expect(backup.transactions).toHaveLength(3)
    expect(raw.cash.every((c: object) => !('source' in c) && !('seq' in c) && !('userId' in c))).toBe(true)
  })

  it('TC-A-3291 cash order in the backup', async () => {
    const { id, app } = await investor()
    const [a, b] = [await portfolio(id, 'A'), await portfolio(id, 'B')]
    const add = async (p: string, date: string, time: string | null, amount: string) => fund(id, p, 'USD', amount, date, time)
    // Inserted out of order: the order is date, time (none first), then creation order, per portfolio.
    const ids = {
      a3: await add(a, '2026-12-05', '09:00', '3'),
      a1: await add(a, '2026-12-02', null, '1'),
      a4: await add(a, '2026-12-05', null, '4'),
      a2: await add(a, '2026-12-02', '10:00', '2'),
      a5: await add(a, '2026-12-05', null, '5'),
      b1: await add(b, '2026-12-03', null, '6'),
      b2: await add(b, '2026-12-01', '23:59', '7'),
    }
    const [first, second] = [a, b].sort()

    const backup = BackupV12.parse(await backupOf(app))

    const expectedA = [ids.a1, ids.a2, ids.a4, ids.a5, ids.a3]
    const expectedB = [ids.b2, ids.b1]
    expect(backup.cash.map((c) => c.id)).toEqual(first === a ? [...expectedA, ...expectedB] : [...expectedB, ...expectedA])
    expect(new Set(backup.cash.map((c) => c.portfolioId))).toEqual(new Set([first, second]))
  })

  it('TC-A-3292 empty cash, and a dividend whose stock was deleted', async () => {
    const empty = await investor()
    const { id, app } = await investor()
    const [p, s] = [await portfolio(id, 'Dime'), await stock(id)]
    await fund(id, p, 'USD', '100')
    await trade(id, s, p, 'buy', '2026-12-01', '1', '10')
    await post(p, { kind: 'dividend', date: '2026-12-02', stockId: s, amount: '3' }, app)
    expect((await api('DELETE', `/stocks/${s}`, undefined, app)).statusCode).toBe(204)

    const none = BackupV12.parse(await backupOf(empty.app))
    const kept = BackupV12.parse(await backupOf(app))

    expect(none.cash).toEqual([])
    expect(kept.cash.find((c) => c.kind === 'dividend')).toMatchObject({ stockId: null, amount: '3.0000' })
  })

  it('TC-A-3293 the CSV export is unchanged', async () => {
    const { id, app } = await investor()
    const [p] = [await portfolio(id, 'Dime')]
    for (let i = 0; i < 3; i++) await stock(id)
    const before = await api('GET', '/exports/backup.csv', undefined, app)

    await post(p, dep('USD', '1000'), app)
    await post(p, withdrawal('USD', '10', '2026-12-02'), app)
    await post(p, { kind: 'conversion', date: '2026-12-03', from: 'USD', amount: '5', rate: '35' }, app)
    const after = await api('GET', '/exports/backup.csv', undefined, app)

    expect(before.statusCode).toBe(200)
    expect(before.body.length).toBeGreaterThan(0)
    expect(after.body).toBe(before.body)
  })
})

describe('TC-A-3295 cash arithmetic never uses a float', () => {
  it('TC-A-3295 0.1 three times less 0.3 is exactly zero, and conversions are exact', async () => {
    const [p, q] = [await portfolio(U, 'Dime'), await portfolio(U, 'Conv', 'USD')]
    for (const day of ['01', '02', '03']) await post(p, dep('THB', '0.1', `2026-12-${day}`))
    const out = await post(p, withdrawal('THB', '0.3', '2026-12-04'))
    await fund(U, q, 'THB', '3')
    await fund(U, q, 'USD', '1000000')
    const toUsd = await post(q, { kind: 'conversion', date: '2026-12-02', from: 'THB', amount: '3', rate: '0.000003' })
    const toThb = await post(q, { kind: 'conversion', date: '2026-12-02', from: 'USD', amount: '1000000', rate: '0.000003' })

    expect(out.statusCode).toBe(201)
    expect((await list(p)).json().balances.THB).toBe('0.0000')
    expect(out.json().balances.THB).toBe('0.0000')
    expect(toUsd.json().entry.amountReceived).toBe('1000000.0000')
    expect(toThb.json().entry.amountReceived).toBe('3.0000')
    expect(toThb.json().balances).toEqual({ THB: '3.0000', USD: '1000000.0000' })
  })
})
