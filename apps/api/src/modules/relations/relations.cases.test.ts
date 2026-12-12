import type { FastifyInstance } from 'fastify'
import { BackupV3, BackupV11 } from '@investhesis/domain'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { NVIDIA_PASTE } from '../../../../../packages/domain/src/nvidia-paste.fixture.ts'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { seedStock } from '../../../test/seed.ts'

// Stock relations T-010: the TC-A-15xx cases of test-cases.md that run on `app.inject` and the real database.
let t: TestApp
beforeAll(async () => {
  t = await buildTestApp()
})
afterAll(() => t.cleanup())

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE'
const call = (app: FastifyInstance, method: Method, url: string, payload?: unknown) => app.inject({ method, url, ...(payload !== undefined && { payload: payload as object }) })
const q = <T = Record<string, unknown>>(text: string, params: unknown[] = []) => t.handle.pool.query(text, params).then((r) => r.rows as T[])
const as = async () => {
  const userId = newUserId()
  return { userId, app: await t.appFor(userId) }
}
type Ctx = { userId: string; app: FastifyInstance }
const stock = (c: Ctx, ticker: string) => seedStock(t.handle, c.userId, ticker)
const co = (name: string, tickerText?: string) => ({ newCompany: { name, ...(tickerText && { tickerText }) } })
const supplies = (c: Ctx, from: object, to: object, extra: object = {}) => call(c.app, 'POST', '/relations', { kind: 'supplies', from, to, ...extra })
const competes = (c: Ctx, from: object, to: object, extra: object = {}) => call(c.app, 'POST', '/relations', { kind: 'competes', from, to, ...extra })
const read = async (c: Ctx, stockId: string) => (await call(c.app, 'GET', `/stocks/${stockId}/relations`)).json() as { parties: Record<string, { name: string }>; relations: Rel[]; watchPoints: { id: string; text: string; order: number }[] }
type Rel = { id: string; kind: string; fromId: string; toId: string; role: string | null; criticality: string | null; segment: string | null; note: string | null; updatedAt: string }
const count = async (userId: string, table: 'outside_companies' | 'stock_relations' | 'watch_points') => Number((await q<{ n: number }>(`select count(*)::int n from app.${table} where user_id = $1`, [userId]))[0]?.n)
const counts = async (userId: string) => ({ c: await count(userId, 'outside_companies'), r: await count(userId, 'stock_relations'), w: await count(userId, 'watch_points') })
const idOf = async (c: Ctx, name: string) => (await q<{ id: string }>('select id from app.outside_companies where user_id = $1 and name = $2', [c.userId, name]))[0]?.id as string

describe('isolation of every route (TC-A-1501)', () => {
  it('TC-A-1501 another investor\'s id answers 404 on every route that takes one, and nothing of A changes', async () => {
    const a = await as()
    const b = await as()
    const [nvda, msft] = [await stock(a, 'NVDA'), await stock(a, 'MSFT')]
    const bStock = await stock(b, 'BSTK')
    const rel = (await supplies(a, co('TSMC'), { stockId: nvda })).json().relation as Rel
    const point = (await call(a.app, 'POST', `/stocks/${nvda}/watch-points`, { text: 'private' })).json().watchPoint as { id: string; createdAt: string; updatedAt: string }
    const { snapshot } = (await call(a.app, 'DELETE', `/relations/${(await supplies(a, co('Gone'), { stockId: msft })).json().relation.id}`)).json()
    const before = await counts(a.userId)
    const calls = await Promise.all([
      call(b.app, 'GET', `/stocks/${nvda}/relations`),
      call(b.app, 'PATCH', `/relations/${rel.id}`, { note: 'x' }),
      call(b.app, 'DELETE', `/relations/${rel.id}`),
      call(b.app, 'POST', '/relations', { kind: 'supplies', from: co('Z'), to: { stockId: nvda } }),
      call(b.app, 'POST', '/relations', { kind: 'supplies', from: { companyId: rel.fromId }, to: { stockId: bStock } }),
      call(b.app, 'PATCH', `/outside-companies/${rel.fromId}`, { note: 'x' }),
      call(b.app, 'POST', `/outside-companies/${rel.fromId}/link`, { stockId: bStock }),
      call(b.app, 'POST', `/outside-companies/${rel.fromId}/link`, { stockId: nvda }),
      call(b.app, 'POST', '/relations/restore', { snapshot }),
      call(b.app, 'PATCH', `/watch-points/${point.id}`, { text: 'x' }),
      call(b.app, 'POST', `/watch-points/${point.id}/move`, { direction: 'down' }),
      call(b.app, 'DELETE', `/watch-points/${point.id}`),
      call(b.app, 'POST', `/stocks/${nvda}/watch-points`, { text: 'x' }),
      call(b.app, 'POST', `/stocks/${nvda}/watch-points/restore`, { watchPoint: point, index: 0 }),
      call(b.app, 'POST', `/stocks/${nvda}/relations/paste/preview`, { text: '{}' }),
      call(b.app, 'POST', `/stocks/${nvda}/relations/paste`, { text: '{}', choices: [], includeWatchPoints: false }),
    ])
    expect(calls.map((r) => r.statusCode)).toEqual(Array(16).fill(404))
    expect(await counts(a.userId)).toEqual(before)
    expect(await count(b.userId, 'outside_companies')).toBe(0)
    expect((await read(a, nvda)).relations).toHaveLength(1)
  })
})

