import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mergeValues } from '@investhesis/domain'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { ADBE_NAMES, ADBE_TOTALS, BALANCE, CASH, INCOME, confirmOf, financialCounts, financialStamps, previewOf, readOf, sendParts, statementJson, threeFiles } from '../../../test/financials.ts'
import { filePart, type Part } from '../../../test/multipart.ts'
import { seedStock } from '../../../test/seed.ts'
import { uuidv7 } from '../../lib/ids.ts'

const NOW = new Date('2026-12-11T00:00:00Z')
let t: TestApp
const U = newUserId()
beforeAll(async () => {
  t = await buildTestApp(U, { now: () => NOW })
})
afterAll(() => t.cleanup())

const rows = async (sql: string, args: unknown[] = []) => (await t.handle.pool.query(sql, args)).rows
const adbe = async () => {
  await rows("delete from app.stocks where user_id = $1 and ticker = 'ADBE'", [U])
  return seedStock(t.handle, U, 'ADBE')
}
const type = (name: string, value: string): Part => ({ name, value })
const csvParts = (csv: string, statement = 'income', frequency = 'annual', extra: Part[] = [], name = 'c.csv'): Part[] => [filePart(csv, name), type('csv.0.statement', statement), type('csv.0.frequency', frequency), ...extra]
const file = (extra: Parameters<typeof statementJson>[0], name = 'f.json') => filePart(statementJson({ ticker: 'ADBE', statement: 'Income Statement', ...extra }), name)
const grid = (items: number, periods: string[], extraValues = 0) => ({
  periods,
  items: Array.from({ length: items }, (_, i) => ({ key: `k${i}`, label: `K${i}`, values: Object.fromEntries(periods.map((p, j) => [p, i + j + 1])) })).concat(
    extraValues > 0 ? [{ key: 'tail', label: 'Tail', values: Object.fromEntries(periods.slice(0, extraValues).map((p) => [p, 1])) }] : [],
  ),
})
const years = (n: number, from = 1960) => Array.from({ length: n }, (_, i) => `${from + i}-12-31`)
const issueCodes = (issues: { code: string }[]) => issues.map((i) => i.code)
type Node = { key?: string; label?: string; values: Record<string, unknown>; children?: Node[] }
type Root = { annual: { items: Node[] }; quarterly: { items: Node[] } }
const edited = (mutate: (root: Root) => void, source = INCOME) => {
  const root = JSON.parse(source) as Root
  mutate(root)
  return JSON.stringify(root)
}
const findItem = (items: Node[], key: string): Node => {
  for (const node of items) {
    if (node.key === key) return node
    const hit = node.children ? safeFind(node.children, key) : undefined
    if (hit) return hit
  }
  throw new Error(`no item ${key}`)
}
const safeFind = (items: Node[], key: string): Node | undefined => {
  try {
    return findItem(items, key)
  } catch {
    return undefined
  }
}
const incomeValue = async (s: string, frequency: 'annual' | 'quarterly', key: string, end: string | null) => {
  const block = (await readOf(t.app, s)).statements.income[frequency]
  const i = block.periods.findIndex((p: { periodEnd: string | null }) => p.periodEnd === end)
  return block.values[key]?.[i] as string | null | undefined
}

