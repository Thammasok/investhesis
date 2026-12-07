import { eq } from 'drizzle-orm'
import type { Pool } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { uuidv7 } from '../lib/ids.ts'
import { createDb, type DbHandle } from './client.ts'
import { shareTransactions } from './schema/index.ts'
import { deleteUserRows, mainPortfolio, newUserId, testDatabaseUrl } from '../../test/db.ts'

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
    [id, user, 'T' + id.slice(-8).toUpperCase()],
  )
  return id
}

type Entry = {
  type?: string
  date?: string
  time?: string | null
  shares?: string
  price?: string
  fee?: string | null
  currency?: string
  note?: string | null
}
const insertEntry = async (stock: string, user: string, e: Entry = {}) =>
  pool.query(
    'insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, trade_time, shares, price, fee, currency, note) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
    [user, stock, await mainPortfolio(pool, user), e.type ?? 'buy', e.date ?? '2026-11-20', e.time ?? null, e.shares ?? '10', e.price ?? '100', e.fee ?? null, e.currency ?? 'USD', e.note ?? null],
  )

const failure = async (p: Promise<unknown>) => {
  try {
    await p
  } catch (e) {
    return e as { code?: string }
  }
  throw new Error('expected the statement to fail')
}

describe('share_transactions schema constraints', () => {
  it('TC-U-1620 entries go with their stock', async () => {
    const s = await insertStock()
    await insertEntry(s, U)
    await insertEntry(s, U, { type: 'sell' })
    await insertEntry(s, U, { shares: '1' })
    await pool.query('delete from app.stocks where id = $1', [s])
    const { rows } = await pool.query('select count(*)::int as n from app.share_transactions where stock_id = $1', [s])
    expect(rows[0].n).toBe(0)
  })

  it("TC-U-1621 an entry cannot point at another user's stock", async () => {
    const s = await insertStock()
    expect((await failure(insertEntry(s, V))).code).toBe('23503')
  })

  it('TC-U-1622 database checks guard the fields', async () => {
    const s = await insertStock()
    const bad: Entry[] = [
      { type: 'hold' },
      { shares: '0' },
      { price: '-1' },
      { fee: '-1' },
      { currency: 'EUR' },
      { note: '' },
      { note: 'a'.repeat(501) },
    ]
    for (const entry of bad) expect((await failure(insertEntry(s, U, entry))).code).toBe('23514')
    await insertEntry(s, U, { price: '0', fee: '0', note: 'a'.repeat(500), shares: '0.0001' })
  })

  it('TC-U-1623 values come back as strings', async () => {
    const s = await insertStock()
    await insertEntry(s, U, { date: '2024-02-29', time: '09:05', price: '110.5' })
    const [row] = await handle.db.select().from(shareTransactions).where(eq(shareTransactions.stockId, s))
    expect(row?.tradeDate).toBe('2024-02-29')
    expect(row?.tradeTime).toBe('09:05:00')
    expect(row?.price).toBe('110.5000')
    expect(row?.openingBalance).toBe(false)
    expect(typeof row?.seq).toBe('number')
  })

  it('the seq grows with each insert and the id pair is unique', async () => {
    const s = await insertStock()
    await insertEntry(s, U)
    await insertEntry(s, U)
    const rows = await handle.db.select().from(shareTransactions).where(eq(shareTransactions.stockId, s))
    const [a, b] = rows.map((r) => r.seq)
    expect(b).toBeGreaterThan(a as number)
    const first = rows[0]
    const dup = pool.query('insert into app.share_transactions (id, user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency) values ($1,$2,$3,$9,$4,$5,$6,$7,$8)', [first?.id, U, s, 'buy', '2026-11-20', '1', '1', 'USD', first?.portfolioId])
    expect((await failure(dup)).code).toBe('23505')
  })
})