describe('uniqueness under concurrency (TC-A-1505..1508)', () => {
  it('TC-A-1505 two concurrent writes with the same new company name make one company', async () => {
    const c = await as()
    const [nvda, amd] = [await stock(c, 'NVDA'), await stock(c, 'AMD')]
    const [x, y] = await Promise.all([supplies(c, co('TSMC'), { stockId: nvda }), supplies(c, co('tsmc '), { stockId: amd })])
    expect([x.statusCode, y.statusCode]).toEqual([201, 201])
    expect(await count(c.userId, 'outside_companies')).toBe(1)
    expect(x.json().relation.fromId).toBe(y.json().relation.fromId)
  })

  it('TC-A-1506 two concurrent identical supplies relations make one', async () => {
    const c = await as()
    const [mu, nvda] = [await stock(c, 'MU'), await stock(c, 'NVDA')]
    const [x, y] = await Promise.all([supplies(c, { stockId: mu }, { stockId: nvda }), supplies(c, { stockId: mu }, { stockId: nvda })])
    expect([x.statusCode, y.statusCode].sort()).toEqual([201, 409])
    const loser = [x, y].find((r) => r.statusCode === 409)
    const winner = [x, y].find((r) => r.statusCode === 201)
    expect(loser?.json()).toMatchObject({ code: 'relation_exists', existingRelationId: winner?.json().relation.id })
    expect(await count(c.userId, 'stock_relations')).toBe(1)
  })

  it('TC-A-1507 concurrent A-competes-B and B-competes-A make one relation in canonical order', async () => {
    const c = await as()
    const [a, b] = [await stock(c, 'AMD'), await stock(c, 'NVDA')]
    const [x, y] = await Promise.all([competes(c, { stockId: a }, { stockId: b }), competes(c, { stockId: b }, { stockId: a })])
    expect([x.statusCode, y.statusCode].sort()).toEqual([201, 409])
    const [lo, hi] = [a, b].sort()
    const row = (await q<{ from_party: string; to_party: string }>('select from_party, to_party from app.stock_relations where user_id = $1', [c.userId]))[0]
    expect(row).toEqual({ from_party: lo, to_party: hi })
    for (const s of [a, b]) expect((await read(c, s)).relations).toHaveLength(1)
  })

  it('TC-A-1508 two restores of one snapshot make one set of rows', async () => {
    const c = await as()
    const nvda = await stock(c, 'NVDA')
    const rel = (await supplies(c, co('TSMC'), { stockId: nvda })).json().relation as Rel
    await supplies(c, co('ASML'), { companyId: rel.fromId })
    const { snapshot } = (await call(c.app, 'DELETE', `/relations/${rel.id}`)).json()
    const [x, y] = await Promise.all([call(c.app, 'POST', '/relations/restore', { snapshot }), call(c.app, 'POST', '/relations/restore', { snapshot })])
    expect([x.statusCode, y.statusCode].sort()).toEqual([201, 409])
    expect(await counts(c.userId)).toEqual({ c: 2, r: 2, w: 0 })
  })
})

describe('rules of the relation (TC-A-1509..1512)', () => {
  it('TC-A-1509 a relation that exists answers 409 across end types and kinds; the reverse supply is another relation', async () => {
    const c = await as()
    const [nvda, msft] = [await stock(c, 'NVDA'), await stock(c, 'MSFT')]
    const tsmc = (await supplies(c, co('TSMC'), { stockId: nvda })).json().relation.fromId as string
    await supplies(c, { stockId: nvda }, { stockId: msft })
    await supplies(c, { stockId: msft }, co('Resale'))
    await competes(c, { stockId: nvda }, { companyId: tsmc })
    const again = [
      supplies(c, { companyId: tsmc }, { stockId: nvda }),
      supplies(c, { stockId: nvda }, { stockId: msft }),
      competes(c, { companyId: tsmc }, { stockId: nvda }),
      competes(c, { stockId: nvda }, { companyId: tsmc }),
    ]
    expect((await Promise.all(again)).map((r) => r.statusCode)).toEqual([409, 409, 409, 409])
    expect((await supplies(c, { stockId: nvda }, { companyId: tsmc })).statusCode).toBe(201)
    expect((await supplies(c, { stockId: msft }, { stockId: nvda })).statusCode).toBe(201)
  })

  it('TC-A-1510 competes is stored with the smaller id first and read from both pages', async () => {
    const c = await as()
    const ids = [await stock(c, 'AAA'), await stock(c, 'BBB')]
    const [lo, hi] = [...ids].sort()
    const made = (await competes(c, { stockId: hi }, { stockId: lo })).json().relation as Rel
    expect([made.fromId, made.toId]).toEqual([lo, hi])
    for (const s of ids) expect((await read(c, s)).relations.map((r) => r.id)).toEqual([made.id])
  })

  it('TC-A-1511 a tier-2 relation between two companies needs the customer linked to a stock', async () => {
    const c = await as()
    const nvda = await stock(c, 'NVDA')
    const tsmc = (await supplies(c, co('TSMC'), { stockId: nvda })).json().relation.fromId as string
    const asml = (await supplies(c, co('ASML'), { companyId: tsmc })).json()
    expect(asml.relation).toBeTruthy()
    const [orphan] = await q<{ id: string }>("insert into app.outside_companies (id, user_id, name, name_key) values (gen_random_uuid(), $1, 'Orphan', 'orphan') returning id", [c.userId])
    const refused = await supplies(c, co('Other'), { companyId: orphan?.id })
    expect([refused.statusCode, refused.json().code]).toEqual([409, 'tier2_unreachable'])
    const asmlId = asml.relation.fromId as string
    const twoCompanies = await competes(c, { companyId: asmlId }, { companyId: tsmc })
    expect([twoCompanies.statusCode, twoCompanies.json().errors[0].path]).toEqual([400, 'to'])
    const unlinked = await supplies(c, { companyId: orphan?.id }, { companyId: asmlId })
    expect([unlinked.statusCode, unlinked.json().code]).toEqual([409, 'tier2_unreachable'])
  })

  it('TC-A-1512 the stock read lists direct relations and one second hop, never a third', async () => {
    const c = await as()
    const nvda = await stock(c, 'NVDA')
    const tsmc = (await supplies(c, co('TSMC'), { stockId: nvda })).json().relation.fromId as string
    const samsung = (await supplies(c, co('Samsung'), { stockId: nvda })).json().relation.fromId as string
    const asml = (await supplies(c, co('ASML'), { companyId: tsmc })).json().relation.fromId as string
    await supplies(c, { companyId: asml }, { companyId: samsung })
    await q("insert into app.outside_companies (id, user_id, name, name_key) values (gen_random_uuid(), $1, 'Applied', 'applied')", [c.userId])
    const applied = await idOf(c, 'Applied')
    await q('insert into app.stock_relations (id, user_id, kind, from_company_id, to_company_id) values (gen_random_uuid(), $1, $2, $3, $4)', [c.userId, 'supplies', applied, asml])
    const body = await read(c, nvda)
    const names = body.relations.map((r) => `${body.parties[r.fromId]?.name}>${body.parties[r.toId]?.name}`).sort()
    expect(names).toEqual(['ASML>Samsung', 'ASML>TSMC', 'Samsung>NVDA', 'TSMC>NVDA'])
    expect(Object.values(body.parties).map((p) => p.name)).not.toContain('Applied')
  })
})

