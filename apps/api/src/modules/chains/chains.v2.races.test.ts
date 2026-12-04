import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { chainSnapshot, seedManagedChain, seedMembership, must } from '../../../test/chains.ts'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { seedStock } from '../../../test/seed.ts'

// Value chains v2.0 T-012: TC-A-1327 (two users) and TC-A-1329..1333 (races). DB-backed; a random user per test.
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
const stock = (userId: string, ticker: string) => seedStock(t.handle, userId, ticker)
const orders = async (userId: string) => (await q<{ sort_order: number }>('select sort_order from app.chains where user_id = $1 order by sort_order', [userId])).map((r) => r.sort_order)
const orphans = async (userId: string) =>
  (await q<{ n: string }>(
    `select ((select count(*) from app.chain_stocks cs left join app.chains c on c.id = cs.chain_id where cs.user_id = $1 and c.id is null)
          + (select count(*) from app.chain_stocks cs left join app.stocks s on s.id = cs.stock_id where cs.user_id = $1 and s.id is null))::text as n`,
    [userId],
  ))[0]?.n
const UNKNOWN = '0192f0a0-0000-7000-8000-0000000000aa'
const shuffle = <T,>(xs: T[], seed: number): T[] => {
  let s = seed
  const rand = () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296)
  return [...xs].sort(() => rand() - 0.5)
}

describe('TC-A-1327 two users never see or change each other', () => {
  it('TC-A-1327 every id route answers 404 like a missing id and leaves the other user rows byte equal', async () => {
    const u = await as()
    const v = await as()
    const uChain = await seedManagedChain(t.handle, u.userId, 'AI & Semis', 0)
    const vChain = await seedManagedChain(t.handle, v.userId, 'AI & Semis', 0)
    const uStock = await stock(u.userId, 'NVDA')
    const vStock = await stock(v.userId, 'NVDA')
    await seedMembership(t.handle, u.userId, uChain, uStock, 'Upstream')
    await seedMembership(t.handle, v.userId, vChain, vStock, 'Upstream')
    const snap = (await call(u.app, 'DELETE', `/chains/${uChain}`)).json()
    await call(u.app, 'POST', '/chains/restore', snap)
    const before = await chainSnapshot(t.handle, u.userId)

    const asV = (method: Method, url: string, body?: unknown) => call(v.app, method, url, body)
    const foreign = await Promise.all([
      asV('PATCH', `/chains/${uChain}`, { name: 'x' }),
      asV('DELETE', `/chains/${uChain}`),
      asV('POST', `/chains/${uChain}/move`, { direction: 'down' }),
      asV('POST', `/chains/${uChain}/stocks`, { stockIds: [vStock], position: null }),
      asV('POST', `/chains/${uChain}/stocks/remove`, { stockIds: [uStock] }),
      asV('PATCH', `/chains/${uChain}/stocks/${uStock}`, { position: 'Downstream' }),
      asV('DELETE', `/chains/${uChain}/stocks/${uStock}`),
      asV('POST', `/chains/${vChain}/stocks`, { stockIds: [uStock], position: null }),
      asV('PATCH', `/stocks/${uStock}`, { chains: [] }),
    ])
    const missing = await Promise.all([
      asV('PATCH', `/chains/${UNKNOWN}`, { name: 'x' }),
      asV('DELETE', `/chains/${UNKNOWN}`),
      asV('POST', `/chains/${UNKNOWN}/move`, { direction: 'down' }),
      asV('POST', `/chains/${UNKNOWN}/stocks`, { stockIds: [vStock], position: null }),
      asV('POST', `/chains/${UNKNOWN}/stocks/remove`, { stockIds: [uStock] }),
      asV('PATCH', `/chains/${UNKNOWN}/stocks/${uStock}`, { position: 'Downstream' }),
      asV('DELETE', `/chains/${UNKNOWN}/stocks/${uStock}`),
      asV('POST', `/chains/${vChain}/stocks`, { stockIds: [UNKNOWN], position: null }),
      asV('PATCH', `/stocks/${UNKNOWN}`, { chains: [] }),
    ])

    expect(foreign.map((r) => r.statusCode)).toEqual(missing.map((r) => r.statusCode))
    expect(foreign.map((r) => r.statusCode)).toEqual([404, 404, 404, 404, 404, 404, 404, 404, 404])
    foreign.forEach((r, i) => expect(Object.keys(r.json()).sort()).toEqual(Object.keys(must(missing[i]).json()).sort()))
    const restore = await asV('POST', '/chains/restore', { ...snap, chain: { ...snap.chain, id: UNKNOWN } })
    expect(restore.statusCode).toBeLessThan(500)
    const withUChain = await asV('POST', '/stocks', { ticker: 'X', market: 'US', exchange: 'NYSE', name: 'x', chains: [{ chainId: uChain, position: null }] })
    expect(withUChain.statusCode).toBe(400)
    expect(withUChain.json().errors[0].path).toBe('chains.0.chainId')
    expect(await chainSnapshot(t.handle, u.userId)).toEqual(before)
    expect((await call(v.app, 'GET', '/chains')).json().chains).toHaveLength(1)
    expect((await call(v.app, 'GET', '/chains')).json().chains[0].id).toBe(vChain)
    expect((await call(v.app, 'POST', '/chains', { name: 'Banks' })).statusCode).toBe(201)
    expect((await call(u.app, 'PATCH', `/chains/${uChain}`, { name: 'ai & semis' })).statusCode).toBe(200)
  })
})

