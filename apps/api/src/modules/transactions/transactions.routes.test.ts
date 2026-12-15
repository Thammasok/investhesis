import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { holdingOfPosition, positionOf, type Transaction } from '@investhesis/domain'
import { buildTestApp, mainPortfolio, newUserId, portfolioFor, withPortfolio, type TestApp } from '../../../test/db.ts'
import { fundFor, seedStock } from '../../../test/seed.ts'
import { uuidv7 } from '../../lib/ids.ts'

let t: TestApp
const U = newUserId()
const V = newUserId()
let appV: FastifyInstance

beforeAll(async () => {
  t = await buildTestApp(U, { now: () => new Date('2026-12-05T11:00:00Z') })
  appV = await t.appFor(V)
})
afterAll(() => t.cleanup())

const call = (app: FastifyInstance, method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: unknown) =>
  app.inject({ method, url, ...(payload !== undefined && { payload: payload as object }) })
const buy = (extra: Record<string, unknown> = {}) => ({ type: 'buy', date: '2026-01-10', shares: '10', price: '100', ...extra })
const stock = (tk: string, user = U) => seedStock(t.handle, user, tk)
const thbStock = async (tk: string) => {
  const id = await stock(tk)
  await t.handle.pool.query("update app.stocks set market='TH', exchange='SET', currency='THB' where id=$1", [id])
  return id
}
/** Trades through the API need cash: each portfolio a test trades in is funded once with plenty of both currencies. */
const funded = new Set<string>()
const fund = async (user: string, portfolioId: string) => {
  if (funded.has(portfolioId)) return
  funded.add(portfolioId)
  for (const c of ['USD', 'THB'] as const) await fundFor(t.handle, user, portfolioId, c, '1000000000')
}
const post = async (s: string, body: unknown) => {
  const withP = await withPortfolio(t.handle.pool, U, body, s)
  const p = (withP as { portfolioId?: string } | null)?.portfolioId
  if (typeof p === 'string') await fund(U, p)
  return call(t.app, 'POST', `/stocks/${s}/transactions`, withP)
}
const list = async (s: string) => (await call(t.app, 'GET', `/stocks/${s}/transactions`)).json()
const holdingRow = async (s: string) =>
  (await t.handle.pool.query('select shares::text, average_cost::text, cost_currency from app.holdings where stock_id=$1', [s])).rows[0] as
    | { shares: string | null; average_cost: string | null; cost_currency: string }
    | undefined

