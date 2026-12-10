import { describe, expect, it } from 'vitest'
import { BackupV9 } from './export.ts'
import { EXPORT_ONLY_HEADERS } from './export.ts'
import { CEO_STYLES, ceoYearInput, ceoYearPatch, latestCeoYear } from './ceo.ts'
import { CONCENTRATION_LENSES, groupConcentration, type GroupableStock } from './concentration.ts'
import { applyStockFilters, STOCK_FILTERS, type FilterableStock, type FilterState } from './filters.ts'

const input = ceoYearInput({ currentYear: 2026 })
const patch = ceoYearPatch({ currentYear: 2026 })
const base = { year: 2024, ceoName: 'A', style: 'operator' }
const paths = (r: { error?: { issues: { path: PropertyKey[] }[] } }) => r.error?.issues.map((i) => i.path.join('.'))

describe('ceoYearInput', () => {
  it('TC-U-2400: year bounds 1900..currentYear', () => {
    const ok = (year: number) => input.safeParse({ ...base, year }).success
    expect([1899, 1900, 2026, 2027].map(ok)).toEqual([false, true, true, false])
    expect(paths(input.safeParse({ ...base, year: 2027 }))).toEqual(['year'])
    expect(paths(input.safeParse({ ...base, year: 1899 }))).toEqual(['year'])
    expect(input.safeParse({ ...base, year: 2024.5 }).success).toBe(false)
    expect(input.safeParse({ ...base, year: '2024' }).success).toBe(false)
  })

  it('TC-U-2401: unknown style and unknown key name their path', () => {
    expect(paths(input.safeParse({ ...base, style: 'boss' }))).toEqual(['style'])
    expect(paths(input.safeParse({ ...base, age: 60 }))).toEqual(['age'])
    expect(paths(input.safeParse({ year: 2024, style: 'operator' }))).toEqual(['ceoName'])
    expect(CEO_STYLES).toEqual([
      'founder_led',
      'professional_manager',
      'turnaround',
      'operator',
      'visionary',
      'financial_engineer',
      'other',
    ])
  })

  it('TC-U-2402: text is trimmed, CRLF normalised, lengths count code points, empty note is null', () => {
    const r = input.safeParse({ ...base, note: '  \r\nline\r\ntwo  ' })
    expect(r.success && r.data.note).toBe('line\ntwo')
    expect(input.safeParse({ ...base, note: '' }).data?.note).toBeNull()
    expect(input.safeParse({ ...base, note: null }).data?.note).toBeNull()
    expect(input.safeParse(base).data?.note).toBeUndefined()
    expect(input.safeParse({ ...base, ceoName: '  Jane  ' }).data?.ceoName).toBe('Jane')
    expect(input.safeParse({ ...base, ceoName: '😀'.repeat(100) }).success).toBe(true)
    expect(paths(input.safeParse({ ...base, ceoName: '😀'.repeat(101) }))).toEqual(['ceoName'])
    expect(paths(input.safeParse({ ...base, ceoName: '   ' }))).toEqual(['ceoName'])
    expect(input.safeParse({ ...base, note: '😀'.repeat(1000) }).success).toBe(true)
    expect(paths(input.safeParse({ ...base, note: 'x'.repeat(1001) }))).toEqual(['note'])
    expect(paths(input.safeParse({ ...base, note: 5 }))).toEqual(['note'])
    expect(paths(input.safeParse({ ...base, ceoName: 5 }))).toEqual(['ceoName'])
    expect(paths(input.safeParse({ ...base, year: undefined }))).toEqual(['year'])
  })
})

describe('ceoYearPatch', () => {
  it('TC-U-2400: every field optional, note null clears, bounds and keys still checked', () => {
    expect(patch.safeParse({}).data).toEqual({})
    expect(patch.safeParse({ note: null }).data).toEqual({ note: null })
    expect(patch.safeParse({ year: 2026 }).success).toBe(true)
    expect(paths(patch.safeParse({ year: 2027 }))).toEqual(['year'])
    expect(paths(patch.safeParse({ style: 'boss' }))).toEqual(['style'])
    expect(paths(patch.safeParse({ age: 1 }))).toEqual(['age'])
    expect(paths(patch.safeParse({ ceoName: '' }))).toEqual(['ceoName'])
  })
})

describe('latestCeoYear', () => {
  it('TC-U-2403: the UTC year of now + 14 h', () => {
    expect(latestCeoYear(new Date('2026-12-31T20:00:00Z'))).toBe(2027)
    expect(latestCeoYear(new Date('2026-12-31T09:59:59Z'))).toBe(2026)
    expect(latestCeoYear(new Date('2026-12-31T10:00:00Z'))).toBe(2027)
    expect(latestCeoYear(new Date('2026-06-01T00:00:00Z'))).toBe(2026)
  })
})

