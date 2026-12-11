import { readFileSync } from 'node:fs'
import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { readStatementJson } from '@investhesis/domain'
import { buildApp } from '../../app.ts'
import { supabaseIdentityResolver } from '../../auth/supabase-identity-resolver.ts'
import { loadConfig } from '../../config/env.ts'
import { createDb, type DbHandle } from '../../db/client.ts'
import { bearer, makeKeys, signTestToken, supabaseEnv } from '../../../test/auth.ts'
import { buildTestApp, newUserId, testDatabaseUrl, type TestApp } from '../../../test/db.ts'
import { filePart, multipart, type Part } from '../../../test/multipart.ts'
import { seedStock } from '../../../test/seed.ts'
import { financialsRepo, type FinancialsRepo } from './financials.service.ts'

const dir = new URL('../../../../../packages/domain/src/fixtures/financials/', import.meta.url)
const fixture = (name: string) => readFileSync(new URL(name, dir), 'utf8')
const INCOME = fixture('ADBE_income_statement.json')
const BALANCE = fixture('ADBE_balance_sheet.json')
const CASH = fixture('ADBE_cash_flow.json')
const three = [filePart(INCOME, 'ADBE_income_statement.json'), filePart(BALANCE, 'ADBE_balance_sheet.json'), filePart(CASH, 'ADBE_cash_flow.json')]

let inserted = 0
let failAt = Number.POSITIVE_INFINITY
const faults: Partial<FinancialsRepo> = {
  upsertValues: (db, userId, rows, at) => {
    inserted += rows.length
    if (inserted >= failAt) throw new Error('injected failure')
    return financialsRepo.upsertValues(db, userId, rows, at)
  },
}

let t: TestApp
const U = newUserId()
beforeAll(async () => {
  t = await buildTestApp(U, { financialsRepo: faults })
})
afterAll(() => t.cleanup())
beforeEach(async () => {
  await t.handle.pool.query('delete from app.stocks where user_id = $1', [U])
})

const send = (url: string, parts: Part[], app: FastifyInstance = t.app) => {
  const m = multipart(parts)
  return app.inject({ method: 'POST', url, payload: m.payload, headers: m.headers })
}
const preview = (stockId: string, parts: Part[]) => send(`/stocks/${stockId}/financials/import/preview`, parts)
const confirm = (stockId: string, parts: Part[]) => send(`/stocks/${stockId}/financials/import`, parts)
const read = async (stockId: string) => (await t.app.inject({ method: 'GET', url: `/stocks/${stockId}/financials` })).json()
const counts = async (stockId: string) => {
  const q = async (table: string) => Number((await t.handle.pool.query(`select count(*) from app.${table} where stock_id = $1`, [stockId])).rows[0].count)
  const values = Number((await t.handle.pool.query('select count(*) from app.financial_values v join app.financial_periods p on p.id = v.period_id where p.stock_id = $1', [stockId])).rows[0].count)
  return { items: await q('financial_line_items'), periods: await q('financial_periods'), values }
}

