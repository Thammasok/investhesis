import type { Pool } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { uuidv7 } from '../lib/ids.ts'
import { createDb, type DbHandle } from './client.ts'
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

const stock = async (user: string): Promise<string> => {
  const id = uuidv7()
  await pool.query(
    "insert into app.stocks (id, user_id, market, exchange, currency, ticker, name) values ($1,$2,'US','NASDAQ','USD',$3,'name')",
    [id, user, 'C' + id.slice(-8).toUpperCase()],
  )
  return id
}
const portfolio = async (user: string, name: string): Promise<string> => {
  const { rows } = await pool.query('insert into app.portfolios (user_id, name, name_key) values ($1,$2,$3) returning id', [user, name, name.toLowerCase()])
  return rows[0].id as string
}
type Row = { kind: string; amount?: string; rate?: string | null; received?: string | null; stockId?: string | null; note?: string | null }
const cash = (user: string, portfolioId: string, r: Row) =>
  pool.query(
    "insert into app.cash_entries (user_id, portfolio_id, kind, entry_date, currency, amount, rate, amount_received, stock_id, note) values ($1,$2,$3,'2026-12-01','USD',$4,$5,$6,$7,$8)",
    [user, portfolioId, r.kind, r.amount ?? '100', r.rate ?? null, r.received ?? null, r.stockId ?? null, r.note ?? null],
  )
const failure = async (p: Promise<unknown>) => {
  try {
    await p
  } catch (e) {
    return e as { code?: string }
  }
  throw new Error('expected the statement to fail')
}

describe('cash_entries schema constraints', () => {
  it('TC-U-3210 kind-specific columns are enforced by the database', async () => {
    // Arrange
    const p = await portfolio(U, 'Kinds')
    const s = await stock(U)
    const bad: Row[] = [
      { kind: 'conversion', received: '2840.9091' },
      { kind: 'conversion', rate: '35.2' },
      { kind: 'deposit', rate: '35.2' },
      { kind: 'deposit', received: '10' },
      { kind: 'deposit', stockId: s },
      { kind: 'deposit', amount: '0' },
      { kind: 'bonus' },
      { kind: 'deposit', note: '' },
    ]

    // Act
    const codes = await Promise.all(bad.map(async (r) => (await failure(cash(U, p, r))).code))

    // Assert
    expect(codes).toEqual(bad.map(() => '23514'))
    await cash(U, p, { kind: 'conversion', rate: '35.2', received: '2840.9091' })
    await cash(U, p, { kind: 'dividend', stockId: s })
  })

  it('TC-U-3211 a portfolio with cash cannot be deleted by SQL', async () => {
    const p = await portfolio(U, 'Held cash')
    await cash(U, p, { kind: 'deposit' })
    expect((await failure(pool.query('delete from app.portfolios where id = $1', [p]))).code).toBe('23503')
    await pool.query('delete from app.cash_entries where portfolio_id = $1', [p])
    await pool.query('delete from app.portfolios where id = $1', [p])
    const { rows } = await pool.query('select count(*)::int n from app.portfolios where id = $1', [p])
    expect(rows[0].n).toBe(0)
  })

  it('TC-U-3212 deleting a stock keeps its dividend', async () => {
    const p = await portfolio(U, 'Dividends')
    const s = await stock(U)
    await cash(U, p, { kind: 'dividend', stockId: s, amount: '12.4' })
    await pool.query('delete from app.stocks where id = $1', [s])
    const { rows } = await pool.query("select stock_id, amount::text from app.cash_entries where portfolio_id = $1 and kind = 'dividend'", [p])
    expect(rows).toEqual([{ stock_id: null, amount: '12.4000' }])
  })

  it('TC-U-3213 another user cannot use a portfolio or a stock of someone else', async () => {
    const p = await portfolio(U, 'Mine')
    const theirs = await stock(U)
    expect((await failure(cash(V, p, { kind: 'deposit' }))).code).toBe('23503')
    expect((await failure(cash(V, await portfolio(V, 'Theirs'), { kind: 'dividend', stockId: theirs }))).code).toBe('23503')
  })
})
