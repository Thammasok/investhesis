import { describe, expect, it } from 'vitest'
import { makeStock } from '@/test/stock-fixtures'
import { cmpText, combinedPairs, nextCombinedSort, readCombinedView, sortCombined } from './combined-sort'
import type { CombinedRow } from './overview-model'

const row = (ticker: string, o: Partial<CombinedRow> & { name?: string } = {}): CombinedRow => ({
  stock: makeStock({ id: ticker, ticker, name: o.name ?? ticker }),
  currency: 'USD',
  shares: '1.0000',
  averageCost: '10.0000',
  costOwn: '10.00',
  costThb: 100n,
  weight: '10.0',
  lines: [],
  ...o,
})
const order = (rows: CombinedRow[], column: Parameters<typeof sortCombined>[1]['column'], direction: 'asc' | 'desc') =>
  sortCombined(rows, { column, direction }).map((r) => r.stock.ticker)

describe('combined holdings sort', () => {
  it('TC-U-3128 text sorts by code point, whatever the language', () => {
    expect(cmpText('Zed', 'apple')).toBeLessThan(0)
    expect(cmpText('ก', 'a')).toBeGreaterThan(0)
    expect(cmpText('a', 'ab')).toBeLessThan(0)
    expect(cmpText('\u{1F600}', '�')).toBeGreaterThan(0)
    const rows = [row('B', { name: 'beta' }), row('A', { name: 'Zeta' }), row('C', { name: 'ก' })]
    expect(order(rows, 'name', 'asc')).toEqual(['A', 'B', 'C'])
  })

  it('TC-U-3129 own-currency figures sort as USD and THB groups, exact inside each', () => {
    const rows = [
      row('T1', { currency: 'THB', averageCost: '5.0000', costOwn: '5.00' }),
      row('U1', { averageCost: '9.0000', costOwn: '9.00' }),
      row('U2', { averageCost: '1000.0000', costOwn: '1000.00' }),
      row('T2', { currency: 'THB', averageCost: '50.0000', costOwn: '50.00' }),
    ]
    expect(order(rows, 'averageCost', 'asc')).toEqual(['U1', 'U2', 'T1', 'T2'])
    expect(order(rows, 'costOwn', 'desc')).toEqual(['T2', 'T1', 'U2', 'U1'])
  })

  it('TC-U-3130 unknown values last both ways, ties by ticker', () => {
    const rows = [row('B', { costThb: null, weight: null }), row('C'), row('A')]
    expect(order(rows, 'costThb', 'desc')).toEqual(['A', 'C', 'B'])
    expect(order(rows, 'weight', 'asc')).toEqual(['A', 'C', 'B'])
    expect(order([row('B', { shares: '2.0000' }), row('A', { shares: '10.0000' })], 'shares', 'desc')).toEqual(['A', 'B'])
  })

  it('TC-U-3131 the address pairs and the next sort', () => {
    expect(combinedPairs({ column: 'costThb', direction: 'desc' }, 1)).toEqual([])
    expect(combinedPairs({ column: 'costThb', direction: 'asc' }, 2)).toEqual([['dir', 'asc'], ['page', '2']])
    expect(combinedPairs({ column: 'ticker', direction: 'asc' }, 1)).toEqual([['sort', 'ticker']])
    expect(nextCombinedSort({ column: 'costThb', direction: 'desc' }, 'name')).toEqual({ column: 'name', direction: 'asc' })
    expect(nextCombinedSort({ column: 'name', direction: 'asc' }, 'name')).toEqual({ column: 'name', direction: 'desc' })
    expect(readCombinedView(new URLSearchParams('sort=weight')).sort).toEqual({ column: 'weight', direction: 'desc' })
    expect(readCombinedView(new URLSearchParams('sort=Ticker&dir=up&page=0')).notes).toHaveLength(3)
  })
})