describe('financials import', () => {
  it('TC-U-2623 three files, one import', async () => {
    const s = await seedStock(t.handle, U, 'ADBE')
    const pv = await preview(s, three)
    expect(pv.statusCode).toBe(200)
    expect(pv.json().totals).toEqual({ periodsAdded: 31, valuesAdded: 2096, valuesChanged: 0, itemsAdded: 232 })
    expect(pv.json().errors).toEqual([])
    expect(await counts(s)).toEqual({ items: 0, periods: 0, values: 0 })

    const done = await confirm(s, three)
    expect(done.statusCode).toBe(200)
    expect(done.json()).toEqual(pv.json().totals)
    expect(await counts(s)).toEqual({ items: 232, periods: 31, values: 2096 })

    const income = (await read(s)).statements.income
    expect(income.annual.periods[0].ttm).toBe(true)
    expect(income.annual.values['totalRevenue'][0]).toBe('25970000000')
    const again = await preview(s, three)
    expect(again.json().totals).toEqual({ periodsAdded: 0, valuesAdded: 0, valuesChanged: 0, itemsAdded: 0 })
    expect(again.json().files[0].valuesUnchanged).toBeGreaterThan(0)
  })

  it('TC-U-2624 re-import changes, leaves the rest, replaces TTM', async () => {
    const s = await seedStock(t.handle, U, 'ADBE')
    await confirm(s, [filePart(INCOME, 'i.json')])
    const edited = INCOME.replace(/("2024-11-30":\s*)7741000/, '$16741000').replace(/("TTM":\s*)25970000/, '$126000000')
    expect(edited).not.toBe(INCOME)
    const pv = await preview(s, [filePart(edited, 'i.json')])
    const file = pv.json().files[0]
    expect(file.valuesChangedCount).toBe(2)
    expect(file.valuesChanged).toContainEqual({ frequency: 'annual', period: '2024-11-30', key: 'totalOperatingProfitLoss', label: expect.any(String), from: '7741000000', to: '6741000000', fromSource: 'manual' })
    expect(file.ttmReplaced).toBeGreaterThan(0)
    expect(file.valuesAdded).toBe(0)

    await confirm(s, [filePart(edited, 'i.json')])
    const income = (await read(s)).statements.income.annual
    expect(income.values['totalRevenue'][0]).toBe('26000000000')
    const col = income.periods.findIndex((p: { periodEnd: string | null }) => p.periodEnd === '2024-11-30')
    expect(income.values['totalOperatingProfitLoss'][col]).toBe('6741000000')
    expect((await counts(s)).values).toBe(598)
  })

  it('TC-U-2625 wrong stock and duplicate statement', async () => {
    const s = await seedStock(t.handle, U, 'MSFT')
    const wrong = (await preview(s, [filePart(INCOME, 'i.json')])).json()
    expect(wrong.files[0].errors).toContainEqual(expect.objectContaining({ code: 'ticker_mismatch', detail: expect.stringContaining('ADBE') }))
    expect(wrong.files[0].errors[0].detail).toContain('MSFT')

    const a = await seedStock(t.handle, U, 'ADBE')
    const dup = (await preview(a, [filePart(INCOME, 'a.json'), filePart(INCOME, 'b.json')])).json()
    expect(dup.errors).toContainEqual(expect.objectContaining({ code: 'duplicate_statement', file: 'b.json' }))

    for (const [id, parts] of [[s, [filePart(INCOME, 'i.json')]], [a, [filePart(INCOME, 'a.json'), filePart(INCOME, 'b.json')]]] as const) {
      const res = await confirm(id, [...parts])
      expect([res.statusCode, res.json().code]).toEqual([422, 'import_has_errors'])
      expect(await counts(id)).toEqual({ items: 0, periods: 0, values: 0 })
    }
  })

  it('TC-U-2626 atomic on failure', async () => {
    const s = await seedStock(t.handle, U, 'ADBE')
    inserted = 0
    failAt = 500
    const res = await confirm(s, three)
    failAt = Number.POSITIVE_INFINITY
    expect(res.statusCode).toBe(500)
    expect(await counts(s)).toEqual({ items: 0, periods: 0, values: 0 })
  })

  it('TC-U-2627 file problems', async () => {
    const s = await seedStock(t.handle, U, 'ADBE')
    const url = `/stocks/${s}/financials/import/preview`
    const four = await send(url, [...three, filePart(INCOME, 'd.json')])
    expect([four.statusCode, four.json().code]).toEqual([400, 'validation_failed'])

    const big = await send(url, [filePart(Buffer.alloc(1024 * 1024 + 1, 32), 'big.json')])
    expect([big.statusCode, big.json().code]).toEqual([413, 'file_too_large'])

    const latin = await send(url, [filePart(Buffer.from('key,label,TTM\nx,caf\xe9,1', 'latin1'), 'l.csv'), { name: 'statement', value: 'income' }, { name: 'frequency', value: 'annual' }])
    expect([latin.statusCode, latin.json().code]).toEqual([422, 'file_unreadable'])

    const empty = await send(url, [filePart(Buffer.alloc(0), 'e.json')])
    expect([empty.statusCode, empty.json().code]).toEqual([422, 'file_empty'])

    const syntax = await send(url, [filePart('{\n "ticker": ,\n}', 's.json')])
    expect([syntax.statusCode, syntax.json().code]).toEqual([422, 'file_unreadable'])
    expect(syntax.json().detail).toContain('not valid JSON')

    const none = await send(url, [{ name: 'scale', value: '1' }])
    expect(none.statusCode).toBe(400)
    const badScale = await send(url, [{ name: 'scale', value: '7' }, filePart(INCOME, 'i.json')])
    expect(badScale.json().errors[0].path).toBe('scale')
    const noCsvFields = await send(url, [filePart('key,label,TTM\nx,y,1', 'c.csv')])
    expect(noCsvFields.json().errors.map((e: { path: string }) => e.path)).toEqual(['csv.0.statement', 'csv.0.frequency'])
  })

  it('reads CSV with per-file options, a stored tree and the starter labels', async () => {
    const s = await seedStock(t.handle, U, 'ADBE')
    const csv = 'key,label,parent,TTM,2025-11-30\r\n,Total Revenue,,"1,500",1000\r\n'
    const parts = [filePart(csv, 'r.csv'), { name: 'csv.0.statement', value: 'income' }, { name: 'csv.0.frequency', value: 'annual' }, { name: 'scale', value: '1000' }]
    const pv = (await preview(s, parts)).json()
    expect(pv.totals).toEqual({ periodsAdded: 2, valuesAdded: 2, valuesChanged: 0, itemsAdded: 1 })
    expect((await confirm(s, parts)).statusCode).toBe(200)
    const block = (await read(s)).statements.income.annual
    expect(block.values['totalRevenue']).toEqual(['1500000', '1000000'])
    expect(block.periods[1].currency).toBe('USD')
  })

  it('limits: more than 5,000 values is an error; a stock of another user is 404', async () => {
    const s = await seedStock(t.handle, U, 'ADBE')
    const periods = Array.from({ length: 40 }, (_, i) => `2000-${String((i % 12) + 1).padStart(2, '0')}-${String(Math.floor(i / 12) + 1).padStart(2, '0')}`)
    const items = Array.from({ length: 140 }, (_, i) => ({ key: `k${i}`, label: `K${i}`, values: Object.fromEntries(periods.map((p) => [p, i + 1])) }))
    const huge = JSON.stringify({ ticker: 'ADBE', statement: 'Income Statement', annual: { periods, items } })
    const pv = (await preview(s, [filePart(huge, 'h.json')])).json()
    expect(pv.errors).toContainEqual(expect.objectContaining({ code: 'too_many_values' }))
    expect((await confirm(s, [filePart(huge, 'h.json')])).statusCode).toBe(422)

    const stranger = newUserId()
    const other = await seedStock(t.handle, stranger, 'ADBE')
    expect((await preview(other, [filePart(INCOME, 'i.json')])).statusCode).toBe(404)
    await t.handle.pool.query('delete from app.stocks where user_id = $1', [stranger])
  })

  it('the stock import still refuses a second file', async () => {
    const head = 'ticker,market,exchange,name\n'
    const res = await send('/imports/preview', [filePart(`${head}ZZA,US,NASDAQ,A\n`, 'a.csv'), filePart(`${head}ZZB,US,NASDAQ,B\n`, 'b.csv')])
    expect(res.json().fileName).toBe('a.csv')
    expect(res.json().rows.map((r: { ticker: string }) => r.ticker)).toEqual(['ZZA'])
  })

  it('a period limit is a 409 and writes nothing', async () => {
    const s = await seedStock(t.handle, U, 'ADBE')
    const mk = (from: number, n: number) => {
      const periods = Array.from({ length: n }, (_, i) => `${1900 + from + i}-01-01`)
      return JSON.stringify({ ticker: 'ADBE', statement: 'Income Statement', annual: { periods, items: [{ key: 'totalRevenue', label: 'Total Revenue', values: Object.fromEntries(periods.map((p) => [p, 1])) }] } })
    }
    expect((await confirm(s, [filePart(mk(0, 40), 'a.json')])).statusCode).toBe(200)
    const before = await counts(s)
    const res = await confirm(s, [filePart(mk(60, 1), 'b.json')])
    expect([res.statusCode, res.json().code]).toEqual([409, 'financial_period_limit'])
    expect(await counts(s)).toEqual(before)
    const pv = (await preview(s, [filePart(mk(60, 1), 'b.json')])).json()
    expect(pv.errors[0].code).toBe('financial_period_limit')
  })
})

