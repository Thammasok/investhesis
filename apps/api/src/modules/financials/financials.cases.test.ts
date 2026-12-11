import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { ADBE_NAMES, financialCounts, importAdbe, readOf } from '../../../test/financials.ts'
import { seedStock } from '../../../test/seed.ts'

// The clock is fixed so the end-date bound is exact: the service allows today = UTC now + 14 h (latestThesisDate).
let now = new Date('2026-12-11T00:00:00Z')
let t: TestApp
let appB: FastifyInstance
const A = newUserId()
const B = newUserId()

beforeAll(async () => {
  t = await buildTestApp(A, { now: () => now })
  appB = await t.appFor(B)
})
afterAll(() => t.cleanup())

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE'
const call = (app: FastifyInstance, method: Method, url: string, payload?: unknown) =>
  app.inject({ method, url, ...(payload !== undefined && { payload: payload as object }) })
const stock = (ticker: string, user = A) => seedStock(t.handle, user, ticker)
// A file's ticker must match the stock, so each ADBE test starts from a fresh ADBE stock.
const adbe = async () => {
  await rows("delete from app.stocks where user_id = $1 and ticker = 'ADBE'", [A])
  return stock('ADBE')
}
const base = { statement: 'income', frequency: 'annual', ttm: false, periodEnd: '2025-11-30' }
const post = (stockId: string, b: Record<string, unknown>, app = t.app) => call(app, 'POST', `/stocks/${stockId}/financials/periods`, { ...base, values: {}, ...b })
const rows = async (sql: string, args: unknown[] = []) => (await t.handle.pool.query(sql, args)).rows
const paths = (res: { json(): { errors?: { path: string }[] } }) => (res.json().errors ?? []).map((e) => e.path)
const periodIndex = (block: { periods: { periodEnd: string | null }[] }, end: string | null) => block.periods.findIndex((p) => p.periodEnd === end)

