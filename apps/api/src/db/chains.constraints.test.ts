import { chainKey } from '@investhesis/domain'
import type { Pool } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { uuidv7 } from '../lib/ids.ts'
import { createDb, type DbHandle } from './client.ts'
import { deleteUserRows, newUserId, testDatabaseUrl } from '../../test/db.ts'

/** Value chains v2.0 T-002: constraints of app.chains and app.chain_stocks (needs `pnpm db:start`). */
let handle: DbHandle
let pool: Pool
const A = newUserId()
const B = newUserId()

beforeAll(() => {
  handle = createDb({ databaseUrl: testDatabaseUrl, dbPoolMax: 3 })
  pool = handle.pool
})
afterAll(async () => {
  await deleteUserRows(handle, A, B)
  await handle.close()
})

async function insertStock(user: string): Promise<string> {
  const id = uuidv7()
  await pool.query(
    "insert into app.stocks (id, user_id, market, exchange, currency, ticker, name) values ($1,$2,'US','NASDAQ','USD',$3,'name')",
    [id, user, 'T' + id.slice(-8).toUpperCase()],
  )
  return id
}

type ChainOpts = { name?: string; key?: string; description?: string | null; order?: number }
async function insertChain(user: string, o: ChainOpts = {}): Promise<string> {
  const id = uuidv7()
  const name = o.name ?? `chain ${id.slice(-8)}`
  await pool.query('insert into app.chains (id, user_id, name, name_key, description, sort_order) values ($1,$2,$3,$4,$5,$6)', [
    id,
    user,
    name,
    o.key ?? chainKey(name),
    o.description ?? null,
    o.order ?? Math.floor(Math.random() * 1_000_000),
  ])
  return id
}
const join = (chain: string, stock: string, user: string, position: string | null = null) =>
  pool.query('insert into app.chain_stocks (chain_id, stock_id, user_id, position) values ($1,$2,$3,$4)', [chain, stock, user, position])

const failure = async (p: Promise<unknown>) => {
  try {
    await p
  } catch (e) {
    return e as { code?: string; constraint?: string }
  }
  throw new Error('expected the statement to fail')
}

describe('chains schema constraints', () => {
  it('TC-U-1310 a chain name key is unique per user, not across users', async () => {
    await insertChain(A, { name: 'AI & Semis', key: 'ai & semis' })
    const dup = await failure(insertChain(A, { name: 'ai & semis', key: 'ai & semis' }))
    expect(dup.code).toBe('23505')
    expect(dup.constraint).toBe('chains_user_key')
    await expect(insertChain(B, { name: 'AI & Semis', key: 'ai & semis' })).resolves.toBeTruthy()
  })

  it("TC-U-1311 a membership cannot join one user's stock to another user's chain", async () => {
    const c = await insertChain(A)
    const s = await insertStock(B)
    expect((await failure(join(c, s, A))).code).toBe('23503')
    expect((await failure(join(c, s, B))).code).toBe('23503')
  })

  it('TC-U-1312 order is unique per user but swappable inside a transaction', async () => {
    const x = await insertChain(A, { order: 0 })
    const y = await insertChain(A, { order: 1 })
    const client = await pool.connect()
    try {
      await client.query('begin')
      await client.query('update app.chains set sort_order = 1 where id = $1', [x])
      await client.query('update app.chains set sort_order = 0 where id = $1', [y])
      await client.query('commit')
    } finally {
      client.release()
    }
    const { rows } = await pool.query('select id, sort_order from app.chains where id = any($1) order by sort_order', [[x, y]])
    expect(rows.map((r) => r.id)).toEqual([y, x])

    // a single update that lands on a taken order fails when it commits
    const e = await failure(pool.query('update app.chains set sort_order = 1 where id = $1', [y]))
    expect(e.code).toBe('23505')
    expect(e.constraint).toBe('chains_user_order')
  })

  it('TC-U-1313 checks on name, description and position', async () => {
    const c = await insertChain(A)
    const s = await insertStock(A)
    for (const bad of [{ name: ' x' }, { name: 'x'.repeat(61) }, { name: '' }, { description: '' }, { description: 'd'.repeat(501) }]) {
      expect([JSON.stringify(bad).slice(0, 40), (await failure(insertChain(A, { name: 'ok name', ...bad }))).code]).toEqual([JSON.stringify(bad).slice(0, 40), '23514'])
    }
    expect((await failure(join(c, s, A, 'None'))).code).toBe('23514')
    // the limits themselves are allowed
    await insertChain(A, { name: '😀'.repeat(60), description: 'd'.repeat(500) })
    await join(c, s, A, 'Integrated')
  })

  it('TC-U-1314 deleting a stock or a chain cascades to memberships only', async () => {
    const c = await insertChain(A)
    const s1 = await insertStock(A)
    const s2 = await insertStock(A)
    await join(c, s1, A)
    await join(c, s2, A, 'Upstream')
    await pool.query('delete from app.stocks where id = $1', [s1])
    const afterStock = await pool.query('select stock_id from app.chain_stocks where chain_id = $1', [c])
    expect(afterStock.rows.map((r) => r.stock_id)).toEqual([s2])
    expect((await pool.query('select 1 from app.chains where id = $1', [c])).rowCount).toBe(1)

    await pool.query('delete from app.chains where id = $1', [c])
    expect((await pool.query('select 1 from app.chain_stocks where chain_id = $1', [c])).rowCount).toBe(0)
    expect((await pool.query('select 1 from app.stocks where id = $1', [s2])).rowCount).toBe(1)
  })

  it('TC-U-1314 one stock can belong to several chains, but only once to each', async () => {
    const [c1, c2, s] = [await insertChain(A), await insertChain(A), await insertStock(A)]
    await join(c1, s, A)
    await join(c2, s, A)
    expect((await failure(join(c1, s, A))).code).toBe('23505')
  })
})
