import type { FastifyInstance } from 'fastify'
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { chainSnapshot, seedManagedChain, seedMembership, must } from '../../../test/chains.ts'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { seedStock } from '../../../test/seed.ts'

// Value chains v2.0 T-012: TC-A-1316..1325 (memberships, timestamps, a random walk, and the stock routes' chains).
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
const members = (chainId: string) => q<{ stock_id: string; position: string | null }>('select stock_id, position from app.chain_stocks where chain_id = $1', [chainId])
const UNKNOWN = '0192f0a0-0000-7000-8000-0000000000aa'
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

describe('TC-A-1316..1320 memberships', () => {
  it('TC-A-1316 add reports added and alreadyIn and never changes an existing position', async () => {
    const { userId, app } = await as()
    const ev = await seedManagedChain(t.handle, userId, 'EV Batteries', 0)
    const ai = await seedManagedChain(t.handle, userId, 'AI & Semis', 1)
    const [aapl, ko, nvda, asml] = [await stock(userId, 'AAPL'), await stock(userId, 'KO'), await stock(userId, 'NVDA'), await stock(userId, 'ASML')] as [string, string, string, string]
    await seedMembership(t.handle, userId, ai, asml, 'Upstream')
    const stockStamp = await q('select id, updated_at from app.stocks where user_id = $1 order by id', [userId])

    const first = await call(app, 'POST', `/chains/${ev}/stocks`, { stockIds: [aapl, ko, nvda], position: 'Upstream' })
    const second = await call(app, 'POST', `/chains/${ev}/stocks`, { stockIds: [aapl, ko], position: null })
    const third = await call(app, 'POST', `/chains/${ai}/stocks`, { stockIds: [asml], position: 'Integrated' })

    expect(first.statusCode).toBe(200)
    expect(first.json().added.sort()).toEqual([aapl, ko, nvda].sort())
    expect(first.json().alreadyIn).toEqual([])
    expect(second.json()).toEqual({ added: [], alreadyIn: [aapl, ko].sort() })
    expect(third.json()).toEqual({ added: [], alreadyIn: [asml] })
    expect((await members(ev)).every((m) => m.position === 'Upstream')).toBe(true)
    expect((await members(ai))[0]?.position).toBe('Upstream')
    expect((await call(app, 'GET', '/chains')).json().chains.find((c: { id: string }) => c.id === ev).stockCount).toBe(3)
    expect(await q('select id, updated_at from app.stocks where user_id = $1 order by id', [userId])).toEqual(stockStamp)
  })

  it('TC-A-1317 add: 1 and 200 stocks pass, 0 and 201 and duplicates do not, one foreign id refuses the whole call', async () => {
    const { userId, app } = await as()
    const other = await t.appFor(newUserId())
    const c = await seedManagedChain(t.handle, userId, 'Big', 0)
    const ids: string[] = []
    for (let i = 0; i < 201; i++) ids.push(await q<{ id: string }>("insert into app.stocks (id, user_id, market, exchange, currency, ticker, name) values (gen_random_uuid(), $1, 'US', 'NYSE', 'USD', $2, $2) returning id", [userId, `B${i}`]).then((r) => must(r[0]).id))
    const theirs = await stock(must((await q<{ user_id: string }>('select $1::uuid as user_id', [newUserId()]))[0]).user_id, 'FOREIGN')
    const theirChain = await seedManagedChain(t.handle, must((await q<{ user_id: string }>('select user_id from app.stocks where id = $1', [theirs]))[0]).user_id, 'Theirs', 0)

    const zero = await call(app, 'POST', `/chains/${c}/stocks`, { stockIds: [], position: null })
    const over = await call(app, 'POST', `/chains/${c}/stocks`, { stockIds: ids.slice(0, 201), position: null })
    const dup = await call(app, 'POST', `/chains/${c}/stocks`, { stockIds: [ids[0], ids[0]], position: null })
    const unknown = await call(app, 'POST', `/chains/${c}/stocks`, { stockIds: [ids[0], UNKNOWN], position: null })
    const mixed = await call(app, 'POST', `/chains/${c}/stocks`, { stockIds: [...ids.slice(0, 199), theirs], position: null })
    const badPosition = await call(app, 'POST', `/chains/${c}/stocks`, { stockIds: [ids[0]], position: 'Sideways' })
    const noPosition = await call(app, 'POST', `/chains/${c}/stocks`, { stockIds: [ids[0]] })
    const foreignChain = await call(app, 'POST', `/chains/${theirChain}/stocks`, { stockIds: [ids[0]], position: null })

    expect([zero.statusCode, over.statusCode, dup.statusCode, badPosition.statusCode, noPosition.statusCode]).toEqual([400, 400, 400, 400, 400])
    expect(zero.json().errors[0].path).toBe('stockIds')
    expect([unknown.statusCode, mixed.statusCode, foreignChain.statusCode]).toEqual([404, 404, 404])
    expect(await members(c)).toEqual([])
    const one = await call(app, 'POST', `/chains/${c}/stocks`, { stockIds: [ids[0]], position: null })
    const max = await call(app, 'POST', `/chains/${c}/stocks`, { stockIds: ids.slice(1, 201), position: 'Upstream' })
    expect(one.statusCode).toBe(200)
    expect(max.statusCode).toBe(200)
    expect(max.json().added).toHaveLength(200)
    await call(other, 'GET', '/chains')
  })

  it('TC-A-1317 a stock reaching exactly 20 chains is added; one already at 20 refuses the whole call', async () => {
    const { userId, app } = await as()
    const target = await seedManagedChain(t.handle, userId, 'Target', 0)
    const [nineteen, twenty, fresh] = [await stock(userId, 'N19'), await stock(userId, 'N20'), await stock(userId, 'FRESH')] as [string, string, string]
    for (let i = 0; i < 19; i++) await seedMembership(t.handle, userId, await seedManagedChain(t.handle, userId, `f${i}`, i + 1), nineteen)
    for (let i = 0; i < 20; i++) await seedMembership(t.handle, userId, await seedManagedChain(t.handle, userId, `g${i}`, i + 20), twenty)

    const ok = await call(app, 'POST', `/chains/${target}/stocks`, { stockIds: [nineteen], position: null })
    const refused = await call(app, 'POST', `/chains/${target}/stocks`, { stockIds: [twenty, fresh], position: null })

    expect(ok.statusCode).toBe(200)
    expect(refused.statusCode).toBe(409)
    expect(refused.json()).toMatchObject({ code: 'stock_chain_limit', stockIds: [twenty] })
    expect((await members(target)).map((m) => m.stock_id)).toEqual([nineteen])
  })

  it('TC-A-1318 remove counts only members, is idempotent and ignores strangers', async () => {
    const { userId, app } = await as()
    const c = await seedManagedChain(t.handle, userId, 'C', 0)
    const [tsm, asml, other] = [await stock(userId, 'TSM'), await stock(userId, 'ASML'), await stock(userId, 'OTHER')] as [string, string, string]
    await seedMembership(t.handle, userId, c, tsm, 'Midstream')
    await seedMembership(t.handle, userId, c, asml, null)

    const first = await call(app, 'POST', `/chains/${c}/stocks/remove`, { stockIds: [tsm, asml] })
    const again = await call(app, 'POST', `/chains/${c}/stocks/remove`, { stockIds: [tsm, asml] })
    const stranger = await call(app, 'POST', `/chains/${c}/stocks/remove`, { stockIds: [other] })
    const tooMany = await call(app, 'POST', `/chains/${c}/stocks/remove`, { stockIds: Array.from({ length: 201 }, () => UNKNOWN) })
    const foreign = await call(app, 'POST', `/chains/${UNKNOWN}/stocks/remove`, { stockIds: [tsm] })

    expect(first.json()).toEqual({ removed: 2 })
    expect(again.json()).toEqual({ removed: 0 })
    expect(stranger.json()).toEqual({ removed: 0 })
    expect(tooMany.statusCode).toBe(400)
    expect(foreign.statusCode).toBe(404)
    expect((await call(app, 'GET', '/stocks')).json().items).toHaveLength(3)
  })

  it('TC-A-1319 move and remove one membership, and add puts it back with the same position', async () => {
    const { userId, app } = await as()
    const ai = await seedManagedChain(t.handle, userId, 'AI & Semis', 0)
    const gaming = await seedManagedChain(t.handle, userId, 'Gaming', 1)
    const tsm = await stock(userId, 'TSM')
    const stranger = await stock(userId, 'STRANGER')
    await seedMembership(t.handle, userId, ai, tsm, 'Midstream')
    await seedMembership(t.handle, userId, gaming, tsm, 'Upstream')

    const moved = await call(app, 'PATCH', `/chains/${ai}/stocks/${tsm}`, { position: 'Upstream' })
    const cleared = await call(app, 'PATCH', `/chains/${ai}/stocks/${tsm}`, { position: null })
    const bad = await call(app, 'PATCH', `/chains/${ai}/stocks/${tsm}`, { position: 'Sideways' })
    const nonMember = await call(app, 'PATCH', `/chains/${ai}/stocks/${stranger}`, { position: 'Upstream' })
    const missingChain = await call(app, 'PATCH', `/chains/${UNKNOWN}/stocks/${tsm}`, { position: 'Upstream' })
    await call(app, 'PATCH', `/chains/${ai}/stocks/${tsm}`, { position: 'Downstream' })
    const removed = await call(app, 'DELETE', `/chains/${ai}/stocks/${tsm}`)
    const back = await call(app, 'POST', `/chains/${ai}/stocks`, { stockIds: [tsm], position: removed.json().position })

    expect(moved.json()).toMatchObject({ chainId: ai, name: 'AI & Semis', order: 0, position: 'Upstream' })
    expect(cleared.json().position).toBeNull()
    expect([bad.statusCode, nonMember.statusCode, missingChain.statusCode]).toEqual([400, 404, 404])
    expect(removed.json()).toMatchObject({ chainId: ai, stockId: tsm, position: 'Downstream' })
    expect(back.json().added).toEqual([tsm])
    expect((await members(ai))[0]?.position).toBe('Downstream')
    expect((await members(gaming))[0]?.position).toBe('Upstream')
  })

  it('TC-A-1320 each write moves only the timestamp the design names', async () => {
    const { userId, app } = await as()
    const a = await seedManagedChain(t.handle, userId, 'A', 0)
    const b = await seedManagedChain(t.handle, userId, 'B', 1)
    const s = await stock(userId, 'TS1')
    const stamps = async () => ({
      chain: must((await q<{ updated_at: Date }>('select updated_at from app.chains where id = $1', [a]))[0]).updated_at.getTime(),
      member: (await q<{ updated_at: Date }>('select updated_at from app.chain_stocks where chain_id = $1 and stock_id = $2', [a, s]))[0]?.updated_at.getTime(),
      stock: must((await q<{ updated_at: Date }>('select updated_at from app.stocks where id = $1', [s]))[0]).updated_at.getTime(),
    })
    const step = async (run: () => Promise<unknown>) => {
      const before = await stamps()
      await sleep(30)
      await run()
      const after = await stamps()
      return { chain: after.chain !== before.chain, member: after.member !== before.member, stock: after.stock !== before.stock }
    }

    const edit = await step(() => call(app, 'PATCH', `/chains/${a}`, { description: 'x' }))
    const move = await step(() => call(app, 'POST', `/chains/${a}/move`, { direction: 'down' }))
    const add = await step(() => call(app, 'POST', `/chains/${a}/stocks`, { stockIds: [s], position: null }))
    const moveStock = await step(() => call(app, 'PATCH', `/chains/${a}/stocks/${s}`, { position: 'Upstream' }))
    const patchChains = await step(() => call(app, 'PATCH', `/stocks/${s}`, { chains: [{ chainId: a, position: 'Downstream' }, { chainId: b, position: null }] }))
    const patchSame = await step(() => call(app, 'PATCH', `/stocks/${s}`, { chains: [{ chainId: a, position: 'Downstream' }, { chainId: b, position: null }] }))
    const remove = await step(() => call(app, 'DELETE', `/chains/${a}/stocks/${s}`))

    expect(edit).toEqual({ chain: true, member: false, stock: false })
    expect(move.chain).toBe(false)
    expect(add).toMatchObject({ chain: false, stock: false })
    expect(moveStock).toMatchObject({ chain: false, member: true, stock: false })
    expect(patchChains.stock).toBe(true)
    expect(patchSame.stock).toBe(false)
    expect(remove).toMatchObject({ chain: false, stock: false })
  })
})