describe('financials read (TC-A-2650..2653)', () => {
  it('TC-A-2650 read after the ADBE import: trees, period order and canonical values', async () => {
    const s = await adbe()
    await importAdbe(t.app, s)

    const body = await readOf(t.app, s)

    const { income, balance, cashflow } = body.statements
    expect([income.items.length, balance.items.length, cashflow.items.length]).toEqual([62, 109, 61])
    expect(income.items[0]).toEqual({ key: 'totalRevenue', label: 'Total Revenue', parent: null, kind: 'money' })
    expect(income.items[1]).toMatchObject({ key: 'businessRevenue', parent: 'totalRevenue' })
    const ends = (b: { periods: { periodEnd: string | null }[] }) => b.periods.map((p) => p.periodEnd)
    expect(ends(income.annual)).toEqual([null, '2025-11-30', '2024-11-30', '2023-11-30', '2022-11-30'])
    expect(ends(income.quarterly)[0]).toBeNull()
    expect(ends(income.quarterly).slice(1)[0]).toBe('2026-08-31')
    expect(ends(income.quarterly)).toHaveLength(6)
    expect(ends(income.quarterly).at(-1)).toBe('2025-08-31')
    expect(ends(balance.annual)).toEqual(['2025-11-30', '2024-11-30', '2023-11-30', '2022-11-30'])
    expect(balance.annual.periods.some((p: { ttm: boolean }) => p.ttm)).toBe(false)
    expect(income.annual.values['totalRevenue'][0]).toBe('25970000000')
    for (const st of [income, balance, cashflow]) {
      for (const f of [st.annual, st.quarterly]) {
        for (const column of Object.values(f.values) as (string | null)[][]) expect(column).toHaveLength(f.periods.length)
        expect(f.provider).toEqual({})
      }
    }
    const nonNull = (st: typeof income) => [st.annual, st.quarterly].flatMap((f) => Object.values(f.values) as (string | null)[][]).flat().filter((v) => v !== null).length
    expect([nonNull(income), nonNull(balance), nonNull(cashflow)]).toEqual([598, 890, 608])
    expect(ADBE_NAMES).toHaveLength(3)
  })

  it('TC-A-2651 read of a stock with no financials is empty and writes nothing', async () => {
    const s = await stock('FIN2651')
    const res = await call(t.app, 'GET', `/stocks/${s}/financials`)
    expect(res.statusCode).toBe(200)
    for (const key of ['income', 'balance', 'cashflow']) {
      expect(res.json().statements[key]).toEqual({ items: [], annual: { periods: [], values: {}, provider: {} }, quarterly: { periods: [], values: {}, provider: {} } })
    }
    expect(await financialCounts(t.handle, s)).toEqual({ items: 0, periods: 0, values: 0 })
  })

  it('TC-A-2652 every route answers 404 for another user, an unknown stock or a cross-stock period, and 400 for a bad id', async () => {
    const sB = await stock('FIN2652B', B)
    const pB = (await post(sB, { values: { totalRevenue: '5' } }, appB)).json()
    const sA = await stock('FIN2652A')
    const pA = (await post(sA, { values: { totalRevenue: '9' } })).json()
    const { snapshot } = (await call(appB, 'DELETE', `/stocks/${sB}/financials/periods/${pB.id}`)).json()
    await call(appB, 'POST', `/stocks/${sB}/financials/periods/restore`, { entry: snapshot })
    const unknown = newUserId()

    const calls: [Method, string, unknown?][] = [
      ['GET', `/stocks/${sB}/financials`],
      ['POST', `/stocks/${sB}/financials/periods`, { ...base, values: {} }],
      ['PATCH', `/stocks/${sB}/financials/periods/${pB.id}`, { fiscalLabel: 'x' }],
      ['DELETE', `/stocks/${sB}/financials/periods/${pB.id}`],
      ['POST', `/stocks/${sB}/financials/periods/restore`, { entry: { ...snapshot, id: newUserId() } }],
      ['PATCH', `/stocks/${sB}/financials/periods/${pA.id}`, { fiscalLabel: 'x' }],
      ['DELETE', `/stocks/${sA}/financials/periods/${pB.id}`],
      ['GET', `/stocks/${unknown}/financials`],
      ['PATCH', `/stocks/${sA}/financials/periods/${unknown}`, { fiscalLabel: 'x' }],
      ['DELETE', `/stocks/${sA}/financials/periods/${unknown}`],
    ]
    const results = []
    for (const [m, u, p] of calls) results.push(await call(t.app, m, u, p))
    expect(results.map((r) => r.statusCode)).toEqual(calls.map(() => 404))
    expect(new Set(results.map((r) => r.json().code))).toEqual(new Set(['not_found']))
    expect(new Set(results.map((r) => r.json().detail))).toHaveProperty('size', 1)

    expect((await call(t.app, 'GET', '/stocks/not-a-uuid/financials')).statusCode).toBe(400)
    expect((await call(t.app, 'DELETE', `/stocks/${sA}/financials/periods/not-a-uuid`)).statusCode).toBe(400)
    expect((await rows('select count(*)::int n from app.financial_periods where id = $1', [pB.id]))[0].n).toBe(1)
    expect((await readOf(appB, sB)).statements.income.annual.periods).toHaveLength(1)
  })

  it('TC-A-2653 zero is a value, an absent one is null, provider values are flagged, trailing zeros are dropped', async () => {
    const s = await stock('FIN2653')
    const p = (await post(s, { values: { totalRevenue: '0', costOfRevenue: '1.5000', pretaxIncome: '-0.5000' } })).json()
    await rows("update app.financial_values set source = 'provider' where period_id = $1 and line_item_id = (select id from app.financial_line_items where stock_id = $2 and key = 'costOfRevenue')", [p.id, s])

    const block = (await readOf(t.app, s)).statements.income.annual

    expect(block.values['totalRevenue']).toEqual(['0'])
    expect(block.values['costOfRevenue']).toEqual(['1.5'])
    expect(block.values['pretaxIncome']).toEqual(['-0.5'])
    expect(block.values['grossProfit']).toBeUndefined()
    expect(block.provider['costOfRevenue']).toEqual([0])
    expect(block.provider['totalRevenue']).toBeUndefined()
  })
})

