import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { chainSnapshot, seedManagedChain, seedMembership } from '../../../test/chains.ts'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { seedStock } from '../../../test/seed.ts'

// Value chains v2.0 T-012: the TC-A-13xx cases of the chain routes. DB-backed (needs `pnpm db:start`); a random user per test.
let t: TestApp
beforeAll(async () => {
  t = await buildTestApp()
})
afterAll(() => t.cleanup())

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE'
const call = (app: FastifyInstance, method: Method, url: string, payload?: unknown) =>
  app.inject({ method, url, ...(payload !== undefined && { payload: payload as object }) })
const as = async () => {
  const userId = newUserId()
  return { userId, app: await t.appFor(userId) }
}
const q = <T = Record<string, unknown>>(text: string, params: unknown[] = []) => t.handle.pool.query(text, params).then((r) => r.rows as T[])
const list = async (app: FastifyInstance) => (await call(app, 'GET', '/chains')).json().chains as { id: string; name: string; description: string | null; order: number; stockCount: number; updatedAt: string; createdAt: string }[]
const stock = (userId: string, ticker: string) => seedStock(t.handle, userId, ticker)
const orders = async (userId: string) => (await q<{ sort_order: number }>('select sort_order from app.chains where user_id = $1 order by sort_order', [userId])).map((r) => r.sort_order)

