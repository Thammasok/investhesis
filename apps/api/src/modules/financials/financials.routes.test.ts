import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { seedStock } from '../../../test/seed.ts'

let t: TestApp
const U = newUserId()
const V = newUserId()
let appV: FastifyInstance

beforeAll(async () => {
  t = await buildTestApp(U, {})
  appV = await t.appFor(V)
})
afterAll(() => t.cleanup())

const call = (app: FastifyInstance, method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: unknown) =>
  app.inject({ method, url, ...(payload !== undefined && { payload: payload as object }) })
const stock = (tk: string, user = U) => seedStock(t.handle, user, tk)
const base = { statement: 'income', frequency: 'annual', ttm: false, periodEnd: '2025-11-30' }
const post = (stockId: string, b: Record<string, unknown>) => call(t.app, 'POST', `/stocks/${stockId}/financials/periods`, { ...base, values: {}, ...b })
const read = async (stockId: string) => (await call(t.app, 'GET', `/stocks/${stockId}/financials`)).json()
const rows = async (sql: string, args: unknown[]) => (await t.handle.pool.query(sql, args)).rows

describe('financials periods routes', () => {
  it('TC-U-2616 create from the starter tree and read the columnar shape', async () => {
    const s = await stock('FN2616')
    const res = await post(s, { values: { totalRevenue: '23769000000' } })
    expect(res.statusCode).toBe(201)
    expect(res.json()).toMatchObject({ stockId: s, statement: 'income', frequency: 'annual', ttm: false, periodEnd: '2025-11-30', currency: 'USD', values: { totalRevenue: { value: '23769000000', source: 'manual' } } })
    expect(res.json()).not.toHaveProperty('userId')

    const body = await read(s)
    expect(body.statements.income.items).toEqual([{ key: 'totalRevenue', label: 'Total Revenue', parent: null, kind: 'money' }])
    expect(body.statements.income.annual.values).toEqual({ totalRevenue: ['23769000000'] })
    expect(body.statements.income.annual.provider).toEqual({})
    expect(body.statements.income.annual.periods).toHaveLength(1)
    expect(body.statements.balance).toMatchObject({ items: [], annual: { periods: [], values: {} }, quarterly: { periods: [] } })
  })

  it('read orders TTM first then newest end date, values without trailing zeros, absent as null', async () => {
    const s = await stock('FN2616B')
    await post(s, { periodEnd: '2023-11-30', values: { totalRevenue: '10.5000', costOfRevenue: '4' } })
    await post(s, { periodEnd: '2025-11-30', values: { totalRevenue: '12.50' } })
    await post(s, { ttm: true, periodEnd: null, values: { totalRevenue: '13' } })
    await post(s, { periodEnd: '2024-11-30', values: { totalRevenue: '0' } })
    const block = (await read(s)).statements.income.annual
    expect(block.periods.map((p: { ttm: boolean; periodEnd: string | null }) => p.periodEnd)).toEqual([null, '2025-11-30', '2024-11-30', '2023-11-30'])
    expect(block.values).toEqual({ totalRevenue: ['13', '12.5', '0', '10.5'], costOfRevenue: [null, null, null, '4'] })
  })

  it('TC-U-2617 one TTM per statement and frequency', async () => {
    const s = await stock('FN2617')
    const first = (await post(s, { ttm: true, periodEnd: null, values: { totalRevenue: '1' } })).json()
    const dup = await post(s, { ttm: true, periodEnd: null })
    expect([dup.statusCode, dup.json().code, dup.json().existingId]).toEqual([409, 'financial_period_exists', first.id])
    expect((await post(s, { ttm: true, periodEnd: null, frequency: 'quarterly' })).statusCode).toBe(201)
    const same = await post(s, { periodEnd: '2024-11-30' })
    expect((await post(s, { periodEnd: '2024-11-30' })).json()).toMatchObject({ code: 'financial_period_exists', existingId: same.json().id })
  })

  it('two concurrent creates of one key give one 201 and one 409', async () => {
    const s = await stock('FN2617C')
    const results = await Promise.all([post(s, { values: { totalRevenue: '1' } }), post(s, { values: { totalRevenue: '2' } })])
    expect(results.map((r) => r.statusCode).sort()).toEqual([201, 409])
    expect(await rows('select count(*)::int n from app.financial_periods where stock_id = $1', [s])).toEqual([{ n: 1 }])
  })

  it('TC-U-2618 a key on neither tree is a 400 at values.<key>; bad bodies carry paths', async () => {
    const s = await stock('FN2618')
    const res = await post(s, { values: { notAThing: '1' } })
    expect([res.statusCode, res.json().code, res.json().errors.map((e: { path: string }) => e.path)]).toEqual([400, 'validation_failed', ['values.notAThing']])
    expect(await rows('select count(*)::int n from app.financial_line_items where stock_id = $1', [s])).toEqual([{ n: 0 }])

    const paths = async (b: Record<string, unknown>) => (await post(s, b)).json().errors.map((e: { path: string }) => e.path)
    expect(await paths({ periodEnd: '2999-01-01' })).toEqual(['periodEnd'])
    expect(await paths({ periodEnd: '1899-12-31' })).toEqual(['periodEnd'])
    expect(await paths({ ttm: true })).toEqual(['periodEnd'])
    expect(await paths({ extra: 1 })).toEqual(['extra'])
    expect(await paths({ values: { totalRevenue: '1.00001' } })).toEqual(['values.totalRevenue'])
    expect(await paths({ fiscalLabel: 'a\u0000b' })).toEqual(['fiscalLabel'])
    expect((await call(t.app, 'POST', '/stocks/nope/financials/periods', {})).statusCode).toBe(400)
  })

  it('a new item is appended to the stock tree once and reused by later periods', async () => {
    const s = await stock('FN2618B')
    await post(s, { values: { totalRevenue: '1' } })
    await post(s, { periodEnd: '2024-11-30', values: { costOfRevenue: '2', totalRevenue: '3' } })
    const items = (await read(s)).statements.income.items.map((i: { key: string }) => i.key)
    expect(items).toEqual(['totalRevenue', 'costOfRevenue'])
    expect(await rows('select kind from app.financial_line_items where stock_id = $1 and key = $2', [s, 'basicEPS'])).toEqual([])
    await post(s, { periodEnd: '2022-11-30', values: { basicEPS: '1.5', basicWeightedAverageSharesOutstanding: '5' } })
    const kinds = (await read(s)).statements.income.items.map((i: { kind: string }) => i.kind)
    expect(kinds).toEqual(['money', 'money', 'perShare', 'shares'])
  })

  it('currency defaults to the stock currency and can be set', async () => {
    const s = await stock('FN2616C')
    expect((await post(s, { currency: 'THB' })).json().currency).toBe('THB')
    expect((await post(s, { periodEnd: '2024-11-30' })).json().currency).toBe('USD')
  })

  it('TC-U-2619 patch sets, removes and keeps; an unchanged patch writes nothing', async () => {
    const s = await stock('FN2619')
    const p = (await post(s, { values: { totalRevenue: '5', costOfRevenue: '3' } })).json()
    const url = `/stocks/${s}/financials/periods/${p.id}`
    const res = await call(t.app, 'PATCH', url, { values: { totalRevenue: '1', costOfRevenue: null } })
    expect(res.statusCode).toBe(200)
    expect(res.json().values).toEqual({ totalRevenue: { value: '1', source: 'manual' } })

    const before = await rows('select updated_at from app.financial_periods where id = $1', [p.id])
    const vBefore = await rows('select updated_at from app.financial_values where period_id = $1', [p.id])
    const again = await call(t.app, 'PATCH', url, { values: { totalRevenue: '1', costOfRevenue: null } })
    expect(again.statusCode).toBe(200)
    expect(await rows('select updated_at from app.financial_periods where id = $1', [p.id])).toEqual(before)
    expect(await rows('select updated_at from app.financial_values where period_id = $1', [p.id])).toEqual(vBefore)
    expect((await call(t.app, 'PATCH', url, {})).json().updatedAt).toBe(res.json().updatedAt)

    const meta = await call(t.app, 'PATCH', url, { fiscalLabel: 'FY25', currency: 'THB', periodEnd: '2025-12-31' })
    expect(meta.json()).toMatchObject({ fiscalLabel: 'FY25', currency: 'THB', periodEnd: '2025-12-31' })
    expect((await call(t.app, 'PATCH', url, { fiscalLabel: null })).json().fiscalLabel).toBeNull()
    expect(Date.parse(meta.json().updatedAt)).toBeGreaterThan(Date.parse(res.json().updatedAt))
  })

  it('patch: a provider value set to the same text becomes manual; TTM refuses periodEnd; a taken end is 409', async () => {
    const s = await stock('FN2619B')
    const p = (await post(s, { values: { totalRevenue: '5' } })).json()
    await t.handle.pool.query("update app.financial_values set source = 'provider' where period_id = $1", [p.id])
    const url = `/stocks/${s}/financials/periods/${p.id}`
    expect((await call(t.app, 'PATCH', url, { values: { totalRevenue: '5' } })).json().values.totalRevenue.source).toBe('manual')

    const ttm = (await post(s, { ttm: true, periodEnd: null })).json()
    const refused = await call(t.app, 'PATCH', `/stocks/${s}/financials/periods/${ttm.id}`, { periodEnd: '2024-01-01' })
    expect([refused.statusCode, refused.json().errors[0].path]).toEqual([400, 'periodEnd'])

    const other = (await post(s, { periodEnd: '2024-11-30' })).json()
    const clash = await call(t.app, 'PATCH', `/stocks/${s}/financials/periods/${other.id}`, { periodEnd: '2025-11-30' })
    expect([clash.statusCode, clash.json().code, clash.json().existingId]).toEqual([409, 'financial_period_exists', p.id])
    expect((await call(t.app, 'PATCH', url, { extra: 1 })).json().errors.map((e: { path: string }) => e.path)).toEqual(['extra'])
    const bad = await call(t.app, 'PATCH', url, { values: { notAThing: '1' } })
    expect([bad.statusCode, bad.json().errors.map((e: { path: string }) => e.path)]).toEqual([400, ['values.notAThing']])
    expect((await call(t.app, 'PATCH', url, { values: { notAThing: null } })).statusCode).toBe(200)
  })

  it('TC-U-2620 limit: the 41st dated period is refused, a TTM is not counted', async () => {
    const s = await stock('FN2620')
    await t.handle.pool.query(
      `insert into app.financial_periods (user_id, stock_id, statement, frequency, period_end, currency)
       select $1, $2, 'income', 'annual', (date '1980-12-31' + (g || ' years')::interval)::date, 'USD' from generate_series(0, 39) g`,
      [U, s],
    )
    const over = await post(s, { periodEnd: '2024-11-30' })
    expect([over.statusCode, over.json().code, over.json().limit]).toEqual([409, 'financial_period_limit', 40])
    expect((await post(s, { ttm: true, periodEnd: null })).statusCode).toBe(201)
    expect((await post(s, { frequency: 'quarterly', periodEnd: '2024-11-30' })).statusCode).toBe(201)
  })

  it('TC-U-2621 delete answers the snapshot and restore puts the period back unchanged', async () => {
    const s = await stock('FN2621')
    const p = (await post(s, { fiscalLabel: 'FY25', sourceNote: 'Yahoo', retrievedAt: '2026-12-01T10:00:00Z', values: { totalRevenue: '9', costOfRevenue: '4.25', grossProfit: '4.75' } })).json()
    await t.handle.pool.query("update app.financial_values set source = 'provider' where period_id = $1 and line_item_id = (select id from app.financial_line_items where stock_id = $2 and key = 'grossProfit')", [p.id, s])
    const before = await rows('select * from app.financial_periods where id = $1', [p.id])
    const del = await call(t.app, 'DELETE', `/stocks/${s}/financials/periods/${p.id}`)
    expect(del.statusCode).toBe(200)
    const { snapshot } = del.json()
    expect(snapshot).toMatchObject({ id: p.id, fiscalLabel: 'FY25', sourceNote: 'Yahoo', retrievedAt: '2026-12-01T10:00:00.000Z' })
    expect(Object.keys(snapshot.values)).toHaveLength(3)
    expect((await call(t.app, 'DELETE', `/stocks/${s}/financials/periods/${p.id}`)).statusCode).toBe(404)

    const res = await call(t.app, 'POST', `/stocks/${s}/financials/periods/restore`, { entry: snapshot })
    expect(res.statusCode).toBe(201)
    expect(res.json()).toEqual(snapshot)
    expect(await rows('select * from app.financial_periods where id = $1', [p.id])).toEqual(before)
    expect(res.json().values.grossProfit.source).toBe('provider')
  })

  it('restore adds a missing item again, and is refused for a taken key, a bad entry or a gone stock', async () => {
    const s = await stock('FN2621B')
    const p = (await post(s, { values: { totalRevenue: '1' } })).json()
    const { snapshot } = (await call(t.app, 'DELETE', `/stocks/${s}/financials/periods/${p.id}`)).json()
    await t.handle.pool.query('delete from app.financial_line_items where stock_id = $1', [s])
    const withCustom = { ...snapshot, values: { ...snapshot.values, customThing: { value: '2', source: 'manual' } } }
    const ok = await call(t.app, 'POST', `/stocks/${s}/financials/periods/restore`, { entry: withCustom })
    expect(ok.statusCode).toBe(201)
    expect((await read(s)).statements.income.items.map((i: { key: string; label: string }) => [i.key, i.label])).toEqual([['totalRevenue', 'Total Revenue'], ['customThing', 'customThing']])

    const taken = await call(t.app, 'POST', `/stocks/${s}/financials/periods/restore`, { entry: { ...snapshot, id: newUserId() } })
    expect([taken.statusCode, taken.json().code, taken.json().existingId]).toEqual([409, 'financial_period_exists', p.id])
    const idTaken = await call(t.app, 'POST', `/stocks/${s}/financials/periods/restore`, { entry: { ...snapshot, periodEnd: '2020-01-01' } })
    expect([idTaken.statusCode, idTaken.json().code]).toEqual([409, 'financial_period_exists'])

    const bad = await call(t.app, 'POST', `/stocks/${s}/financials/periods/restore`, { entry: { ...snapshot, stockId: newUserId(), extra: 1, values: { totalRevenue: { value: '1', source: 'x' } } } })
    expect(bad.statusCode).toBe(400)
    expect(bad.json().errors.map((e: { path: string }) => e.path)).toEqual(expect.arrayContaining(['entry.extra', 'entry.stockId', 'entry.values.totalRevenue.source']))
    expect((await call(t.app, 'POST', `/stocks/${s}/financials/periods/restore`, {})).statusCode).toBe(400)
    expect((await call(t.app, 'POST', `/stocks/${newUserId()}/financials/periods/restore`, { entry: { ...snapshot, stockId: s } })).statusCode).toBe(400)
    const gone = newUserId()
    expect((await call(t.app, 'POST', `/stocks/${gone}/financials/periods/restore`, { entry: { ...snapshot, stockId: gone } })).statusCode).toBe(404)
  })

  it('restore past the limit is 409 financial_period_limit', async () => {
    const s = await stock('FN2621C')
    const p = (await post(s, {})).json()
    const { snapshot } = (await call(t.app, 'DELETE', `/stocks/${s}/financials/periods/${p.id}`)).json()
    await t.handle.pool.query(
      `insert into app.financial_periods (user_id, stock_id, statement, frequency, period_end, currency)
       select $1, $2, 'income', 'annual', (date '1980-12-31' + (g || ' years')::interval)::date, 'USD' from generate_series(0, 39) g`,
      [U, s],
    )
    const res = await call(t.app, 'POST', `/stocks/${s}/financials/periods/restore`, { entry: snapshot })
    expect([res.statusCode, res.json().code, res.json().limit]).toEqual([409, 'financial_period_limit', 40])
  })

  it('more than 400 items for one statement is 409 financial_item_limit', async () => {
    const s = await stock('FN2616D')
    await t.handle.pool.query(
      `insert into app.financial_line_items (user_id, stock_id, statement, key, label, position, kind)
       select $1, $2, 'income', 'item' || g, 'x', g, 'money' from generate_series(1, 400) g`,
      [U, s],
    )
    const res = await post(s, { values: { totalRevenue: '1' } })
    expect([res.statusCode, res.json().code, res.json().limit]).toEqual([409, 'financial_item_limit', 400])
    expect((await post(s, { values: { item7: '1' } })).statusCode).toBe(201)
  })

  it('deleting the stock removes its items, periods and values', async () => {
    const s = await stock('FN2621D')
    await post(s, { values: { totalRevenue: '1' } })
    await t.handle.pool.query('delete from app.stocks where id = $1', [s])
    for (const table of ['financial_line_items', 'financial_periods']) {
      expect(await rows(`select count(*)::int n from app.${table} where stock_id = $1`, [s])).toEqual([{ n: 0 }])
    }
    expect(await rows('select count(*)::int n from app.financial_values where user_id = $1 and period_id not in (select id from app.financial_periods)', [U])).toEqual([{ n: 0 }])
  })

  it("TC-U-2622 another user's stock and period are 404 on every route", async () => {
    const s = await stock('FN2622', V)
    const own = (await call(appV, 'POST', `/stocks/${s}/financials/periods`, { ...base, values: { totalRevenue: '777777777.1234' } })).json()
    const { snapshot } = (await call(appV, 'DELETE', `/stocks/${s}/financials/periods/${own.id}`)).json()
    await call(appV, 'POST', `/stocks/${s}/financials/periods/restore`, { entry: snapshot })
    const mine = await stock('FN2622A')
    const mineP = (await post(mine, {})).json()

    const results = [
      await call(t.app, 'GET', `/stocks/${s}/financials`),
      await post(s, {}),
      await call(t.app, 'PATCH', `/stocks/${s}/financials/periods/${own.id}`, { fiscalLabel: 'x' }),
      await call(t.app, 'DELETE', `/stocks/${s}/financials/periods/${own.id}`),
      await call(t.app, 'POST', `/stocks/${s}/financials/periods/restore`, { entry: { ...snapshot, id: newUserId() } }),
      await call(t.app, 'PATCH', `/stocks/${mine}/financials/periods/${own.id}`, { fiscalLabel: 'x' }),
      await call(t.app, 'DELETE', `/stocks/${mine}/financials/periods/${own.id}`),
      await call(t.app, 'DELETE', `/stocks/${s}/financials/periods/${mineP.id}`),
    ]
    expect(results.map((r) => r.statusCode)).toEqual([404, 404, 404, 404, 404, 404, 404, 404])
    expect(await rows('select count(*)::int n from app.financial_periods where id = $1', [own.id])).toEqual([{ n: 1 }])
  })
})
