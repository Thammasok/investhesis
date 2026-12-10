import { eq } from 'drizzle-orm'
import type { Pool } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { uuidv7 } from '../lib/ids.ts'
import { createDb, type DbHandle } from './client.ts'
import { ceoYears } from './schema/index.ts'
import { deleteUserRows, newUserId, testDatabaseUrl } from '../../test/db.ts'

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
  await pool.query(
    "insert into app.stocks (id, user_id, market, exchange, currency, ticker, name) values ($1,$2,'US','NASDAQ','USD',$3,'name')",
    [id, user, 'C' + id.slice(-8).toUpperCase()],
  )
  return id
}

type Row = { year?: number; name?: string; style?: string; note?: string | null }
const insertRow = (stock: string, user: string, r: Row = {}) =>
  pool.query('insert into app.ceo_years (user_id, stock_id, year, ceo_name, style, note) values ($1,$2,$3,$4,$5,$6)', [
    user,
    stock,
    r.year ?? 2024,
    r.name ?? 'Jane',
    r.style ?? 'operator',
    r.note ?? null,
  ])

const failure = async (p: Promise<unknown>) => {
  try {
    await p
  } catch (e) {
    return e as { code?: string; constraint?: string }
  }
  throw new Error('expected the statement to fail')
}

describe('ceo_years schema constraints', () => {
  it('rows go with their stock', async () => {
    const s = await insertStock()
    await insertRow(s, U)
    await insertRow(s, U, { year: 2023 })
    await pool.query('delete from app.stocks where id = $1', [s])
    expect((await pool.query('select count(*)::int n from app.ceo_years where stock_id = $1', [s])).rows[0].n).toBe(0)
  })

  it("a row cannot point at another user's stock", async () => {
    const s = await insertStock()
    expect((await failure(insertRow(s, V))).code).toBe('23503')
  })

  it('one row per stock and year', async () => {
    const s = await insertStock()
    await insertRow(s, U)
    expect(await failure(insertRow(s, U, { name: 'Other' }))).toMatchObject({ code: '23505', constraint: 'ceo_years_stock_year_key' })
  })

  it.each([
    ['year below range', { year: 1899 }],
    ['year above range', { year: 2201 }],
    ['empty name', { name: '' }],
    ['101-character name', { name: 'n'.repeat(101) }],
    ['unknown style', { style: 'boss' }],
    ['empty note', { note: '' }],
    ['1,001-character note', { note: 'n'.repeat(1001) }],
  ] as [string, Row][])('refuses %s', async (_label, r) => {
    const s = await insertStock()
    expect((await failure(insertRow(s, U, r))).code).toBe('23514')
  })

  it('accepts the bounds and Drizzle reads a row', async () => {
    const s = await insertStock()
    await insertRow(s, U, { year: 1900, name: 'n'.repeat(100), note: 'n'.repeat(1000) })
    await insertRow(s, U, { year: 2200, style: 'financial_engineer' })
    const rows = await handle.db.select().from(ceoYears).where(eq(ceoYears.stockId, s))
    expect(rows.map((r) => r.year).sort()).toEqual([1900, 2200])
    expect(rows.every((r) => r.createdAt instanceof Date)).toBe(true)
  })
})