describe('the sweep, Undo and restore (TC-A-1513..1517)', () => {
  it('TC-A-1513 deleting a relation keeps a company that still has a stock link', async () => {
    const c = await as()
    const [nvda, amd] = [await stock(c, 'NVDA'), await stock(c, 'AMD')]
    const first = (await supplies(c, co('TSMC'), { stockId: nvda })).json().relation as Rel
    await supplies(c, { companyId: first.fromId }, { stockId: amd })
    await supplies(c, co('ASML'), { companyId: first.fromId })
    const { snapshot } = (await call(c.app, 'DELETE', `/relations/${first.id}`)).json()
    expect(snapshot.relations.map((r: Rel) => r.id)).toEqual([first.id])
    expect(snapshot.companies).toEqual([])
    expect(await count(c.userId, 'outside_companies')).toBe(2)
  })

  async function sweepFixture() {
    const c = await as()
    const nvda = await stock(c, 'NVDA')
    const tsmc = (await supplies(c, co('TSMC'), { stockId: nvda })).json().relation as Rel
    const samsung = (await supplies(c, co('Samsung'), { stockId: nvda })).json().relation.fromId as string
    const asml = (await supplies(c, co('ASML'), { companyId: tsmc.fromId })).json().relation as Rel
    await q('insert into app.stock_relations (id, user_id, kind, from_company_id, to_company_id) values (gen_random_uuid(), $1, $2, $3, $4)', [c.userId, 'supplies', samsung, asml.fromId])
    return { c, nvda, tsmc, samsung, asml }
  }

  it('TC-A-1514 deleting the last stock link sweeps the company and its company-to-company relations', async () => {
    const { c, tsmc } = await sweepFixture()
    const { snapshot } = (await call(c.app, 'DELETE', `/relations/${tsmc.id}`)).json()
    expect(snapshot.companies.map((x: { name: string }) => x.name).sort()).toEqual(['ASML', 'TSMC'])
    expect(snapshot.relations).toHaveLength(3)
    expect((await q<{ name: string }>('select name from app.outside_companies where user_id = $1', [c.userId])).map((r) => r.name)).toEqual(['Samsung'])
  })

  it('TC-A-1515 deleting a stock sweeps companies left with no stock link and keeps the shared ones', async () => {
    const c = await as()
    const [nvda, msft] = [await stock(c, 'NVDA'), await stock(c, 'MSFT')]
    const fab = (await supplies(c, co('Fabrinet'), { stockId: nvda })).json().relation.fromId as string
    await supplies(c, co('Shared'), { stockId: nvda })
    await supplies(c, co('shared'), { stockId: msft })
    await supplies(c, co('ASML'), { companyId: fab })
    await call(c.app, 'POST', `/stocks/${nvda}/watch-points`, { text: 'w' })
    expect((await call(c.app, 'DELETE', `/stocks/${nvda}`)).statusCode).toBe(204)
    expect((await q<{ name: string }>('select name from app.outside_companies where user_id = $1', [c.userId])).map((r) => r.name)).toEqual(['Shared'])
    expect(await counts(c.userId)).toEqual({ c: 1, r: 1, w: 0 })
  })

  it('TC-A-1516 Undo restores ids, fields and times and the swept companies', async () => {
    const { c, nvda, tsmc } = await sweepFixture()
    const before = await q('select id, created_at, updated_at, role, note from app.stock_relations where user_id = $1 order by id', [c.userId])
    const companies = await q('select id, name, created_at, updated_at from app.outside_companies where user_id = $1 order by id', [c.userId])
    const { snapshot } = (await call(c.app, 'DELETE', `/relations/${tsmc.id}`)).json()
    const restored = await call(c.app, 'POST', '/relations/restore', { snapshot })
    expect([restored.statusCode, restored.json().restored]).toEqual([201, { relations: 3, companies: 2 }])
    expect(await q('select id, created_at, updated_at, role, note from app.stock_relations where user_id = $1 order by id', [c.userId])).toEqual(before)
    expect(await q('select id, name, created_at, updated_at from app.outside_companies where user_id = $1 order by id', [c.userId])).toEqual(companies)
    expect((await read(c, nvda)).relations.length).toBeGreaterThan(0)
  })

  it('TC-A-1517 a restore that conflicts changes nothing; a gone stock is 404', async () => {
    const { c, nvda, tsmc } = await sweepFixture()
    const { snapshot } = (await call(c.app, 'DELETE', `/relations/${tsmc.id}`)).json()
    await supplies(c, co('TSMC'), { stockId: nvda })
    const before = await counts(c.userId)
    const clash = await call(c.app, 'POST', '/relations/restore', { snapshot })
    expect([clash.statusCode, clash.json().code]).toEqual([409, 'restore_conflict'])
    expect(await counts(c.userId)).toEqual(before)
    // The same pair now exists (the company name key clash aside): a snapshot with only the relation row.
    const own = (await q<{ id: string }>('select id from app.stock_relations where user_id = $1 and to_stock_id = $2 limit 1', [c.userId, nvda]))[0]?.id
    const pairClash = await call(c.app, 'POST', '/relations/restore', { snapshot: { relations: [{ ...snapshot.relations[0], id: newUserId(), fromId: (await q<{ from_party: string }>('select from_party from app.stock_relations where id = $1', [own]))[0]?.from_party, toId: nvda }], companies: [] } })
    expect([pairClash.statusCode, pairClash.json().code]).toEqual([409, 'restore_conflict'])
    await call(c.app, 'DELETE', `/stocks/${nvda}`)
    expect((await call(c.app, 'POST', '/relations/restore', { snapshot })).statusCode).toBe(404)
    expect(await counts(c.userId)).toEqual({ c: 0, r: 0, w: 0 })
  })
})

