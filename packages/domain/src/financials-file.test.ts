/* oxlint-disable typescript/no-non-null-assertion */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { BackupV10, Backup } from './export.ts'
import { keyFromLabel, readStatementCsv, readStatementJson } from './financials-file.ts'

const read = (name: string) => readFileSync(new URL(`./fixtures/financials/${name}`, import.meta.url), 'utf8')
const INCOME = read('ADBE_income_statement.json')
const BALANCE = read('ADBE_balance_sheet.json')
const CASHFLOW = read('ADBE_cash_flow.json')

const tally = (text: string) => {
  const file = readStatementJson(text)
  const keys = new Set(file.trees.flat().map((i) => i.key))
  const values = Object.values(file.frequencies).reduce(
    (n, f) => n + (f?.periods ?? []).reduce((m, p) => m + Object.keys(p.values).length, 0),
    0,
  )
  const periods = (f: 'annual' | 'quarterly') => file.frequencies[f]?.periods.length
  return { file, items: keys.size, values, annual: periods('annual'), quarterly: periods('quarterly') }
}
// oxlint-disable-next-line no-explicit-any
const mutate = (fn: (j: any) => void) => {
  const j = JSON.parse(INCOME)
  fn(j)
  return readStatementJson(JSON.stringify(j))
}