describe('transactions routes', () => {
  it('TC-U-1630 add a buy and read the position', async () => {
    const s = await stock('SS1630')
    const res = await post(s, buy({ fee: '10' }))
    expect(res.statusCode).toBe(201)
    expect(res.json().position).toMatchObject({ shares: '10', averageCost: '101.0000' })
    expect(res.json().transaction).toMatchObject({ type: 'buy', time: null, currency: 'USD', openingBalance: false })
    expect(res.json().transaction).not.toHaveProperty('userId')
    const stockRes = await call(t.app, 'GET', `/stocks/${s}`)
    expect(stockRes.json().holding).toEqual({ shares: '10.0000', averageCost: '101.0000', costCurrency: 'USD' })
  })

  it('TC-U-1631 currency defaults and then locks', async () => {
    const s = await thbStock('SS1631')
    const first = await post(s, buy())
    expect(first.json().transaction.currency).toBe('THB')
    const second = await post(s, buy({ portfolioId: await portfolioFor(t.handle.pool, U, 'USD') }))
    expect(second.statusCode).toBe(409)
    expect(second.json()).toMatchObject({ code: 'currency_mismatch', currency: 'THB' })
  })

  it('TC-U-1632 an oversell is refused with the date', async () => {
    const s = await stock('SS1632')
    await post(s, buy())
    const res = await post(s, { type: 'sell', date: '2026-02-01', shares: '15', price: '1' })
    expect(res.statusCode).toBe(409)
    expect(res.json()).toMatchObject({ code: 'negative_position', date: '2026-02-01' })
    expect((await list(s)).position.count).toBe(1)
  })

  it('TC-U-1633 deleting a buy a later sell needs is refused', async () => {
    const s = await stock('SS1633')
    const b1 = (await post(s, buy())).json().transaction.id
    await post(s, { type: 'sell', date: '2026-02-01', shares: '5', price: '1' })
    const res = await call(t.app, 'DELETE', `/stocks/${s}/transactions/${b1}`)
    expect(res.statusCode).toBe(409)
    expect(res.json()).toMatchObject({ code: 'negative_position', date: '2026-02-01' })
  })

  it('TC-U-1634 selling out removes the cache row, deleting the last entry too', async () => {
    const s = await stock('SS1634')
    const b = (await post(s, buy())).json().transaction.id
    const sell = await post(s, { type: 'sell', date: '2026-02-01', shares: '10', price: '1' })
    expect(sell.json().position).toMatchObject({ shares: '0', soldOut: true })
    expect(await holdingRow(s)).toBeUndefined()
    await call(t.app, 'DELETE', `/stocks/${s}/transactions/${sell.json().transaction.id}`)
    expect((await holdingRow(s))?.shares).toBe('10.0000')
    await call(t.app, 'DELETE', `/stocks/${s}/transactions/${b}`)
    expect(await holdingRow(s)).toBeUndefined()
    expect((await list(s)).transactions).toHaveLength(0)
  })

  it('TC-U-1635 PATCH with no change writes nothing', async () => {
    const s = await stock('SS1635')
    const e = (await post(s, buy({ fee: '1.5' }))).json().transaction
    const res = await call(t.app, 'PATCH', `/stocks/${s}/transactions/${e.id}`, { shares: '10', fee: '1.5000' })
    expect(res.statusCode).toBe(200)
    expect(res.json().transaction.updatedAt).toBe(e.updatedAt)
    const changed = await call(t.app, 'PATCH', `/stocks/${s}/transactions/${e.id}`, { shares: '12', fee: null, time: '09:30' })
    expect(changed.json().transaction).toMatchObject({ shares: '12.0000', fee: null, time: '09:30' })
    expect(changed.json().position.shares).toBe('12')
  })

  it('TC-U-1636 delete then restore puts the entry back in place', async () => {
    const s = await stock('SS1636')
    const ids: string[] = []
    for (let i = 0; i < 3; i++) ids.push((await post(s, buy({ shares: String(i + 1) }))).json().transaction.id)
    const before = (await list(s)).transactions.map((x: Transaction) => x.id)
    expect(before).toEqual([ids[2], ids[1], ids[0]])
    const del = await call(t.app, 'DELETE', `/stocks/${s}/transactions/${ids[1]}`)
    expect(del.statusCode).toBe(200)
    const restore = await call(t.app, 'POST', `/stocks/${s}/transactions/restore`, { entry: del.json().snapshot })
    expect(restore.statusCode).toBe(201)
    expect((await list(s)).transactions.map((x: Transaction) => x.id)).toEqual(before)
    const again = await call(t.app, 'POST', `/stocks/${s}/transactions/restore`, { entry: del.json().snapshot })
    expect([again.statusCode, again.json().code]).toEqual([409, 'transaction_exists'])
  })

  it("TC-U-1637 another user's stock or entry is 404", async () => {
    const sv = await stock('SS1637V', V)
    const pv = await portfolioFor(t.handle.pool, V, 'USD')
    await fund(V, pv)
    const ev = (await call(appV, 'POST', `/stocks/${sv}/transactions`, buy({ portfolioId: pv }))).json().transaction.id
    const codes = [
      (await call(t.app, 'GET', `/stocks/${sv}/transactions`)).statusCode,
      (await post(sv, buy())).statusCode,
      (await call(t.app, 'PATCH', `/stocks/${sv}/transactions/${ev}`, { shares: '1' })).statusCode,
      (await call(t.app, 'DELETE', `/stocks/${sv}/transactions/${ev}`)).statusCode,
    ]
    expect(codes).toEqual([404, 404, 404, 404])
    expect((await call(appV, 'GET', `/stocks/${sv}/transactions`)).json().transactions).toHaveLength(1)
  })

  it('TC-U-1638 the cache matches the log after random writes', async () => {
    const s = await stock('SS1638')
    let seed = 1600
    const rnd = (k: number) => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff
      return seed % k
    }
    let mismatches = 0
    for (let i = 0; i < 200; i++) {
      const log = (await list(s)).transactions as Transaction[]
      const op = rnd(3)
      const date = `2026-0${1 + rnd(9)}-1${rnd(9)}`
      if (op === 0 || log.length === 0) {
        await post(s, rnd(2) ? buy({ date, shares: String(1 + rnd(20)), price: String(rnd(300)), fee: rnd(2) ? '1' : undefined }) : { type: 'sell', date, shares: String(1 + rnd(8)), price: '50' })
      } else {
        const pick = log[rnd(log.length)] as Transaction
        if (op === 1) await call(t.app, 'PATCH', `/stocks/${s}/transactions/${pick.id}`, { shares: String(1 + rnd(20)), date })
        else await call(t.app, 'DELETE', `/stocks/${s}/transactions/${pick.id}`)
      }
      const after = (await list(s)).transactions as Transaction[]
      const expected = holdingOfPosition(positionOf(after))
      const row = await holdingRow(s)
      const actual = row ? { shares: row.shares, averageCost: row.average_cost, costCurrency: row.cost_currency } : null
      const norm = (h: { shares: string; averageCost: string } | null) => (h ? `${Number(h.shares)}|${h.averageCost}` : null)
      if (norm(expected as never) !== norm(actual as never)) mismatches++
    }
    expect(mismatches).toBe(0)
  })

  it('TC-U-1639 concurrent sells cannot both pass', async () => {
    const s = await stock('SS1639')
    await post(s, buy())
    const sell = () => post(s, { type: 'sell', date: '2026-02-01', shares: '10', price: '1' })
    const results = await Promise.all([sell(), sell()])
    expect(results.map((r) => r.statusCode).sort()).toEqual([201, 409])
    expect((await list(s)).position.shares).toBe('0')
  })

  it('TC-U-1640 the limit', async () => {
    const s = await stock('SS1640')
    await t.handle.pool.query(
      `insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency)
       select $1, $2, $3, 'buy', '2026-01-01', 1, 1, 'USD' from generate_series(1, 1000)`,
      [U, s, await mainPortfolio(t.handle.pool, U)],
    )
    const res = await post(s, buy())
    expect(res.statusCode).toBe(409)
    expect(res.json()).toMatchObject({ code: 'transaction_limit', limit: 1000 })
  })

  it('TC-U-1642 the date bound follows the clock', async () => {
    const s = await stock('SS1642')
    expect((await post(s, buy({ date: '2026-12-06' }))).statusCode).toBe(201)
    const late = await post(s, buy({ date: '2026-12-07' }))
    expect(late.statusCode).toBe(400)
    expect(late.json().errors.map((e: { path: string }) => e.path)).toEqual(['date'])
  })

  it('validation errors carry field paths and no amounts', async () => {
    const s = await stock('SS1643')
    const res = await post(s, { type: 'hold', date: '2999-01-01', shares: '0', price: 5, fee: '-1' })
    expect(res.statusCode).toBe(400)
    const paths = res.json().errors.map((e: { path: string }) => e.path).sort()
    expect(paths).toEqual(['date', 'fee', 'price', 'shares', 'type'])
    const extra = await post(s, buy({ extra: 1 }))
    expect(extra.json().errors.map((e: { path: string }) => e.path)).toEqual(['extra'])
    const nul = await post(s, buy({ note: 'a\u0000b' }))
    expect([nul.statusCode, nul.json().errors[0].path]).toEqual([400, 'note'])
    expect((await post(s, null)).statusCode).toBe(400)
    expect((await call(t.app, 'POST', '/stocks/not-a-uuid/transactions', buy())).statusCode).toBe(400)
    expect(JSON.stringify(res.json())).not.toContain('2999')
  })

  it('a held-unknown stock gets amounts with the first entry, and lists as heldUnknown first', async () => {
    const s = await stock('SS1644')
    await t.handle.pool.query("insert into app.holdings (stock_id, user_id, cost_currency) values ($1,$2,'USD')", [s, U])
    expect((await list(s)).heldUnknown).toBe(true)
    await post(s, buy())
    expect((await list(s)).heldUnknown).toBe(false)
    expect((await holdingRow(s))?.shares).toBe('10.0000')
  })

  it('PATCH never changes the currency (it is an unknown key) and checks the order rule', async () => {
    const s = await stock('SS1645')
    const a = (await post(s, buy())).json().transaction.id
    const only = await call(t.app, 'PATCH', `/stocks/${s}/transactions/${a}`, { currency: 'THB' })
    expect([only.statusCode, only.json().errors?.[0]?.path]).toEqual([400, 'currency'])
    await post(s, buy())
    const sellId = (await post(s, { type: 'sell', date: '2026-02-01', shares: '5', price: '1' })).json().transaction.id
    const move = await call(t.app, 'PATCH', `/stocks/${s}/transactions/${sellId}`, { date: '2026-01-01' })
    expect([move.statusCode, move.json().code]).toEqual([409, 'negative_position'])
    expect((await call(t.app, 'PATCH', `/stocks/${s}/transactions/${uuidv7()}`, { shares: '1' })).statusCode).toBe(404)
  })

  it('restore validates its entry', async () => {
    const s = await stock('SS1646')
    const e = (await post(s, buy())).json().transaction
    const del = (await call(t.app, 'DELETE', `/stocks/${s}/transactions/${e.id}`)).json().snapshot
    const bad = await call(t.app, 'POST', `/stocks/${s}/transactions/restore`, { entry: { ...del, shares: '0', bogus: 1, currency: undefined } })
    expect(bad.statusCode).toBe(400)
    expect(bad.json().errors.map((x: { path: string }) => x.path).sort()).toEqual(['entry.bogus', 'entry.currency', 'entry.shares'])
    expect((await call(t.app, 'POST', `/stocks/${s}/transactions/restore`, {})).statusCode).toBe(400)
    expect((await call(t.app, 'POST', `/stocks/${uuidv7()}/transactions/restore`, { entry: del })).statusCode).toBe(404)
  })
})
