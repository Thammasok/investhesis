import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { chainKey } from '@investhesis/domain'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { seedStock } from '../../../test/seed.ts'
import { uuidv7 } from '../../lib/ids.ts'
import { replaceMemberships } from './chain-refs.ts'
import * as real from './chains.repository.ts'

// Extra T-003 cases (ids 142x, outside the plan's 13xx range): auth and ownership, the old-column mirror through
// replaceMemberships, bulk remove, validation, and faults injected through AppDeps.chainsRepo.
const fault = { on: '' as '' | 'deleteChain' | 'copyMembers' }
let t: TestApp
beforeAll(async () => {
  t = await buildTestApp(undefined, {
    chainsRepo: {
      deleteChain: async (...a) => {
        if (fault.on === 'deleteChain') throw new Error('forced failure')
        return real.deleteChain(...a)
      },
      copyMembers: async (...a) => {
        const n = await real.copyMembers(...a)
        if (fault.on === 'copyMembers') throw new Error('forced failure')
        return n
      },
    },
  })
})
afterAll(() => t.cleanup())

const q = <T = Record<string, unknown>>(text: string, params: unknown[] = []) => t.handle.pool.query(text, params).then((r) => r.rows as T[])
async function mk(userId: string, name: string, order: number): Promise<string> {
  const id = uuidv7()
  await q('insert into app.chains (id, user_id, name, name_key, sort_order) values ($1,$2,$3,$4,$5)', [id, userId, name, chainKey(name), order])
  return id
}
const join = (userId: string, chainId: string, stockId: string, position: string | null = null) =>
  q('insert into app.chain_stocks (chain_id, stock_id, user_id, position) values ($1,$2,$3,$4)', [chainId, stockId, userId, position])
const legacy = async (id: string) => (await q('select value_chain, value_chain_position from app.stocks where id = $1', [id]))[0]