describe('financials import preview (TC-A-2665..2679)', () => {
  it('TC-A-2665 preview of each ADBE file alone', async () => {
    const s = await adbe()
    const expected = [
      ['income', 11, 598, 62],
      ['balance', 9, 890, 109],
      ['cashflow', 11, 608, 61],
    ] as const
    for (const [i, [statement, periods, values, items]] of expected.entries()) {
      const res = await previewOf(t.app, s, [threeFiles()[i] as Part])
      const f = res.json().files[0]
      expect([res.statusCode, f.statement, f.periodsAdded, f.valuesAdded, f.itemsAdded]).toEqual([200, statement, periods, values, items])
      expect(f.valuesChanged).toEqual([])
      expect(f.errors).toEqual([])
      expect(new Set(issueCodes(f.warnings)).size).toBeLessThanOrEqual(1)
      for (const w of f.warnings) expect(w.code).toBe('unknown_field')
    }
    expect((await previewOf(t.app, s, [threeFiles()[0] as Part])).json().files[0].frequencies).toEqual(['annual', 'quarterly'])
  })

  it('TC-A-2666 the three files together, in every order, add 31 periods and write nothing', async () => {
    const s = await adbe()
    const parts = threeFiles()
    const orders = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]
    for (const order of orders) {
      const res = await previewOf(t.app, s, order.map((i) => parts[i] as Part))
      expect([order.join(), res.json().totals, res.json().errors]).toEqual([order.join(), ADBE_TOTALS, []])
    }
    expect(await financialCounts(t.handle, s)).toEqual({ items: 0, periods: 0, values: 0 })
  })

  it('TC-A-2667 file counts and sizes: 1 to 3 files, not 0 or 4; 1 MB is accepted, 1 MB + 1 byte is 413', async () => {
    const s = await adbe()
    const three = threeFiles()
    for (const n of [1, 2, 3]) expect((await previewOf(t.app, s, three.slice(0, n))).statusCode).toBe(200)
    const four = await previewOf(t.app, s, [...three, filePart(INCOME, 'again.json')])
    // G-6: the files-limit error is mapped to 400 validation_failed, not a stream error or a 500.
    expect([four.statusCode, four.json().code]).toEqual([400, 'validation_failed'])
    expect((await previewOf(t.app, s, [type('scale', '1')])).statusCode).toBe(400)

    const pad = (text: string, size: number) => text + ' '.repeat(size - Buffer.byteLength(text))
    const exact = await previewOf(t.app, s, [filePart(pad(INCOME, 1_048_576), 'exact.json')])
    expect([exact.statusCode, exact.json().totals.valuesAdded]).toEqual([200, 598])
    const over = await previewOf(t.app, s, [filePart(pad(INCOME, 1_048_577), 'over.json')])
    expect([over.statusCode, over.json().code]).toEqual([413, 'file_too_large'])
    const bulky = await previewOf(t.app, s, [filePart(pad(INCOME, 1_048_576), 'a.json'), filePart(pad(BALANCE, 1_048_576), 'b.json'), filePart(pad(CASH, 1_048_576), 'c.json')])
    expect([bulky.statusCode, bulky.json().totals]).toEqual([200, ADBE_TOTALS])

    // The stock import keeps its own rule: one file read, the second is not used.
    const head = 'ticker,market,exchange,name\n'
    const stocks = await sendParts(t.app, '/imports/preview', [filePart(`${head}ZZA,US,NASDAQ,A\n`, 'a.csv'), filePart(`${head}ZZB,US,NASDAQ,B\n`, 'b.csv')])
    expect(stocks.json().fileName).toBe('a.csv')
    expect(stocks.json().rows.map((r: { ticker: string }) => r.ticker)).toEqual(['ZZA'])
  })

  it('TC-A-2668 5,000 values are accepted, 5,001 is a top-level error and blocks the confirm; null cells do not count', async () => {
    const s = await adbe()
    const at = async (items: number, tailValues: number, nulls = false) => {
      const g = grid(items, years(40), tailValues)
      if (nulls) g.items.push({ key: 'nothing', label: 'Nothing', values: Object.fromEntries(years(40).map((p) => [p, null])) } as never)
      return file({ annual: g })
    }
    const p4999 = (await previewOf(t.app, s, [await at(124, 39)])).json()
    const p5000 = (await previewOf(t.app, s, [await at(125, 0)])).json()
    const p5000n = (await previewOf(t.app, s, [await at(125, 0, true)])).json()
    const p5001 = (await previewOf(t.app, s, [await at(125, 1)])).json()

    expect([p4999.errors, p5000.errors, p5000n.errors]).toEqual([[], [], []])
    expect([p4999.totals.valuesAdded, p5000.totals.valuesAdded, p5000n.totals.valuesAdded]).toEqual([4999, 5000, 5000])
    // G-5: the code is too_many_values (top level); the count is still reported.
    expect(p5001.errors).toEqual([expect.objectContaining({ code: 'too_many_values' })])
    expect(p5001.totals.valuesAdded).toBe(5001)
    const res = await confirmOf(t.app, s, [await at(125, 1)])
    expect([res.statusCode, res.json().code]).toEqual([422, 'import_has_errors'])
    expect(await financialCounts(t.handle, s)).toEqual({ items: 0, periods: 0, values: 0 })
  })

  it('TC-A-2669 the file ticker is matched after normalising: case, a .BK suffix and - for .', async () => {
    const s = await adbe()
    const tickerOf = async (stockId: string, ticker: string | undefined) => {
      const part = filePart(statementJson({ ticker, statement: 'Income Statement', annual: { periods: ['TTM'], items: [{ key: 'a', label: 'A', values: { TTM: 1 } }] } }), 't.json')
      return (await previewOf(t.app, stockId, [part])).json().files[0].errors as { code: string; detail?: string }[]
    }
    expect(await tickerOf(s, 'ADBE')).toEqual([])
    expect(await tickerOf(s, 'adbe')).toEqual([])
    const wrong = await tickerOf(s, 'MSFT')
    expect(issueCodes(wrong)).toEqual(['ticker_mismatch'])
    expect(wrong[0]?.detail).toMatch(/MSFT.*ADBE/)
    // Pinned domain rule (normaliseFileTicker): a .BK suffix is dropped for every market, so ADBE.BK names a US ADBE too.
    expect(await tickerOf(s, 'ADBE.BK')).toEqual([])
    expect(issueCodes(await tickerOf(s, ''))).toEqual(['missing_ticker'])
    expect(issueCodes(await tickerOf(s, undefined))).toEqual(['missing_ticker'])

    const brk = await seedStock(t.handle, U, 'BRK.B')
    expect(await tickerOf(brk, 'BRK-B')).toEqual([])
    const ptt = uuidv7()
    await rows("insert into app.stocks (id, user_id, market, exchange, currency, ticker, name) values ($1, $2, 'TH', 'SET', 'THB', 'PTT', 'PTT')", [ptt, U])
    for (const ticker of ['PTT.BK', 'PTT', 'ptt.bk']) expect(await tickerOf(ptt, ticker)).toEqual([])

    const bad = await confirmOf(t.app, s, [filePart(INCOME.replace('"ADBE"', '"MSFT"'), 'm.json')])
    expect([bad.statusCode, bad.json().code]).toEqual([422, 'import_has_errors'])
  })

  it('TC-A-2670 statement errors: duplicates, unknown names, case, and CSV plus JSON for one statement', async () => {
    const s = await adbe()
    const dup = (await previewOf(t.app, s, [filePart(INCOME, 'a.json'), filePart(INCOME, 'b.json')])).json()
    expect(dup.errors).toEqual([expect.objectContaining({ code: 'duplicate_statement', file: 'b.json' })])
    const two = (await previewOf(t.app, s, [filePart(INCOME, 'i.json'), filePart(BALANCE, 'b1.json'), filePart(BALANCE, 'b2.json')])).json()
    expect(two.errors).toEqual([expect.objectContaining({ code: 'duplicate_statement', file: 'b2.json' })])

    for (const statement of ['Equity', '', undefined]) {
      const f = filePart(statementJson({ ticker: 'ADBE', statement, annual: { periods: ['TTM'], items: [{ key: 'a', label: 'A', values: { TTM: 1 } }] } }), 'e.json')
      expect([String(statement), issueCodes((await previewOf(t.app, s, [f])).json().files[0].errors)]).toEqual([String(statement), ['unknown_statement']])
    }
    // The statement name is folded: case differences are accepted.
    const lower = filePart(INCOME.replace('"Income Statement"', '"income statement"'), 'l.json')
    expect((await previewOf(t.app, s, [lower])).json().files[0]).toMatchObject({ statement: 'income', errors: [] })

    const csvSecond = [filePart('key,label,TTM\nx,y,1\n', 'x.csv'), type('csv.1.statement', 'income'), type('csv.1.frequency', 'annual')]
    const mixed = (await previewOf(t.app, s, [filePart(INCOME, 'i.json'), ...csvSecond])).json()
    expect(mixed.errors).toEqual([expect.objectContaining({ code: 'duplicate_statement', file: 'x.csv' })])
    const res = await confirmOf(t.app, s, [filePart(INCOME, 'a.json'), filePart(INCOME, 'b.json')])
    expect([res.statusCode, res.json().code, res.json().errors.length]).toEqual([422, 'import_has_errors', 1])
  })

  it('TC-A-2671 unreadable and empty files', async () => {
    const s = await adbe()
    const problem = async (parts: Part[]) => {
      const res = await previewOf(t.app, s, parts)
      return [res.statusCode, res.json().code] as const
    }
    expect(await problem([filePart('{\n "a": 1,\n  ,}', 's.json')])).toEqual([422, 'file_unreadable'])
    expect(await problem([filePart(Buffer.from([0xff, 0xfe, 0x41]), 'l.csv'), ...csvParts('').slice(1)])).toEqual([422, 'file_unreadable'])
    expect(await problem([filePart(Buffer.alloc(0), 'e.json')])).toEqual([422, 'file_empty'])
    expect(await problem([filePart('   \n ', 'w.json')])).toEqual([422, 'file_empty'])
    expect(await problem([filePart(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0]), 'p.json')])).toEqual([422, 'file_unreadable'])
    expect(await problem(csvParts('key,label,TTM\n"x,y,1\n'))).toEqual([422, 'file_unreadable'])
    const bom = await previewOf(t.app, s, csvParts('﻿key,label,TTM\nx,y,1\n'))
    expect([bom.statusCode, bom.json().totals.valuesAdded]).toEqual([200, 1])
    // A root array is not a 422 here: the file reader reports it as a file error and the import is blocked.
    const root = (await previewOf(t.app, s, [filePart('[]', 'r.json')])).json()
    expect(issueCodes(root.files[0].errors)).toEqual(['not_object'])
    expect(root.totals.valuesAdded).toBe(0)
    const text = (await previewOf(t.app, s, [filePart('{\n "a": SENTINEL-FILE-TEXT,}', 's.json')])).payload
    expect(text).not.toContain('SENTINEL-FILE-TEXT')
  })

  // F-FIN-1: a JSON syntax error names no line and column (TC-A-2671 and TC-E-2682 expect them).
  it.fails('TC-A-2671 [F-FIN-1] a JSON syntax error on line 7 column 3 answers with line and column', async () => {
    const s = await adbe()
    const res = await previewOf(t.app, s, [filePart('{\n"a": 1,\n"b": 2,\n"c": 3,\n"d": 4,\n"e": 5,\n  ,}', 's.json')])
    expect(res.statusCode).toBe(422)
    expect([res.json().line, res.json().column]).toEqual([7, 3])
  })

  it('TC-A-2672 bad numbers are one error per cell with the JSON path; a decimal string is accepted', async () => {
    const s = await adbe()
    const withCell = (value: unknown) => edited((root) => ((root.annual.items[3] as Node).values['2024-11-30'] = value))
    for (const value of ['abc', true, {}, [], '1,234', '1e5', 0.12345]) {
      const res = (await previewOf(t.app, s, [filePart(withCell(value), 'n.json')])).json()
      expect([JSON.stringify(value), res.files[0].errors]).toEqual([JSON.stringify(value), [{ code: 'bad_number', path: 'annual.items[3].values.2024-11-30' }]])
      expect(res.totals.valuesAdded).toBe(0)
    }
    const nested = edited((root) => (((root.annual.items[0] as Node).children as Node[])[0] as Node).values['2024-11-30'] = 'abc')
    expect((await previewOf(t.app, s, [filePart(nested, 'n.json')])).json().files[0].errors).toEqual([{ code: 'bad_number', path: 'annual.items[0].children[0].values.2024-11-30' }])
    // JSON numbers are read from their source text, so an exponent form is a bad number too (pinned domain rule).
    const exp = '{"ticker":"ADBE","statement":"Income Statement","annual":{"periods":["TTM"],"items":[{"key":"a","label":"A","values":{"TTM":1e5}}]}}'
    expect(issueCodes((await previewOf(t.app, s, [filePart(exp, 'e.json')])).json().files[0].errors)).toEqual(['bad_number'])
    expect((await previewOf(t.app, s, [filePart(withCell('1234.5'), 'n.json')])).json().files[0].errors).toEqual([])
    const res = await confirmOf(t.app, s, [filePart(withCell('abc'), 'n.json')])
    expect(res.statusCode).toBe(422)
  })

  it('TC-A-2673 period headers: bad dates, TTM spelling and repeats are errors with their path', async () => {
    const s = await adbe()
    const header = async (h: string) =>
      (await previewOf(t.app, s, [file({ annual: { periods: ['TTM', h], items: [{ key: 'a', label: 'A', values: { TTM: 1, [h]: 2 } }] } })])).json().files[0]
    for (const bad of ['2025-13-01', '2025-02-30', 'FY2025', 'ttm', '2025-11-30T00:00:00Z']) {
      expect([bad, (await header(bad)).errors]).toEqual([bad, [{ code: 'bad_period_header', path: 'annual.periods[1]' }]])
    }
    expect((await header('1900-01-01')).errors).toEqual([])
    expect((await header('2026-12-11')).errors).toEqual([])
    const repeated = (await previewOf(t.app, s, [file({ annual: { periods: ['TTM', 'TTM'], items: [{ key: 'a', label: 'A', values: { TTM: 1 } }] } })])).json().files[0]
    expect(repeated.errors).toEqual([{ code: 'duplicate_period', path: 'annual.periods[1]' }])
    const unlisted = (await previewOf(t.app, s, [file({ annual: { periods: ['TTM'], items: [{ key: 'a', label: 'A', values: { TTM: 1, '2020-01-01': 2 } }] } })])).json().files[0]
    expect([unlisted.errors, unlisted.warnings]).toEqual([[], [{ code: 'unlisted_period', path: 'annual.items[0].values.2020-01-01' }]])
  })

  // F-FIN-2: FR-014 bounds a period end to 1900-01-01..today, but the import never checks the dates of a file.
  it.fails('TC-A-2673 [F-FIN-2] a header of 1899-12-31 or tomorrow is a preview error', async () => {
    const s = await adbe()
    for (const h of ['1899-12-31', '2026-12-12']) {
      const res = (await previewOf(t.app, s, [file({ annual: { periods: [h], items: [{ key: 'a', label: 'A', values: { [h]: 2 } }] } })])).json()
      expect([h, res.files[0].errors.length]).toEqual([h, 1])
    }
  })

  it.fails('TC-A-2673 [F-FIN-2] confirming a file with a 1899 period is a 422, never a 500 from the database CHECK', async () => {
    const s = await adbe()
    const res = await confirmOf(t.app, s, [file({ annual: { periods: ['1899-12-31'], items: [{ key: 'a', label: 'A', values: { '1899-12-31': 2 } }] } })])
    expect(res.statusCode).toBe(422)
  })

  it('TC-A-2674 tree and field errors carry their JSON path; unknown keys are warnings', async () => {
    const s = await adbe()
    const one = async (...items: unknown[]) => (await previewOf(t.app, s, [file({ annual: { periods: ['TTM'], items } })])).json().files[0]
    expect((await one({ label: 'A', values: { TTM: 1 } })).errors).toEqual([{ code: 'missing_key', path: 'annual.items[0].key' }])
    expect((await one({ key: 'a', values: { TTM: 1 } })).errors).toEqual([{ code: 'missing_label', path: 'annual.items[0].label' }])
    expect((await one({ key: 'Total', label: 'A' })).errors).toEqual([{ code: 'bad_key', path: 'annual.items[0].key' }])
    expect((await one({ key: 'a'.repeat(121), label: 'A' })).errors).toEqual([{ code: 'bad_key', path: 'annual.items[0].key' }])
    expect((await one({ key: 'a'.repeat(120), label: 'A' })).errors).toEqual([])
    expect((await one({ key: 'a', label: 'x'.repeat(201) })).errors).toEqual([{ code: 'missing_label', path: 'annual.items[0].label' }])
    expect((await one({ key: 'a', label: 'x'.repeat(200) })).errors).toEqual([])
    expect((await one({ key: 'a', label: 'A' }, { key: 'a', label: 'A2' })).errors).toEqual([{ code: 'duplicate_line_item', path: 'annual.items[1].key' }])
    const both = (await previewOf(t.app, s, [file({ annual: { periods: ['TTM'], items: [{ key: 'a', label: 'A' }] }, quarterly: { periods: ['TTM'], items: [{ key: 'a', label: 'A' }] } })])).json().files[0]
    expect(both.errors).toEqual([])
    const unknown = await one({ key: 'a', label: 'A', zz: 1 })
    expect(unknown.errors).toEqual([])
    expect(unknown.warnings).toEqual([{ code: 'unknown_field', path: 'annual.items[0].zz' }])
    const top = (await previewOf(t.app, s, [file({ annual: { periods: ['TTM'], items: [] }, extra: { foo: 1 } })])).json().files[0]
    expect(top.warnings).toEqual([{ code: 'unknown_field', path: 'foo' }])
  })

  it('TC-A-2675 units: words set the scale, per-share and ratio items are never scaled, "dollars" is a units error', async () => {
    const s = await adbe()
    const withUnits = (units: unknown) =>
      file({
        units,
        annual: {
          periods: ['TTM'],
          items: [
            { key: 'totalRevenue', label: 'Total Revenue', values: { TTM: 25970 } },
            { key: 'dilutedEPS', label: 'Diluted EPS', values: { TTM: 16.7 } },
            { key: 'taxRateCalculated', label: 'Tax rate', values: { TTM: 0.22 } },
            { key: 'dilutedWeightedAverageSharesOutstanding', label: 'Shares', values: { TTM: 406750 } },
          ],
        },
      })
    const scales: [string, string][] = [['thousands', '25970000'], ['millions', '25970000000'], ['billions', '25970000000000'], ['units', '25970'], ['ones', '25970']]
    for (const [word, revenue] of scales) {
      await rows('delete from app.financial_periods where stock_id = $1', [s])
      expect((await confirmOf(t.app, s, [withUnits({ default: word })])).statusCode).toBe(200)
      const v = (await readOf(t.app, s)).statements.income.annual.values
      expect([word, v['totalRevenue'][0], v['dilutedEPS'][0], v['taxRateCalculated'][0]]).toEqual([word, revenue, '16.7', '0.22'])
    }
    await rows('delete from app.financial_periods where stock_id = $1', [s])
    await confirmOf(t.app, s, [withUnits({ default: 'thousands', shares: 'thousands of shares' })])
    expect((await readOf(t.app, s)).statements.income.annual.values['dilutedWeightedAverageSharesOutstanding'][0]).toBe('406750000')
    await rows('delete from app.financial_periods where stock_id = $1', [s])
    await confirmOf(t.app, s, [withUnits({ default: 'thousands', shares: 'units' })])
    expect((await readOf(t.app, s)).statements.income.annual.values['dilutedWeightedAverageSharesOutstanding'][0]).toBe('406750')
    // Pinned: only the unit words count; "shares" alone is not one, so it is a units error at units.shares.
    expect((await previewOf(t.app, s, [withUnits({ default: 'thousands', shares: 'shares' })])).json().files[0].errors).toEqual([{ code: 'bad_units', path: 'units.shares' }])

    // G-5 pinned: an unknown unit word is an error at units.default, not a warning with a fallback.
    expect((await previewOf(t.app, s, [withUnits({ default: 'dollars' })])).json().files[0].errors).toEqual([{ code: 'bad_units', path: 'units.default' }])
    // No `units`: the form scale applies (default 1,000).
    for (const [scale, revenue] of [['1', '25970'], ['1000', '25970000'], ['1000000', '25970000000']] as const) {
      await rows('delete from app.financial_periods where stock_id = $1', [s])
      await confirmOf(t.app, s, [withUnits(undefined), type('scale', scale)])
      expect([scale, (await readOf(t.app, s)).statements.income.annual.values['totalRevenue'][0]]).toEqual([scale, revenue])
    }
  })

  it('TC-A-2676 numbers stay exact end to end: no float drift, 2^53 and negative zero', async () => {
    const s = await adbe()
    const text = `{"ticker":"ADBE","statement":"Income Statement","units":{"default":"thousands"},"annual":{"periods":["TTM"],"items":[
      {"key":"totalRevenue","label":"R","values":{"TTM":8909380.86}},
      {"key":"dilutedEPS","label":"D","values":{"TTM":0.1}},
      {"key":"basicEPS","label":"B","values":{"TTM":0.2}},
      {"key":"grossProfit","label":"G","values":{"TTM":123456789012345678}},
      {"key":"costOfRevenue","label":"C","values":{"TTM":-0}}]}}`
    expect((await confirmOf(t.app, s, [filePart(text, 'x.json')])).statusCode).toBe(200)
    const v = (await readOf(t.app, s)).statements.income.annual.values
    expect([v['totalRevenue'][0], v['dilutedEPS'][0], v['basicEPS'][0], v['grossProfit'][0], v['costOfRevenue'][0]]).toEqual(['8909380860', '0.1', '0.2', '123456789012345678000', '0'])
    const sum = (await rows("select (a.value + b.value)::text s from app.financial_values a join app.financial_values b on a.period_id = b.period_id join app.financial_line_items i on i.id = a.line_item_id and i.key = 'dilutedEPS' join app.financial_line_items j on j.id = b.line_item_id and j.key = 'basicEPS' where i.stock_id = $1", [s]))[0].s
    expect(sum).toBe('0.3000')
  })

  it('TC-A-2677 CSV: a tree, a Yahoo copy, thousands separators, parentheses, M/D/YYYY headers and label matching', async () => {
    const s = await adbe()
    const cells = 'key,label,parent,TTM,2025-11-30,2024-11-30\r\ntotalRevenue,Total Revenue,,"25,970,000","(1,234)",-\r\ncostOfRevenue,Cost of Revenue,,--,,"1,234.56"\r\n'
    const parts = csvParts(cells, 'income', 'annual', [type('scale', '1000')])
    expect((await confirmOf(t.app, s, parts)).statusCode).toBe(200)
    const v = (await readOf(t.app, s)).statements.income.annual.values
    expect([v['totalRevenue'], v['costOfRevenue']]).toEqual([['25970000000', '-1234000', null], [null, null, '1234560']])

    const bad = (await previewOf(t.app, s, csvParts('key,label,TTM\r\ntotalRevenue,Total Revenue,12abc\r\n'))).json().files[0]
    expect(bad.errors).toEqual([{ code: 'bad_number', path: '', row: 2, column: 'TTM' }])

    await rows('delete from app.financial_periods where stock_id = $1', [s])
    // A label matches a stored item by case and outer spaces only; no match gets a camelCase key made from the label.
    const label = (await previewOf(t.app, s, csvParts('label,TTM\r\n  TOTAL revenue ,5\r\nSomething New (x),6\r\n'))).json()
    expect(label.totals).toMatchObject({ valuesAdded: 2, itemsAdded: 1 })
    const yahoo = (await previewOf(t.app, s, csvParts('key,label,parent,TTM\r\n,Total Revenue,,25970000\r\n'))).json()
    expect(yahoo.totals).toMatchObject({ valuesAdded: 1, itemsAdded: 0 })
    await confirmOf(t.app, s, csvParts('label,TTM\r\nSomething New (x),6\r\n'))
    expect((await readOf(t.app, s)).statements.income.items.find((i: { key: string }) => i.key === 'somethingNewX')).toMatchObject({ label: 'Something New (x)' })

    expect(await confirmOf(t.app, s, csvParts('key,label,11/30/2025,1/5/2026\r\ntotalRevenue,R,1,2\r\n', 'income', 'annual', [type('scale', '1')]))).toMatchObject({ statusCode: 200 })
    const ends = (await readOf(t.app, s)).statements.income.annual.periods.map((p: { periodEnd: string }) => p.periodEnd)
    expect(ends).toEqual([null, '2026-01-05', '2025-11-30'])
    const month13 = (await previewOf(t.app, s, csvParts('key,label,13/1/2026\r\ntotalRevenue,R,1\r\n'))).json().files[0]
    expect(month13.errors).toEqual([{ code: 'bad_period_header', path: '', row: 1, column: '13/1/2026' }])
    const twice = (await previewOf(t.app, s, csvParts('key,label,2025-11-30,11/30/2025\r\ntotalRevenue,R,1,2\r\n'))).json().files[0]
    expect(twice.errors).toEqual([{ code: 'duplicate_period', path: '', row: 1, column: '11/30/2025' }])
  })

  it('TC-A-2678 CSV form fields are validated; three CSV files with their own fields are the largest request accepted', async () => {
    const s = await adbe()
    const csv = 'key,label,TTM\nx,y,1\n'
    const fieldPath = async (parts: Part[]) => (await previewOf(t.app, s, parts)).json().errors?.map((e: { path: string }) => e.path)
    expect(await fieldPath([filePart(csv, 'c.csv'), type('csv.0.frequency', 'annual')])).toEqual(['csv.0.statement'])
    expect(await fieldPath([filePart(csv, 'c.csv'), type('csv.0.statement', 'income')])).toEqual(['csv.0.frequency'])
    expect(await fieldPath(csvParts(csv, 'income', 'annual', [type('scale', '7')]))).toEqual(['scale'])
    expect(await fieldPath(csvParts(csv, 'income', 'annual', [type('currency', 'EUR')]))).toEqual(['currency'])

    const maximal = [
      filePart(csv, 'a.csv'), type('csv.0.statement', 'income'), type('csv.0.frequency', 'annual'),
      filePart(csv, 'b.csv'), type('csv.1.statement', 'balance'), type('csv.1.frequency', 'annual'),
      filePart(csv, 'c.csv'), type('csv.2.statement', 'cashflow'), type('csv.2.frequency', 'quarterly'),
      type('scale', '1'), type('currency', 'USD'),
    ]
    const ok = await previewOf(t.app, s, maximal)
    expect([ok.statusCode, ok.json().totals.valuesAdded]).toEqual([200, 3])
    // G-10: the financials routes allow 20 text fields (the stock import allows 10); the 21st is refused.
    const flood = Array.from({ length: 21 }, (_, i) => type(`extra${i}`, '1'))
    expect((await previewOf(t.app, s, [filePart(INCOME, 'i.json'), ...flood])).statusCode).toBe(400)
  })

  it('TC-A-2679 limits met by a file: the 41st dated period, 401 items and 41 periods in one file are refused; a new TTM is not', async () => {
    const s = await adbe()
    await rows(
      `insert into app.financial_periods (user_id, stock_id, statement, frequency, period_end, currency)
       select $1, $2, 'income', 'annual', (date '1900-06-30' + (g || ' months')::interval)::date, 'USD' from generate_series(0, 39) g`,
      [U, s],
    )
    const one = (end: string) => file({ annual: { periods: [end], items: [{ key: 'totalRevenue', label: 'Total Revenue', values: { [end]: 1 } }] } })
    const over = (await previewOf(t.app, s, [one('2025-11-30')])).json()
    expect(over.errors).toEqual([expect.objectContaining({ code: 'financial_period_limit' })])
    const res = await confirmOf(t.app, s, [one('2025-11-30')])
    expect([res.statusCode, res.json().code, res.json().limit]).toEqual([409, 'financial_period_limit', 40])
    const ttm = (await previewOf(t.app, s, [file({ annual: { periods: ['TTM'], items: [{ key: 'totalRevenue', label: 'Total Revenue', values: { TTM: 1 } }] } })])).json()
    expect(ttm.errors).toEqual([])
    expect(await financialCounts(t.handle, s)).toEqual({ items: 0, periods: 40, values: 0 })

    const t2 = await adbe()
    await rows(
      `insert into app.financial_line_items (user_id, stock_id, statement, key, label, position, kind)
       select $1, $2, 'income', 'item' || g, 'x', g, 'money' from generate_series(1, 399) g`,
      [U, t2],
    )
    const twoItems = file({ annual: { periods: ['TTM'], items: [{ key: 'newA', label: 'A', values: { TTM: 1 } }, { key: 'newB', label: 'B', values: { TTM: 1 } }] } })
    expect((await previewOf(t.app, t2, [twoItems])).json().errors).toEqual([expect.objectContaining({ code: 'financial_item_limit' })])
    const full = await confirmOf(t.app, t2, [twoItems])
    expect([full.statusCode, full.json().code, full.json().limit]).toEqual([409, 'financial_item_limit', 400])
    expect((await financialCounts(t.handle, t2)).items).toBe(399)

    const t3 = await adbe()
    const many = file({ annual: grid(1, years(41)) })
    expect((await confirmOf(t.app, t3, [many])).json().code).toBe('financial_period_limit')
    expect(await financialCounts(t.handle, t3)).toEqual({ items: 0, periods: 0, values: 0 })
  })
})