describe('link a company to a saved stock (TC-A-1518..1520)', () => {
  async function coreWeave() {
    const c = await as()
    const [nvda, crwv, amd] = [await stock(c, 'NVDA'), await stock(c, 'CRWV'), await stock(c, 'AMD')]
    const cw = (await supplies(c, { stockId: nvda }, co('CoreWeave'), { role: 'x', note: '72%' })).json().relation.toId as string
    await competes(c, { companyId: cw }, { stockId: amd })
    await supplies(c, { companyId: cw }, { stockId: crwv })
    await supplies(c, { stockId: nvda }, { stockId: crwv }, { role: 'GPUs' })
    return { c, nvda, crwv, amd, cw }
  }

  it('TC-A-1518 the dry run reports the figures and writes nothing', async () => {
    const { c, crwv, cw } = await coreWeave()
    const snapshot = await q('select id, kind, from_party, to_party, role, note, updated_at from app.stock_relations where user_id = $1 order by id', [c.userId])
    const dry = await call(c.app, 'POST', `/outside-companies/${cw}/link`, { stockId: crwv, dryRun: true })
    expect(dry.json()).toEqual({ moved: 1, merged: 1, dropped: 1 })
    expect(await q('select id, kind, from_party, to_party, role, note, updated_at from app.stock_relations where user_id = $1 order by id', [c.userId])).toEqual(snapshot)
    expect(await count(c.userId, 'outside_companies')).toBe(1)
  })

  it('TC-A-1519 the link moves, merges (the stock\'s fields first, empty ones filled) and drops, then deletes the company', async () => {
    const { c, nvda, crwv, amd, cw } = await coreWeave()
    const done = await call(c.app, 'POST', `/outside-companies/${cw}/link`, { stockId: crwv })
    expect(done.json()).toEqual({ moved: 1, merged: 1, dropped: 1 })
    expect(await count(c.userId, 'outside_companies')).toBe(0)
    const rows = await q<{ kind: string; from_party: string; to_party: string; role: string | null; note: string | null }>('select kind, from_party, to_party, role, note from app.stock_relations where user_id = $1 order by kind', [c.userId])
    expect(rows).toHaveLength(2)
    const [lo, hi] = [amd, crwv].sort()
    expect(rows.find((r) => r.kind === 'competes')).toMatchObject({ from_party: lo, to_party: hi })
    expect(rows.find((r) => r.kind === 'supplies')).toMatchObject({ from_party: nvda, to_party: crwv, role: 'GPUs', note: '72%' })
  })

  it('TC-A-1520 linking keeps a tier-2 company reachable and sweeps nothing it should not', async () => {
    const c = await as()
    const [nvda, crwv, amd] = [await stock(c, 'NVDA'), await stock(c, 'CRWV'), await stock(c, 'AMD')]
    const cw = (await supplies(c, co('CoreWeave'), { stockId: nvda })).json().relation.fromId as string
    await supplies(c, co('ASML'), { companyId: cw })
    await competes(c, { companyId: cw }, { stockId: amd })
    expect((await call(c.app, 'POST', `/outside-companies/${cw}/link`, { stockId: crwv })).json()).toEqual({ moved: 3, merged: 0, dropped: 0 })
    expect((await q<{ name: string }>('select name from app.outside_companies where user_id = $1', [c.userId])).map((r) => r.name)).toEqual(['ASML'])
    const asml = await idOf(c, 'ASML')
    expect((await q('select 1 from app.stock_relations where from_party = $1 and to_party = $2', [asml, crwv])).length).toBe(1)
  })
})