describe('financials period bodies (TC-A-2654..2662)', () => {
  it('TC-A-2654 period end date boundaries: 1900-01-01 and today are accepted; 1899, tomorrow and bad dates are 400 at periodEnd', async () => {
    const s = await stock('FIN2654')
    const bad = ['1899-12-31', '2026-12-12', '2025-02-30', '2025-13-01', '2025-1-1', '']
    for (const periodEnd of bad) {
      const res = await post(s, { periodEnd })
      expect([periodEnd, res.statusCode, res.json().code, paths(res)]).toEqual([periodEnd, 400, 'validation_failed', ['periodEnd']])
    }
    const nul = await post(s, { periodEnd: null })
    expect([nul.statusCode, paths(nul)]).toEqual([400, ['periodEnd']])
    expect((await post(s, { periodEnd: '1900-01-01' })).statusCode).toBe(201)
    expect((await post(s, { periodEnd: '2026-12-11' })).statusCode).toBe(201)
  })

  it('TC-A-2654 G-1 pins the clock rule: at a Bangkok evening (20:00Z) the day after UTC today is accepted, two days ahead is not', async () => {
    const s = await stock('FIN2654G')
    now = new Date('2026-12-11T20:00:00Z')
    try {
      // G-1 (open owner question): the service uses latestThesisDate (UTC now + 14 h), so 2026-12-12 is "today" here.
      expect((await post(s, { periodEnd: '2026-12-12' })).statusCode).toBe(201)
      expect((await post(s, { periodEnd: '2026-12-13' })).statusCode).toBe(400)
    } finally {
      now = new Date('2026-12-11T00:00:00Z')
    }
  })

  it('TC-A-2655 value decimals: 4 places and 24 integer digits are stored exactly; anything else is 400 at values.totalRevenue', async () => {
    const s = await stock('FIN2655')
    const good = ['1234.5678', '-0.0001', '0', '999999999999999999999999.9999']
    for (const [i, v] of good.entries()) {
      const res = await post(s, { periodEnd: `2020-0${i + 1}-01`, values: { totalRevenue: v } })
      expect([v, res.statusCode, res.json().values?.totalRevenue?.value]).toEqual([v, 201, v])
    }
    const refused: unknown[] = ['1234.56789', '1e5', '+5', ' 5 ', '1,234', '', 'abc', 5, null, true, '1000000000000000000000000']
    for (const v of refused) {
      const res = await post(s, { periodEnd: '2019-01-01', values: { totalRevenue: v } })
      expect([String(v), res.statusCode, paths(res)]).toEqual([String(v), 400, ['values.totalRevenue']])
    }
    expect((await readOf(t.app, s)).statements.income.annual.periods).toHaveLength(4)
  })

  it('TC-A-2656 text fields count code points and the body is strict', async () => {
    const s = await stock('FIN2656')
    const attempt = async (b: Record<string, unknown>, end: string) => post(s, { periodEnd: end, ...b })
    expect((await attempt({ fiscalLabel: 'a'.repeat(20) }, '2001-01-01')).statusCode).toBe(201)
    expect(paths(await attempt({ fiscalLabel: 'a'.repeat(21) }, '2002-01-01'))).toEqual(['fiscalLabel'])
    expect(paths(await attempt({ fiscalLabel: '' }, '2002-01-01'))).toEqual(['fiscalLabel'])
    expect((await attempt({ sourceNote: 'n'.repeat(500) }, '2003-01-01')).statusCode).toBe(201)
    expect(paths(await attempt({ sourceNote: 'n'.repeat(501) }, '2004-01-01'))).toEqual(['sourceNote'])
    expect(paths(await attempt({ currency: 'EUR' }, '2005-01-01'))).toEqual(['currency'])
    expect(paths(await attempt({ currency: 'usd' }, '2005-01-01'))).toEqual(['currency'])
    expect(paths(await attempt({ foo: 1 }, '2005-01-01'))).toEqual(['foo'])
    expect(paths(await attempt({ ttm: true, periodEnd: '2005-01-01' }, '2005-01-01'))).toEqual(['periodEnd'])
    expect(paths(await post(s, { periodEnd: undefined }))).toEqual(['periodEnd'])
    expect((await attempt({ statement: 'equity' }, '2006-01-01')).statusCode).toBe(400)
    expect((await attempt({ frequency: 'monthly' }, '2006-01-01')).statusCode).toBe(400)
    const thai = 'ก่ำ'.repeat(6) + 'กข' // 20 code points with combining marks
    expect([...thai]).toHaveLength(20)
    expect((await attempt({ fiscalLabel: thai }, '2007-01-01')).statusCode).toBe(201)
    expect((await attempt({ fiscalLabel: `${thai}ก` }, '2008-01-01')).statusCode).toBe(400)
  })

  it('TC-A-2657 one period per end date and one TTM per statement and frequency', async () => {
    const s = await stock('FIN2657')
    const dated = (await post(s, {})).json()
    const ttm = (await post(s, { ttm: true, periodEnd: null })).json()

    const sameDate = await post(s, {})
    const secondTtm = await post(s, { ttm: true, periodEnd: null })
    expect([sameDate.statusCode, sameDate.json().code, sameDate.json().existingId]).toEqual([409, 'financial_period_exists', dated.id])
    expect([secondTtm.statusCode, secondTtm.json().code, secondTtm.json().existingId]).toEqual([409, 'financial_period_exists', ttm.id])
    expect((await post(s, { frequency: 'quarterly' })).statusCode).toBe(201)
    expect((await post(s, { frequency: 'quarterly', ttm: true, periodEnd: null })).statusCode).toBe(201)
    expect((await post(s, { statement: 'balance' })).statusCode).toBe(201)
    expect((await post(s, { statement: 'balance', ttm: true, periodEnd: null })).statusCode).toBe(201)
  })

  it('TC-A-2658 a key must be on the stock tree or the starter tree; starter keys create their item with the starter name', async () => {
    const s = await stock('FIN2658')
    const ok = await post(s, { values: { totalRevenue: '1', dilutedEPS: '1.5' } })
    expect(ok.statusCode).toBe(201)
    const items = (await readOf(t.app, s)).statements.income.items
    expect(items).toEqual(expect.arrayContaining([{ key: 'totalRevenue', label: 'Total Revenue', parent: null, kind: 'money' }, expect.objectContaining({ key: 'dilutedEPS', kind: 'perShare' })]))
    const before = await financialCounts(t.handle, s)

    const unknownKey = await post(s, { periodEnd: '2024-11-30', values: { notAnItem: '1' } })
    expect([unknownKey.statusCode, paths(unknownKey)]).toEqual([400, ['values.notAnItem']])
    for (const key of ['Total', '1abc']) expect(paths(await post(s, { periodEnd: '2024-11-30', values: { [key]: '1' } }))).toEqual([`values.${key}`])
    expect(await financialCounts(t.handle, s)).toEqual(before)

    await rows("insert into app.financial_line_items (user_id, stock_id, statement, key, label, position, kind) values ($1, $2, 'income', 'ownKey', 'Own', 99, 'money')", [A, s])
    expect((await post(s, { periodEnd: '2024-11-30', values: { ownKey: '3' } })).statusCode).toBe(201)
  })

  it('TC-A-2659 limits: 40 annual and 80 quarterly dated periods; a TTM and the other statement are unaffected', async () => {
    const s = await stock('FIN2659')
    const fill = (frequency: string, n: number) =>
      rows(
        `insert into app.financial_periods (user_id, stock_id, statement, frequency, period_end, currency)
         select $1, $2, 'income', $3, (date '1900-06-30' + (g || ' months')::interval)::date, 'USD' from generate_series(0, $4::int - 1) g`,
        [A, s, frequency, n],
      )
    await fill('annual', 39)
    expect((await post(s, { periodEnd: '2024-11-30' })).statusCode).toBe(201)
    const over = await post(s, { periodEnd: '2025-11-30' })
    expect([over.statusCode, over.json().code, over.json().limit]).toEqual([409, 'financial_period_limit', 40])
    expect((await post(s, { ttm: true, periodEnd: null })).statusCode).toBe(201)
    expect((await post(s, { statement: 'balance', periodEnd: '2025-11-30' })).statusCode).toBe(201)

    await fill('quarterly', 79)
    expect((await post(s, { frequency: 'quarterly', periodEnd: '2024-11-30' })).statusCode).toBe(201)
    const overQ = await post(s, { frequency: 'quarterly', periodEnd: '2025-11-30' })
    expect([overQ.statusCode, overQ.json().code, overQ.json().limit]).toEqual([409, 'financial_period_limit', 80])
  })

  it('TC-A-2660 line-item cap on create: at 400 items a new starter key is 409 and writes nothing; at 399 it is accepted', async () => {
    const s = await stock('FIN2660')
    await rows(
      `insert into app.financial_line_items (user_id, stock_id, statement, key, label, position, kind)
       select $1, $2, 'income', 'item' || g, 'x', g, 'money' from generate_series(1, 399) g`,
      [A, s],
    )
    expect((await post(s, { values: { totalRevenue: '1' } })).statusCode).toBe(201)
    expect((await financialCounts(t.handle, s)).items).toBe(400)
    const before = await financialCounts(t.handle, s)

    const res = await post(s, { periodEnd: '2024-11-30', values: { costOfRevenue: '1' } })

    // G-7: the design names no code for the create route; the service answers financial_item_limit (the import's code).
    expect([res.statusCode, res.json().code, res.json().limit]).toEqual([409, 'financial_item_limit', 400])
    expect(await financialCounts(t.handle, s)).toEqual(before)
  })

  it('TC-A-2661 patch: set, remove, keep; an unchanged or empty patch writes nothing', async () => {
    const s = await stock('FIN2661')
    const p = (await post(s, { fiscalLabel: 'FY25', values: { totalRevenue: '100', grossProfit: '40' } })).json()
    const url = `/stocks/${s}/financials/periods/${p.id}`
    await rows("update app.financial_values set source = 'provider' where period_id = $1", [p.id])

    const res = await call(t.app, 'PATCH', url, { values: { totalRevenue: '120', grossProfit: null } })

    expect(res.statusCode).toBe(200)
    expect(res.json().values).toEqual({ totalRevenue: { value: '120', source: 'manual' } })
    expect(res.json().fiscalLabel).toBe('FY25')
    expect(paths(await call(t.app, 'PATCH', url, { values: { newKey: '5' } }))).toEqual(['values.newKey'])
    expect((await call(t.app, 'PATCH', url, { fiscalLabel: null })).json().fiscalLabel).toBeNull()
    expect((await call(t.app, 'PATCH', url, { currency: 'THB' })).json().currency).toBe('THB')

    const stamps = await rows('select updated_at from app.financial_values where period_id = $1', [p.id])
    const head = await rows('select updated_at from app.financial_periods where id = $1', [p.id])
    expect((await call(t.app, 'PATCH', url, {})).statusCode).toBe(200)
    expect((await call(t.app, 'PATCH', url, { values: { totalRevenue: '120' } })).statusCode).toBe(200)
    expect(await rows('select updated_at from app.financial_values where period_id = $1', [p.id])).toEqual(stamps)
    expect(await rows('select updated_at from app.financial_periods where id = $1', [p.id])).toEqual(head)
  })

  it('TC-A-2662 patch of the period itself: a taken date is 409, bad dates are 400, a TTM takes no end date, a missing period is 404', async () => {
    const s = await stock('FIN2662')
    const a = (await post(s, { periodEnd: '2025-11-30', values: { totalRevenue: '7' } })).json()
    const b = (await post(s, { periodEnd: '2024-11-30' })).json()
    const ttm = (await post(s, { ttm: true, periodEnd: null })).json()
    const patch = (id: string, body: unknown) => call(t.app, 'PATCH', `/stocks/${s}/financials/periods/${id}`, body)

    const taken = await patch(a.id, { periodEnd: '2024-11-30' })
    expect([taken.statusCode, taken.json().code, taken.json().existingId]).toEqual([409, 'financial_period_exists', b.id])
    for (const periodEnd of ['1899-12-31', '2026-12-12']) expect(paths(await patch(a.id, { periodEnd }))).toEqual(['periodEnd'])
    const moved = await patch(a.id, { periodEnd: '2023-11-30' })
    expect([moved.statusCode, moved.json().periodEnd, moved.json().values.totalRevenue.value]).toEqual([200, '2023-11-30', '7'])
    expect((await patch(ttm.id, { periodEnd: '2023-11-30' })).statusCode).toBe(400)
    expect((await patch(newUserId(), { fiscalLabel: 'x' })).statusCode).toBe(404)
  })
})