describe('TC-A-1321 a random walk keeps the invariants', () => {
  it('TC-A-1321 300 random steps never break the order, the keys or the limits', async () => {
    const { userId, app } = await as()
    let seed = 20261201
    const rand = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296)
    const pick = <T,>(xs: T[]): T => xs[Math.floor(rand() * xs.length)] as T
    const stocks: string[] = []
    for (let i = 0; i < 12; i++) stocks.push(await stock(userId, `W${i}`))
    const names = ['Alpha', 'alpha', 'Beta', 'Gamma', 'Delta', 'Eps', 'eps ', 'Zeta']
    let lastSnapshot: unknown = null
    const check = async () => {
      const chains = (await call(app, 'GET', '/chains')).json().chains as { id: string; name: string; order: number }[]
      expect(chains.map((c) => c.order)).toEqual(chains.map((_, i) => i))
      expect(new Set(chains.map((c) => c.name.trim().toLowerCase())).size).toBe(chains.length)
      const bad = await q<{ n: string }>(
        `select (select count(*) from (select stock_id from app.chain_stocks where user_id = $1 group by stock_id having count(*) > 20) x)::text
          || (select count(*) from app.chain_stocks cs left join app.chains c on c.id = cs.chain_id where cs.user_id = $1 and c.id is null)::text
          || (select count(*) from (select chain_id, stock_id from app.chain_stocks where user_id = $1 group by 1, 2 having count(*) > 1) y)::text as n`,
        [userId],
      )
      expect(bad[0]?.n).toBe('000')
    }
    for (let step = 0; step < 300; step++) {
      const chains = (await call(app, 'GET', '/chains')).json().chains as { id: string }[]
      const op = pick(['create', 'create', 'rename', 'rename', 'merge', 'move', 'delete', 'restore', 'add', 'add', 'remove'])
      const target = chains.length ? pick(chains) : undefined
      if (op === 'create') await call(app, 'POST', '/chains', { name: pick(names) })
      else if (op === 'rename' && target) await call(app, 'PATCH', `/chains/${target.id}`, { name: pick(names) })
      else if (op === 'merge' && target) await call(app, 'PATCH', `/chains/${target.id}`, { name: pick(names), merge: true })
      else if (op === 'move' && target) await call(app, 'POST', `/chains/${target.id}/move`, { direction: pick(['up', 'down']) })
      else if (op === 'delete' && target) lastSnapshot = (await call(app, 'DELETE', `/chains/${target.id}`)).json()
      else if (op === 'restore' && lastSnapshot) await call(app, 'POST', '/chains/restore', lastSnapshot)
      else if (op === 'add' && target) await call(app, 'POST', `/chains/${target.id}/stocks`, { stockIds: [...new Set([pick(stocks), pick(stocks), pick(stocks)])], position: pick([null, 'Upstream', 'Integrated']) })
      else if (op === 'remove' && target) await call(app, 'POST', `/chains/${target.id}/stocks/remove`, { stockIds: [pick(stocks), pick(stocks)].filter((s, i, a) => a.indexOf(s) === i) })
      await check()
    }
  }, 30_000)
})