describe('limits and field rules (TC-A-1522..1527)', () => {
  it('TC-A-1522 the 501st outside company is refused and an existing name is reused', async () => {
    const c = await as()
    const nvda = await stock(c, 'NVDA')
    await q("insert into app.outside_companies (id, user_id, name, name_key) select gen_random_uuid(), $1, 'C' || g, 'c' || g from generate_series(1, 500) g", [c.userId])
    const refused = await supplies(c, co('Brand new'), { stockId: nvda })
    expect([refused.statusCode, refused.json().code]).toEqual([409, 'company_limit'])
    expect((await supplies(c, co('c7'), { stockId: nvda })).statusCode).toBe(201)
    expect(await count(c.userId, 'outside_companies')).toBe(500)
  })

  it('TC-A-1523 the 3,001st relation and the 151st on one party are refused', async () => {
    const c = await as()
    const [nvda, other] = [await stock(c, 'NVDA'), await stock(c, 'OTHER')]
    await q(
      `with cs as (insert into app.outside_companies (id, user_id, name, name_key) select gen_random_uuid(), $1, 'C' || g, 'c' || g from generate_series(1, 3000) g returning id)
       insert into app.stock_relations (id, user_id, kind, from_company_id, to_stock_id) select gen_random_uuid(), $1, 'supplies', id, $2 from cs`,
      [c.userId, other],
    )
    const total = await supplies(c, { stockId: nvda }, { stockId: other })
    expect([total.statusCode, total.json().code]).toEqual([409, 'relation_limit'])
    expect(await count(c.userId, 'stock_relations')).toBe(3000)

    const d = await as()
    const hub = await stock(d, 'HUB')
    await q(
      `with cs as (insert into app.outside_companies (id, user_id, name, name_key) select gen_random_uuid(), $1, 'C' || g, 'c' || g from generate_series(1, 149) g returning id)
       insert into app.stock_relations (id, user_id, kind, from_company_id, to_stock_id) select gen_random_uuid(), $1, 'supplies', id, $2 from cs`,
      [d.userId, hub],
    )
    expect((await supplies(d, co('The 150th'), { stockId: hub })).statusCode).toBe(201)
    const party = await supplies(d, co('The 151st'), { stockId: hub })
    expect([party.statusCode, party.json().code]).toEqual([409, 'relation_limit'])
  })

  it('TC-A-1524 field limits count code points and refuse NUL; text is trimmed with LF', async () => {
    const c = await as()
    const [a, b] = [await stock(c, 'AAA'), await stock(c, 'BBB')]
    const ok = (extra: object, from: object = { stockId: a }) => supplies(c, from, { stockId: b }, extra)
    expect((await supplies(c, co('𝔸'.repeat(120), 'T'.repeat(40)), { stockId: b })).statusCode).toBe(201)
    expect((await supplies(c, co('𝔸'.repeat(121)), { stockId: b })).json().errors[0].path).toMatch(/name$/)
    expect((await supplies(c, co('x', 'T'.repeat(41)), { stockId: b })).json().errors[0].path).toMatch(/tickerText$/)
    expect((await ok({ role: 'ก'.repeat(201) })).json().errors[0].path).toBe('role')
    expect((await ok({ note: 'n'.repeat(1001) })).json().errors[0].path).toBe('note')
    expect((await supplies(c, co('a\u0000b'), { stockId: b })).statusCode).toBe(400)
    const made = (await ok({ role: ' ก'.repeat(1).concat('ก'.repeat(199)), note: ' line1\r\nline2 ' })).json().relation as Rel
    expect([made.role?.length, made.note]).toEqual([200, 'line1\nline2'])
  })

  it('TC-A-1525 validation errors name their field and unknown keys are refused', async () => {
    const c = await as()
    const [a, b] = [await stock(c, 'AAA'), await stock(c, 'BBB')]
    const post = (extra: object, from: object = { stockId: a }, to: object = { stockId: b }) => call(c.app, 'POST', '/relations', { kind: 'supplies', from, to, ...extra })
    const path = async (r: ReturnType<typeof post>) => ((await r).json().errors ?? []).map((e: { path: string }) => e.path)
    expect(await path(post({ weight: 1 }))).toEqual(['weight'])
    expect(await path(post({ criticality: 'critical' }))).toEqual(['criticality'])
    expect(await path(post({ segment: 'telco' }))).toEqual(['segment'])
    expect(await path(call(c.app, 'POST', '/relations', { kind: 'competes', from: { stockId: a }, to: { stockId: b }, role: 'x' }))).toEqual(['role'])
    expect(await path(post({}, { stockId: a }, { stockId: a }))).toEqual(['to'])
    expect(await path(post({}, co('X'), co('Y')))).toEqual(['to'])
    const rel = (await post({})).json().relation as Rel
    expect((await call(c.app, 'PATCH', '/relations/not-a-uuid', { note: 'x' })).statusCode).toBe(400)
    expect((await call(c.app, 'PATCH', `/relations/${rel.id}`, {})).statusCode).toBe(400)
    const comp = (await call(c.app, 'POST', '/relations', { kind: 'competes', from: { stockId: a }, to: { stockId: b } })).json().relation as Rel
    expect(await path(call(c.app, 'PATCH', `/relations/${comp.id}`, { criticality: 'low' }))).toEqual(['criticality'])
  })

  it('TC-A-1526 PATCH writes only a changed field and null clears one', async () => {
    const c = await as()
    const [a, b] = [await stock(c, 'AAA'), await stock(c, 'BBB')]
    const rel = (await supplies(c, { stockId: a }, { stockId: b }, { role: 'GPU', criticality: 'high', note: 'n' })).json().relation as Rel
    const same = (await call(c.app, 'PATCH', `/relations/${rel.id}`, { role: 'GPU' })).json().relation as Rel
    expect(same.updatedAt).toBe(rel.updatedAt)
    const changed = (await call(c.app, 'PATCH', `/relations/${rel.id}`, { role: null, segment: 'cloud' })).json().relation as Rel
    expect(changed).toMatchObject({ role: null, segment: 'cloud', criticality: 'high', note: 'n' })
    expect(changed.updatedAt).not.toBe(rel.updatedAt)
  })

  it('TC-A-1527 renaming a company ignores case and spaces for the clash, not for itself', async () => {
    const c = await as()
    const nvda = await stock(c, 'NVDA')
    const tsmc = (await supplies(c, co('TSMC'), { stockId: nvda })).json().relation.fromId as string
    const micron = (await supplies(c, co('Micron'), { stockId: nvda })).json().relation.fromId as string
    expect((await call(c.app, 'PATCH', `/outside-companies/${micron}`, { name: ' tsmc' })).json().code).toBe('company_name_taken')
    expect((await call(c.app, 'PATCH', `/outside-companies/${tsmc}`, { name: 'TSMC LTD' })).statusCode).toBe(200)
    expect((await call(c.app, 'PATCH', `/outside-companies/${tsmc}`, { name: 'tsmc ltd' })).statusCode).toBe(200)
    const cleared = await call(c.app, 'PATCH', `/outside-companies/${tsmc}`, { note: null, tickerText: 'TSM' })
    expect(cleared.json().company).toMatchObject({ note: null, tickerText: 'TSM' })
  })
})

describe('reads (TC-A-1528, 1529)', () => {
  it('TC-A-1528 GET /relations lists stock-to-stock relations with the count of outside links', async () => {
    const c = await as()
    const [nvda, msft, amd] = [await stock(c, 'NVDA'), await stock(c, 'MSFT'), await stock(c, 'AMD')]
    await supplies(c, { stockId: nvda }, { stockId: msft })
    await competes(c, { stockId: amd }, { stockId: nvda })
    await supplies(c, co('TSMC'), { stockId: nvda })
    await supplies(c, { stockId: nvda }, co('CoreWeave'))
    const other = await as()
    await stock(other, 'ZZZ')
    const body = (await call(c.app, 'GET', '/relations')).json()
    expect(body.relations).toHaveLength(2)
    expect(body.outsideCounts).toEqual({ [nvda]: 2 })
    expect((await call(other.app, 'GET', '/relations')).json()).toEqual({ relations: [], outsideCounts: {} })
  })

  it('TC-A-1529 GET /outside-companies lists companies by name in code-unit order with their relation count', async () => {
    const c = await as()
    const nvda = await stock(c, 'NVDA')
    for (const name of ['beta', 'Alpha', 'ไทย']) await supplies(c, co(name), { stockId: nvda })
    const list = (await call(c.app, 'GET', '/outside-companies')).json().companies as { name: string; type: string; relationCount: number }[]
    expect(list.map((x) => x.name)).toEqual(['Alpha', 'beta', 'ไทย'])
    expect(list.every((x) => x.type === 'company' && x.relationCount === 1)).toBe(true)
  })
})

