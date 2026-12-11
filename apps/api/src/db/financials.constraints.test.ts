import type { Pool } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { uuidv7 } from '../lib/ids.ts'
import { createDb, type DbHandle } from './client.ts'
import { deleteUserRows, newUserId, testDatabaseUrl } from '../../test/db.ts'

// Financials T-010, TC-A-2696: the CHECKs, the partial unique indexes and the composite FKs, through SQL.
let handle: DbHandle
let pool: Pool
const U = newUserId()
const V = newUserId()

beforeAll(() => {
  handle = createDb({ databaseUrl: testDatabaseUrl, dbPoolMax: 2 })
  pool = handle.pool
})
afterAll(async () => {
  await deleteUserRows(handle, U, V)
  await handle.close()
})

async function insertStock(user = U): Promise<string> {
  const id = uuidv7()
  await pool.query("insert into app.stocks (id, user_id, market, exchange, currency, ticker, name) values ($1,$2,'US','NASDAQ','USD',$3,'name')", [id, user, 'F' + id.slice(-8).toUpperCase()])
  return id
}
const failure = async (p: Promise<unknown>) => {
  try {
    await p
  } catch (e) {
    return e as { code?: string; constraint?: string }
  }
  throw new Error('expected the statement to fail')
}

type Item = { statement?: string; key?: string; label?: string; kind?: string; parent?: string | null; position?: number }
const item = (stock: string, o: Item = {}, user = U) =>
  pool.query('insert into app.financial_line_items (user_id, stock_id, statement, key, label, parent_key, position, kind) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id', [
    user, stock, o.statement ?? 'income', o.key ?? 'totalRevenue', o.label ?? 'Total Revenue', o.parent ?? null, o.position ?? 0, o.kind ?? 'money',
  ])
type Period = { statement?: string; frequency?: string; ttm?: boolean; end?: string | null; currency?: string; label?: string | null; note?: string | null }
const period = (stock: string, o: Period = {}, user = U) =>
  pool.query('insert into app.financial_periods (user_id, stock_id, statement, frequency, is_ttm, period_end, currency, fiscal_label, source_note) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id', [
    user, stock, o.statement ?? 'income', o.frequency ?? 'annual', o.ttm ?? false, o.end === undefined ? (o.ttm ? null : '2025-11-30') : o.end, o.currency ?? 'USD', o.label ?? null, o.note ?? null,
  ])
const value = (periodId: string, itemId: string, v: string, source = 'manual', user = U) =>
  pool.query('insert into app.financial_values (period_id, line_item_id, user_id, value, source) values ($1,$2,$3,$4,$5)', [periodId, itemId, user, v, source])
const count = async (table: string, stock: string) => Number((await pool.query(`select count(*) n from app.${table} where stock_id = $1`, [stock])).rows[0].n)

describe('financial_line_items constraints', () => {
  it('TC-A-2696 key pattern and length, label length, kind and statement are checked', async () => {
    const s = await insertStock()
    const check = (o: Item) => failure(item(s, o))
    for (const key of ['Total', '1abc', 'a'.repeat(121), '', 'a b', 'a-b']) expect([key, (await check({ key })).code]).toEqual([key, '23514'])
    expect((await check({ label: '' })).code).toBe('23514')
    expect((await check({ label: 'x'.repeat(201) })).code).toBe('23514')
    expect((await check({ kind: 'x' })).code).toBe('23514')
    expect((await check({ statement: 'equity' })).code).toBe('23514')
    await item(s, { key: 'a'.repeat(120), label: 'x'.repeat(200) })
    await item(s, { key: 'b', label: 'ที่', kind: 'perShare' })
    expect((await failure(item(s, { key: 'b' }))).constraint).toBe('financial_line_items_stock_key')
    await item(s, { key: 'b', statement: 'balance' })
  })

  it('TC-A-2696 a parent key is checked at commit (deferred), so a batch may insert in any order', async () => {
    const s = await insertStock()
    const c = await pool.connect()
    try {
      await c.query('begin')
      const ins = (key: string, parent: string | null) =>
        c.query("insert into app.financial_line_items (user_id, stock_id, statement, key, label, parent_key, position, kind) values ($1,$2,'income',$3,'x',$4,0,'money')", [U, s, key, parent])
      await ins('child', 'parent')
      await ins('parent', null)
      await c.query('commit')
    } finally {
      c.release()
    }
    expect(await count('financial_line_items', s)).toBe(2)

    const bad = await pool.connect()
    try {
      await bad.query('begin')
      await bad.query("insert into app.financial_line_items (user_id, stock_id, statement, key, label, parent_key, position, kind) values ($1,$2,'income','orphan','x','missing',0,'money')", [U, s])
      const e = await failure(bad.query('commit'))
      expect([e.code, e.constraint]).toEqual(['23503', 'financial_line_items_parent'])
    } finally {
      await bad.query('rollback').catch(() => undefined)
      bad.release()
    }
  })
})