const stock = (id: string, ceoStyle: string | null) =>
  ({
    id,
    createdAt: '2026-01-01T00:00:00.000Z',
    market: 'US',
    gicsSector: null,
    setIndustryGroup: null,
    chains: [],
    size: null,
    style: null,
    economicCycle: null,
    lynchType: null,
    lifeCycle: null,
    customers: [],
    revenueTypes: [],
    moat: null,
    themes: [],
    volatility: null,
    indexMembership: [],
    ceoStyle,
    holding: null,
    ticker: id,
    name: id,
    exchange: 'NASDAQ',
    favorite: false,
  }) satisfies GroupableStock & FilterableStock

describe('ceoStyle lens', () => {
  const stocks = [stock('A', 'turnaround'), stock('B', 'turnaround'), stock('C', null)]

  it('TC-U-2404: groups by style with a Not set group, and filters with "Not set"', () => {
    const r = groupConcentration({ stocks, lens: 'ceoStyle', usdThbRate: null, threshold: 40 })
    expect(r.groups.map((g) => [g.key, g.count, g.notSet])).toEqual([
      ['turnaround', 2, false],
      [null, 1, true],
    ])
    const state = (values: (string | null)[]): FilterState => ({
      q: '',
      picks: new Map([['ceoStyle', new Set(values)]]),
    })
    expect(applyStockFilters(stocks, state([null])).map((s) => s.id)).toEqual(['C'])
    expect(applyStockFilters(stocks, state(['turnaround', null])).map((s) => s.id)).toEqual(['A', 'B', 'C'])
    expect(applyStockFilters(stocks, state(['operator']))).toEqual([])
  })

  it('TC-U-2404: the lens is the last single-valued lens and the filter exists with the styles as vocabulary', () => {
    const singles = CONCENTRATION_LENSES.filter((l) => l.kind === 'single').map((l) => l.key)
    expect(singles.at(-1)).toBe('ceoStyle')
    const f = STOCK_FILTERS.find((x) => x.key === 'ceoStyle')
    expect(f?.label).toBe('CEO style')
    expect(f?.vocabulary).toEqual(CEO_STYLES)
    expect(f?.allowNotSet).toBe(true)
  })
})

describe('BackupV9', () => {
  const stamp = '2026-12-10T00:00:00.000Z'
  const id = '0193a0aa-0000-7000-8000-000000000001'
  const row = { id, stockId: id, year: 2024, ceoName: 'A', style: 'operator', note: null, createdAt: stamp, updatedAt: stamp }
  const backup = {
    format: 'investhesis-backup',
    formatVersion: 9,
    exportedAt: stamp,
    chains: [],
    stocks: [],
    lists: [],
    settings: { concentrationThreshold: 40, usdThbRate: null, usdThbRateUpdatedAt: null },
    theses: [],
    outsideCompanies: [],
    relations: [],
    watchPoints: [],
    transactions: [],
    portfolios: [],
    ceoYears: [row],
  }

  it('TC-U-2405: parses, refuses an unknown row key by path, a bad style and version 8; lists ceo_style', () => {
    expect(BackupV9.safeParse(backup).success).toBe(true)
    const extra = BackupV9.safeParse({ ...backup, ceoYears: [{ ...row, bogus: 1 }] })
    expect(paths(extra)).toEqual(['ceoYears.0.bogus'])
    expect(BackupV9.safeParse({ ...backup, ceoYears: [{ ...row, style: 'boss' }] }).success).toBe(false)
    expect(BackupV9.safeParse({ ...backup, formatVersion: 8 }).success).toBe(false)
    expect(BackupV9.safeParse({ ...backup, ceoYears: undefined }).success).toBe(false)
    expect(EXPORT_ONLY_HEADERS).toContain('ceo_style')
  })
})

describe('ceo_style column', () => {
  it('TC-U-2405: exportRow writes the current style, empty when none', async () => {
    const { EXPORT_COLUMNS, exportRow } = await import('./export.ts')
    const at = EXPORT_COLUMNS.indexOf('ceo_style')
    expect(at).toBe(EXPORT_COLUMNS.length - 1)
    expect(exportRow({ ...stock('A', 'turnaround'), listIds: [] } as never, new Map())[at]).toBe('turnaround')
    expect(exportRow({ ...stock('A', null), listIds: [] } as never, new Map())[at]).toBe('')
  })
})