describe('watch points (TC-A-1530..1532)', () => {
  const orders = async (stockId: string) => (await q<{ sort_order: number }>('select sort_order from app.watch_points where stock_id = $1 order by sort_order', [stockId])).map((r) => r.sort_order)
  const texts = async (c: Ctx, stockId: string) => (await read(c, stockId)).watchPoints.map((w) => w.text)
  const addPoints = async (c: Ctx, stockId: string, names: string[]) => {
    const ids: string[] = []
    for (const text of names) ids.push((await call(c.app, 'POST', `/stocks/${stockId}/watch-points`, { text })).json().watchPoint.id)
    return ids
  }

  it('TC-A-1530 the order stays dense through moves, deletes, restores and adds', async () => {
    const c = await as()
    const s = await stock(c, 'NVDA')
    const ids = await addPoints(c, s, ['P0', 'P1', 'P2', 'P3', 'P4'])
    await call(c.app, 'POST', `/watch-points/${ids[4]}/move`, { direction: 'up' })
    await call(c.app, 'POST', `/watch-points/${ids[4]}/move`, { direction: 'up' })
    expect(await texts(c, s)).toEqual(['P0', 'P1', 'P4', 'P2', 'P3'])
    const deleted = (await call(c.app, 'DELETE', `/watch-points/${ids[1]}`)).json()
    expect(await orders(s)).toEqual([0, 1, 2, 3])
    await call(c.app, 'POST', `/stocks/${s}/watch-points/restore`, deleted)
    expect(await texts(c, s)).toEqual(['P0', 'P1', 'P4', 'P2', 'P3'])
    await call(c.app, 'POST', `/watch-points/${ids[0]}/move`, { direction: 'down' })
    await addPoints(c, s, ['P5'])
    const first = (await call(c.app, 'DELETE', `/watch-points/${(await read(c, s)).watchPoints[0]?.id}`)).json()
    await call(c.app, 'POST', `/stocks/${s}/watch-points/restore`, { ...first, index: 9 })
    expect(await orders(s)).toEqual([0, 1, 2, 3, 4, 5])
    expect((await texts(c, s)).at(-1)).toBe(first.watchPoint.text)
  })

  it('TC-A-1531 two concurrent moves keep the order valid', async () => {
    const c = await as()
    const s = await stock(c, 'NVDA')
    const [a, , cc] = await addPoints(c, s, ['A', 'B', 'C'])
    const [x, y] = await Promise.all([call(c.app, 'POST', `/watch-points/${a}/move`, { direction: 'down' }), call(c.app, 'POST', `/watch-points/${cc}/move`, { direction: 'up' })])
    expect([x.statusCode, y.statusCode]).toEqual([200, 200])
    expect(await orders(s)).toEqual([0, 1, 2])
    expect((await texts(c, s)).sort()).toEqual(['A', 'B', 'C'])
  })

  it('TC-A-1532 20 points per stock, text rules, and the points go with the stock', async () => {
    const c = await as()
    const s = await stock(c, 'NVDA')
    const ids = await addPoints(c, s, Array.from({ length: 19 }, (_, i) => `W${i}`))
    expect((await call(c.app, 'POST', `/stocks/${s}/watch-points`, { text: 'x'.repeat(300) })).statusCode).toBe(201)
    const over = await call(c.app, 'POST', `/stocks/${s}/watch-points`, { text: 'one more' })
    expect([over.statusCode, over.json().code]).toEqual([409, 'watch_point_limit'])
    const deleted = (await call(c.app, 'DELETE', `/watch-points/${ids[0]}`)).json()
    await call(c.app, 'POST', `/stocks/${s}/watch-points`, { text: 'fill' })
    expect((await call(c.app, 'POST', `/stocks/${s}/watch-points/restore`, deleted)).json().code).toBe('watch_point_limit')
    for (const text of ['x'.repeat(301), '   ']) expect((await call(c.app, 'POST', `/stocks/${s}/watch-points`, { text })).statusCode).toBe(400)
    await call(c.app, 'DELETE', `/stocks/${s}`)
    expect(await count(c.userId, 'watch_points')).toBe(0)
  })
})

