import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { chainKey } from '@investhesis/domain'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { seedStock } from '../../../test/seed.ts'
import { uuidv7 } from '../../lib/ids.ts'
import { chainsRepo } from '../chains/chain-refs.ts'

// Stocks carry managed chains (value-chains v2.0 T-004). DB-backed: needs `pnpm db:start`. Every test uses its own user.
let t: TestApp
beforeAll(async () => {
  t = await buildTestApp()
})
afterAll(() => t.cleanup())

const q = <T = Record<string, unknown>>(text: string, params: unknown[] = []) => t.handle.pool.query(text, params).then((r) => r.rows as T[])
const mk = async (userId: string, name: string, order: number) => {
  const id = uuidv7()
  await q('insert into app.chains (id, user_id, name, name_key, sort_order) values ($1,$2,$3,$4,$5)', [id, userId, name, chainKey(name), order])
  return id
}
const join = (userId: string, chainId: string, stockId: string, position: string | null = null) =>
  q('insert into app.chain_stocks (chain_id, stock_id, user_id, position) values ($1,$2,$3,$4)', [chainId, stockId, userId, position])
const call = (app: FastifyInstance, method: 'GET' | 'POST' | 'PATCH', url: string, payload?: object) => app.inject({ method, url, ...(payload && { payload }) })
const as = async () => {
  const userId = newUserId()
  return { userId, app: await t.appFor(userId) }
}
const body = (ticker: string, extra: object = {}) => ({ ticker, market: 'US', exchange: 'NASDAQ', name: ticker, ...extra })
const memberships = (stockId: string) =>
  q<{ name: string; position: string | null }>(
    'select c.name, cs.position from app.chain_stocks cs join app.chains c on c.id = cs.chain_id where cs.stock_id = $1 order by c.sort_order',
    [stockId],
  )