describe('financials import confirm (TC-A-2680..2687)', () => {
  it('TC-A-2680 confirm of the three files writes 232 items, 31 periods and 2,096 manual values with provenance', async () => {
    const s = await adbe()

    const res = await confirmOf(t.app, s, threeFiles())

    expect([res.statusCode, res.json()]).toEqual([200, ADBE_TOTALS])
    expect(await financialCounts(t.handle, s)).toEqual({ items: 232, periods: 31, values: 2096 })
    expect(await rows("select count(*)::int n from app.financial_values v join app.financial_periods p on p.id = v.period_id where p.stock_id = $1 and v.source <> 'manual'", [s])).toEqual([{ n: 0 }])
    // Each file stamps its own provenance on the periods it writes.
    const heads = await rows('select statement, source_note, retrieved_at, currency from app.financial_periods where stock_id = $1 group by 1, 2, 3, 4 order by 1', [s])
    expect(heads).toEqual([
      { statement: 'balance', source_note: 'https://finance.yahoo.com/quote/ADBE/balance-sheet/', retrieved_at: new Date('2026-12-11T01:26:13.329Z'), currency: 'USD' },
      { statement: 'cashflow', source_note: 'https://finance.yahoo.com/quote/ADBE/cash-flow/', retrieved_at: new Date('2026-12-11T01:26:43.490Z'), currency: 'USD' },
      { statement: 'income', source_note: 'https://finance.yahoo.com/quote/ADBE/financials/', retrieved_at: new Date('2026-12-11T01:24:32.289Z'), currency: 'USD' },
    ])
    const ttms = await rows("select statement, frequency from app.financial_periods where stock_id = $1 and is_ttm order by 1, 2", [s])
    expect(ttms).toEqual([{ statement: 'cashflow', frequency: 'annual' }, { statement: 'cashflow', frequency: 'quarterly' }, { statement: 'income', frequency: 'annual' }, { statement: 'income', frequency: 'quarterly' }])
    const kinds = await rows("select key, kind from app.financial_line_items where stock_id = $1 and key in ('totalRevenue','dilutedEPS','taxRateCalculated','dilutedWeightedAverageSharesOutstanding')", [s])
    expect(Object.fromEntries(kinds.map((r) => [r.key, r.kind]))).toEqual({ totalRevenue: 'money', dilutedEPS: 'perShare', taxRateCalculated: 'ratio', dilutedWeightedAverageSharesOutstanding: 'shares' })
    const positions = await rows("select statement, parent_key, array_agg(position order by position) p from app.financial_line_items where stock_id = $1 group by 1, 2", [s])
    for (const r of positions) expect(r.p).toEqual(r.p.map((_: number, i: number) => i))
    expect((await readOf(t.app, s)).statements.income.items[1]).toMatchObject({ key: 'businessRevenue', parent: 'totalRevenue' })
  })

  it('TC-A-2681 re-importing the same files changes nothing, not even an updated_at', async () => {
    const s = await adbe()
    await confirmOf(t.app, s, threeFiles())
    const before = await financialStamps(t.handle, s)

    const pv = (await previewOf(t.app, s, threeFiles())).json()
    const again = await confirmOf(t.app, s, threeFiles())

    expect(pv.totals).toEqual({ periodsAdded: 0, valuesAdded: 0, valuesChanged: 0, itemsAdded: 0 })
    expect(pv.files.reduce((n: number, f: { valuesUnchanged: number }) => n + f.valuesUnchanged, 0)).toBe(2096)
    expect(pv.files.flatMap((f: { valuesChanged: unknown[] }) => f.valuesChanged)).toEqual([])
    expect(again.statusCode).toBe(200)
    expect(await financialStamps(t.handle, s)).toEqual(before)
    expect(await financialCounts(t.handle, s)).toEqual({ items: 232, periods: 31, values: 2096 })
  })

  it('TC-A-2682 a changed value is listed and written; a null, an absent key and an unchanged value are left alone; a new item is added', async () => {
    const s = await adbe()
    await confirmOf(t.app, s, [filePart(INCOME, 'i.json')])
    const originalCost = await incomeValue(s, 'annual', 'costOfRevenue', '2023-11-30')
    const originalSga = await incomeValue(s, 'annual', 'sellingGeneralAndAdministrativeExpenses', '2022-11-30')
    const next = edited((root) => {
      findItem(root.annual.items, 'totalOperatingProfitLoss').values['2024-11-30'] = 6741000
      findItem(root.annual.items, 'costOfRevenue').values['2023-11-30'] = null
      delete findItem(root.annual.items, 'sellingGeneralAndAdministrativeExpenses').values['2022-11-30']
      root.annual.items.push({ key: 'extraItem', label: 'Extra Item', values: { '2025-11-30': 5 } })
    })

    const pv = (await previewOf(t.app, s, [filePart(next, 'i.json')])).json().files[0]

    expect(pv.valuesChangedCount).toBe(1)
    expect(pv.valuesChanged).toEqual([{ frequency: 'annual', period: '2024-11-30', key: 'totalOperatingProfitLoss', label: expect.any(String), from: '7741000000', to: '6741000000', fromSource: 'manual' }])
    expect([pv.valuesAdded, pv.itemsAdded]).toEqual([1, 1])
    expect((await confirmOf(t.app, s, [filePart(next, 'i.json')])).statusCode).toBe(200)
    expect(await incomeValue(s, 'annual', 'totalOperatingProfitLoss', '2024-11-30')).toBe('6741000000')
    expect(await incomeValue(s, 'annual', 'costOfRevenue', '2023-11-30')).toBe(originalCost)
    expect(await incomeValue(s, 'annual', 'sellingGeneralAndAdministrativeExpenses', '2022-11-30')).toBe(originalSga)
    expect(await incomeValue(s, 'annual', 'extraItem', '2025-11-30')).toBe('5000')
    const items = (await readOf(t.app, s)).statements.income.items
    expect(items.at(-1)).toMatchObject({ key: 'extraItem', parent: null })
  })

  it('TC-A-2682 the preview lists at most 200 changed values and counts them all', async () => {
    const s = await adbe()
    await confirmOf(t.app, s, [filePart(INCOME, 'i.json')])
    let changes = 0
    const next = edited((root) => {
      const bump = (items: Node[]) => {
        for (const node of items) {
          for (const k of Object.keys(node.values ?? {})) {
            if (k !== 'TTM' && typeof node.values[k] === 'number') {
              node.values[k] = (node.values[k] as number) + 1
              changes++
            }
          }
          if (node.children) bump(node.children)
        }
      }
      bump(root.annual.items)
      bump(root.quarterly.items)
    })
    expect(changes).toBeGreaterThan(250)
    const pv = (await previewOf(t.app, s, [filePart(next, 'i.json')])).json()
    expect(pv.files[0].valuesChanged).toHaveLength(200)
    expect([pv.files[0].valuesChangedCount, pv.totals.valuesChanged]).toEqual([changes, changes])
  })

  it('TC-A-2683 the TTM is replaced as a whole, kept when the file has none, not counted against 40; a balance TTM is stored', async () => {
    const s = await adbe()
    const post = (b: object) => t.app.inject({ method: 'POST', url: `/stocks/${s}/financials/periods`, payload: { statement: 'income', frequency: 'annual', ttm: true, periodEnd: null, ...b } })
    expect((await post({ values: { totalRevenue: '5', costOfRevenue: '3' } })).statusCode).toBe(201)

    const replace = file({ annual: { periods: ['TTM'], items: [{ key: 'totalRevenue', label: 'Total Revenue', values: { TTM: 1 } }] } })
    const pv = (await previewOf(t.app, s, [replace])).json().files[0]
    expect([pv.ttmReplaced, pv.periodsAdded]).toEqual([1, 0])
    await confirmOf(t.app, s, [replace])
    // G-5 pinned: the new TTM replaces the old one as a whole, so costOfRevenue is gone.
    expect([await incomeValue(s, 'annual', 'totalRevenue', null), await incomeValue(s, 'annual', 'costOfRevenue', null)]).toEqual(['1000', undefined])

    const noTtm = file({ annual: { periods: ['2025-11-30'], items: [{ key: 'totalRevenue', label: 'Total Revenue', values: { '2025-11-30': 2 } }] } })
    expect((await previewOf(t.app, s, [noTtm])).json().files[0].ttmReplaced).toBe(0)
    await confirmOf(t.app, s, [noTtm])
    expect(await incomeValue(s, 'annual', 'totalRevenue', null)).toBe('1000')

    await rows(
      `insert into app.financial_periods (user_id, stock_id, statement, frequency, period_end, currency)
       select $1, $2, 'income', 'annual', (date '1900-06-30' + (g || ' months')::interval)::date, 'USD' from generate_series(0, 38) g`,
      [U, s],
    )
    expect((await confirmOf(t.app, s, [replace])).statusCode).toBe(200)

    const balanceTtm = filePart(statementJson({ ticker: 'ADBE', statement: 'Balance Sheet', annual: { periods: ['TTM', '2025-11-30'], items: [{ key: 'totalAssets', label: 'Total Assets', values: { TTM: 9, '2025-11-30': 8 } }] } }), 'b.json')
    expect((await confirmOf(t.app, s, [balanceTtm])).statusCode).toBe(200)
    const balance = (await readOf(t.app, s)).statements.balance.annual
    expect(balance.periods.map((p: { ttm: boolean }) => p.ttm)).toEqual([true, false])
  })

  it('TC-A-2684 a provider value is rewritten as manual by a file (same value: unchanged; other value: changed from provider); the CHECK refuses other sources', async () => {
    const s = await adbe()
    await confirmOf(t.app, s, [filePart(INCOME, 'i.json')])
    const idOf = async (key: string) => (await rows('select id from app.financial_line_items where stock_id = $1 and statement = $2 and key = $3', [s, 'income', key]))[0].id as string
    const period = (await rows("select id from app.financial_periods where stock_id = $1 and statement = 'income' and frequency = 'annual' and period_end = '2025-11-30'", [s]))[0].id as string
    const markProvider = async (key: string) => rows("update app.financial_values set source = 'provider' where period_id = $1 and line_item_id = $2", [period, await idOf(key)])
    await markProvider('totalRevenue')
    await markProvider('costOfRevenue')
    const next = edited((root) => (findItem(root.annual.items, 'costOfRevenue').values['2025-11-30'] = -2552000))

    const pv = (await previewOf(t.app, s, [filePart(next, 'i.json')])).json().files[0]

    expect(pv.valuesChanged).toEqual([expect.objectContaining({ key: 'costOfRevenue', fromSource: 'provider', from: '-2551000000', to: '-2552000000' })])
    // G-4 pinned: an identical value over a provider one is "unchanged" in the preview but is still rewritten as manual.
    await confirmOf(t.app, s, [filePart(next, 'i.json')])
    const sources = await rows('select i.key, v.source from app.financial_values v join app.financial_line_items i on i.id = v.line_item_id where v.period_id = $1 and i.key in ($2, $3) order by 1', [period, 'costOfRevenue', 'totalRevenue'])
    expect(sources).toEqual([{ key: 'costOfRevenue', source: 'manual' }, { key: 'totalRevenue', source: 'manual' }])
    await expect(rows("update app.financial_values set source = 'x' where period_id = $1", [period])).rejects.toMatchObject({ code: '23514' })
    // The manual-wins rule of a future provider write is the domain's mergeValues; the repository writes what it is given.
    expect(mergeValues({ a: { value: '1', source: 'manual' } }, { a: '2' }, 'provider')).toEqual({ a: { value: '1', source: 'manual' } })
  })

  it('TC-A-2685 tree merge: file order and parents win, new keys follow their previous sibling, stored extras stay after the file items, the annual tree wins', async () => {
    const s = await adbe()
    const v = { TTM: 1 }
    const first = file({ annual: { periods: ['TTM'], items: [{ key: 'a', label: 'A', values: v }, { key: 'b', label: 'B', values: v, children: [{ key: 'b1', label: 'B1', values: v }] }, { key: 'c', label: 'C', values: v }] } })
    await confirmOf(t.app, s, [first])
    const second = file({
      annual: {
        periods: ['TTM'],
        items: [{ key: 'a', label: 'A', values: v, children: [{ key: 'y', label: 'Y', values: v }] }, { key: 'x', label: 'X', values: v }, { key: 'c', label: 'C new', values: v }, { key: 'b', label: 'B', values: v }, { key: 'b1', label: 'B1', values: v }],
      },
      quarterly: { periods: ['TTM'], items: [{ key: 'c', label: 'C', values: v }, { key: 'b1', label: 'B1', values: v, children: [{ key: 'zz', label: 'ZZ', values: v }] }] },
    })

    expect((await confirmOf(t.app, s, [second])).statusCode).toBe(200)

    const items = (await readOf(t.app, s)).statements.income.items as { key: string; label: string; parent: string | null }[]
    expect(items.map((i) => [i.key, i.parent])).toEqual([['a', null], ['y', 'a'], ['x', null], ['c', null], ['b', null], ['b1', null], ['zz', 'b1']])
    expect(items.find((i) => i.key === 'c')?.label).toBe('C new')
    const positions = await rows("select parent_key, array_agg(position order by position) p from app.financial_line_items where stock_id = $1 group by 1", [s])
    for (const r of positions) expect(r.p).toEqual(r.p.map((_: number, i: number) => i))
  })

  it('TC-A-2686 cycles, self parents and unknown parents are errors; a 7-level chain is accepted', async () => {
    const s = await adbe()
    const code = async (csv: string) => {
      const pv = (await previewOf(t.app, s, csvParts(csv))).json()
      const res = await confirmOf(t.app, s, csvParts(csv))
      return [issueCodes(pv.files[0].errors), res.statusCode, res.json().code] as const
    }
    expect(await code('key,label,parent,TTM\na,A,b,1\nb,B,a,2\n')).toEqual([['tree_cycle'], 422, 'import_has_errors'])
    expect(await code('key,label,parent,TTM\na,A,a,1\n')).toEqual([['tree_cycle'], 422, 'import_has_errors'])
    expect(await code('key,label,parent,TTM\na,A,zzz,1\n')).toEqual([['unknown_parent'], 422, 'import_has_errors'])
    expect(await financialCounts(t.handle, s)).toEqual({ items: 0, periods: 0, values: 0 })

    await confirmOf(t.app, s, csvParts('key,label,parent,TTM\np,P,,1\nq,Q,p,1\n'))
    const stored = await code('key,label,parent,TTM\np,P,q,1\n')
    expect(stored[0]).toEqual(['tree_cycle'])
    const chain = ['l0', 'l1', 'l2', 'l3', 'l4', 'l5', 'l6'].map((k, i, all) => `${k},${k.toUpperCase()},${all[i - 1] ?? ''},1`).join('\n')
    const ok = await confirmOf(t.app, s, csvParts(`key,label,parent,TTM\n${chain}\n`, 'balance'))
    expect(ok.statusCode).toBe(200)
  })

  it('TC-A-2687 stored items missing from the file stay; a file with one frequency leaves the other alone', async () => {
    const s = await adbe()
    await confirmOf(t.app, s, [filePart(INCOME, 'i.json')])
    const quarterlyBefore = (await readOf(t.app, s)).statements.income.quarterly
    expect(quarterlyBefore.values['otherInvestmentIncome']).toBeDefined()
    expect((await readOf(t.app, s)).statements.income.annual.values['otherInvestmentIncome']).toBeUndefined()

    const legacy = file({ annual: { periods: ['2025-11-30'], items: [{ key: 'legacyItem', label: 'Legacy', values: { '2025-11-30': 1 } }, { key: 'totalRevenue', label: 'Total Revenue', values: { '2025-11-30': 23769 } }] } })
    expect((await confirmOf(t.app, s, [legacy])).statusCode).toBe(200)
    const only = file({ annual: { periods: ['2025-11-30'], items: [{ key: 'totalRevenue', label: 'Total Revenue', values: { '2025-11-30': 23769 } }] } })
    await confirmOf(t.app, s, [only])
    const body = await readOf(t.app, s)
    const keys = body.statements.income.items.map((i: { key: string }) => i.key)
    expect(keys.indexOf('legacyItem')).toBeGreaterThan(keys.indexOf('totalRevenue'))
    expect(keys).toContain('otherInvestmentIncome')
    expect(body.statements.income.quarterly).toEqual(quarterlyBefore)
    const quarterlyOnly = file({ quarterly: { periods: ['2026-08-31'], items: [{ key: 'totalRevenue', label: 'Total Revenue', values: { '2026-08-31': 1 } }] } })
    const pv = (await previewOf(t.app, s, [quarterlyOnly])).json().files[0]
    expect(pv.frequencies).toEqual(['quarterly'])
    expect(pv.periodsAdded).toBe(0)
  })
})

describe('financials import file names', () => {
  it('uploads are not written anywhere: the ADBE names are only echoed in the preview', async () => {
    const s = await adbe()
    const pv = (await previewOf(t.app, s, threeFiles())).json()
    expect(pv.files.map((f: { name: string }) => f.name)).toEqual([...ADBE_NAMES])
  })
})

export type { FastifyInstance }