describe('the paste (TC-A-1533..1539, 1541, 1542)', () => {
  type Entry = { index: number; name: string; outcome: string; match?: { id: string }; candidates?: unknown[]; tier2Guess?: string[]; errors?: { path: string }[] }
  async function seeded() {
    const c = await as()
    const s: Record<string, string> = {}
    for (const k of ['NVDA', 'MU', 'MSFT', 'META', 'AMD']) s[k] = await stock(c, k)
    const tsmc = (await supplies(c, co('TSMC'), { stockId: s.AMD })).json().relation.fromId as string
    await supplies(c, { stockId: s.MU }, { stockId: s.NVDA })
    return { ...c, s, tsmc }
  }
  const PREVIEW = (x: { s: Record<string, string> }) => `/stocks/${x.s.NVDA}/relations/paste/preview`
  const previewOf = async (x: Ctx & { s: Record<string, string> }, text = NVIDIA_PASTE) => call(x.app, 'POST', PREVIEW(x), { text })
  const save = (x: Ctx & { s: Record<string, string> }, body: object) => call(x.app, 'POST', `/stocks/${x.s.NVDA}/relations/paste`, body)
  const choose = (entries: Entry[], extra: (e: Entry) => object = () => ({})) => entries.map((e) => ({ index: e.index, include: true, ...extra(e) }))

  it('TC-A-1533 the preview classifies the owner block against a seeded investor and writes nothing', async () => {
    const x = await seeded()
    const before = await counts(x.userId)
    const res = await previewOf(x)
    const entries = res.json().entries as Entry[]
    const by = (n: string) => entries.find((e) => e.name === n)
    expect([by('TSMC')?.outcome, by('Micron')?.outcome, by('Microsoft')?.outcome, by('Meta')?.outcome, by('AMD')?.outcome, by('Sovereign AI')?.outcome]).toEqual(['company', 'exists', 'stock', 'stock', 'stock', 'new'])
    expect(by('ASML')).toMatchObject({ outcome: 'new', tier2Guess: [x.tsmc] })
    expect(res.json().watchPoints).toHaveLength(4)
    expect(await counts(x.userId)).toEqual(before)
  })

  it('TC-A-1534 a ticker saved in both markets is ambiguous and .BK picks TH', async () => {
    const c = await as()
    const nvda = await stock(c, 'NVDA')
    const us = await stock(c, 'PTT')
    const [th] = await q<{ id: string }>("insert into app.stocks (id, user_id, market, exchange, currency, ticker, name) values (gen_random_uuid(), $1, 'TH', 'SET', 'THB', 'PTT', 'PTT TH') returning id", [c.userId])
    const text = JSON.stringify({ suppliers: [{ name: 'PTT plain', ticker: 'PTT' }, { name: 'PTT thai', ticker: 'PTT.BK' }] })
    const entries = (await call(c.app, 'POST', `/stocks/${nvda}/relations/paste/preview`, { text })).json().entries as Entry[]
    expect(entries[0]).toMatchObject({ outcome: 'ambiguous' })
    expect(entries[0]?.candidates).toHaveLength(2)
    expect(entries[1]).toMatchObject({ outcome: 'stock', match: { id: th?.id } })
    expect(us).not.toBe(th?.id)
  })

  it('TC-A-1535 the preview refuses what cannot be read and names it', async () => {
    const x = await seeded()
    const bad = await previewOf(x, '{\n "suppliers": [\n    {"name": "A"} {"name": "B"}]\n}')
    expect([bad.statusCode, bad.json().code, bad.json().line, bad.json().column]).toEqual([400, 'paste_invalid_json', 3, 19])
    expect((await previewOf(x, JSON.stringify({ n: 'x'.repeat(102_401) }))).statusCode).toBe(413)
    expect((await previewOf(x, JSON.stringify({ suppliers: Array.from({ length: 201 }, (_, i) => ({ name: `S${i}` })) }))).json().code).toBe('paste_too_many_entries')
    expect((await previewOf(x, '[1]')).json().code).toBe('paste_not_object')
    const odd = (await previewOf(x, JSON.stringify({ focal: 'TSLA', sources: [], suppliers: [{ name: 'Z', weight: 1 }, { ticker: 'Q' }] }))).json()
    expect([odd.focalMismatch, odd.ignored.sort(), odd.entries[1].outcome]).toEqual([true, ['sources', 'weight'], 'error'])
  })

  it('TC-A-1536 save honours forced matches and skips an unresolved ambiguous entry', async () => {
    const x = await seeded()
    await q("insert into app.stocks (id, user_id, market, exchange, currency, ticker, name) values (gen_random_uuid(), $1, 'TH', 'SET', 'THB', 'PTT', 'PTT TH'), (gen_random_uuid(), $1, 'US', 'NYSE', 'USD', 'PTT', 'PTT US')", [x.userId])
    const text = JSON.stringify({ suppliers: [{ name: 'TSMC', ticker: 'TSM' }, { name: 'PTT', ticker: 'PTT' }], customers: [{ name: 'Microsoft', ticker: 'MSFT' }] })
    const entries = (await previewOf(x, text)).json().entries as Entry[]
    const res = await save(x, {
      text,
      choices: [
        { index: 0, include: true, match: { newCompany: { name: 'TSMC', tickerText: 'TSM' } } },
        { index: 1, include: true },
        { index: 2, include: true, match: { stockId: x.s.META } },
      ],
      includeWatchPoints: false,
    })
    expect(entries[1]?.outcome).toBe('ambiguous')
    expect(res.json()).toMatchObject({ added: 2, skipped: 1 })
    expect(await count(x.userId, 'outside_companies')).toBe(1)
    const rows = await q<{ from_party: string; to_party: string }>('select from_party, to_party from app.stock_relations where user_id = $1 and (to_stock_id = $2 or from_stock_id = $2)', [x.userId, x.s.META])
    expect(rows).toHaveLength(1)
  })

  it('TC-A-1537 a tier-2 entry writes one relation per ticked supplier and none when nothing is ticked', async () => {
    const x = await seeded()
    const samsung = (await supplies(x, co('Samsung'), { stockId: x.s.NVDA })).json().relation.fromId as string
    await supplies(x, { companyId: x.tsmc }, { stockId: x.s.NVDA })
    const text = JSON.stringify({ tier2_suppliers: [{ name: 'ASML', ticker: 'ASML', relation: 'sells to TSMC and Samsung' }] })
    const send = (tier2Customers: string[]) => save(x, { text, choices: [{ index: 0, include: true, tier2Customers }], includeWatchPoints: false })
    expect((await send([])).json()).toMatchObject({ added: 0, skipped: 1, companiesCreated: 0 })
    expect(await q('select 1 from app.outside_companies where user_id = $1 and name = $2', [x.userId, 'ASML'])).toHaveLength(0)
    expect((await send([x.tsmc, samsung, 'entry:99'])).json()).toMatchObject({ added: 2, companiesCreated: 1 })
  })

  it('TC-A-1538 an entry that became recorded or a company that appeared between preview and save causes no duplicate', async () => {
    const x = await seeded()
    const entries = (await previewOf(x)).json().entries as Entry[]
    await supplies(x, { stockId: x.s.NVDA }, { stockId: x.s.MSFT })
    await supplies(x, co('Fabrinet'), { stockId: x.s.NVDA })
    const res = await save(x, { text: NVIDIA_PASTE, choices: choose(entries.filter((e) => ['Microsoft', 'Fabrinet', 'Meta'].includes(e.name))), includeWatchPoints: false })
    expect(res.json()).toMatchObject({ added: 1, skipped: 2, companiesCreated: 0 })
    expect(await q('select 1 from app.outside_companies where user_id = $1 and name_key = $2', [x.userId, 'fabrinet'])).toHaveLength(1)
  })

  it('TC-A-1539 a paste that exceeds the watch-point limit writes nothing', async () => {
    const x = await seeded()
    for (let i = 0; i < 18; i++) await call(x.app, 'POST', `/stocks/${x.s.NVDA}/watch-points`, { text: `w${i}` })
    const before = await counts(x.userId)
    const entries = (await previewOf(x)).json().entries as Entry[]
    const res = await save(x, { text: NVIDIA_PASTE, choices: choose(entries.slice(0, 3)), includeWatchPoints: true })
    expect([res.statusCode, res.json().code]).toEqual([409, 'watch_point_limit'])
    expect(await counts(x.userId)).toEqual(before)
  })

  it('TC-A-1541 the paste limits at the API: 100 KB, 200 entries and 150 relations on one party', async () => {
    const c = await as()
    const s = await stock(c, 'NVDA')
    const pad = (bytes: number) => JSON.stringify({ note: 'x'.repeat(bytes - JSON.stringify({ note: '' }).length) })
    const preview = (text: string) => call(c.app, 'POST', `/stocks/${s}/relations/paste/preview`, { text })
    expect([(await preview(pad(102_400))).statusCode, (await preview(pad(102_401))).statusCode]).toEqual([200, 413])
    const many = (n: number) => JSON.stringify({ suppliers: Array.from({ length: n }, (_, i) => ({ name: `Sup ${i}` })) })
    expect([(await preview(many(200))).statusCode, (await preview(many(201))).statusCode]).toEqual([200, 400])
    const text = many(151)
    const res = await call(c.app, 'POST', `/stocks/${s}/relations/paste`, { text, choices: Array.from({ length: 151 }, (_, index) => ({ index, include: true })), includeWatchPoints: false })
    expect([res.statusCode, res.json().code]).toEqual([409, 'relation_limit'])
    expect(await counts(c.userId)).toEqual({ c: 0, r: 0, w: 0 })
  })

  it('TC-A-1542 a choice naming another investor\'s party, an index out of range or a repeated index is refused', async () => {
    const x = await seeded()
    const other = await seedStock(t.handle, newUserId(), 'FOREIGN')
    const entries = (await previewOf(x)).json().entries as Entry[]
    const before = await counts(x.userId)
    const foreign = await save(x, { text: NVIDIA_PASTE, choices: [...choose(entries.slice(0, 2)), { index: 5, include: true, match: { stockId: other } }], includeWatchPoints: true })
    expect(foreign.statusCode).toBe(404)
    for (const choices of [[{ index: 99, include: true }], [{ index: 1, include: true }, { index: 1, include: true }]]) {
      const bad = await save(x, { text: NVIDIA_PASTE, choices, includeWatchPoints: false })
      expect([bad.statusCode, bad.json().code]).toEqual([400, 'validation_failed'])
    }
    expect(await counts(x.userId)).toEqual(before)
    await q('delete from app.stocks where id = $1', [other])
  })
})

