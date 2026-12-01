import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { chainKey } from '@investhesis/domain'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { seedStock } from '../../../test/seed.ts'
import { uuidv7 } from '../../lib/ids.ts'
import { resolveChains } from './chain-refs.ts'

// Managed chains API (value-chains v2.0 T-003). DB-backed: needs `pnpm db:start`. Every test uses its own user.
let t: TestApp
beforeAll(async () => {
  t = await buildTestApp()
})
afterAll(() => t.cleanup())

const q = <T = Record<string, unknown>>(text: string, params: unknown[] = []) => t.handle.pool.query(text, params).then((r) => r.rows as T[])

async function mk(userId: string, name: string, order: number, description: string | null = null): Promise<string> {
  const id = uuidv7()
  await q('insert into app.chains (id, user_id, name, name_key, description, sort_order) values ($1,$2,$3,$4,$5,$6)', [id, userId, name, chainKey(name), description, order])
  return id
}
const join = (userId: string, chainId: string, stockId: string, position: string | null = null) =>
  q('insert into app.chain_stocks (chain_id, stock_id, user_id, position) values ($1,$2,$3,$4)', [chainId, stockId, userId, position])
const stock = (userId: string, ticker: string) => seedStock(t.handle, userId, ticker)
const orders = async (userId: string) => (await q<{ id: string; sort_order: number }>('select id, sort_order from app.chains where user_id = $1 order by sort_order', [userId])).map((r) => [r.id, r.sort_order] as const)
const legacy = async (stockId: string) => (await q<{ value_chain: string | null; value_chain_position: string | null }>('select value_chain, value_chain_position from app.stocks where id = $1', [stockId]))[0]
const call = (app: FastifyInstance, method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: object) =>
  app.inject({ method, url, ...(payload && { payload }) })
const as = async (userId: string) => ({ userId, app: await t.appFor(userId) })

