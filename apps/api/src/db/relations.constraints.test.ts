import type { Pool } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { uuidv7 } from '../lib/ids.ts'
import { createDb, type DbHandle } from './client.ts'
import { deleteUserRows, newUserId, testDatabaseUrl } from '../../test/db.ts'

/** Stock relations T-003: constraints of the three tables (needs `pnpm db:start`). */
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

async function stock(user: string): Promise<string> {
  const id = uuidv7()
  await pool.query(
    "insert into app.stocks (id, user_id, market, exchange, currency, ticker, name) values ($1,$2,'US','NASDAQ','USD',$3,'name')",
    [id, user, 'T' + id.slice(-8).toUpperCase()],
  )
  return id
}

async function company(user: string, name = `co ${uuidv7().slice(-10)}`): Promise<string> {
  const id = uuidv7()
  await pool.query('insert into app.outside_companies (id, user_id, name, name_key) values ($1,$2,$3,$4)', [id, user, name, name.toLowerCase()])
  return id
}

type End = { stock?: string; company?: string }
type Extra = { role?: string | null }
async function relation(user: string, kind: string, from: End, to: End, extra: Extra = {}): Promise<string> {
  const id = uuidv7()
  await pool.query(
    `insert into app.stock_relations (id, user_id, kind, from_stock_id, from_company_id, to_stock_id, to_company_id, role)
     values ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [id, user, kind, from.stock ?? null, from.company ?? null, to.stock ?? null, to.company ?? null, extra.role ?? null],
  )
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
const count = async (sql: string, args: unknown[]) => Number((await pool.query(sql, args)).rows[0].n)

describe('stock relations constraints', () => {
  it('TC-U-1519 one end type per end', async () => {
    const s = await stock(A)
    const c = await company(A)
    const t = await stock(A)
    const both = await failure(relation(A, 'supplies', { stock: s, company: c }, { stock: t }))
    const neither = await failure(relation(A, 'supplies', {}, { stock: t }))
    expect([both.code, both.constraint]).toEqual(['23514', 'stock_relations_one_from'])
    expect([neither.code, neither.constraint]).toEqual(['23514', 'stock_relations_one_from'])
  })

  it('TC-U-1520 uniqueness spans end types and competes order', async () => {
    const s = await stock(A)
    const c = await company(A)
    await relation(A, 'supplies', { stock: s }, { company: c })
    expect((await failure(relation(A, 'supplies', { stock: s }, { company: c }))).code).toBe('23505')
    await expect(relation(A, 'supplies', { company: c }, { stock: s })).resolves.toBeTruthy()
    const [lo, hi] = s < c ? [s, c] : [c, s]
    const end = (id: string): End => (id === s ? { stock: id } : { company: id })
    expect((await failure(relation(A, 'competes', end(hi), end(lo)))).constraint).toBe('stock_relations_competes_order')
    await relation(A, 'competes', end(lo), end(hi))
    expect((await failure(relation(A, 'competes', end(lo), end(hi)))).code).toBe('23505')
  })

  it("TC-U-1521 rows of two users can never be joined", async () => {
    const sa = await stock(A)
    const cb = await company(B)
    expect((await failure(relation(A, 'supplies', { stock: sa }, { company: cb }))).code).toBe('23503')
  })

  it('TC-U-1522 cascades', async () => {
    const s = await stock(A)
    const c = await company(A)
    const d = await company(A)
    await relation(A, 'supplies', { stock: s }, { company: c })
    await relation(A, 'supplies', { company: c }, { company: d })
    for (const i of [0, 1]) await pool.query("insert into app.watch_points (id, user_id, stock_id, text, sort_order) values ($1,$2,$3,'w',$4)", [uuidv7(), A, s, i])
    await pool.query('delete from app.stocks where id = $1', [s])
    expect(await count('select count(*) n from app.stock_relations where from_stock_id = $1 or to_stock_id = $1', [s])).toBe(0)
    expect(await count('select count(*) n from app.watch_points where stock_id = $1', [s])).toBe(0)
    expect(await count('select count(*) n from app.stock_relations where from_company_id = $1', [c])).toBe(1)
    await pool.query('delete from app.outside_companies where id = $1', [c])
    expect(await count('select count(*) n from app.stock_relations where from_company_id = $1 or to_company_id = $1', [c])).toBe(0)
  })

  it('TC-U-1523 self, fields on competes and the has-stock rule', async () => {
    const s = await stock(A)
    const c = await company(A)
    const d = await company(A)
    expect((await failure(relation(A, 'supplies', { stock: s }, { stock: s }))).constraint).toBe('stock_relations_not_self')
    const [lo, hi] = s < c ? [s, c] : [c, s]
    const end = (id: string): End => (id === s ? { stock: id } : { company: id })
    expect((await failure(relation(A, 'competes', end(lo), end(hi), { role: 'x' }))).constraint).toBe('stock_relations_competes_fields')
    const [x, y] = c < d ? [c, d] : [d, c]
    expect((await failure(relation(A, 'competes', { company: x }, { company: y }))).constraint).toBe('stock_relations_has_stock')
    await expect(relation(A, 'supplies', { company: c }, { company: d })).resolves.toBeTruthy()
  })

  it('TC-U-1524 name key unique per user, not across users', async () => {
    const key = `tsmc-${uuidv7().slice(-8)}`
    const insert = (user: string) =>
      pool.query('insert into app.outside_companies (id, user_id, name, name_key) values ($1,$2,$3,$4)', [uuidv7(), user, key, key])
    await insert(A)
    const dup = await failure(insert(A))
    expect([dup.code, dup.constraint]).toEqual(['23505', 'outside_companies_user_key'])
    await expect(insert(B)).resolves.toBeTruthy()
  })

  it('a watch-point order is unique per stock but checked at commit, so a swap works', async () => {
    const s = await stock(A)
    const [p0, p1] = [uuidv7(), uuidv7()]
    for (const [id, i] of [[p0, 0], [p1, 1]] as const) {
      await pool.query("insert into app.watch_points (id, user_id, stock_id, text, sort_order) values ($1,$2,$3,'w',$4)", [id, A, s, i])
    }
    expect((await failure(pool.query("insert into app.watch_points (id, user_id, stock_id, text, sort_order) values ($1,$2,$3,'dup',1)", [uuidv7(), A, s]))).constraint).toBe('watch_points_stock_order')
    await pool.query('update app.watch_points set sort_order = 1 - sort_order where stock_id = $1', [s])
    expect((await pool.query('select id from app.watch_points where stock_id = $1 order by sort_order', [s])).rows.map((r) => r.id)).toEqual([p1, p0])
    expect((await failure(pool.query("insert into app.watch_points (id, user_id, stock_id, text, sort_order) values ($1,$2,$3,' padded ',2)", [uuidv7(), A, s]))).code).toBe('23514')
  })
})