describe('TC-A-1306..1310 create and list', () => {
  it('TC-A-1306 create trims the name, keeps LF in the description and appends at the end of the order', async () => {
    const { userId, app } = await as()
    await seedManagedChain(t.handle, userId, 'One', 0)
    await seedManagedChain(t.handle, userId, 'Two', 1)

    const a = await call(app, 'POST', '/chains', { name: '  EV Batteries ', description: ' Cells\r\nand packs ' })
    const b = await call(app, 'POST', '/chains', { name: 'Solid State' })

    expect(a.statusCode).toBe(201)
    expect(a.json()).toMatchObject({ name: 'EV Batteries', description: 'Cells\nand packs', order: 2, stockCount: 0 })
    expect(a.json().createdAt).toBe(a.json().updatedAt)
    expect(a.json()).not.toHaveProperty('userId')
    expect(a.json()).not.toHaveProperty('nameKey')
    expect(b.json()).toMatchObject({ description: null, order: 3 })
    expect((await list(app)).map((c) => [c.name, c.order])).toEqual([['One', 0], ['Two', 1], ['EV Batteries', 2], ['Solid State', 3]])
  })

  const BAD: [string, unknown, string][] = [
    ['empty name', { name: '' }, 'name'],
    ['blank name', { name: '   ' }, 'name'],
    ['61 code points', { name: '𝔸'.repeat(61) }, 'name'],
    ['NUL in the name', { name: 'a\u0000b' }, 'name'],
    ['a numeric name', { name: 5 }, 'name'],
    ['description 501 code points', { name: 'X', description: '𝔸'.repeat(501) }, 'description'],
    ['NUL in the description', { name: 'X', description: 'a\u0000' }, 'description'],
    ['a numeric description', { name: 'X', description: 5 }, 'description'],
    ['an unknown key', { name: 'X', colour: 'red' }, 'colour'],
    ['merge on POST', { name: 'X', merge: true }, 'merge'],
  ]
  it.each(BAD)('TC-A-1307 %s is a 400 on its path and creates nothing', async (_label, body, path) => {
    const { userId, app } = await as()

    const res = await call(app, 'POST', '/chains', body)

    expect(res.statusCode).toBe(400)
    expect(res.json().code).toBe('validation_failed')
    expect(res.json().errors.map((e: { path: string }) => e.path)).toContain(path)
    expect(await orders(userId)).toEqual([])
  })

  it('TC-A-1307 the boundaries 1, 60, 60 plus a space, and a description of 0, 500 and blank are accepted', async () => {
    const { app } = await as()

    const ok = await Promise.all([
      call(app, 'POST', '/chains', { name: 'a' }),
      call(app, 'POST', '/chains', { name: 'b'.repeat(60) }),
      call(app, 'POST', '/chains', { name: `${'c'.repeat(60)} ` }),
      call(app, 'POST', '/chains', { name: 'D', description: '𝔸'.repeat(500) }),
      call(app, 'POST', '/chains', { name: 'E', description: '   ' }),
    ])

    expect(ok.map((r) => r.statusCode)).toEqual([201, 201, 201, 201, 201])
    expect(ok[2]?.json().name).toBe('c'.repeat(60))
    expect(ok[4]?.json().description).toBeNull()
    expect((await call(app, 'POST', '/chains', {})).statusCode).toBe(400)
    expect((await call(app, 'POST', '/chains', [])).statusCode).toBe(400)
  })

  it('TC-A-1308 a taken key is 409 chain_exists and changes nothing; the same name for another user is fine', async () => {
    const { userId, app } = await as()
    const other = await t.appFor(newUserId())
    const id = await seedManagedChain(t.handle, userId, 'AI & Semis', 0)
    const s = await stock(userId, 'S1')
    await seedMembership(t.handle, userId, id, s, 'Upstream')
    const before = await chainSnapshot(t.handle, userId)

    const clashes = await Promise.all(['ai & semis', ' AI & SEMIS '].map((name) => call(app, 'POST', '/chains', { name })))
    const distinct = await Promise.all(['AI &  Semis', 'AI & Semis.'].map((name) => call(app, 'POST', '/chains', { name })))
    const theirs = await call(other, 'POST', '/chains', { name: 'AI & Semis' })

    for (const r of clashes) expect(r.json()).toMatchObject({ code: 'chain_exists', existingId: id, existingName: 'AI & Semis' })
    expect(clashes.map((r) => r.statusCode)).toEqual([409, 409])
    expect(distinct.map((r) => r.statusCode)).toEqual([201, 201])
    expect(theirs.statusCode).toBe(201)
    const after = await chainSnapshot(t.handle, userId)
    expect(after.chains[0]).toEqual(before.chains[0])
    expect(after.members).toEqual(before.members)
  })

  it('TC-A-1309 the 201st chain is 409 chain_limit, a taken name still says chain_exists, and a delete frees a place', async () => {
    const { userId, app } = await as()
    const other = await t.appFor(newUserId())
    for (let i = 0; i < 198; i++) await q('insert into app.chains (id, user_id, name, name_key, sort_order) values (gen_random_uuid(), $1, $2, $3, $4)', [userId, `C${i}`, `c${i}`, i])

    const r199 = await call(app, 'POST', '/chains', { name: 'N199' })
    const r200 = await call(app, 'POST', '/chains', { name: 'N200' })
    const r201 = await call(app, 'POST', '/chains', { name: 'N201' })
    const taken = await call(app, 'POST', '/chains', { name: 'n199' })

    expect([r199.json().order, r200.json().order]).toEqual([198, 199])
    expect(r201.statusCode).toBe(409)
    expect(r201.json().code).toBe('chain_limit')
    expect(taken.json().code).toBe('chain_exists')
    expect(await orders(userId)).toHaveLength(200)
    expect((await call(other, 'POST', '/chains', { name: 'Fresh' })).statusCode).toBe(201)

    await call(app, 'DELETE', `/chains/${r199.json().id}`)
    const again = await call(app, 'POST', '/chains', { name: 'N201' })
    expect(again.statusCode).toBe(201)
    expect(again.json().order).toBe(199)
    expect(await orders(userId)).toEqual(Array.from({ length: 200 }, (_, i) => i))
  })

  it('TC-A-1310 GET /chains lists every chain in order with stockCount over all memberships, and only the caller own', async () => {
    const { userId, app } = await as()
    const other = await t.appFor(newUserId())
    const a = await seedManagedChain(t.handle, userId, 'AI & Semis', 0, 'Compute, memory\nand equipment\nthat makes them.')
    await seedManagedChain(t.handle, userId, 'EV Batteries', 1)
    for (const [i, ticker] of ['NVDA', 'TSM', 'ASML'].entries()) await seedMembership(t.handle, userId, a, await stock(userId, ticker), i === 0 ? 'Upstream' : null)

    const res = await call(app, 'GET', '/chains')

    expect(res.json().chains.map((c: { name: string; stockCount: number }) => [c.name, c.stockCount])).toEqual([['AI & Semis', 3], ['EV Batteries', 0]])
    expect(res.json().chains[0].description).toBe('Compute, memory\nand equipment\nthat makes them.')
    expect((await call(other, 'GET', '/chains')).json()).toEqual({ chains: [] })
  })
})

