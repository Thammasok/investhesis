import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  STARTER_TREES,
  canonicalValue,
  fileTickerMatches,
  financialPeriodInput,
  financialPeriodPatch,
  isIsoInstant,
  kindOfKey,
  marginsOf,
  mergeTree,
  mergeValues,
  normaliseFileTicker,
  parseSignedDecimal,
  scaleValue,
  type TreeItem,
} from './financials.ts'
import { MESSAGES } from './messages.ts'

const fixture = (name: string) =>
  JSON.parse(readFileSync(new URL(`./fixtures/financials/${name}`, import.meta.url), 'utf8')) as {
    annual: { items: FileItem[] }
    quarterly: { items: FileItem[] }
  }
type FileItem = { key: string; label: string; children?: FileItem[] }
const FILES = ['ADBE_income_statement.json', 'ADBE_balance_sheet.json', 'ADBE_cash_flow.json']
const allKeys = () => {
  const keys = new Set<string>()
  const walk = (items: FileItem[]) => {
    for (const i of items) {
      keys.add(i.key)
      if (i.children) walk(i.children)
    }
  }
  for (const f of FILES) {
    const file = fixture(f)
    walk(file.annual.items)
    walk(file.quarterly.items)
  }
  return keys
}

const TODAY = '2026-12-11'
const input = financialPeriodInput({ today: TODAY })
const patch = financialPeriodPatch({ today: TODAY })
const base = { statement: 'income', frequency: 'annual', ttm: false, periodEnd: '2025-11-30', values: {} }
const issuesOf = (r: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
  (r.error?.issues ?? []).map((i) => ({ path: i.path.join('.'), message: i.message }))

describe('kinds', () => {
  it('TC-U-2600 classifies the keys of the ADBE files', () => {
    expect(kindOfKey('dilutedEPS')).toBe('perShare')
    expect(kindOfKey('basicEPSFromContinuingOperations')).toBe('perShare')
    expect(kindOfKey('dilutedWeightedAverageSharesOutstanding')).toBe('shares')
    expect(kindOfKey('ordinarySharesNumber')).toBe('shares')
    expect(kindOfKey('commonSharesOutstanding')).toBe('shares')
    expect(kindOfKey('reportedEffectiveTaxRate')).toBe('ratio')
    expect(kindOfKey('taxRateCalculated')).toBe('ratio')
    expect(kindOfKey('freeCashFlowToCashFlowFromOperatingActivities')).toBe('ratio')
    expect(kindOfKey('totalRevenue')).toBe('money')
    expect(kindOfKey('capitalExpenditureCalculated')).toBe('money')
    expect(kindOfKey('effectOfExchangeRateChanges')).toBe('money')
    expect(kindOfKey('somethingRate')).toBe('ratio')

    const kinds: Record<string, string[]> = {}
    for (const key of allKeys()) (kinds[kindOfKey(key)] ??= []).push(key)
    expect(kinds.perShare?.sort()).toEqual([
      'basicEPS',
      'basicEPSFromContinuingOperations',
      'dilutedEPS',
      'dilutedEPSFromContinuingOperations',
      'reportedNormalizedDilutedEPS',
    ])
    expect(kinds.shares?.sort()).toEqual([
      'basicWeightedAverageSharesOutstanding',
      'commonSharesOutstanding',
      'dilutedWeightedAverageSharesOutstanding',
      'ordinarySharesNumber',
    ])
    expect(kinds.ratio?.sort()).toEqual([
      'freeCashFlowToCashFlowFromOperatingActivities',
      'reportedEffectiveTaxRate',
      'taxRateCalculated',
    ])
    expect(allKeys().size).toBe(232)
  })

  it('TC-U-2600 the starter trees are the files top-level rows without the section headers', () => {
    const tops = FILES.map((f) => fixture(f).annual.items.map((i) => i.key).filter((k) => !k.endsWith('Supplemental')))
    expect(STARTER_TREES.income.map((i) => i.key)).toEqual(tops[0])
    expect(STARTER_TREES.balance.map((i) => i.key)).toEqual(tops[1])
    expect(STARTER_TREES.cashflow.map((i) => i.key)).toEqual(tops[2])
    const labels = new Map<string, string>()
    for (const f of FILES) for (const i of fixture(f).annual.items) labels.set(i.key, i.label)
    for (const tree of Object.values(STARTER_TREES)) for (const i of tree) expect(i.label).toBe(labels.get(i.key))
  })
})

describe('period schemas', () => {
  it('TC-U-2601 values are decimal strings of at most 4 places', () => {
    const at = (value: unknown) => issuesOf(input.safeParse({ ...base, values: { totalRevenue: value } }))
    expect(at(23769000000)).toEqual([{ path: 'values.totalRevenue', message: MESSAGES.decimalString }])
    expect(at('1.23456')).toEqual([{ path: 'values.totalRevenue', message: MESSAGES.financialValueFormat }])
    expect(at('1e5')).toEqual([{ path: 'values.totalRevenue', message: MESSAGES.financialValueFormat }])
    expect(at('1'.repeat(25))).toEqual([{ path: 'values.totalRevenue', message: MESSAGES.financialValueFormat }])
    expect(at('-2551000000')).toEqual([])
    expect(at('9'.repeat(24) + '.9999')).toEqual([])
    expect(input.parse({ ...base, values: { totalRevenue: '-2551000000.5000', b: '-0' } }).values).toEqual({
      totalRevenue: '-2551000000.5',
      b: '0',
    })
    expect(issuesOf(input.safeParse({ ...base, values: { 'Bad-Key': '1' } }))).toEqual([
      { path: 'values.Bad-Key', message: MESSAGES.financialKeyFormat },
    ])
  })

  it('TC-U-2602 TTM and dated periods', () => {
    const run = (v: object) => issuesOf(input.safeParse({ ...base, periodEnd: undefined, ...v }))
    expect(run({ ttm: true })).toEqual([])
    expect(run({ ttm: true, periodEnd: '2025-11-30' })).toEqual([{ path: 'periodEnd', message: MESSAGES.financialTtmNoEnd }])
    expect(run({ ttm: false })).toEqual([{ path: 'periodEnd', message: MESSAGES.required }])
    expect(run({ periodEnd: '2026-12-12' })).toEqual([{ path: 'periodEnd', message: MESSAGES.thesisDateFuture }])
    expect(run({ periodEnd: '1899-12-31' })).toEqual([{ path: 'periodEnd', message: MESSAGES.financialPeriodEndMin }])
    expect(run({ periodEnd: '2025-02-30' })).toEqual([{ path: 'periodEnd', message: MESSAGES.thesisDateFormat }])
    expect(run({ periodEnd: TODAY })).toEqual([])
    expect(run({ periodEnd: '1900-01-01' })).toEqual([])
  })

  it('TC-U-2602 the input is strict and normalises its optional fields', () => {
    expect(issuesOf(input.safeParse({ ...base, extra: 1 }))).toEqual([{ path: 'extra', message: MESSAGES.unknownField }])
    const out = input.parse({
      ...base,
      ttm: true,
      periodEnd: null,
      currency: 'USD',
      fiscalLabel: ' FY25 ',
      sourceNote: 'https://finance.yahoo.com/quote/ADBE/financials/',
      retrievedAt: '2026-12-11T01:24:32.289Z',
    })
    expect(out).toEqual({
      statement: 'income',
      frequency: 'annual',
      ttm: true,
      periodEnd: null,
      currency: 'USD',
      fiscalLabel: 'FY25',
      sourceNote: 'https://finance.yahoo.com/quote/ADBE/financials/',
      retrievedAt: '2026-12-11T01:24:32.289Z',
      values: {},
    })
    expect(input.parse(base)).toMatchObject({ fiscalLabel: null, sourceNote: null, retrievedAt: null })
    expect(input.parse(base)).not.toHaveProperty('currency')
    const bad = issuesOf(
      input.safeParse({
        ...base,
        statement: 'equity',
        currency: 'EUR',
        fiscalLabel: 'x'.repeat(21),
        sourceNote: '',
        retrievedAt: '2026-12-11',
      }),
    ).map((i) => i.path)
    expect(bad).toEqual(['statement', 'currency', 'fiscalLabel', 'sourceNote', 'retrievedAt'])
  })

  it('TC-U-2602 the patch keeps, sets and clears', () => {
    expect(patch.parse({})).toEqual({})
    expect(patch.parse({ fiscalLabel: null, values: { totalRevenue: '1.50', costOfRevenue: null } })).toEqual({
      fiscalLabel: null,
      values: { totalRevenue: '1.5', costOfRevenue: null },
    })
    expect(issuesOf(patch.safeParse({ values: { a: 1 } })).map((i) => i.path)).toEqual(['values.a'])
    expect(issuesOf(patch.safeParse({ ttm: true }))).toEqual([{ path: 'ttm', message: MESSAGES.unknownField }])
    expect(issuesOf(patch.safeParse({ periodEnd: '2027-01-01' }))).toEqual([
      { path: 'periodEnd', message: MESSAGES.thesisDateFuture },
    ])
  })

  it('TC-U-2602 ISO instants', () => {
    expect(isIsoInstant('2026-12-11T01:24:32.289Z')).toBe(true)
    expect(isIsoInstant('2026-12-11T08:24+07:00')).toBe(true)
    expect(isIsoInstant('2026-02-30T01:00:00Z')).toBe(false)
    expect(isIsoInstant('yesterday')).toBe(false)
  })
})

describe('margins', () => {
  it('TC-U-2603 ADBE margins', () => {
    expect(
      marginsOf({
        totalRevenue: '23769000000',
        grossProfit: '21218000000',
        totalOperatingProfitLoss: '8706000000',
        netIncomeAvailableToCommonStockholders: '7130000000',
      }),
    ).toEqual({ gross: '89.3', operating: '36.6', net: '30.0' })
  })

  it('TC-U-2604 fallback keys and undefined margins', () => {
    expect(marginsOf({ totalRevenue: '100', operatingIncome: '50', netIncome: '20' })).toEqual({
      gross: null,
      operating: '50.0',
      net: '20.0',
    })
    expect(marginsOf({ totalRevenue: '100', netIncomeCommonStockholders: '10', netIncome: '20' }).net).toBe('10.0')
    expect(marginsOf({ totalRevenue: '0', grossProfit: '1', operatingIncome: '1', netIncome: '1' })).toEqual({
      gross: null,
      operating: null,
      net: null,
    })
    expect(marginsOf({ totalRevenue: '-5', grossProfit: '1' }).gross).toBeNull()
    expect(marginsOf({ grossProfit: '1' }).gross).toBeNull()
    expect(marginsOf({ totalRevenue: '3', netIncome: '-2', grossProfit: '-0.0015' })).toMatchObject({
      net: '-66.7',
      gross: '-0.1',
    })
    expect(marginsOf({ totalRevenue: '1000', grossProfit: '-0.0001' }).gross).toBe('0.0')
  })
})

describe('manual wins', () => {
  it('TC-U-2605 merges by source', () => {
    const stored = { a: { value: '1', source: 'manual' as const }, b: { value: '2', source: 'provider' as const } }
    const incoming = { a: '9', b: '9', c: '9' }
    expect(mergeValues(stored, incoming, 'provider')).toEqual({
      a: { value: '1', source: 'manual' },
      b: { value: '9', source: 'provider' },
      c: { value: '9', source: 'provider' },
    })
    expect(mergeValues(stored, incoming, 'manual')).toEqual({
      a: { value: '9', source: 'manual' },
      b: { value: '9', source: 'manual' },
      c: { value: '9', source: 'manual' },
    })
    expect(stored.a.value).toBe('1')
  })
})

describe('scale', () => {
  it('TC-U-2606 scales by kind, exactly', () => {
    const scales = { default: 1000, shares: 1000 }
    expect(scaleValue('8909380.86', 'money', scales)).toBe('8909380860')
    expect(scaleValue('406750', 'shares', scales)).toBe('406750000')
    expect(scaleValue('17.92', 'perShare', scales)).toBe('17.92')
    expect(scaleValue('0.22', 'ratio', scales)).toBe('0.22')
    expect(scaleValue('0.00001', 'money', scales)).toBeNull()
    expect(scaleValue('-2791000', 'money', scales)).toBe('-2791000000')
    expect(scaleValue('1.5', 'money', { default: 1, shares: 1 })).toBe('1.5')
    expect(scaleValue('9'.repeat(22), 'money', scales)).toBeNull()
    expect(scaleValue('abc', 'money', scales)).toBeNull()
  })

  it('TC-U-2606 signed decimals and canonical text', () => {
    expect(parseSignedDecimal('-1.25', 4)).toBe(-12500n)
    expect(parseSignedDecimal('1.', 4)).toBeNull()
    expect(parseSignedDecimal('-1.23456', 4)).toBeNull()
    expect(canonicalValue('23769000000.0000')).toBe('23769000000')
    expect(canonicalValue('0.1000')).toBe('0.1')
    expect(canonicalValue('-0.0000')).toBe('0')
    expect(canonicalValue('junk')).toBe('junk')
  })
})

describe('tree merge', () => {
  const flat = (...pairs: [string, string | null][]): TreeItem[] =>
    pairs.map(([key, parent]) => ({ key, label: key.toUpperCase(), parent }))

  it('TC-U-2607 merges file trees into the stored tree', () => {
    const stored = [
      { id: 'id-a', key: 'a', label: 'old a', parent: null, kind: 'money' as const },
      { id: 'id-b', key: 'b', label: 'B', parent: null, kind: 'money' as const },
      { id: 'id-x', key: 'x', label: 'X', parent: null, kind: 'money' as const },
    ]
    const result = mergeTree(stored, [flat(['a', null], ['c', null], ['b', null]), flat(['a', null], ['c', null], ['d', null], ['b', null])])
    if (!result.ok) throw new Error('expected ok')
    expect(result.items.map((i) => i.key)).toEqual(['a', 'c', 'd', 'b', 'x'])
    expect(result.items.map((i) => i.position)).toEqual([0, 1, 2, 3, 4])
    expect(result.added).toEqual(['c', 'd'])
    expect(result.items.find((i) => i.key === 'a')).toMatchObject({ id: 'id-a', label: 'A', isNew: false })
    expect(result.items.find((i) => i.key === 'b')).toMatchObject({ id: 'id-b', isNew: false })
    expect(result.items.find((i) => i.key === 'c')).not.toHaveProperty('id')
    expect(result.items.find((i) => i.key === 'c')?.isNew).toBe(true)
  })

  it('TC-U-2607 nesting, the annual place wins, new keys first under their parent', () => {
    const stored = [
      { key: 'p', label: 'P', parent: null },
      { key: 'old', label: 'Old', parent: 'p' },
    ]
    const annual = flat(['p', null], ['p1', 'p'], ['q', null], ['dilutedEPS', 'q'])
    const quarterly = flat(['p', null], ['p0', 'p'], ['q', null], ['p1', 'q'], ['onlyQ', 'q'])
    const result = mergeTree(stored, [annual, quarterly])
    if (!result.ok) throw new Error('expected ok')
    expect(result.items.map((i) => `${i.parent ?? '-'}>${i.key}@${i.position}`)).toEqual([
      '->p@0',
      'p>p0@0',
      'p>p1@1',
      'p>old@2',
      '->q@1',
      'q>onlyQ@0',
      'q>dilutedEPS@1',
    ])
    expect(result.items.find((i) => i.key === 'dilutedEPS')?.kind).toBe('perShare')
  })

  it('TC-U-2608 refuses a cycle and an unknown parent', () => {
    const stored = [
      { key: 'a', label: 'A', parent: null },
      { key: 'b', label: 'B', parent: 'a' },
    ]
    expect(mergeTree(stored, [flat(['a', 'b'])])).toEqual({ ok: false, error: { code: 'tree_cycle', key: 'a' } })
    expect(mergeTree(stored, [flat(['c', 'nowhere'])])).toEqual({
      ok: false,
      error: { code: 'unknown_parent', key: 'c' },
    })
    expect(mergeTree([], [flat(['a', 'a'])])).toEqual({ ok: false, error: { code: 'tree_cycle', key: 'a' } })
    expect(mergeTree(stored, [])).toMatchObject({ ok: true, added: [] })
  })
})

describe('file tickers', () => {
  it('TC-U-2609 matches a file ticker to the stock', () => {
    expect(fileTickerMatches('adbe', 'ADBE')).toBe(true)
    expect(fileTickerMatches('PTT.BK', 'PTT')).toBe(true)
    expect(fileTickerMatches('BRK-B', 'BRK.B')).toBe(true)
    expect(fileTickerMatches('MSFT', 'ADBE')).toBe(false)
    expect(normaliseFileTicker(' ptt.bk ')).toBe('PTT')
  })
})