describe('chains create, edit, merge, move, delete, restore', () => {
  it('TC-U-1320 create appends to the order and refuses a taken key', async () => {
    const { userId, app } = await as(newUserId())
    await mk(userId, 'AI & Semis', 0)
    await mk(userId, 'Oil', 1)
    const ok = await call(app, 'POST', '/chains', { name: 'EV Batteries', description: 'Cells' })
    expect(ok.statusCode).toBe(201)
    expect(ok.json()).toMatchObject({ name: 'EV Batteries', description: 'Cells', order: 2, stockCount: 0 })
    const dup = await call(app, 'POST', '/chains', { name: ' ai & semis ' })
    expect(dup.statusCode).toBe(409)
    expect(dup.json()).toMatchObject({ code: 'chain_exists', existingName: 'AI & Semis' })
    expect(dup.json().existingId).toBeTypeOf('string')
    expect((await call(app, 'GET', '/chains')).json().chains.map((c: { name: string }) => c.name)).toEqual(['AI & Semis', 'Oil', 'EV Batteries'])
  })

  it('TC-U-1321 the 200-chain limit', async () => {
    const { userId, app } = await as(newUserId())
    await q(`insert into app.chains (id, user_id, name, name_key, sort_order) select gen_random_uuid(), $1, 'c' || g, 'c' || g, g from generate_series(0, 199) g`, [userId])
    const res = await call(app, 'POST', '/chains', { name: 'One more' })
    expect(res.statusCode).toBe(409)
    expect(res.json().code).toBe('chain_limit')
    expect(await q('select 1 from app.chains where user_id = $1', [userId])).toHaveLength(200)
  })

  it('TC-U-1322 PATCH edits the description and renames by case only', async () => {
    const { userId, app } = await as(newUserId())
    const a = await mk(userId, 'ai semis', 0)
    const res = await call(app, 'PATCH', `/chains/${a}`, { name: 'AI Semis', description: 'Chips' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({ chain: { id: a, name: 'AI Semis', description: 'Chips' }, merged: null })
    expect((await q<{ name_key: string }>('select name_key from app.chains where id = $1', [a]))[0]?.name_key).toBe('ai semis')
    expect((await call(app, 'PATCH', `/chains/${a}`, { description: null })).json().chain.description).toBeNull()
    expect((await call(app, 'PATCH', `/chains/${a}`, {})).statusCode).toBe(400)
  })

  it('TC-U-1323 merge needs the flag and keeps the target position for shared stocks', async () => {
    const { userId, app } = await as(newUserId())
    const [s1, s2, s3] = [await stock(userId, 'S1'), await stock(userId, 'S2'), await stock(userId, 'S3')] as [string, string, string]
    const b = await mk(userId, 'AI & Semis', 0)
    const a = await mk(userId, 'AI semis', 1, 'old')
    const c = await mk(userId, 'Other', 2)
    await join(userId, a, s1, 'Upstream')
    await join(userId, a, s3, 'Midstream')
    await join(userId, b, s2)
    await join(userId, b, s3, 'Downstream')
    const first = await call(app, 'PATCH', `/chains/${a}`, { name: 'AI & Semis' })
    expect(first.statusCode).toBe(409)
    expect(first.json()).toMatchObject({ code: 'chain_exists', existingId: b, existingName: 'AI & Semis', existingCount: 2, overlap: 1 })
    expect(await orders(userId)).toEqual([[b, 0], [a, 1], [c, 2]])
    const second = await call(app, 'PATCH', `/chains/${a}`, { name: 'AI & Semis', merge: true })
    expect(second.statusCode).toBe(200)
    expect(second.json()).toMatchObject({ chain: { id: b, name: 'AI & Semis', description: 'old', stockCount: 3 }, merged: { fromId: a, moved: 1, overlap: 1 } })
    const members = await q<{ stock_id: string; position: string | null }>('select stock_id, position from app.chain_stocks where chain_id = $1', [b])
    expect(Object.fromEntries(members.map((m) => [m.stock_id, m.position]))).toEqual({ [s1]: 'Upstream', [s2]: null, [s3]: 'Downstream' })
    expect(await orders(userId)).toEqual([[b, 0], [c, 1]])
    expect(await legacy(s1)).toEqual({ value_chain: 'AI & Semis', value_chain_position: 'Upstream' })
  })

  it('TC-U-1324 move swaps with the neighbour and is a no-op at the ends', async () => {
    const { userId, app } = await as(newUserId())
    const [x, y, z] = [await mk(userId, 'x', 0), await mk(userId, 'y', 1), await mk(userId, 'z', 2)] as [string, string, string]
    const r1 = await call(app, 'POST', `/chains/${y}/move`, { direction: 'up' })
    expect([r1.statusCode, r1.json()]).toEqual([200, { order: 0 }])
    expect(await orders(userId)).toEqual([[y, 0], [x, 1], [z, 2]])
    expect((await call(app, 'POST', `/chains/${y}/move`, { direction: 'up' })).json()).toEqual({ order: 0 })
    expect((await call(app, 'POST', `/chains/${z}/move`, { direction: 'down' })).json()).toEqual({ order: 2 })
    expect(await orders(userId)).toEqual([[y, 0], [x, 1], [z, 2]])
  })

  it('TC-U-1325 delete returns a snapshot and restore puts it back in place', async () => {
    const { userId, app } = await as(newUserId())
    const [s1, s2] = [await stock(userId, 'S1'), await stock(userId, 'S2')] as [string, string]
    const x = await mk(userId, 'x', 0)
    const y = await mk(userId, 'y', 1, 'd')
    const z = await mk(userId, 'z', 2)
    await join(userId, y, s1, 'Upstream')
    await join(userId, y, s2)
    const before = (await q<{ created_at: Date }>('select created_at from app.chains where id = $1', [y]))[0]
    const del = await call(app, 'DELETE', `/chains/${y}`)
    expect(del.statusCode).toBe(200)
    const snap = del.json()
    expect(snap.chain).toMatchObject({ id: y, name: 'y', description: 'd', order: 1 })
    expect(snap.chain.createdAt).toBe(before?.created_at.toISOString())
    expect(snap.members).toHaveLength(2)
    expect(await orders(userId)).toEqual([[x, 0], [z, 1]])
    expect(await legacy(s1)).toEqual({ value_chain: null, value_chain_position: null })
    const res = await call(app, 'POST', '/chains/restore', snap)
    expect(res.statusCode).toBe(201)
    expect(res.json()).toMatchObject({ members: 2, skipped: 0, chain: { id: y, order: 1, stockCount: 2 } })
    expect(await orders(userId)).toEqual([[x, 0], [y, 1], [z, 2]])
    const pos = await q<{ stock_id: string; position: string | null }>('select stock_id, position from app.chain_stocks where chain_id = $1', [y])
    expect(Object.fromEntries(pos.map((m) => [m.stock_id, m.position]))).toEqual({ [s1]: 'Upstream', [s2]: null })
    expect(await legacy(s1)).toEqual({ value_chain: 'y', value_chain_position: 'Upstream' })
  })

  it('TC-U-1326 restore refuses a taken name or an existing id, and skips deleted stocks', async () => {
    const { userId, app } = await as(newUserId())
    const [s1, s2] = [await stock(userId, 'S1'), await stock(userId, 'S2')] as [string, string]
    const y = await mk(userId, 'y', 0)
    await join(userId, y, s1)
    await join(userId, y, s2)
    const snap = (await call(app, 'DELETE', `/chains/${y}`)).json()
    await mk(userId, ' Y '.trim().toUpperCase(), 0)
    const taken = await call(app, 'POST', '/chains/restore', snap)
    expect([taken.statusCode, taken.json().code]).toEqual([409, 'chain_exists'])
    await q('delete from app.chains where user_id = $1', [userId])
    await q('delete from app.stocks where id = $1', [s2])
    const ok = await call(app, 'POST', '/chains/restore', snap)
    expect([ok.statusCode, ok.json().members, ok.json().skipped]).toEqual([201, 1, 1])
    const again = await call(app, 'POST', '/chains/restore', snap)
    expect([again.statusCode, again.json().code]).toEqual([409, 'chain_restored'])
  })
})

describe('chain memberships', () => {
  it('TC-U-1327 add stocks is all or nothing and keeps existing members', async () => {
    const { userId, app } = await as(newUserId())
    const other = newUserId()
    const [s1, s2, s3, t1] = [await stock(userId, 'S1'), await stock(userId, 'S2'), await stock(userId, 'S3'), await stock(other, 'T1')] as [string, string, string, string]
    const c = await mk(userId, 'c', 0)
    await join(userId, c, s1, 'Upstream')
    const ok = await call(app, 'POST', `/chains/${c}/stocks`, { stockIds: [s1, s2, s3], position: 'Midstream' })
    expect([ok.statusCode, ok.json()]).toEqual([200, { added: [s2, s3], alreadyIn: [s1] }])
    const pos = await q<{ stock_id: string; position: string }>('select stock_id, position from app.chain_stocks where chain_id = $1', [c])
    expect(Object.fromEntries(pos.map((m) => [m.stock_id, m.position]))).toEqual({ [s1]: 'Upstream', [s2]: 'Midstream', [s3]: 'Midstream' })
    await q('delete from app.chain_stocks where chain_id = $1 and stock_id = $2', [c, s2])
    const bad = await call(app, 'POST', `/chains/${c}/stocks`, { stockIds: [s2, t1], position: null })
    expect([bad.statusCode, bad.json().code]).toEqual([404, 'not_found'])
    expect(await q('select 1 from app.chain_stocks where chain_id = $1 and stock_id = $2', [c, s2])).toHaveLength(0)
    expect((await call(app, 'POST', `/chains/${uuidv7()}/stocks`, { stockIds: [s2], position: null })).statusCode).toBe(404)
  })

  it('TC-U-1328 the 20-chains-per-stock limit on add', async () => {
    const { userId, app } = await as(newUserId())
    const s = await stock(userId, 'S1')
    for (let i = 0; i < 20; i++) await join(userId, await mk(userId, `n${i}`, i), s)
    const c = await mk(userId, 'extra', 20)
    const res = await call(app, 'POST', `/chains/${c}/stocks`, { stockIds: [s], position: null })
    expect(res.statusCode).toBe(409)
    expect(res.json()).toMatchObject({ code: 'stock_chain_limit', stockIds: [s] })
  })

  it('TC-U-1329 move and remove one membership, with the legacy mirror', async () => {
    const { userId, app } = await as(newUserId())
    const s = await stock(userId, 'S1')
    const a = await mk(userId, 'a', 0)
    const b = await mk(userId, 'b', 1)
    await join(userId, a, s, 'Upstream')
    await join(userId, b, s, 'Midstream')
    const moved = await call(app, 'PATCH', `/chains/${a}/stocks/${s}`, { position: 'Downstream' })
    expect([moved.statusCode, moved.json()]).toEqual([200, { chainId: a, name: 'a', order: 0, position: 'Downstream' }])
    expect(await legacy(s)).toEqual({ value_chain: 'a', value_chain_position: 'Downstream' })
    const del = await call(app, 'DELETE', `/chains/${a}/stocks/${s}`)
    expect(del.json()).toMatchObject({ chainId: a, stockId: s, position: 'Downstream' })
    expect(await legacy(s)).toEqual({ value_chain: 'b', value_chain_position: 'Midstream' })
    expect((await call(app, 'DELETE', `/chains/${b}/stocks/${s}`)).statusCode).toBe(200)
    expect(await legacy(s)).toEqual({ value_chain: null, value_chain_position: null })
    expect((await call(app, 'DELETE', `/chains/${b}/stocks/${s}`)).statusCode).toBe(404)
    expect((await call(app, 'PATCH', `/chains/${b}/stocks/${s}`, { position: null })).statusCode).toBe(404)
  })

  it('TC-U-1330 resolveChains reuses by key and creates missing chains in ref order', async () => {
    const userId = newUserId()
    const a = await mk(userId, 'AI & Semis', 0)
    const ids = await t.handle.db.transaction((tx) =>
      resolveChains(tx, userId, [{ name: 'ai & semis' }, { name: 'Gaming' }, { chainId: a }, { name: 'Cloud' }]),
    )
    const rows = await orders(userId)
    expect(ids[0]).toBe(a)
    expect(ids[2]).toBe(a)
    expect(rows).toEqual([[a, 0], [ids[1], 1], [ids[3], 2]])
    expect((await q<{ name: string }>('select name from app.chains where id = $1', [ids[1]]))[0]?.name).toBe('Gaming')
    await expect(t.handle.db.transaction((tx) => resolveChains(tx, userId, [{ name: 'Fresh' }, { chainId: a }, { chainId: uuidv7() }]))).rejects.toMatchObject({
      status: 400,
      code: 'validation_failed',
      errors: [{ path: 'chains.2.chainId' }],
    })
    expect(await orders(userId)).toHaveLength(3)
  })

  it('TC-U-1331 concurrent creates and the lock', async () => {
    const { userId, app } = await as(newUserId())
    const names = Array.from({ length: 10 }, (_, i) => `c${i}`)
    const res = await Promise.all([...names, 'Same', 'Same'].map((name) => call(app, 'POST', '/chains', { name })))
    const same = res.slice(10).map((r) => r.statusCode).sort()
    expect(same).toEqual([201, 409])
    expect(res.slice(0, 10).every((r) => r.statusCode === 201)).toBe(true)
    expect((await orders(userId)).map(([, o]) => o)).toEqual(Array.from({ length: 11 }, (_, i) => i))
    expect(await q('select 1 from app.chains where user_id = $1 and name_key = $2', [userId, 'same'])).toHaveLength(1)
  })
})