describe('financials templates', () => {
  it('TC-U-2628 need a token; give the starter tree', async () => {
    const keys = await makeKeys()
    const config = loadConfig({ ...supabaseEnv, DATABASE_URL: testDatabaseUrl })
    const handle: DbHandle = createDb(config)
    const app = await buildApp({
      config,
      db: { ping: handle.ping, db: handle.db },
      resolveIdentity: supabaseIdentityResolver({ issuer: config.supabaseAuth?.issuer ?? '', audience: 'authenticated', keys: keys.keys }),
      logStream: { write() {} },
    })
    try {
      for (const ext of ['json', 'csv']) {
        const res = await app.inject({ method: 'GET', url: `/financials/template.${ext}?statement=balance` })
        expect(res.statusCode).toBe(401)
      }
      const ok = await app.inject({ method: 'GET', url: '/financials/template.json?statement=balance', headers: bearer(await signTestToken(keys, {})) })
      expect(ok.statusCode).toBe(200)
      const file = readStatementJson(ok.body)
      expect(file.errors).toEqual([])
      expect(file.statement).toBe('balance')
      expect(file.trees[0]?.map((i) => i.key)).toContain('totalAssets')

      const csv = await app.inject({ method: 'GET', url: '/financials/template.csv?statement=income', headers: bearer(await signTestToken(keys, {})) })
      expect(csv.statusCode).toBe(200)
      expect(csv.body.startsWith('﻿key,label,parent,TTM\r\ntotalRevenue,Total Revenue,,\r\n')).toBe(true)
      const bad = await app.inject({ method: 'GET', url: '/financials/template.csv?statement=x', headers: bearer(await signTestToken(keys, {})) })
      expect(bad.statusCode).toBe(400)
    } finally {
      await app.close()
      await handle.close()
    }
  })

  it('answers the same through the mock user', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/financials/template.json' })
    expect(readStatementJson(res.body).statement).toBe('income')
  })
})