describe('chains API ownership, validation and atomicity', () => {
  it('TC-U-1420 another user gets 404 for every chain and stock route', async () => {
    const owner = newUserId()
    const intruder = await t.appFor(newUserId())
    const s = await seedStock(t.handle, owner, 'S1')
    const c = await mk(owner, 'mine', 0)
    await join(owner, c, s)
    const calls: [string, string, object?][] = [
      ['PATCH', `/chains/${c}`, { description: 'x' }],
      ['POST', `/chains/${c}/move`, { direction: 'up' }],
      ['DELETE', `/chains/${c}`],
      ['POST', `/chains/${c}/stocks`, { stockIds: [s], position: null }],
      ['POST', `/chains/${c}/stocks/remove`, { stockIds: [s] }],
      ['PATCH', `/chains/${c}/stocks/${s}`, { position: null }],
      ['DELETE', `/chains/${c}/stocks/${s}`],
    ]
    for (const [method, url, payload] of calls) {
      const res = await intruder.inject({ method: method as 'POST', url, ...(payload && { payload }) })
      expect([url, res.statusCode]).toEqual([url, 404])
    }
    expect((await intruder.inject({ method: 'GET', url: '/chains' })).json()).toEqual({ chains: [] })
    expect(await q('select 1 from app.chain_stocks where chain_id = $1', [c])).toHaveLength(1)
  })

  it('TC-U-1421 bad bodies and ids are 400 validation_failed', async () => {
    const app = await t.appFor(newUserId())
    for (const [url, payload] of [
      ['/chains', { name: '' }],
      ['/chains', { name: 'a\u0000b' }],
      ['/chains', { name: 'ok', extra: 1 }],
      ['/chains', { name: 'ok', description: 'x'.repeat(501) }],
      [`/chains/${uuidv7()}/stocks`, { stockIds: [], position: null }],
      [`/chains/not-a-uuid/move`, { direction: 'up' }],
    ] as const) {
      const res = await app.inject({ method: 'POST', url, payload })
      expect([url, res.statusCode, res.json().code]).toEqual([url, 400, 'validation_failed'])
    }
  })

  it('TC-U-1422 remove many stocks counts only members and mirrors the old columns', async () => {
    const u = newUserId()
    const app = await t.appFor(u)
    const [s1, s2, s3] = [await seedStock(t.handle, u, 'S1'), await seedStock(t.handle, u, 'S2'), await seedStock(t.handle, u, 'S3')] as [string, string, string]
    const c = await mk(u, 'c', 0)
    await join(u, c, s1, 'Upstream')
    await join(u, c, s2)
    await real.mirrorLegacyColumns(t.handle.db, u, [s1, s2])
    expect(await legacy(s1)).toEqual({ value_chain: 'c', value_chain_position: 'Upstream' })
    const res = await app.inject({ method: 'POST', url: `/chains/${c}/stocks/remove`, payload: { stockIds: [s1, s3] } })
    expect(res.json()).toEqual({ removed: 1 })
    expect(await legacy(s1)).toEqual({ value_chain: null, value_chain_position: null })
    expect(await legacy(s2)).toEqual({ value_chain: 'c', value_chain_position: null })
  })

  it('TC-U-1423 replaceMemberships sets the whole set, reports a change and mirrors the first chain', async () => {
    const u = newUserId()
    const s = await seedStock(t.handle, u, 'S1')
    const [a, b, c] = [await mk(u, 'a', 0), await mk(u, 'b', 1), await mk(u, 'c', 2)] as [string, string, string]
    const run = (refs: { chainId: string; position: 'Upstream' | null }[]) => t.handle.db.transaction((tx) => replaceMemberships(tx, u, s, refs))
    expect(await run([{ chainId: b, position: 'Upstream' }, { chainId: c, position: null }])).toEqual({ changed: true })
    expect(await legacy(s)).toEqual({ value_chain: 'b', value_chain_position: 'Upstream' })
    expect(await run([{ chainId: c, position: null }, { chainId: b, position: 'Upstream' }])).toEqual({ changed: false })
    expect(await run([{ chainId: a, position: null }, { chainId: b, position: null }])).toEqual({ changed: true })
    expect(await legacy(s)).toEqual({ value_chain: 'a', value_chain_position: null })
    expect(await run([])).toEqual({ changed: true })
    expect(await legacy(s)).toEqual({ value_chain: null, value_chain_position: null })
    const many = Array.from({ length: 21 }, () => ({ chainId: uuidv7(), position: null }))
    await expect(run(many)).rejects.toMatchObject({ status: 400, errors: [{ path: 'chains' }] })
  })

  it('TC-U-1424 a fault mid-delete or mid-merge leaves chains, order and memberships unchanged', async () => {
    const u = newUserId()
    const app = await t.appFor(u)
    const s = await seedStock(t.handle, u, 'S1')
    const [x, y] = [await mk(u, 'x', 0), await mk(u, 'y', 1)]
    await join(u, y, s, 'Upstream')
    const snapshot = async () => JSON.stringify([await q('select id, sort_order, name from app.chains where user_id = $1 order by id', [u]), await q('select * from app.chain_stocks where user_id = $1 order by chain_id', [u]), await legacy(s)])
    const before = await snapshot()
    fault.on = 'deleteChain'
    expect((await app.inject({ method: 'DELETE', url: `/chains/${x}` })).statusCode).toBe(500)
    expect((await app.inject({ method: 'PATCH', url: `/chains/${y}`, payload: { name: 'X', merge: true } })).statusCode).toBe(500)
    fault.on = 'copyMembers'
    expect((await app.inject({ method: 'PATCH', url: `/chains/${y}`, payload: { name: 'X', merge: true } })).statusCode).toBe(500)
    fault.on = ''
    expect(await snapshot()).toBe(before)
  })

  it('TC-U-1425 a restore that would put a stock over 20 chains skips it', async () => {
    const u = newUserId()
    const app = await t.appFor(u)
    const [full, free] = [await seedStock(t.handle, u, 'FULL'), await seedStock(t.handle, u, 'FREE')] as [string, string]
    for (let i = 0; i < 20; i++) await join(u, await mk(u, `n${i}`, i), full)
    const body = { chain: { id: uuidv7(), name: 'Restored', description: null, order: 99, createdAt: '2026-01-01T00:00:00.000Z' }, members: [{ stockId: full, position: null, addedAt: '2026-01-01T00:00:00.000Z' }, { stockId: free, position: 'Upstream', addedAt: '2026-01-01T00:00:00.000Z' }] }
    const res = await app.inject({ method: 'POST', url: '/chains/restore', payload: body })
    expect(res.statusCode).toBe(201)
    expect(res.json()).toMatchObject({ members: 1, skipped: 1, chain: { order: 20, createdAt: '2026-01-01T00:00:00.000Z' } })
  })
})