describe('financial_periods constraints', () => {
  it('TC-A-2696 TTM and date rules, text lengths, currency and the two partial unique indexes', async () => {
    const s = await insertStock()
    expect((await failure(period(s, { ttm: true, end: '2025-11-30' }))).code).toBe('23514')
    expect((await failure(period(s, { ttm: false, end: null }))).code).toBe('23514')
    expect((await failure(period(s, { end: '1899-12-31' }))).code).toBe('23514')
    expect((await failure(period(s, { label: 'x'.repeat(21) }))).code).toBe('23514')
    expect((await failure(period(s, { label: '' }))).code).toBe('23514')
    expect((await failure(period(s, { note: 'x'.repeat(501) }))).code).toBe('23514')
    expect((await failure(period(s, { currency: 'EUR' }))).code).toBe('23514')
    expect((await failure(period(s, { frequency: 'monthly' }))).code).toBe('23514')
    await period(s, { end: '1900-01-01', label: 'x'.repeat(20), note: 'n'.repeat(500) })

    await period(s, { end: '2025-11-30' })
    expect((await failure(period(s, { end: '2025-11-30' }))).constraint).toBe('financial_periods_dated')
    await period(s, { ttm: true })
    expect((await failure(period(s, { ttm: true }))).constraint).toBe('financial_periods_ttm')
    await period(s, { ttm: true, frequency: 'quarterly' })
    await period(s, { end: '2025-11-30', frequency: 'quarterly' })
    await period(s, { end: '2025-11-30', statement: 'balance' })
  })
})

describe('financial_values constraints', () => {
  it('TC-A-2696 numeric(28,4): 24 integer digits and 4 decimals are stored; 25 digits overflow; 5 decimals round; the source is checked', async () => {
    const s = await insertStock()
    const it1 = (await item(s)).rows[0].id as string
    const ids = [] as string[]
    for (const [i, end] of ['2020-01-01', '2021-01-01', '2022-01-01', '2023-01-01'].entries()) {
      ids.push((await period(s, { end })).rows[0].id as string)
      expect(i).toBeLessThan(4)
    }
    await value(ids[0] as string, it1, '999999999999999999999999.9999')
    await value(ids[1] as string, it1, '-0.0001')
    expect((await failure(value(ids[2] as string, it1, '1000000000000000000000000'))).code).toBe('22003')
    // Pinned: a fifth decimal place is rounded by numeric(28,4), not refused; the API refuses it before the database.
    await value(ids[2] as string, it1, '1.23456')
    expect((await pool.query('select value::text v from app.financial_values where period_id = $1', [ids[2]])).rows[0].v).toBe('1.2346')
    expect((await failure(value(ids[3] as string, it1, '1', 'x'))).code).toBe('23514')
    expect((await failure(value(ids[0] as string, it1, '2'))).code).toBe('23505')
  })

  it('TC-A-2696 a value of another user cannot reference this user\'s period or item (composite FKs)', async () => {
    const s = await insertStock()
    const p = (await period(s)).rows[0].id as string
    const i = (await item(s)).rows[0].id as string
    expect((await failure(value(p, i, '1', 'manual', V))).code).toBe('23503')
    const sv = await insertStock(V)
    const pv = (await period(sv, {}, V)).rows[0].id as string
    expect((await failure(value(pv, i, '1', 'manual', V))).code).toBe('23503')
    expect((await failure(period(s, { end: '2024-11-30' }, V))).code).toBe('23503')
    expect((await failure(item(s, { key: 'zz' }, V))).code).toBe('23503')
  })

  // F-FIN-3: nothing ties a value's period and line item to the same stock; both composite FKs only check the user.
  it.fails('TC-A-2696 [F-FIN-3] a value whose period and item belong to two different stocks of one user is refused', async () => {
    const a = await insertStock()
    const b = await insertStock()
    const p = (await period(a)).rows[0].id as string
    const i = (await item(b)).rows[0].id as string
    const e = await failure(value(p, i, '1'))
    expect(['23503', '23514']).toContain(e.code)
  })

  it('TC-A-2696 deleting the stock cascades to items, periods and values', async () => {
    const s = await insertStock()
    const p = (await period(s)).rows[0].id as string
    const i = (await item(s)).rows[0].id as string
    await value(p, i, '5')
    await pool.query('delete from app.stocks where id = $1', [s])
    expect([await count('financial_line_items', s), await count('financial_periods', s)]).toEqual([0, 0])
    expect((await pool.query('select count(*) n from app.financial_values where period_id = $1', [p])).rows[0].n).toBe('0')
  })
})