describe('stocks and chain memberships', () => {
  it('TC-U-1340 a stock carries its chains in chain order plus the legacy pair', async () => {
    const { userId, app } = await as()
    const a = await mk(userId, 'Alpha', 1)
    const b = await mk(userId, 'Beta', 0)
    const s = await seedStock(t.handle, userId, 'S1340')
    await join(userId, a, s, 'Upstream')
    await join(userId, b, s, null)
    const res = await call(app, 'GET', `/stocks/${s}`)
    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({
      chains: [
        { chainId: b, name: 'Beta', order: 0, position: null },
        { chainId: a, name: 'Alpha', order: 1, position: 'Upstream' },
      ],
      valueChain: 'Beta',
      valueChainPosition: null,
    })
    const list = (await call(app, 'GET', '/stocks')).json().items
    expect(list).toHaveLength(1)
    expect(list[0].chains).toHaveLength(2)
  })

  it('TC-U-1341 create with chains by id and by name', async () => {
    const { userId, app } = await as()
    const a = await mk(userId, 'AI & Semis', 0)
    const res = await call(app, 'POST', '/stocks', body('N1341', { chains: [{ chainId: a, position: 'Upstream' }, { name: 'Gaming', position: 'Midstream' }] }))
    expect(res.statusCode).toBe(201)
    const out = res.json()
    expect(out.chains.map((c: { name: string; order: number; position: string }) => [c.name, c.order, c.position])).toEqual([
      ['AI & Semis', 0, 'Upstream'],
      ['Gaming', 1, 'Midstream'],
    ])
    expect(out.valueChain).toBe('AI & Semis')
    expect(await memberships(out.id)).toEqual([
      { name: 'AI & Semis', position: 'Upstream' },
      { name: 'Gaming', position: 'Midstream' },
    ])
  })

  it('TC-U-1342 PATCH chains replaces the set; absent keeps; [] clears', async () => {
    const { userId, app } = await as()
    const a = await mk(userId, 'A', 0)
    const b = await mk(userId, 'B', 1)
    const s = await seedStock(t.handle, userId, 'S1342')
    await join(userId, a, s, 'Upstream')
    await join(userId, b, s)
    await q("update app.stocks set updated_at = '2020-01-01' where id = $1", [s])
    const updatedAt = async () => (await q<{ updated_at: Date }>('select updated_at from app.stocks where id = $1', [s]))[0]?.updated_at.getFullYear()

    const renamed = await call(app, 'PATCH', `/stocks/${s}`, { name: 'New name' })
    expect(renamed.json().chains.map((c: { name: string }) => c.name)).toEqual(['A', 'B'])
    expect(await updatedAt()).toBeGreaterThan(2020)

    await q("update app.stocks set updated_at = '2020-01-01' where id = $1", [s])
    const same = await call(app, 'PATCH', `/stocks/${s}`, { chains: [{ chainId: a, position: 'Upstream' }, { chainId: b, position: null }] })
    expect(same.statusCode).toBe(200)
    expect(await updatedAt()).toBe(2020)

    const replaced = await call(app, 'PATCH', `/stocks/${s}`, { chains: [{ chainId: b, position: 'Integrated' }] })
    expect(replaced.json().chains).toMatchObject([{ chainId: b, position: 'Integrated' }])
    expect(await updatedAt()).toBeGreaterThan(2020)

    const cleared = await call(app, 'PATCH', `/stocks/${s}`, { chains: [] })
    expect(cleared.json()).toMatchObject({ chains: [], valueChain: null, valueChainPosition: null })
    expect(await memberships(s)).toEqual([])
    expect((await q('select value_chain from app.stocks where id = $1', [s]))[0]).toEqual({ value_chain: null })
  })

  it('TC-U-1343 the legacy pair maps to one membership', async () => {
    const { userId, app } = await as()
    const a = await mk(userId, 'A', 0)
    const b = await mk(userId, 'B', 1)
    const s = await seedStock(t.handle, userId, 'S1343')
    await join(userId, a, s)
    await join(userId, b, s)
    const set = await call(app, 'PATCH', `/stocks/${s}`, { valueChain: 'Oil & Gas', valueChainPosition: 'Upstream' })
    expect(set.statusCode).toBe(200)
    expect(set.json()).toMatchObject({ valueChain: 'Oil & Gas', valueChainPosition: 'Upstream' })
    expect(await memberships(s)).toEqual([{ name: 'Oil & Gas', position: 'Upstream' }])
    const again = await call(app, 'PATCH', `/stocks/${s}`, { valueChain: 'oil & gas', valueChainPosition: 'Upstream' })
    expect(again.json().chains).toHaveLength(1)
    expect(await q('select 1 from app.chains where user_id = $1 and name_key = $2', [userId, 'oil & gas'])).toHaveLength(1)
    const cleared = await call(app, 'PATCH', `/stocks/${s}`, { valueChain: null, valueChainPosition: null })
    expect(cleared.json()).toMatchObject({ chains: [], valueChain: null })
    expect(await memberships(s)).toEqual([])
    const created = await call(app, 'POST', '/stocks', body('N1343', { valueChain: 'Cloud', valueChainPosition: 'Downstream' }))
    expect(created.json()).toMatchObject({ chains: [{ name: 'Cloud', position: 'Downstream' }], valueChain: 'Cloud', valueChainPosition: 'Downstream' })
  })

  it('TC-U-1344 chains and the legacy pair together, unknown id, duplicates', async () => {
    const { userId, app } = await as()
    const s = await seedStock(t.handle, userId, 'S1344')
    const both = await call(app, 'PATCH', `/stocks/${s}`, { chains: [], valueChain: 'X' })
    expect(both.statusCode).toBe(400)
    expect(both.json().code).toBe('validation_failed')
    const bothCreate = await call(app, 'POST', '/stocks', body('B1344', { chains: [], valueChain: null }))
    expect(bothCreate.statusCode).toBe(400)
    const unknown = await call(app, 'PATCH', `/stocks/${s}`, { chains: [{ chainId: uuidv7(), position: null }] })
    expect(unknown.statusCode).toBe(400)
    expect(unknown.json().errors[0].path).toBe('chains.0.chainId')
    const dup = await call(app, 'PATCH', `/stocks/${s}`, { chains: [{ name: 'A', position: null }, { name: 'a', position: null }] })
    expect(dup.statusCode).toBe(400)
    expect(dup.json().errors[0].path).toBe('chains.1')
    expect(await q('select 1 from app.chains where user_id = $1', [userId])).toHaveLength(0)
  })

  it('TC-U-1345 the rename adapter keeps the v1.0 contract on the tables', async () => {
    const { userId, app } = await as()
    const semis = await mk(userId, 'AI semis', 0)
    const target = await mk(userId, 'AI & Semis', 1)
    const [s1, s2, s3] = await Promise.all(['R1', 'R2', 'R3'].map((x) => seedStock(t.handle, userId, `${x}1345`)))
    await join(userId, semis, s1 as string, 'Upstream')
    await join(userId, semis, s2 as string)
    await join(userId, target, s3 as string, 'Midstream')
    const clash = await call(app, 'POST', '/chains/rename', { from: 'ai semis', to: 'AI & Semis' })
    expect(clash.statusCode).toBe(409)
    expect(clash.json()).toMatchObject({ code: 'chain_exists', existingName: 'AI & Semis', existingCount: 1 })
    const merged = await call(app, 'POST', '/chains/rename', { from: 'ai semis', to: 'AI & Semis', merge: true })
    expect(merged.statusCode).toBe(200)
    expect(merged.json()).toEqual({ name: 'AI & Semis', changed: 2, merged: true })
    expect(await q('select name from app.chains where user_id = $1', [userId])).toEqual([{ name: 'AI & Semis' }])
    expect(await memberships(s1 as string)).toEqual([{ name: 'AI & Semis', position: 'Upstream' }])
    const missing = await call(app, 'POST', '/chains/rename', { from: 'nope', to: 'x' })
    expect(missing.statusCode).toBe(404)
    expect(missing.json().code).toBe('chain_not_found')
  })

  it('TC-U-1346 an import keeps writing chains through memberships', async () => {
    const { userId, app } = await as()
    const { multipart, filePart } = await import('../../../test/multipart.ts')
    const csv = 'ticker,market,exchange,name,value_chain,value_chain_position\nEV1346,US,NASDAQ,Electric,EV,Downstream\n'
    const res = await app.inject({ method: 'POST', url: '/imports', ...multipart([{ name: 'duplicateMode', value: 'skip' }, { name: 'newListName', value: 'Imported 1346' }, filePart(csv, 'f.csv')]) })
    expect(res.statusCode).toBe(200)
    const stocks = (await call(app, 'GET', '/stocks')).json().items as { id: string; ticker: string; valueChain: string; chains: unknown[] }[]
    const ev = stocks.find((s) => s.ticker === 'EV1346')
    expect(ev?.valueChain).toBe('EV')
    expect(ev?.chains).toMatchObject([{ name: 'EV', position: 'Downstream' }])
    expect(await q('select 1 from app.chains where user_id = $1 and name = $2', [userId, 'EV'])).toHaveLength(1)
  })

  it('TC-U-1431 a stock save that fails after the memberships are written leaves no new chain and no membership', async () => {
    const { userId, app } = await as()
    const real = chainsRepo.mirrorLegacyColumns
    chainsRepo.mirrorLegacyColumns = async () => {
      throw new Error('boom after the memberships')
    }
    try {
      const res = await call(app, 'POST', '/stocks', body('F1431', { chains: [{ name: 'Doomed', position: null }] }))
      expect(res.statusCode).toBe(500)
    } finally {
      chainsRepo.mirrorLegacyColumns = real
    }
    expect(await q('select 1 from app.chains where user_id = $1', [userId])).toHaveLength(0)
    expect(await q('select 1 from app.chain_stocks where user_id = $1', [userId])).toHaveLength(0)
    expect(await q('select 1 from app.stocks where user_id = $1', [userId])).toHaveLength(0)
  })
})
