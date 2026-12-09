import { describe, expect, it } from 'vitest'
import { makeStock } from '@/test/stock-fixtures'
import { defaultDetailDirection, nextDetailSort, readDetailSort, sortRows, type DetailSortState, type HoldingRow } from './portfolios-model'

const row = (ticker: string, averageCost: string | null, over: Partial<HoldingRow['stock']> = {}): HoldingRow => ({
  stock: makeStock({ ticker, ...over }),
  shares: '1.0000',
  averageCost: averageCost as string,
  currency: 'USD',
  basis: 0n,
  value: 0n,
  weight: null,
})
const costs = (rows: HoldingRow[], sort: DetailSortState) => sortRows(rows, sort).map((r) => r.averageCost)

describe('holdings detail sorts (data-tables FR-021)', () => {
  it('TC-U-2140 average cost sorts exactly with an unknown cost last in both directions', () => {
    const rows = [row('A', '10.0001'), row('B', '10.0000'), row('C', null), row('D', '9.9999')]
    expect(costs(rows, { column: 'averageCost', direction: 'desc' })).toEqual(['10.0001', '10.0000', '9.9999', null])
    expect(costs(rows, { column: 'averageCost', direction: 'asc' })).toEqual(['9.9999', '10.0000', '10.0001', null])
  })

  it('TC-U-2141 name and market start ascending, numbers keep starting descending', () => {
    const first = { column: 'ticker', direction: 'asc' } as const
    expect(nextDetailSort(first, 'name')).toEqual({ column: 'name', direction: 'asc' })
    expect(nextDetailSort(first, 'market')).toEqual({ column: 'market', direction: 'asc' })
    expect(nextDetailSort(first, 'averageCost')).toEqual({ column: 'averageCost', direction: 'desc' })
    expect(defaultDetailDirection('name')).toBe('asc')
    expect(defaultDetailDirection('shares')).toBe('desc')
  })

  it('TC-U-2141 name sorts case-insensitively and market by code, ties by ticker', () => {
    const rows = [row('B', '1.0000', { name: 'zeta', market: 'US' }), row('A', '1.0000', { name: 'Alpha', market: 'TH' }), row('C', '1.0000', { name: 'ALPHA', market: 'US' })]
    expect(sortRows(rows, { column: 'name', direction: 'asc' }).map((r) => r.stock.ticker)).toEqual(['A', 'C', 'B'])
    expect(sortRows(rows, { column: 'market', direction: 'asc' }).map((r) => r.stock.ticker)).toEqual(['A', 'B', 'C'])
    expect(sortRows(rows, { column: 'market', direction: 'desc' }).map((r) => r.stock.ticker)).toEqual(['B', 'C', 'A'])
  })

  it('TC-U-2142 readDetailSort accepts the new keys, with the direction a column starts in', () => {
    expect(readDetailSort(new URLSearchParams('sort=averageCost&dir=asc'))).toEqual({ column: 'averageCost', direction: 'asc' })
    expect(readDetailSort(new URLSearchParams('sort=averageCost'))).toEqual({ column: 'averageCost', direction: 'desc' })
    expect(readDetailSort(new URLSearchParams('sort=name'))).toEqual({ column: 'name', direction: 'asc' })
    expect(readDetailSort(new URLSearchParams('sort=bogus'))).toEqual({ column: 'ticker', direction: 'asc' })
  })
})