describe('TC-A-1322..1325 stocks carry their chains', () => {
  it('TC-A-1322 two refs to one chain are a 400 and save nothing; new chains are appended in ref order', async () => {
    const { userId, app } = await as()
    const ai = await seedManagedChain(t.handle, userId, 'AI & Semis', 0)
    const gaming = await seedManagedChain(t.handle, userId, 'Gaming', 1)
    const body = (ticker: string, chains: unknown[]) => ({ ticker, market: 'US', exchange: 'NASDAQ', name: ticker, chains })

    const dup = await call(app, 'POST', '/stocks', body('NVDA', [{ chainId: gaming, position: 'Midstream' }, { chainId: ai, position: 'Upstream' }, { name: 'ai & SEMIS ', position: null }]))
    const ok = await call(app, 'POST', '/stocks', body('CLD', [{ name: 'Cloud', position: null }, { name: 'Robotics', position: 'Downstream' }, { chainId: gaming, position: null }]))

    expect(dup.statusCode).toBe(400)
    expect(dup.json().errors[0].path).toBe('chains.2')
    expect(await q('select 1 from app.stocks where user_id = $1 and ticker = $2', [userId, 'NVDA'])).toHaveLength(0)
    expect(ok.statusCode).toBe(201)
    expect(ok.json().chains.map((c: { name: string; order: number; position: string | null }) => [c.name, c.order, c.position])).toEqual([['Gaming', 1, null], ['Cloud', 2, null], ['Robotics', 3, 'Downstream']])
    const created = (await call(app, 'GET', '/chains')).json().chains
    expect(created.map((c: { name: string; description: string | null }) => [c.name, c.description])).toEqual([['AI & Semis', null], ['Gaming', null], ['Cloud', null], ['Robotics', null]])
    const reuse = await call(app, 'POST', '/stocks', body('RE', [{ name: ' ai & semis', position: 'Upstream' }]))
    expect(reuse.json().chains[0].chainId).toBe(ai)
    const id = ok.json().id
    expect((await call(app, 'PATCH', `/stocks/${id}`, { name: 'renamed' })).json().chains).toHaveLength(3)
    expect((await call(app, 'PATCH', `/stocks/${id}`, { chains: [] })).json().chains).toEqual([])
    expect((await call(app, 'GET', '/chains')).json().chains).toHaveLength(4)
  })

  it('TC-A-1323 the limits of a stock write: 20 refs, 199 chains, bad names and foreign ids', async () => {
    const { userId, app } = await as()
    const other = await t.appFor(newUserId())
    for (let i = 0; i < 199; i++) await q('insert into app.chains (id, user_id, name, name_key, sort_order) values (gen_random_uuid(), $1, $2, $3, $4)', [userId, `C${i}`, `c${i}`, i])
    const theirUser = newUserId()
    const theirs = await seedManagedChain(t.handle, theirUser, 'Theirs', 0)
    const body = (ticker: string, chains: unknown[]) => ({ ticker, market: 'US', exchange: 'NASDAQ', name: ticker, chains })
    const refs = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `c${i}`, position: null }))

    const nineteen = await call(app, 'POST', '/stocks', body('R19', refs(19)))
    const twenty = await call(app, 'POST', '/stocks', body('R20', refs(20)))
    const twentyOne = await call(app, 'POST', '/stocks', body('R21', refs(21)))
    const two = await call(app, 'POST', '/stocks', body('TWO', [{ name: 'New A', position: null }, { name: 'New B', position: null }]))
    const unknown = await call(app, 'POST', '/stocks', body('UNK', [{ chainId: UNKNOWN, position: null }]))
    const foreign = await call(app, 'POST', '/stocks', body('FOR', [{ chainId: theirs, position: null }]))
    const longName = await call(app, 'POST', '/stocks', body('LONG', [{ name: '𝔸'.repeat(61), position: null }]))
    const emptyName = await call(app, 'POST', '/stocks', body('EMP', [{ name: '', position: null }]))
    const one = await call(app, 'POST', '/stocks', body('ONE', [{ name: 'New A', position: null }]))

    expect([nineteen.statusCode, twenty.statusCode, one.statusCode]).toEqual([201, 201, 201])
    expect(twentyOne.statusCode).toBe(400)
    expect(twentyOne.json().errors[0].path).toBe('chains')
    expect(two.statusCode).toBe(409)
    expect(two.json().code).toBe('chain_limit')
    expect(await q('select 1 from app.stocks where user_id = $1 and ticker = $2', [userId, 'TWO'])).toHaveLength(0)
    expect(await q('select 1 from app.chains where user_id = $1 and name_key = $2', [userId, 'new b'])).toHaveLength(0)
    expect(unknown.statusCode).toBe(400)
    expect(unknown.json().errors[0].path).toBe('chains.0.chainId')
    expect(foreign.json().errors[0].path).toBe('chains.0.chainId')
    expect(longName.json().errors[0].path).toBe('chains.0.name')
    expect(emptyName.json().errors[0].path).toBe('chains.0.name')
    expect(await q('select 1 from app.chain_stocks where chain_id = $1', [theirs])).toHaveLength(0)
    await call(other, 'GET', '/chains')
  })

  it('TC-A-1324 a stock has chains and no legacy keys, and a legacy key in a request is a 400 naming it', async () => {
    const { userId, app } = await as()
    const c = await seedManagedChain(t.handle, userId, 'AI & Semis', 0)
    const s = await stock(userId, 'NVDA')
    await seedMembership(t.handle, userId, c, s, null)

    const one = (await call(app, 'GET', `/stocks/${s}`)).json()
    const all = (await call(app, 'GET', '/stocks')).json().items[0]
    const post = await call(app, 'POST', '/stocks', { ticker: 'X', market: 'US', exchange: 'NYSE', name: 'x', valueChain: 'X' })
    const patch = await call(app, 'PATCH', `/stocks/${s}`, { valueChainPosition: 'Upstream' })
    const both = await call(app, 'PATCH', `/stocks/${s}`, { valueChain: 'X', chains: [] })

    for (const view of [one, all]) {
      expect(view).not.toHaveProperty('valueChain')
      expect(view).not.toHaveProperty('valueChainPosition')
      expect(Object.keys(view.chains[0]).sort()).toEqual(['chainId', 'name', 'order', 'position'])
      expect(view.chains[0].position).toBeNull()
    }
    expect(one).toEqual(all)
    expect(Object.keys(one.lensSources)).not.toContain('valueChain')
    expect([post.statusCode, patch.statusCode, both.statusCode]).toEqual([400, 400, 400])
    expect(post.json().errors[0].path).toBe('valueChain')
    expect(patch.json().errors[0].path).toBe('valueChainPosition')
  })

  it('TC-A-1325 reading stocks takes a constant number of statements and each stock lists all its chains', async () => {
    const { userId, app } = await as()
    const chainIds: string[] = []
    for (let i = 0; i < 6; i++) chainIds.push(await seedManagedChain(t.handle, userId, `K${i}`, i))
    const listId = must((await q<{ id: string }>("insert into app.lists (id, user_id, name) values (gen_random_uuid(), $1, 'L') returning id", [userId]))[0]).id
    const ids: string[] = []
    for (let i = 0; i < 60; i++) {
      const s = await stock(userId, `Q${i}`)
      ids.push(s)
      for (const c of chainIds.slice(0, (i % 3) + 1)) await seedMembership(t.handle, userId, c, s, null)
      if (i < 5) await q('insert into app.list_stocks (list_id, stock_id, user_id) values ($1,$2,$3)', [listId, s, userId])
    }
    const counter = { n: 0 }
    const original = pg.Client.prototype.query
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ;(pg.Client.prototype as any).query = function (...args: unknown[]) {
      counter.n++
      return (original as (...a: unknown[]) => unknown).apply(this, args)
    }
    try {
      counter.n = 0
      const all = await call(app, 'GET', '/stocks')
      const withAll = counter.n
      counter.n = 0
      const scoped = await call(app, 'GET', `/stocks?listId=${listId}`)
      const withScope = counter.n
      await q('delete from app.chain_stocks where stock_id = any($1)', [ids.slice(30)])
      await q('delete from app.stocks where id = any($1)', [ids.slice(30)])
      counter.n = 0
      await call(app, 'GET', '/stocks')
      const smaller = counter.n

      expect(all.json().items).toHaveLength(60)
      expect(withAll).toBe(smaller)
      expect(withAll).toBeLessThanOrEqual(3)
      expect(withScope).toBeLessThanOrEqual(3)
      for (const s of all.json().items as { chains: { order: number }[] }[]) expect(s.chains.map((c) => c.order)).toEqual([...s.chains.map((c) => c.order)].sort((a, b) => a - b))
      expect(scoped.json().items).toHaveLength(5)
      expect(scoped.json().items[0].chains.length).toBeGreaterThan(0)
    } finally {
      ;(pg.Client.prototype as unknown as { query: unknown }).query = original
    }
    expect(await chainSnapshot(t.handle, userId)).toBeTruthy()
  })
})