describe('TC-A-1311..1315 edit, move, delete and restore', () => {
  it('TC-A-1311 PATCH covers description, case-only, identical and rejected bodies', async () => {
    const { userId, app } = await as()
    const a = await seedManagedChain(t.handle, userId, 'AI & Semis', 0, 'x')
    await seedManagedChain(t.handle, userId, 'Gaming', 1)

    const d1 = await call(app, 'PATCH', `/chains/${a}`, { description: 'New' })
    const d2 = await call(app, 'PATCH', `/chains/${a}`, { description: null })
    const caseOnly = await call(app, 'PATCH', `/chains/${a}`, { name: 'ai & semis' })
    const same = await call(app, 'PATCH', `/chains/${a}`, { name: 'ai & semis' })
    const clash = await call(app, 'PATCH', `/chains/${a}`, { name: '  Gaming  ' })
    const checks = await Promise.all([{}, { merge: true }, { name: '' }, { colour: 'red' }].map((b) => call(app, 'PATCH', `/chains/${a}`, b)))
    const missing = await call(app, 'PATCH', '/chains/0192f0a0-0000-7000-8000-0000000000aa', { name: 'x' })
    const malformed = await call(app, 'PATCH', '/chains/not-an-id', { name: 'x' })

    expect(d1.json()).toMatchObject({ chain: { description: 'New' }, merged: null })
    expect(d2.json().chain.description).toBeNull()
    expect(caseOnly.json()).toMatchObject({ chain: { id: a, name: 'ai & semis', order: 0 }, merged: null })
    expect(same.statusCode).toBe(200)
    expect(same.json().chain.updatedAt).toBe(caseOnly.json().chain.updatedAt)
    expect(clash.statusCode).toBe(409)
    expect(clash.json()).toMatchObject({ code: 'chain_exists', existingName: 'Gaming', existingCount: 0, overlap: 0 })
    expect(checks.map((r) => r.statusCode)).toEqual([400, 400, 400, 400])
    expect(checks[3]?.json().errors[0].path).toBe('colour')
    expect(missing.statusCode).toBe(404)
    expect(malformed.statusCode).toBe(400)
    expect((await q<{ name: string }>('select name from app.chains where id = $1', [a]))[0]?.name).toBe('ai & semis')
  })

  it('TC-A-1312 a merge moves the stocks, keeps the target position for shared ones and closes the order gap', async () => {
    const { userId, app } = await as()
    const c0 = await seedManagedChain(t.handle, userId, 'C0', 0)
    const a = await seedManagedChain(t.handle, userId, 'AI semis', 1, 'from A')
    const b = await seedManagedChain(t.handle, userId, 'AI & Semis', 2)
    const c3 = await seedManagedChain(t.handle, userId, 'C3', 3)
    const [s1, s2, s3] = [await stock(userId, 'S1'), await stock(userId, 'S2'), await stock(userId, 'S3')] as [string, string, string]
    await seedMembership(t.handle, userId, a, s1, 'Upstream')
    await seedMembership(t.handle, userId, a, s2, null)
    await seedMembership(t.handle, userId, a, s3, 'Upstream')
    await seedMembership(t.handle, userId, b, s3, 'Midstream')
    for (let i = 0; i < 11; i++) await seedMembership(t.handle, userId, b, await stock(userId, `B${i}`), null)
    const stockUpdated = await q('select id, updated_at from app.stocks where user_id = $1 order by id', [userId])

    const res = await call(app, 'PATCH', `/chains/${a}`, { name: 'AI & Semis', merge: true })

    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({ chain: { id: b, name: 'AI & Semis', description: 'from A', stockCount: 14 }, merged: { fromId: a, moved: 2, overlap: 1 } })
    const pos = Object.fromEntries((await q<{ stock_id: string; position: string | null }>('select stock_id, position from app.chain_stocks where chain_id = $1', [b])).map((m) => [m.stock_id, m.position]))
    expect(pos[s3]).toBe('Midstream')
    expect(pos[s1]).toBe('Upstream')
    expect(pos[s2]).toBeNull()
    expect((await call(app, 'PATCH', `/chains/${a}`, { name: 'zz' })).statusCode).toBe(404)
    expect(await q<{ id: string; sort_order: number }>('select id, sort_order from app.chains where user_id = $1 order by sort_order', [userId])).toEqual([
      { id: c0, sort_order: 0 }, { id: b, sort_order: 1 }, { id: c3, sort_order: 2 },
    ])
    expect(await q('select id, updated_at from app.stocks where user_id = $1 order by id', [userId])).toEqual(stockUpdated)
  })

  it('TC-A-1313 move swaps neighbours, is a no-op at the ends and keeps the order dense', async () => {
    const { userId, app } = await as()
    const ids: string[] = []
    for (let i = 0; i < 4; i++) ids.push(await seedManagedChain(t.handle, userId, `M${i}`, i))
    const stamps = async () => (await q<{ id: string; updated_at: Date }>('select id, updated_at from app.chains where user_id = $1 order by id', [userId]))
    const before = await stamps()
    const names = async () => (await list(app)).map((c) => c.name)

    const firstUp = await call(app, 'POST', `/chains/${ids[0]}/move`, { direction: 'up' })
    const lastDown = await call(app, 'POST', `/chains/${ids[3]}/move`, { direction: 'down' })
    expect([firstUp.statusCode, lastDown.statusCode]).toEqual([200, 200])
    expect(await names()).toEqual(['M0', 'M1', 'M2', 'M3'])
    await call(app, 'POST', `/chains/${ids[1]}/move`, { direction: 'up' })
    expect(await names()).toEqual(['M1', 'M0', 'M2', 'M3'])
    await call(app, 'POST', `/chains/${ids[2]}/move`, { direction: 'down' })
    expect(await names()).toEqual(['M1', 'M0', 'M3', 'M2'])
    expect(await orders(userId)).toEqual([0, 1, 2, 3])
    expect(await stamps()).toEqual(before)
    expect((await call(app, 'POST', '/chains/0192f0a0-0000-7000-8000-0000000000aa/move', { direction: 'up' })).statusCode).toBe(404)
    expect((await call(app, 'POST', `/chains/${ids[0]}/move`, { direction: 'left' })).statusCode).toBe(400)
    expect((await call(app, 'POST', `/chains/${ids[0]}/move`, {})).statusCode).toBe(400)
  })

  it('TC-A-1314 delete answers a snapshot and restore puts the chain back with the same id, order and memberships', async () => {
    const { userId, app } = await as()
    const ai = await seedManagedChain(t.handle, userId, 'AI & Semis', 0, 'desc')
    await seedManagedChain(t.handle, userId, 'Oil & Gas', 1)
    const gaming = await seedManagedChain(t.handle, userId, 'Gaming', 2)
    const nvda = await stock(userId, 'NVDA')
    await seedMembership(t.handle, userId, ai, nvda, 'Upstream')
    await seedMembership(t.handle, userId, gaming, nvda, 'Midstream')
    for (let i = 0; i < 5; i++) await seedMembership(t.handle, userId, ai, await stock(userId, `T${i}`), i % 2 ? 'Midstream' : null)
    const stocksBefore = (await call(app, 'GET', '/stocks')).json().items
    const noStamp = (xs: Record<string, unknown>[]) => xs.map(({ updatedAt: _u, ...x }) => x)

    const del = await call(app, 'DELETE', `/chains/${ai}`)

    expect(del.statusCode).toBe(200)
    expect(del.json().chain).toMatchObject({ id: ai, name: 'AI & Semis', description: 'desc', order: 0 })
    expect(del.json().members).toHaveLength(6)
    expect(await orders(userId)).toEqual([0, 1])
    expect((await call(app, 'GET', '/stocks')).json().items).toHaveLength(6)
    const restored = await call(app, 'POST', '/chains/restore', del.json())
    expect(restored.statusCode).toBe(201)
    expect(restored.json()).toMatchObject({ members: 6, skipped: 0, chain: { id: ai, name: 'AI & Semis', order: 0 } })
    expect(await orders(userId)).toEqual([0, 1, 2])
    expect(noStamp((await call(app, 'GET', '/stocks')).json().items)).toEqual(noStamp(stocksBefore))
    expect((await call(app, 'DELETE', `/chains/${ai}`)).statusCode).toBe(200)
    expect((await call(app, 'DELETE', `/chains/${ai}`)).statusCode).toBe(404)
  })

  it('TC-A-1315 restore refuses a taken name, a repeat, a full account and unknown keys, and skips what cannot come back', async () => {
    const { userId, app } = await as()
    const ai = await seedManagedChain(t.handle, userId, 'AI & Semis', 0)
    const ss = [await stock(userId, 'R1'), await stock(userId, 'R2'), await stock(userId, 'R3')] as string[]
    for (const s of ss) await seedMembership(t.handle, userId, ai, s, 'Upstream')
    const snap = (await call(app, 'DELETE', `/chains/${ai}`)).json()

    await call(app, 'POST', '/chains', { name: 'ai & semis' })
    const taken = await call(app, 'POST', '/chains/restore', snap)
    expect(taken.statusCode).toBe(409)
    expect(taken.json().code).toBe('chain_exists')
    await call(app, 'DELETE', `/chains/${(await list(app))[0]?.id}`)

    const ok = await call(app, 'POST', '/chains/restore', snap)
    expect(ok.statusCode).toBe(201)
    const twice = await call(app, 'POST', '/chains/restore', snap)
    expect(twice.statusCode).toBe(409)
    expect(twice.json().code).toBe('chain_restored')

    await call(app, 'DELETE', `/chains/${ai}`)
    await call(app, 'DELETE', `/stocks/${ss[0]}`)
    const skipped = await call(app, 'POST', '/chains/restore', snap)
    expect(skipped.json()).toMatchObject({ members: 2, skipped: 1 })

    expect((await call(app, 'POST', '/chains/restore', { ...snap, colour: 'red' })).json().errors[0].path).toBe('colour')
    expect((await call(app, 'POST', '/chains/restore', { ...snap, chain: { ...snap.chain, order: -1 } })).statusCode).toBe(400)
  })
})
