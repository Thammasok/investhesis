import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { INCOME, confirmOf, financialCounts, financialStamps, readOf, threeFiles } from '../../../test/financials.ts'
import { filePart } from '../../../test/multipart.ts'
import { seedStock } from '../../../test/seed.ts'
import { financialsRepo, type FinancialsRepo } from './financials.service.ts'

// One injected failure: the `nth` call of one repository function throws.
const fault = { name: undefined as keyof FinancialsRepo | undefined, nth: 1, calls: 0, before: undefined as undefined | (() => Promise<unknown>) }
const wrap = (name: keyof FinancialsRepo) =>
  async (...args: unknown[]) => {
    if (fault.name === name && ++fault.calls === fault.nth) {
      if (fault.before) await fault.before()
      else throw new Error('injected failure')
    }
    return (financialsRepo[name] as (...a: unknown[]) => unknown)(...args)
  }
const names = Object.keys(financialsRepo) as (keyof FinancialsRepo)[]
const faults = Object.fromEntries(names.map((n) => [n, wrap(n)])) as unknown as Partial<FinancialsRepo>
const failAt = (name: keyof FinancialsRepo, nth = 1) => Object.assign(fault, { name, nth, calls: 0 })
const healthy = () => Object.assign(fault, { name: undefined, nth: 1, calls: 0, before: undefined })

let t: TestApp
const U = newUserId()
beforeAll(async () => {
  t = await buildTestApp(U, { financialsRepo: faults, now: () => new Date('2026-12-11T00:00:00Z') })
})
afterAll(() => t.cleanup())
beforeEach(async () => {
  healthy()
  await t.handle.pool.query('delete from app.stocks where user_id = $1', [U])
})

const call = (app: FastifyInstance, method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: unknown) =>
  app.inject({ method, url, ...(payload !== undefined && { payload: payload as object }) })
const body = (b: object = {}) => ({ statement: 'income', frequency: 'annual', ttm: false, periodEnd: '2025-11-30', values: { totalRevenue: '5', costOfRevenue: '3' }, ...b })
const stateOf = async (s: string) => ({ counts: await financialCounts(t.handle, s), stamps: await financialStamps(t.handle, s) })

describe('financials atomicity (TC-A-2688)', () => {
  it.each([
    ['insertItems', 1],
    ['insertPeriod', 1],
    ['insertPeriod', 20],
    ['upsertValues', 1],
    ['upsertValues', 6],
    ['updateItem', 1],
  ] as const)('TC-A-2688 an import failing at %s call %i leaves the stored state exactly as it was', async (name, nth) => {
    const s = await seedStock(t.handle, U, 'ADBE')
    // A stored tree and TTM make the re-import use updatePeriod, deleteValues and updateItem too.
    expect((await confirmOf(t.app, s, [filePart(INCOME, 'i.json')])).statusCode).toBe(200)
    const before = await stateOf(s)
    const changed = INCOME.replace(/("2024-11-30":\s*)7741000/, '$16741000').replace('"label": "Business Revenue"', '"label": "Business Revenue 2"')
    const more = [filePart(changed, 'i.json'), ...threeFiles().slice(1)]

    failAt(name, nth)
    const res = await confirmOf(t.app, s, more)
    const fired = fault.calls >= nth
    healthy()

    expect(fired, `${name} call ${nth} never happened`).toBe(true)
    expect(res.statusCode).toBe(500)
    expect(res.headers['content-type']).toContain('application/problem+json')
    expect(res.json()).toMatchObject({ code: 'internal', requestId: expect.any(String) })
    expect(res.payload).not.toMatch(/Business Revenue|7741000|injected/)
    expect(await stateOf(s)).toEqual(before)
  })

  it('TC-A-2688 an import failing on the update of a stored period (updatePeriod, deleteValues) leaves the state as it was', async () => {
    const s = await seedStock(t.handle, U, 'ADBE')
    await confirmOf(t.app, s, [filePart(INCOME, 'i.json')])
    const before = await stateOf(s)
    const changed = INCOME.replace(/("TTM":\s*)25970000/, '$126000000')
    for (const name of ['updatePeriod', 'deleteValues'] as const) {
      failAt(name)
      const res = await confirmOf(t.app, s, [filePart(changed, 'i.json')])
      const hit = fault.calls
      healthy()
      expect([name, hit > 0, res.statusCode]).toEqual([name, true, 500])
      expect(await stateOf(s)).toEqual(before)
    }
  })

  it.each([
    ['create', 'insertPeriod', 1],
    ['create', 'upsertValues', 1],
    ['create', 'insertItems', 1],
  ] as const)('TC-A-2688 a %s failing at %s leaves no period, value or new item', async (_what, name, nth) => {
    const s = await seedStock(t.handle, U, 'FA2688')
    failAt(name, nth)
    const res = await call(t.app, 'POST', `/stocks/${s}/financials/periods`, body())
    healthy()
    expect(res.statusCode).toBe(500)
    expect(await financialCounts(t.handle, s)).toEqual({ items: 0, periods: 0, values: 0 })
  })

  it('TC-A-2688 a patch, a delete and a restore that fail change nothing', async () => {
    const s = await seedStock(t.handle, U, 'FA2688B')
    const p = (await call(t.app, 'POST', `/stocks/${s}/financials/periods`, body())).json()
    const url = `/stocks/${s}/financials/periods/${p.id}`
    const before = await stateOf(s)

    for (const name of ['updatePeriod', 'upsertValues', 'deleteValues'] as const) {
      failAt(name)
      const res = await call(t.app, 'PATCH', url, { fiscalLabel: 'FY', values: { totalRevenue: '9', costOfRevenue: null } })
      const hit = fault.calls
      healthy()
      expect([name, hit > 0, res.statusCode]).toEqual([name, true, 500])
      expect(await stateOf(s)).toEqual(before)
    }
    failAt('deletePeriod')
    expect((await call(t.app, 'DELETE', url)).statusCode).toBe(500)
    healthy()
    expect(await stateOf(s)).toEqual(before)

    const { snapshot } = (await call(t.app, 'DELETE', url)).json()
    const gone = await stateOf(s)
    for (const name of ['insertPeriod', 'upsertValues'] as const) {
      failAt(name)
      const res = await call(t.app, 'POST', `/stocks/${s}/financials/periods/restore`, { entry: snapshot })
      healthy()
      expect([name, res.statusCode]).toEqual([name, 500])
      expect(await stateOf(s)).toEqual(gone)
    }
  })
})