describe('TC-A-1329..1333 races', () => {
  it('TC-A-1329 ten creates of one name give one chain, ten distinct names give dense orders, at the limit only the free places win', async () => {
    const { userId, app } = await as()
    for (let i = 0; i < 3; i++) await seedManagedChain(t.handle, userId, `base${i}`, i)

    const same = await Promise.all(['Same', 'same', ' SAME ', 'Same ', 'sAME', 'SAME', 'same ', ' same', 'Same', 'sAmE'].map((name) => call(app, 'POST', '/chains', { name })))
    const distinct = await Promise.all(Array.from({ length: 10 }, (_, i) => call(app, 'POST', '/chains', { name: `Distinct ${i}` })))

    expect(same.filter((r) => r.statusCode === 201)).toHaveLength(1)
    expect(same.filter((r) => r.statusCode === 409).every((r) => r.json().code === 'chain_exists')).toBe(true)
    expect(distinct.map((r) => r.statusCode)).toEqual(Array(10).fill(201))
    expect(await orders(userId)).toEqual(Array.from({ length: 14 }, (_, i) => i))

    const full = await as()
    for (let i = 0; i < 198; i++) await q('insert into app.chains (id, user_id, name, name_key, sort_order) values (gen_random_uuid(), $1, $2, $3, $4)', [full.userId, `C${i}`, `c${i}`, i])
    const five = await Promise.all(Array.from({ length: 5 }, (_, i) => call(full.app, 'POST', '/chains', { name: `Late ${i}` })))
    expect(five.filter((r) => r.statusCode === 201)).toHaveLength(2)
    expect(five.filter((r) => r.statusCode === 409 && r.json().code === 'chain_limit')).toHaveLength(3)
    expect(await orders(full.userId)).toHaveLength(200)
  })

  it('TC-A-1330 racing merges, deletes, adds and moves end in one valid state with no 500', async () => {
    const pairs: { name: string; run: (a: string, b: string, app: FastifyInstance, stocks: string[]) => Promise<{ statusCode: number }[]> }[] = [
      { name: 'merges both ways', run: (a, b, app) => Promise.all([call(app, 'PATCH', `/chains/${a}`, { name: 'B', merge: true }), call(app, 'PATCH', `/chains/${b}`, { name: 'A', merge: true })]) },
      { name: 'merge against delete', run: (a, b, app) => Promise.all([call(app, 'PATCH', `/chains/${a}`, { name: 'B', merge: true }), call(app, 'DELETE', `/chains/${b}`)]) },
      { name: 'the same merge twice', run: (a, _b, app) => Promise.all([call(app, 'PATCH', `/chains/${a}`, { name: 'B', merge: true }), call(app, 'PATCH', `/chains/${a}`, { name: 'B', merge: true })]) },
      { name: 'merge against add', run: (a, _b, app, s) => Promise.all([call(app, 'PATCH', `/chains/${a}`, { name: 'B', merge: true }), call(app, 'POST', `/chains/${a}/stocks`, { stockIds: [s[9]], position: null })]) },
      { name: 'merge against move', run: (a, _b, app) => Promise.all([call(app, 'PATCH', `/chains/${a}`, { name: 'B', merge: true }), call(app, 'POST', `/chains/${a}/move`, { direction: 'down' })]) },
    ]
    for (const [pairIndex, pair] of pairs.entries()) {
      for (let round = 0; round < 5; round++) {
        const { userId, app } = await as()
        const a = await seedManagedChain(t.handle, userId, 'A', 0)
        const b = await seedManagedChain(t.handle, userId, 'B', 1)
        const stocks: string[] = []
        for (let i = 0; i < 10; i++) stocks.push(await stock(userId, `P${pairIndex}${round}S${i}`))
        for (const s of stocks.slice(0, 4)) await seedMembership(t.handle, userId, a, s, 'Upstream')
        for (const s of stocks.slice(2, 8)) await seedMembership(t.handle, userId, b, s, 'Midstream')

        const results = await pair.run(...(shuffle([a, b], pairIndex * 10 + round) as [string, string]), app, stocks)

        expect(results.every((r) => r.statusCode < 500)).toBe(true)
        expect(await orders(userId)).toEqual(Array.from({ length: (await orders(userId)).length }, (_, i) => i))
        expect(await orphans(userId)).toBe('0')
        const dupes = await q<{ n: string }>('select count(*)::text as n from (select chain_id, stock_id from app.chain_stocks where user_id = $1 group by 1, 2 having count(*) > 1) x', [userId])
        expect(dupes[0]?.n).toBe('0')
        const names = (await q<{ name: string }>('select name from app.chains where user_id = $1', [userId])).map((c) => c.name.toLowerCase())
        expect(new Set(names).size).toBe(names.length)
      }
    }
  })

  it('TC-A-1331 adds racing deletes, restores and removals leave no orphan membership', async () => {
    const { userId, app } = await as()
    const stocks: string[] = []
    for (let i = 0; i < 50; i++) stocks.push(await stock(userId, `M${i}`))
    const a = await seedManagedChain(t.handle, userId, 'A', 0)

    const [add, del] = await Promise.all([call(app, 'POST', `/chains/${a}/stocks`, { stockIds: stocks.slice(0, 50), position: null }), call(app, 'DELETE', `/chains/${a}`)])
    expect([add.statusCode, del.statusCode].every((c) => c === 200 || c === 404)).toBe(true)
    expect(await orphans(userId)).toBe('0')

    const b = await seedManagedChain(t.handle, userId, 'B', 0)
    const target = must(stocks[0])
    const [added, removedStock] = await Promise.all([call(app, 'POST', `/chains/${b}/stocks`, { stockIds: [target], position: null }), call(app, 'DELETE', `/stocks/${target}`)])
    expect(added.statusCode).toBeLessThan(500)
    expect(removedStock.statusCode).toBeLessThan(500)
    expect(await orphans(userId)).toBe('0')

    const c = await seedManagedChain(t.handle, userId, 'C', 1)
    const twin = await Promise.all([call(app, 'POST', `/chains/${c}/stocks`, { stockIds: stocks.slice(1, 6), position: null }), call(app, 'POST', `/chains/${c}/stocks`, { stockIds: stocks.slice(1, 6), position: null })])
    const reported = twin.flatMap((r) => r.json().added as string[])
    expect(twin.map((r) => r.statusCode)).toEqual([200, 200])
    expect(new Set(reported).size).toBe(reported.length)
    expect(reported).toHaveLength(5)
    expect(await q('select 1 from app.chain_stocks where chain_id = $1', [c])).toHaveLength(5)

    const mixed = await Promise.all([call(app, 'POST', `/chains/${c}/stocks`, { stockIds: [stocks[10]], position: null }), call(app, 'POST', `/chains/${c}/stocks/remove`, { stockIds: [stocks[10]] })])
    expect(mixed.every((r) => r.statusCode === 200)).toBe(true)
    expect(await orphans(userId)).toBe('0')

    const snap = (await call(app, 'DELETE', `/chains/${c}`)).json()
    const [again, restored] = await Promise.all([call(app, 'POST', `/chains/${c}/stocks`, { stockIds: [stocks[12]], position: null }), call(app, 'POST', '/chains/restore', snap)])
    expect(again.statusCode === 404 || again.statusCode === 200).toBe(true)
    expect(restored.statusCode).toBeLessThan(500)
    expect(await orphans(userId)).toBe('0')
  })

  it('TC-A-1331 a stock PATCH that sets chains while the stock is deleted is 200 or 404, never 500', async () => {
    const statuses: number[] = []
    for (let round = 0; round < 40; round++) {
      const { userId, app } = await as()
      const s = await stock(userId, 'RACE')
      const c = await seedManagedChain(t.handle, userId, 'C', 0)
      const res = await Promise.all([
        call(app, 'PATCH', `/stocks/${s}`, { chains: [{ chainId: c, position: null }] }),
        call(app, 'DELETE', `/stocks/${s}`),
        call(app, 'POST', `/chains/${c}/stocks`, { stockIds: [s], position: null }),
      ])
      statuses.push(...res.map((r) => r.statusCode))
      expect(await orphans(userId)).toBe('0')
    }
    expect(statuses.filter((c) => ![200, 204, 404].includes(c))).toEqual([])
  })

  it('TC-A-1332 twenty moves mixed with deletes and creates never leave a gap or a 500', async () => {
    const { userId, app } = await as()
    const ids: string[] = []
    for (let i = 0; i < 10; i++) ids.push(await seedManagedChain(t.handle, userId, `M${i}`, i))
    const ops = [
      ...Array.from({ length: 20 }, (_, i) => call(app, 'POST', `/chains/${ids[i % 10]}/move`, { direction: i % 3 === 0 ? 'up' : 'down' })),
      ...ids.slice(0, 5).map((id) => call(app, 'DELETE', `/chains/${id}`)),
      ...Array.from({ length: 5 }, (_, i) => call(app, 'POST', '/chains', { name: `New ${i}` })),
    ]

    const results = await Promise.all(shuffle(ops, 7))

    expect(results.every((r) => [200, 201, 404].includes(r.statusCode))).toBe(true)
    const list = (await call(app, 'GET', '/chains')).json().chains as { id: string; order: number }[]
    expect(list.map((c) => c.order)).toEqual(list.map((_, i) => i))
    expect((await call(app, 'GET', '/chains')).json().chains.map((c: { id: string }) => c.id)).toEqual(list.map((c) => c.id))
  })

  it('TC-A-1333 ten stocks naming one new chain in different spellings create it once', async () => {
    const { userId, app } = await as()
    const spellings = ['Cloud', 'cloud ', ' CLOUD', 'Cloud', 'cLoUd', 'Cloud ', 'CLOUD', 'cloud', 'Cloud', ' cloud ']

    const res = await Promise.all(spellings.map((name, i) => call(app, 'POST', '/stocks', { ticker: `CL${i}`, market: 'US', exchange: 'NYSE', name: `c${i}`, chains: [{ name, position: null }] })))

    expect(res.map((r) => r.statusCode)).toEqual(Array(10).fill(201))
    const chains = await q<{ id: string; name: string }>('select id, name from app.chains where user_id = $1', [userId])
    expect(chains).toHaveLength(1)
    expect(await q('select 1 from app.chain_stocks where chain_id = $1', [must(chains[0]).id])).toHaveLength(10)
    const csv = (name: string) => `ticker,market,exchange,name,value_chains\nIM${name},US,NASDAQ,Imp,Cloud 2\n`
    const { multipart, filePart } = await import('../../../test/multipart.ts')
    const files = await Promise.all(['a', 'b', 'c'].map((n) => app.inject({ method: 'POST', url: '/imports', ...multipart([{ name: 'duplicateMode', value: 'skip' }, { name: 'newListName', value: `List ${n}` }, filePart(csv(n), 'f.csv')]) })))
    expect(files.every((r) => r.statusCode < 500)).toBe(true)
    expect(await q('select 1 from app.chains where user_id = $1 and name_key = $2', [userId, 'cloud 2'])).toHaveLength(1)
  })
})