describe('financials file readers', () => {
  it('TC-U-2610: the three ADBE files read whole', () => {
    const income = tally(INCOME)
    expect([income.items, income.annual, income.quarterly, income.values]).toEqual([62, 5, 6, 598])
    const balance = tally(BALANCE)
    expect([balance.items, balance.annual, balance.quarterly, balance.values]).toEqual([109, 4, 5, 890])
    expect(balance.file.frequencies.annual?.periods.some((p) => p.ttm)).toBe(false)
    expect(balance.file.frequencies.quarterly?.periods.some((p) => p.ttm)).toBe(false)
    const cash = tally(CASHFLOW)
    expect([cash.items, cash.annual, cash.quarterly, cash.values]).toEqual([61, 5, 6, 608])
    for (const t of [income, balance, cash]) {
      expect(t.file.errors).toEqual([])
      expect(t.file.provenance.source).toMatch(/^https:\/\/finance\.yahoo\.com\//)
      expect(t.file.provenance.retrievedAt).toMatch(/^2026-12-11T/)
      expect(t.file.ticker).toBe('ADBE')
    }
    expect([income.file.statement, balance.file.statement, cash.file.statement]).toEqual(['income', 'balance', 'cashflow'])
  })

  it('TC-U-2611: units and exact scaling', () => {
    const { frequencies } = readStatementJson(INCOME)
    const annual = frequencies.annual!.periods
    const ttm = annual.find((p) => p.ttm)!
    expect(ttm.values.totalRevenue).toBe('25970000000')
    expect(ttm.values.normalizedIncome).toBe('8909380860')
    expect(ttm.values.taxRateCalculated).toBe('0.22')
    expect(ttm.values.dilutedWeightedAverageSharesOutstanding).toBe('406750000')
    expect(annual.find((p) => p.periodEnd === '2025-11-30')!.values.dilutedEPS).toBe('16.7')
  })

  it('TC-U-2612: section headers and nulls', () => {
    const { frequencies } = readStatementJson(BALANCE)
    const annual = frequencies.annual!
    const header = annual.items.find((i) => i.key === 'balanceSheetSupplemental')
    expect(header).toBeDefined()
    expect(annual.periods.some((p) => 'balanceSheetSupplemental' in p.values)).toBe(false)
    const y25 = annual.periods.find((p) => p.periodEnd === '2025-11-30')!
    expect('availableForSaleSecuritiesCurrent' in y25.values).toBe(false)
    expect(annual.items.some((i) => i.key === 'otherPropertyPlantAndEquipment')).toBe(false)
    const quarterly = frequencies.quarterly!
    expect(quarterly.items.some((i) => i.key === 'otherPropertyPlantAndEquipment')).toBe(true)
    expect(quarterly.periods.some((p) => 'otherPropertyPlantAndEquipment' in p.values)).toBe(true)
  })

  it('TC-U-2613: file errors carry their path', () => {
    expect(mutate((j) => (j.statement = 'Equity')).errors).toContainEqual({ code: 'unknown_statement', path: 'statement' })
    expect(mutate((j) => (j.annual.periods[1] = 'FY25')).errors).toContainEqual({
      code: 'bad_period_header',
      path: 'annual.periods[1]',
    })
    expect(mutate((j) => (j.annual.items[0].values['2024-11-30'] = '12,3a')).errors).toEqual([
      { code: 'bad_number', path: 'annual.items[0].values.2024-11-30' },
    ])
    const dup = mutate((j) => j.annual.items.push({ key: j.annual.items[0].key, label: 'again' }))
    expect(dup.errors.map((e) => e.code)).toEqual(['duplicate_line_item'])
    expect(dup.errors[0]?.path).toMatch(/^annual\.items\[\d+\]\.key$/)
  })

  it('reads numbers from source text, accepts decimal strings and refuses exponents', () => {
    const j = JSON.parse(INCOME)
    j.annual.items[0].values['2024-11-30'] = '1234.5'
    expect(readStatementJson(JSON.stringify(j)).errors).toEqual([])
    const raw = INCOME.replace('"TTM": 25970000,', '"TTM": 1e5,')
    expect(readStatementJson(raw).errors[0]).toEqual({ code: 'bad_number', path: 'annual.items[0].values.TTM' })
    const big = INCOME.replace('"TTM": 25970000,', '"TTM": 0.1234567,')
    expect(readStatementJson(big).errors[0]?.code).toBe('bad_number')
    const nested = mutate((jj) => (jj.annual.items[0].children[0].values['2024-11-30'] = true))
    expect(nested.errors[0]?.path).toBe('annual.items[0].children[0].values.2024-11-30')
  })

  it('reports structural problems and warnings', () => {
    expect(readStatementJson('{nope').errors[0]?.code).toBe('invalid_json')
    expect(readStatementJson('[]').errors[0]?.code).toBe('not_object')
    expect(readStatementJson('{"statement":"Income Statement","ticker":"A"}').errors.map((e) => e.code)).toEqual(['no_data'])
    const w = mutate((j) => {
      j.extra = 1
      j.annual.items[0].colour = 'red'
      j.annual.items[0].values['1999-12-31'] = 5
      j.annual.zzz = 1
    })
    expect(w.errors).toEqual([])
    expect(w.warnings).toEqual(
      expect.arrayContaining([
        { code: 'unknown_field', path: 'extra' },
        { code: 'unknown_field', path: 'annual.items[0].colour' },
        { code: 'unknown_field', path: 'annual.zzz' },
        { code: 'unlisted_period', path: 'annual.items[0].values.1999-12-31' },
      ]),
    )
    // oxlint-disable-next-line no-explicit-any
    const codes = (fn: (j: any) => void) => mutate(fn).errors.map((e) => e.code)
    expect(codes((j) => delete j.ticker)).toContain('missing_ticker')
    expect(codes((j) => (j.source = 5))).toContain('bad_provenance')
    expect(codes((j) => (j.retrievedAt = 'yesterday'))).toContain('bad_provenance')
    expect(codes((j) => (j.units = 'k'))).toEqual(['bad_units'])
    expect(codes((j) => (j.units = { default: 'furlongs' }))).toEqual(['bad_units'])
    expect(codes((j) => (j.units = { default: 'millions', shares: 'cubits' }))).toEqual(['bad_units'])
    expect(codes((j) => (j.annual = 4))).toContain('bad_frequency')
    expect(codes((j) => (j.annual = { periods: 'x', items: [] }))).toContain('bad_frequency')
    expect(codes((j) => j.annual.periods.push('TTM'))).toEqual(['duplicate_period'])
    expect(codes((j) => (j.annual.items[0] = 7))).toEqual(['bad_item'])
    expect(codes((j) => delete j.annual.items[0].key)).toEqual(['missing_key'])
    expect(codes((j) => (j.annual.items[0].key = 'Bad Key'))).toEqual(['bad_key'])
    expect(codes((j) => (j.annual.items[0].label = ''))).toEqual(['missing_label'])
    expect(codes((j) => (j.annual.items[0].values = 5))).toEqual(['bad_values'])
    expect(codes((j) => (j.annual.items[0].children = 5))).toEqual(['bad_item'])
  })

  it('applies the unit words and the caller scale when units is absent', () => {
    const j = JSON.parse(INCOME)
    j.units = { default: 'Millions of dollars', shares: 'units' }
    const f = readStatementJson(JSON.stringify(j))
    const ttm = f.frequencies.annual!.periods[0]!
    expect(ttm.values.totalRevenue).toBe('25970000000000')
    expect(ttm.values.dilutedWeightedAverageSharesOutstanding).toBe('406750')
    delete j.units
    const plain = (scale?: number) =>
      readStatementJson(JSON.stringify(j), scale === undefined ? {} : { scale }).frequencies.annual!.periods[0]!.values
    expect(plain().totalRevenue).toBe('25970000000')
    expect(plain(1).totalRevenue).toBe('25970000')
    expect(plain(1).dilutedWeightedAverageSharesOutstanding).toBe('406750')
  })

  it('TC-U-2614: CSV with a tree and Yahoo copy', () => {
    const rows = [
      ['key', 'label', 'parent', 'TTM', '11/30/2025'],
      ['totalRevenue', 'Total Revenue', '', '25,970,000', '23,769,000'],
      ['', 'Business Revenue', 'totalRevenue', '25970000', '23769000'],
      ['', 'Cost of Revenue', '', '(2,791,000)', '--'],
    ]
    const f = readStatementCsv(rows, { statement: 'income', frequency: 'annual', scale: 1000 })
    expect(f.errors).toEqual([])
    const annual = f.frequencies.annual!
    expect(annual.periods.map((p) => p.periodEnd)).toEqual([null, '2025-11-30'])
    expect(annual.periods[0]!.ttm).toBe(true)
    expect(annual.items.find((i) => i.key === 'businessRevenue')?.parent).toBe('totalRevenue')
    expect(annual.items.map((i) => i.key)).toEqual(['totalRevenue', 'businessRevenue', 'costOfRevenue'])
    expect(annual.periods[0]!.values.costOfRevenue).toBe('-2791000000')
    expect('costOfRevenue' in annual.periods[1]!.values).toBe(false)
    expect(annual.periods[1]!.values.totalRevenue).toBe('23769000000')
    expect(f.trees).toEqual([annual.items])
  })

  it('reads CSV cells, headers and labels with row and column errors', () => {
    const opts = { statement: 'income', frequency: 'quarterly', scale: 1 } as const
    const bad = readStatementCsv(
      [
        ['﻿key', 'label', 'parent', 'TTM', 'FY25', '2025-02-30', 'TTM'],
        ['a', 'A', '', '1'],
      ],
      opts,
    )
    expect(bad.errors).toEqual([
      { code: 'bad_period_header', path: '', row: 1, column: 'FY25' },
      { code: 'bad_period_header', path: '', row: 1, column: '2025-02-30' },
      { code: 'duplicate_period', path: '', row: 1, column: 'TTM' },
    ])
    expect(readStatementCsv([], opts).errors[0]?.code).toBe('no_data')
    expect(readStatementCsv([['foo', 'TTM']], opts).errors[0]).toEqual({ code: 'missing_columns', path: '', row: 1, column: 'label' })

    const f = readStatementCsv(
      [
        ['key', 'label', 'parent', '2025-11-30', '3/1/2025', 'TTM'],
        ['dilutedEPS', 'Diluted EPS', '', '16.70', '-', '1,2a'],
        ['', '', '', '', '', ''],
        ['', '', '', '1', '', ''],
        ['Bad Key', 'X', '', '', '', ''],
        ['x', '', '', '', '', ''],
        ['dilutedEPS', 'Again', '', '', '', ''],
        ['', 'Revenue Detail', 'Diluted EPS', '(5)', '1.5', ''],
        ['', '99 problems', '', '', '', ''],
        ['big', 'Big', '', '9'.repeat(30), '', ''],
        ['sec', 'Section', 'dilutedEPS', '', '', ''],
      ],
      opts,
    )
    expect(f.errors.map((e) => [e.code, e.row, e.column])).toEqual([
      ['bad_number', 2, 'TTM'],
      ['missing_key', 4, 'key'],
      ['bad_key', 5, 'key'],
      ['missing_label', 6, 'label'],
      ['duplicate_line_item', 7, 'key'],
      ['bad_key', 9, 'label'],
      ['bad_number', 10, '2025-11-30'],
    ])
    const items = f.frequencies.quarterly!.items
    expect(items.find((i) => i.key === 'revenueDetail')?.parent).toBe('dilutedEPS')
    const p = f.frequencies.quarterly!.periods
    expect(p[0]!.values.dilutedEPS).toBe('16.7')
    expect(p[0]!.values.revenueDetail).toBe('-5')
    expect(p[1]!.periodEnd).toBe('2025-03-01')
  })

  it('matches key-less CSV rows to stored items before the starter tree', () => {
    const f = readStatementCsv(
      [
        ['label', 'TTM'],
        ['Sales Detail', '5'],
        ['Total Revenue', '6'],
      ],
      {
        statement: 'income',
        frequency: 'annual',
        scale: 1,
        known: [{ key: 'salesDetailX', label: 'sales detail', parent: 'totalRevenue' }],
      },
    )
    expect(f.errors).toEqual([])
    expect(f.frequencies.annual!.items.map((i) => [i.key, i.parent])).toEqual([
      ['salesDetailX', 'totalRevenue'],
      ['totalRevenue', null],
    ])
    expect(keyFromLabel('Income Statement, Supplemental')).toBe('incomeStatementSupplemental')
    expect(keyFromLabel('1st')).toBeNull()
  })
})

describe('backup v10', () => {
  const id = '11111111-1111-4111-8111-111111111111'
  const at = '2026-12-11T01:00:00.000Z'
  const period = {
    id,
    stockId: id,
    statement: 'income',
    frequency: 'annual',
    ttm: false,
    periodEnd: '2025-11-30',
    currency: 'USD',
    fiscalLabel: null,
    sourceNote: null,
    retrievedAt: at,
    createdAt: at,
    updatedAt: at,
    values: { totalRevenue: { value: '23769000000', source: 'manual' } },
  }
  const item = { stockId: id, statement: 'income', key: 'totalRevenue', label: 'Total Revenue', parentKey: null, position: 0, kind: 'money' }
  const empty = {
    formatVersion: 10,
    exportedAt: at,
    stocks: [],
    lists: [],
    settings: { concentrationThreshold: 40, usdThbRate: null, usdThbRateUpdatedAt: null, language: null, theme: null },
  }

  it('TC-U-2615: parses financials and rejects an unknown key at its path', () => {
    expect(Backup.shape.financials).toBe(BackupV10.shape.financials)
    const parsed = BackupV10.safeParse({ ...empty, financials: { lineItems: [item], periods: [period] } })
    const issues = parsed.error?.issues.map((i) => i.path.join('.')) ?? []
    expect(issues.filter((p) => p.startsWith('financials'))).toEqual([])
    const extra = BackupV10.safeParse({ ...empty, financials: { lineItems: [item], periods: [{ ...period, userId: 'x' }] } })
    expect(extra.error?.issues.map((i) => i.path)).toContainEqual(['financials', 'periods', 0, 'userId'])
    const badValue = BackupV10.safeParse({
      ...empty,
      financials: { lineItems: [], periods: [{ ...period, values: { totalRevenue: { value: '1e5', source: 'manual' } } }] },
    })
    expect(badValue.error?.issues.map((i) => i.path)).toContainEqual(['financials', 'periods', 0, 'values', 'totalRevenue', 'value'])
    expect(BackupV10.safeParse({ ...empty, formatVersion: 9, financials: { lineItems: [], periods: [] } }).success).toBe(false)
    expect(BackupV10.safeParse(empty).success).toBe(false)
  })
})