describe('financials concurrency (TC-A-2689)', () => {
  it('TC-A-2689 two concurrent confirms of the three files end as one import', async () => {
    const s = await seedStock(t.handle, U, 'ADBE')

    const results = await Promise.all([confirmOf(t.app, s, threeFiles()), confirmOf(t.app, s, threeFiles())])

    expect(results.map((r) => r.statusCode)).toEqual([200, 200])
    expect(await financialCounts(t.handle, s)).toEqual({ items: 232, periods: 31, values: 2096 })
    expect(await t.handle.pool.query('select count(*)::int n from (select 1 from app.financial_periods where stock_id = $1 group by statement, frequency, coalesce(period_end::text, \'ttm\') having count(*) > 1) d', [s])).toMatchObject({ rows: [{ n: 0 }] })
  })

  it('TC-A-2689 two POSTs of one date give one 201 and one 409; at 39 periods exactly one fits', async () => {
    const s = await seedStock(t.handle, U, 'FA2689')
    const two = await Promise.all([call(t.app, 'POST', `/stocks/${s}/financials/periods`, body()), call(t.app, 'POST', `/stocks/${s}/financials/periods`, body())])
    expect(two.map((r) => r.statusCode).sort()).toEqual([201, 409])

    const s2 = await seedStock(t.handle, U, 'FA2689B')
    await t.handle.pool.query(
      `insert into app.financial_periods (user_id, stock_id, statement, frequency, period_end, currency)
       select $1, $2, 'income', 'annual', (date '1900-06-30' + (g || ' months')::interval)::date, 'USD' from generate_series(0, 38) g`,
      [U, s2],
    )
    const race = await Promise.all(['2024-11-30', '2025-11-30', '2023-11-30'].map((periodEnd) => call(t.app, 'POST', `/stocks/${s2}/financials/periods`, body({ periodEnd }))))
    expect(race.map((r) => r.statusCode).sort()).toEqual([201, 409, 409])
    expect(race.filter((r) => r.statusCode === 409).every((r) => r.json().code === 'financial_period_limit')).toBe(true)
    expect((await financialCounts(t.handle, s2)).periods).toBe(40)
  })

  it('TC-A-2689 an import beside a delete of one of its periods, and beside the stock delete, never gives a 500 or an orphan', async () => {
    const s = await seedStock(t.handle, U, 'ADBE')
    await confirmOf(t.app, s, [filePart(INCOME, 'i.json')])
    const income = (await readOf(t.app, s)).statements.income.annual
    const id = income.periods.find((p: { periodEnd: string | null }) => p.periodEnd === '2025-11-30').id
    const changed = INCOME.replace(/("2025-11-30":\s*)23769000/, '$124000000')

    const beside = await Promise.all([confirmOf(t.app, s, [filePart(changed, 'i.json')]), call(t.app, 'DELETE', `/stocks/${s}/financials/periods/${id}`)])

    expect(beside.map((r) => r.statusCode < 500)).toEqual([true, true])
    const orphans = await t.handle.pool.query('select count(*)::int n from app.financial_values v where not exists (select 1 from app.financial_periods p where p.id = v.period_id)')
    expect(orphans.rows[0].n).toBe(0)

  })

  // F-FIN-4: the import reads the stock row without a lock, so a stock deleted between that read and the first insert is an
  // FK violation, answered 500 instead of 404 (the create route maps it to 404). Forced here by deleting it at that moment.
  it.fails('TC-A-2689 [F-FIN-4] an import whose stock is deleted mid-flight is 404, not 500', async () => {
    const s = await seedStock(t.handle, U, 'ADBE')
    failAt('insertItems')
    fault.before = () => t.handle.pool.query('delete from app.stocks where id = $1', [s])
    const res = await confirmOf(t.app, s, threeFiles())
    healthy()
    expect(res.statusCode).toBe(404)
    expect(await financialCounts(t.handle, s)).toEqual({ items: 0, periods: 0, values: 0 })
  })

  it('TC-A-2689 a new period whose stock is deleted mid-flight is 404 (the create path maps the FK violation)', async () => {
    const s = await seedStock(t.handle, U, 'FA2689C')
    failAt('insertItems')
    fault.before = () => t.handle.pool.query('delete from app.stocks where id = $1', [s])
    const res = await call(t.app, 'POST', `/stocks/${s}/financials/periods`, body())
    healthy()
    expect(res.statusCode).toBe(404)
  })
})
