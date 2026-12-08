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
    [id, user, 'P' + id.slice(-8).toUpperCase()],
  )
  return id
}
const portfolio = async (user: string, name: string, key = name.toLowerCase()): Promise<string> => {
  const { rows } = await pool.query('insert into app.portfolios (user_id, name, name_key) values ($1,$2,$3) returning id', [user, name, key])
  return rows[0].id as string
}
const trade = (user: string, stockId: string, portfolioId: string | null) =>
  pool.query(
    "insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency) values ($1,$2,$3,'buy','2026-12-01',1,1,'USD')",
    [user, stockId, portfolioId],
  )
const failure = async (p: Promise<unknown>) => {
  try {
    await p
  } catch (e) {
    return e as { code?: string }
  }
  throw new Error('expected the statement to fail')
}

describe('portfolios schema constraints', () => {
  it('TC-U-1923 portfolio_id is required and must belong to the same user', async () => {
    const p1 = await portfolio(U, 'P1x')
    const s2 = await stock(V)
    expect((await failure(trade(V, s2, null))).code).toBe('23502')
    expect((await failure(trade(V, s2, p1))).code).toBe('23503')
  })

  it('TC-U-1924 a portfolio with transactions cannot be deleted', async () => {
    const s = await stock(U)
    const p = await portfolio(U, 'Held')
    await trade(U, s, p)
    expect((await failure(pool.query('delete from app.portfolios where id = $1', [p]))).code).toBe('23503')
    await pool.query('delete from app.share_transactions where portfolio_id = $1', [p])
    await pool.query('delete from app.portfolios where id = $1', [p])
    const { rows } = await pool.query('select count(*)::int n from app.portfolios where id = $1', [p])
    expect(rows[0].n).toBe(0)
  })

  it('TC-U-1925 name rules in the database', async () => {
    await portfolio(U, 'Dime')
    expect((await failure(portfolio(U, '', 'x1'))).code).toBe('23514')
    expect((await failure(portfolio(U, ' Dime', 'x2'))).code).toBe('23514')
    expect((await failure(portfolio(U, 'DIME', 'dime'))).code).toBe('23505')
    expect((await failure(pool.query("insert into app.portfolios (user_id, name, name_key, description) values ($1,'D2','d2','')", [U]))).code).toBe('23514')
  })

  it('TC-U-1926 deleting a stock cascades its per-portfolio cache rows', async () => {
    const s = await stock(U)
    const p = await portfolio(U, 'Cache')
    await trade(U, s, p)
    await pool.query("insert into app.portfolio_holdings (portfolio_id, stock_id, user_id, shares, average_cost, cost_currency) values ($1,$2,$3,1,1,'USD')", [p, s, U])
    await pool.query('delete from app.stocks where id = $1', [s])
    const cache = await pool.query('select count(*)::int n from app.portfolio_holdings where portfolio_id = $1', [p])
    const pf = await pool.query('select count(*)::int n from app.portfolios where id = $1', [p])
    expect([cache.rows[0].n, pf.rows[0].n]).toEqual([0, 1])
  })

  it('TC-U-1926 a cache row needs shares above 0 and its own user portfolio', async () => {
    const s = await stock(U)
    const pv = await portfolio(V, 'Other')
    const bad = (shares: string, p: string) =>
      pool.query("insert into app.portfolio_holdings (portfolio_id, stock_id, user_id, shares, average_cost, cost_currency) values ($1,$2,$3,$4,1,'USD')", [p, s, U, shares])
    expect((await failure(bad('0', pv))).code).toBe('23514')
    expect((await failure(bad('1', pv))).code).toBe('23503')
  })
})

describe('portfolios v1.1 currency column', () => {
  it('TC-U-2010 the CHECK accepts USD, THB and NULL and refuses anything else', async () => {
    const p = await portfolio(U, 'Cur')
    const set = (v: string | null) => pool.query('update app.portfolios set currency = $1 where id = $2', [v, p])
    await set('USD')
    await set('THB')
    await set(null)
    expect((await failure(set('EUR'))).code).toBe('23514')
    expect((await failure(set('usd'))).code).toBe('23514')
  })
})