describe('financials delete and restore (TC-A-2663, 2664, 2695)', () => {
  it('TC-A-2663 delete answers the whole snapshot; restore brings back the same period, byte for byte', async () => {
    const s = await adbe()
    await importAdbe(t.app, s)
    const before = await readOf(t.app, s)
    const income = before.statements.income.annual
    const i = periodIndex(income, '2025-11-30')
    const id = income.periods[i].id
    const heads = await rows('select * from app.financial_periods where id = $1', [id])

    const del = await call(t.app, 'DELETE', `/stocks/${s}/financials/periods/${id}`)

    expect(del.statusCode).toBe(200)
    const { snapshot } = del.json()
    expect(Object.keys(snapshot.values)).toHaveLength(Object.values(income.values).filter((c) => (c as (string | null)[])[i] !== null).length)
    expect(snapshot).toMatchObject({ id, sourceNote: 'https://finance.yahoo.com/quote/ADBE/financials/', retrievedAt: '2026-12-11T01:24:32.289Z' })
    expect(periodIndex((await readOf(t.app, s)).statements.income.annual, '2025-11-30')).toBe(-1)
    const restored = await call(t.app, 'POST', `/stocks/${s}/financials/periods/restore`, { entry: snapshot })
    expect(restored.statusCode).toBe(201)
    expect(restored.json()).toEqual(snapshot)
    expect(await rows('select * from app.financial_periods where id = $1', [id])).toEqual(heads)
    expect(await readOf(t.app, s)).toEqual(before)
  })

  it('TC-A-2664 restore conflicts: a taken date, the limit, a gone stock, twice, a missing item, a foreign stock id', async () => {
    const s = await stock('FIN2664')
    const mk = async () => {
      const p = (await post(s, { values: { totalRevenue: '4' } })).json()
      return (await call(t.app, 'DELETE', `/stocks/${s}/financials/periods/${p.id}`)).json().snapshot
    }
    const restore = (stockId: string, entry: unknown) => call(t.app, 'POST', `/stocks/${stockId}/financials/periods/restore`, { entry })

    const a = await mk()
    await post(s, {})
    const taken = await restore(s, a)
    expect([taken.statusCode, taken.json().code]).toEqual([409, 'financial_period_exists'])
    await rows('delete from app.financial_periods where stock_id = $1', [s])

    const b = await mk()
    await rows(
      `insert into app.financial_periods (user_id, stock_id, statement, frequency, period_end, currency)
       select $1, $2, 'income', 'annual', (date '1900-06-30' + (g || ' months')::interval)::date, 'USD' from generate_series(0, 39) g`,
      [A, s],
    )
    const full = await restore(s, b)
    expect([full.statusCode, full.json().code]).toEqual([409, 'financial_period_limit'])
    await rows('delete from app.financial_periods where stock_id = $1', [s])

    const c = await mk()
    expect((await restore(s, c)).statusCode).toBe(201)
    expect((await restore(s, c)).statusCode).toBe(409)
    await rows('delete from app.financial_periods where stock_id = $1', [s])

    const missing = { ...c, values: { totalRevenue: { value: '4', source: 'manual' }, customKey: { value: '1', source: 'manual' } } }
    expect((await restore(s, missing)).statusCode).toBe(201)
    expect((await readOf(t.app, s)).statements.income.items.at(-1)).toMatchObject({ key: 'customKey', parent: null })
    await rows('delete from app.financial_periods where stock_id = $1', [s])

    const sB = await stock('FIN2664B', B)
    const before = await financialCounts(t.handle, sB)
    expect((await restore(sB, { ...c, stockId: sB })).statusCode).toBe(404)
    expect((await restore(s, { ...c, stockId: sB })).statusCode).toBe(400)
    expect(await financialCounts(t.handle, sB)).toEqual(before)

    await rows('delete from app.stocks where id = $1', [s])
    expect((await restore(s, c)).statusCode).toBe(404)
  })

  it('TC-A-2695 deleting a stock deletes its items, periods and values and leaves the other stock alone', async () => {
    const s = await adbe()
    const other = await stock('FIN2695')
    await importAdbe(t.app, s)
    await post(other, { values: { totalRevenue: '1' } })
    expect((await financialCounts(t.handle, s)).values).toBe(2096)

    const res = await call(t.app, 'DELETE', `/stocks/${s}`)

    expect(res.statusCode).toBe(204)
    expect(await financialCounts(t.handle, s)).toEqual({ items: 0, periods: 0, values: 0 })
    expect(await financialCounts(t.handle, other)).toEqual({ items: 1, periods: 1, values: 1 })
    const bare = await stock('FIN2695B')
    expect((await call(t.app, 'DELETE', `/stocks/${bare}`)).statusCode).toBe(204)
  })
})