describe('backup and documentation (TC-A-1544, 1548, 1549, TC-U-1541)', () => {
  it('TC-U-1541 the backup carries the new data: 2 companies, 3 relations and 1 watch point', async () => {
    const c = await as()
    const [nvda, msft] = [await stock(c, 'NVDA'), await stock(c, 'MSFT')]
    await supplies(c, co('TSMC'), { stockId: nvda })
    await supplies(c, { stockId: nvda }, co('CoreWeave'))
    await supplies(c, { stockId: nvda }, { stockId: msft })
    await call(c.app, 'POST', `/stocks/${nvda}/watch-points`, { text: 'Watch' })
    const body = (await call(c.app, 'GET', '/exports/backup.json')).json()
    expect([body.formatVersion, body.outsideCompanies.length, body.relations.length, body.watchPoints.length]).toEqual([11, 2, 3, 1])
    expect(BackupV11.safeParse(body).success).toBe(true)
    expect(BackupV3.safeParse(body).success).toBe(false)
    const ends = new Set([...body.stocks.map((s: { id: string }) => s.id), ...body.outsideCompanies.map((x: { id: string }) => x.id)])
    for (const r of body.relations) expect([ends.has(r.fromId), ends.has(r.toId)]).toEqual([true, true])
    expect(JSON.stringify(body)).not.toContain(c.userId)
    const empty = (await call((await as()).app, 'GET', '/exports/backup.json')).json()
    expect([empty.outsideCompanies, empty.relations, empty.watchPoints]).toEqual([[], [], []])
  })

  it('TC-A-1544 the backup.csv is byte-identical before and after relations are added', async () => {
    const c = await as()
    const [nvda, msft] = [await stock(c, 'NVDA'), await stock(c, 'MSFT')]
    const csv = async () => (await call(c.app, 'GET', '/exports/backup.csv')).payload
    const before = await csv()
    await supplies(c, co('TSMC'), { stockId: nvda })
    await competes(c, { stockId: nvda }, { stockId: msft })
    await call(c.app, 'POST', `/stocks/${nvda}/watch-points`, { text: 'w' })
    expect(await csv()).toBe(before)
  })

  it('TC-A-1548 the OpenAPI document declares the routes with bearer auth and the problem shapes', async () => {
    const spec = (await call(t.app, 'GET', '/openapi.json')).json() as { paths: Record<string, Record<string, { security?: unknown[]; responses: Record<string, unknown> }>>; security?: unknown[] }
    const expected = [
      ['/stocks/{stockId}/relations', 'get'], ['/relations', 'get'], ['/relations', 'post'], ['/relations/{id}', 'patch'], ['/relations/{id}', 'delete'], ['/relations/restore', 'post'],
      ['/outside-companies', 'get'], ['/outside-companies/{id}', 'patch'], ['/outside-companies/{id}/link', 'post'],
      ['/stocks/{stockId}/watch-points', 'post'], ['/watch-points/{id}', 'patch'], ['/watch-points/{id}/move', 'post'], ['/watch-points/{id}', 'delete'], ['/stocks/{stockId}/watch-points/restore', 'post'],
      ['/stocks/{stockId}/relations/paste/preview', 'post'], ['/stocks/{stockId}/relations/paste', 'post'],
    ] as const
    for (const [path, method] of expected) {
      const op = spec.paths[path]?.[method]
      expect(op, `${method} ${path}`).toBeTruthy()
      expect(JSON.stringify(op?.security ?? spec.security), `${method} ${path}`).toContain('bearerAuth')
    }
    const text = JSON.stringify(spec.paths['/relations']?.post?.responses)
    expect(text).toContain('existingRelationId')
    expect(JSON.stringify(spec.paths['/stocks/{stockId}/relations/paste/preview']?.post?.responses)).toContain('line')
  })

  it('TC-A-1549 stock deletes never deadlock with chain writes', async () => {
    const c = await as()
    const chain = (await call(c.app, 'POST', '/chains', { name: 'Race chain' })).json().id as string
    const runs = await Promise.all(
      Array.from({ length: 10 }, async (_, i) => {
        const s = await stock(c, `RACE${i}`)
        await supplies(c, co(`Co ${i}`), { stockId: s })
        const [del, add] = await Promise.all([call(c.app, 'DELETE', `/stocks/${s}`), call(c.app, 'POST', `/chains/${chain}/stocks`, { stockIds: [s], position: null })])
        return [del.statusCode, add.statusCode]
      }),
    )
    for (const [d, a] of runs) {
      expect([204, 404]).toContain(d)
      expect([200, 404]).toContain(a)
    }
    expect(await count(c.userId, 'outside_companies')).toBe(0)
  })
})
