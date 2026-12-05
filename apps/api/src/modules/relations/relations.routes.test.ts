import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { seedStock } from '../../../test/seed.ts'

// Stock relations T-004. DB-backed (needs `pnpm db:start`); a random user per test.
const logs: string[] = []
let t: TestApp
beforeAll(async () => {
  t = await buildTestApp(undefined, { logStream: { write: (line: string) => void logs.push(line) } })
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

type Ctx = { userId: string; app: FastifyInstance }
const supplies = (c: Ctx, from: object, to: object, extra: object = {}) => call(c.app, 'POST', '/relations', { kind: 'supplies', from, to, ...extra })
const fromCompany = (name: string, tickerText?: string) => ({ newCompany: { name, ...(tickerText && { tickerText }) } })
const read = async (c: Ctx, stockId: string) => (await call(c.app, 'GET', `/stocks/${stockId}/relations`)).json()
const companyCount = async (userId: string) => Number((await q('select count(*)::int n from app.outside_companies where user_id = $1', [userId]))[0]?.n)

describe('relations routes', () => {
  it('TC-U-1525 adds a supplier as a new outside company', async () => {
    const c = await as()
    const nvda = await stock(c.userId, 'NVDA')
    const res = await supplies(c, fromCompany('TSMC', 'TSM / 2330.TW'), { stockId: nvda }, { criticality: 'very_high' })
    expect(res.statusCode).toBe(201)
    expect(await companyCount(c.userId)).toBe(1)
    const body = await read(c, nvda)
    expect(body.relations).toHaveLength(1)
    expect(body.relations[0]).toMatchObject({ kind: 'supplies', toId: nvda, criticality: 'very_high' })
    expect(Object.values(body.parties).map((p) => (p as { name: string }).name).sort()).toEqual(['NVDA', 'TSMC'])
  })

  it('TC-U-1526 newCompany with a taken name reuses the company', async () => {
    const c = await as()
    const [nvda, amd] = [await stock(c.userId, 'NVDA'), await stock(c.userId, 'AMD')]
    const first = await supplies(c, fromCompany('TSMC'), { stockId: nvda })
    const second = await supplies(c, fromCompany('tsmc '), { stockId: amd })
    expect(second.statusCode).toBe(201)
    expect(await companyCount(c.userId)).toBe(1)
    expect(second.json().relation.fromId).toBe(first.json().relation.fromId)
  })

  it('TC-U-1527 duplicate and reversed competes', async () => {
    const c = await as()
    const [nvda, amd] = [await stock(c.userId, 'NVDA'), await stock(c.userId, 'AMD')]
    const made = await call(c.app, 'POST', '/relations', { kind: 'competes', from: { stockId: amd }, to: { stockId: nvda } })
    expect(made.statusCode).toBe(201)
    const dup = await call(c.app, 'POST', '/relations', { kind: 'competes', from: { stockId: nvda }, to: { stockId: amd } })
    expect(dup.statusCode).toBe(409)
    expect(dup.json()).toMatchObject({ code: 'relation_exists', existingRelationId: made.json().relation.id })
    const [lo, hi] = [amd, nvda].sort()
    expect(made.json().relation).toMatchObject({ fromId: lo, toId: hi })
  })

  it('TC-U-1528 tier-2 between companies needs a link to a stock', async () => {
    const c = await as()
    const nvda = await stock(c.userId, 'NVDA')
    const tsmc = (await supplies(c, fromCompany('TSMC'), { stockId: nvda })).json().relation.fromId
    const orphan = (await call(c.app, 'POST', '/relations', { kind: 'supplies', from: fromCompany('Seed'), to: { stockId: nvda } })).json().relation.fromId
    await call(c.app, 'DELETE', `/relations/${(await read(c, nvda)).relations.find((r: { fromId: string }) => r.fromId === orphan).id}`)
    const asml = await supplies(c, fromCompany('ASML'), { companyId: tsmc })
    expect(asml.statusCode).toBe(201)
    const [x] = await q<{ id: string }>("insert into app.outside_companies (id, user_id, name, name_key) values (gen_random_uuid(), $1, 'Lonely', 'lonely') returning id", [c.userId])
    const refused = await supplies(c, fromCompany('ASML2'), { companyId: x?.id })
    expect(refused.statusCode).toBe(409)
    expect(refused.json().code).toBe('tier2_unreachable')
    expect((await read(c, nvda)).relations.some((r: { fromId: string; toId: string }) => r.toId === tsmc)).toBe(true)
  })

  it('TC-U-1529 delete sweeps orphan companies and restore brings them back', async () => {
    const c = await as()
    const nvda = await stock(c.userId, 'NVDA')
    const link = (await supplies(c, fromCompany('TSMC'), { stockId: nvda })).json().relation
    await supplies(c, fromCompany('ASML'), { companyId: link.fromId })
    const before = await q('select id, created_at, updated_at from app.stock_relations where user_id = $1 order by id', [c.userId])

    const deleted = await call(c.app, 'DELETE', `/relations/${link.id}`)
    const { snapshot } = deleted.json()
    expect(snapshot.relations).toHaveLength(2)
    expect(snapshot.companies.map((x: { name: string }) => x.name).sort()).toEqual(['ASML', 'TSMC'])
    expect(await companyCount(c.userId)).toBe(0)

    const restored = await call(c.app, 'POST', '/relations/restore', { snapshot })
    expect(restored.statusCode).toBe(201)
    expect(restored.json().restored).toEqual({ relations: 2, companies: 2 })
    expect(await q('select id, created_at, updated_at from app.stock_relations where user_id = $1 order by id', [c.userId])).toEqual(before)
  })

  it('TC-U-1530 restore conflict is all or nothing', async () => {
    const c = await as()
    const nvda = await stock(c.userId, 'NVDA')
    const link = (await supplies(c, fromCompany('TSMC'), { stockId: nvda })).json().relation
    const { snapshot } = (await call(c.app, 'DELETE', `/relations/${link.id}`)).json()
    await call(c.app, 'POST', '/relations', { kind: 'supplies', from: fromCompany('TSMC'), to: { stockId: nvda } })
    const before = await q('select count(*)::int n from app.stock_relations where user_id = $1', [c.userId])
    const res = await call(c.app, 'POST', '/relations/restore', { snapshot })
    expect(res.statusCode).toBe(409)
    expect(res.json().code).toBe('restore_conflict')
    expect(await q('select count(*)::int n from app.stock_relations where user_id = $1', [c.userId])).toEqual(before)
    expect(await companyCount(c.userId)).toBe(1)
    await call(c.app, 'DELETE', `/stocks/${nvda}`)
    const gone = await call(c.app, 'POST', '/relations/restore', { snapshot })
    expect(gone.statusCode).toBe(404)
  })

  it('TC-U-1531 two users are isolated', async () => {
    const a = await as()
    const b = await as()
    const nvda = await stock(a.userId, 'NVDA')
    const rel = (await supplies(a, fromCompany('TSMC'), { stockId: nvda })).json().relation
    const bStock = await stock(b.userId, 'MSFT')
    const results = await Promise.all([
      call(b.app, 'PATCH', `/relations/${rel.id}`, { note: 'x' }),
      call(b.app, 'DELETE', `/relations/${rel.id}`),
      call(b.app, 'PATCH', `/outside-companies/${rel.fromId}`, { note: 'x' }),
      call(b.app, 'GET', `/stocks/${nvda}/relations`),
      call(b.app, 'POST', '/relations', { kind: 'supplies', from: fromCompany('Z'), to: { stockId: nvda } }),
      call(b.app, 'POST', `/outside-companies/${rel.fromId}/link`, { stockId: bStock }),
    ])
    expect(results.map((r) => r.statusCode)).toEqual([404, 404, 404, 404, 404, 404])
    expect((await read(a, nvda)).relations).toHaveLength(1)
    expect(await companyCount(b.userId)).toBe(0)
  })

  it('TC-U-1532 link a company to a stock moves, merges and drops', async () => {
    const c = await as()
    const [nvda, crwv, amd] = [await stock(c.userId, 'NVDA'), await stock(c.userId, 'CRWV'), await stock(c.userId, 'AMD')]
    const cw = (await supplies(c, { stockId: nvda }, fromCompany('CoreWeave'), { note: '72%' })).json().relation.toId
    await call(c.app, 'POST', '/relations', { kind: 'competes', from: { companyId: cw }, to: { stockId: amd } })
    await supplies(c, { companyId: cw }, { stockId: crwv })
    await supplies(c, { stockId: nvda }, { stockId: crwv })

    const dry = await call(c.app, 'POST', `/outside-companies/${cw}/link`, { stockId: crwv, dryRun: true })
    expect(dry.json()).toEqual({ moved: 1, merged: 1, dropped: 1 })
    expect(await companyCount(c.userId)).toBe(1)

    const done = await call(c.app, 'POST', `/outside-companies/${cw}/link`, { stockId: crwv })
    expect(done.json()).toEqual({ moved: 1, merged: 1, dropped: 1 })
    expect(await companyCount(c.userId)).toBe(0)
    const rows = await q<{ kind: string; from_party: string; to_party: string; note: string | null }>('select kind, from_party, to_party, note from app.stock_relations where user_id = $1 order by kind', [c.userId])
    expect(rows).toHaveLength(2)
    const [lo, hi] = [amd, crwv].sort()
    expect(rows.find((r) => r.kind === 'competes')).toMatchObject({ from_party: lo, to_party: hi })
    expect(rows.find((r) => r.kind === 'supplies')).toMatchObject({ from_party: nvda, to_party: crwv, note: '72%' })
  })

  it('TC-U-1533 limits hold under concurrency', async () => {
    const c = await as()
    const nvda = await stock(c.userId, 'NVDA')
    await q(
      `with co as (insert into app.outside_companies (id, user_id, name, name_key)
         select gen_random_uuid(), $1, 'C' || g, 'c' || g from generate_series(1, 149) g returning id)
       insert into app.stock_relations (id, user_id, kind, from_company_id, to_stock_id)
       select gen_random_uuid(), $1, 'supplies', id, $2 from co`,
      [c.userId, nvda],
    )
    const [a, b] = await Promise.all([supplies(c, fromCompany('New A'), { stockId: nvda }), supplies(c, fromCompany('New B'), { stockId: nvda })])
    expect([a.statusCode, b.statusCode].sort()).toEqual([201, 409])
    expect([a, b].find((r) => r.statusCode === 409)?.json().code).toBe('relation_limit')
  })

  it('TC-U-1534 deleting a stock sweeps its companies', async () => {
    const c = await as()
    const [nvda, msft] = [await stock(c.userId, 'NVDA'), await stock(c.userId, 'MSFT')]
    await supplies(c, fromCompany('Fabrinet'), { stockId: nvda })
    await supplies(c, fromCompany('Shared'), { stockId: nvda })
    await supplies(c, fromCompany('shared'), { stockId: msft })
    expect((await call(c.app, 'DELETE', `/stocks/${nvda}`)).statusCode).toBe(204)
    const names = (await q<{ name: string }>('select name from app.outside_companies where user_id = $1', [c.userId])).map((r) => r.name)
    expect(names).toEqual(['Shared'])
  })

  it('TC-U-1535 no private text reaches a log line', async () => {
    const c = await as()
    const nvda = await stock(c.userId, 'NVDA')
    logs.length = 0
    const body = { kind: 'supplies', from: fromCompany('SENTINEL-NAME', 'SENTINEL-T'), to: { stockId: nvda }, role: 'SENTINEL-ROLE', note: 'SENTINEL-NOTE' }
    const created = await call(c.app, 'POST', '/relations', body)
    const dup = await call(c.app, 'POST', '/relations', body)
    const bad = await call(c.app, 'POST', '/relations', { ...body, criticality: 'SENTINEL-BAD' })
    const patched = await call(c.app, 'PATCH', `/outside-companies/${created.json().relation.fromId}`, { name: 'SENTINEL-NAME-2', note: 'SENTINEL-NOTE' })
    expect([created.statusCode, dup.statusCode, bad.statusCode, patched.statusCode]).toEqual([201, 409, 400, 200])
    const text = logs.join('\n')
    expect(text).not.toContain('SENTINEL-')
    expect(logs.filter((l) => l.includes('"statusCode"')).length).toBeGreaterThanOrEqual(4)
  })
})

describe('reads and edits', () => {
  it('reads a fixed number of queries whatever the relation count', async () => {
    const c = await as()
    const nvda = await stock(c.userId, 'NVDA')
    const measure = async () => {
      const spy = vi.spyOn(t.handle.pool, 'query')
      await read(c, nvda)
      const n = spy.mock.calls.length
      spy.mockRestore()
      return n
    }
    await supplies(c, fromCompany('First'), { stockId: nvda })
    const first = await measure()
    for (const name of ['A', 'B', 'C', 'D', 'E']) await supplies(c, fromCompany(name), { stockId: nvda })
    expect(await measure()).toBe(first)
  })

  it('lists stock-to-stock relations with outside counts and the companies', async () => {
    const c = await as()
    const [nvda, msft, amd] = [await stock(c.userId, 'NVDA'), await stock(c.userId, 'MSFT'), await stock(c.userId, 'AMD')]
    await supplies(c, { stockId: nvda }, { stockId: msft })
    await supplies(c, fromCompany('TSMC', 'TSM'), { stockId: nvda })
    await call(c.app, 'POST', '/relations', { kind: 'competes', from: { stockId: amd }, to: { stockId: nvda } })
    const all = (await call(c.app, 'GET', '/relations')).json()
    expect(all.relations).toHaveLength(2)
    expect(all.outsideCounts).toEqual({ [nvda]: 1 })
    const companies = (await call(c.app, 'GET', '/outside-companies')).json().companies
    expect(companies).toMatchObject([{ name: 'TSMC', tickerText: 'TSM', relationCount: 1 }])
  })

  it('edits a relation only when a field changes and refuses supply fields on competes', async () => {
    const c = await as()
    const [nvda, amd] = [await stock(c.userId, 'NVDA'), await stock(c.userId, 'AMD')]
    const rel = (await supplies(c, { stockId: amd }, { stockId: nvda }, { role: 'GPU', criticality: 'high' })).json().relation
    const same = await call(c.app, 'PATCH', `/relations/${rel.id}`, { role: 'GPU' })
    expect(same.json().relation.updatedAt).toBe(rel.updatedAt)
    const changed = await call(c.app, 'PATCH', `/relations/${rel.id}`, { role: null, segment: 'cloud' })
    expect(changed.json().relation).toMatchObject({ role: null, segment: 'cloud', criticality: 'high' })
    const comp = (await call(c.app, 'POST', '/relations', { kind: 'competes', from: { stockId: amd }, to: { stockId: nvda } })).json().relation
    const refused = await call(c.app, 'PATCH', `/relations/${comp.id}`, { criticality: 'low' })
    expect(refused.statusCode).toBe(400)
    expect(refused.json().errors[0].path).toBe('criticality')
    expect((await call(c.app, 'PATCH', `/relations/${rel.id}`, {})).statusCode).toBe(400)
  })

  it('renames and edits an outside company and refuses a taken name', async () => {
    const c = await as()
    const nvda = await stock(c.userId, 'NVDA')
    const a = (await supplies(c, fromCompany('TSMC'), { stockId: nvda })).json().relation.fromId
    const b = (await supplies(c, fromCompany('Micron'), { stockId: nvda })).json().relation.fromId
    expect((await call(c.app, 'PATCH', `/outside-companies/${b}`, { name: ' tsmc' })).json().code).toBe('company_name_taken')
    const ok = await call(c.app, 'PATCH', `/outside-companies/${a}`, { name: 'TSMC Ltd', tickerText: 'TSM', note: 'Foundry' })
    expect(ok.json().company).toMatchObject({ name: 'TSMC Ltd', tickerText: 'TSM', note: 'Foundry' })
    expect((await call(c.app, 'PATCH', `/outside-companies/${a}`, { name: 'TSMC LTD' })).statusCode).toBe(200)
  })

  it('refuses a competes between two companies, a missing id and an unknown route user', async () => {
    const c = await as()
    const nvda = await stock(c.userId, 'NVDA')
    const co = (await supplies(c, fromCompany('TSMC'), { stockId: nvda })).json().relation.fromId
    const other = (await supplies(c, fromCompany('Micron'), { stockId: nvda })).json().relation.fromId
    const two = await call(c.app, 'POST', '/relations', { kind: 'competes', from: { companyId: co }, to: { companyId: other } })
    expect(two.statusCode).toBe(400)
    const missing = await supplies(c, { stockId: newUserId() }, { stockId: nvda })
    expect(missing.statusCode).toBe(404)
  })
})
