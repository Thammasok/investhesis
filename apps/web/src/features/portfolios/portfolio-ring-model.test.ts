import { describe, expect, it } from 'vitest'
import { makeStock } from '@/test/stock-fixtures'
import { holdingRows } from './portfolios-model'
import { ringSlices } from './portfolio-ring-model'

const held = (ticker: string, cost: string, currency: 'USD' | 'THB' = 'THB') =>
  makeStock({ ticker, name: `${ticker} Corp`, market: currency === 'USD' ? 'US' : 'TH', portfolios: [{ portfolioId: 'p', shares: '1.0000', averageCost: cost, costCurrency: currency }] })
const rowsOf = (stocks: ReturnType<typeof held>[], rate: string | null = null) => holdingRows(stocks, 'p', rate)
const tickers = (m: ReturnType<typeof ringSlices>) => m.slices.map((s) => s.ticker)

describe('ringSlices (portfolios v1.2 FR-002, FR-003)', () => {
  it('TC-U-2230 eight or fewer stocks are their own slices, largest first, no Other', () => {
    const model = ringSlices(rowsOf([held('NVDA', '412.0000'), held('AAPL', '220.0000'), held('MSFT', '183.0000'), held('AMD', '185.0000')]))
    expect(tickers(model)).toEqual(['NVDA', 'AAPL', 'AMD', 'MSFT'])
    expect(model.slices.map((s) => s.colorIndex)).toEqual([1, 2, 3, 4])
    expect(model.slices.map((s) => s.weight)).toEqual(['41.2', '22.0', '18.5', '18.3'])
    expect(model.slices.some((s) => s.key === 'other')).toBe(false)
  })

  it('TC-U-2231 more than eight stocks fold the rest into Other with an exact remainder', () => {
    const costs = ['300', '200', '150', '100', '80', '50', '38', '21', '21', '20', '20']
    const model = ringSlices(rowsOf(costs.map((c, i) => held(`S${String.fromCharCode(65 + i)}`, `${c}.0000`))))
    expect(model.slices).toHaveLength(9)
    const other = model.slices.at(-1)!
    expect(other).toMatchObject({ key: 'other', stockId: null, ticker: null, weight: '6.1', colorIndex: 0 })
    expect(other.members).toHaveLength(3)
    expect(other.members.map((m) => m.stock.ticker)).toEqual(['SI', 'SJ', 'SK'])
    const tenthsSum = model.slices.reduce((sum, s) => sum + BigInt(s.weight.replace('.', '')), 0n)
    expect(tenthsSum).toBe(1000n)
    expect(other.value).toBe(model.slices.slice(8).reduce((s, x) => s + x.value, 0n))
  })

  it('TC-U-2232 equal values are ordered by ticker in code-unit order', () => {
    const model = ringSlices(rowsOf([held('abc', '100.0000'), held('ABD', '100.0000')]))
    expect(tickers(model)).toEqual(['ABD', 'abc'])
  })

  it('TC-U-2233 USD stocks without a rate are left out and counted as held', () => {
    const model = ringSlices(rowsOf([held('PTT', '100.0000'), held('AAPL', '50.0000', 'USD')], null))
    expect(tickers(model)).toEqual(['PTT'])
    expect(model.slices[0]!.weight).toBe('100.0')
    expect(model.leftOut.map((s) => s.ticker)).toEqual(['AAPL'])
    expect(model.heldCount).toBe(2)
  })

  it('the total is the exact sum of the known values, and nothing held is an empty model', () => {
    const rows = rowsOf([held('PTT', '100.0000'), held('CPALL', '50.5000')])
    expect(ringSlices(rows).total).toBe(rows.reduce((s, r) => s + (r.value ?? 0n), 0n))
    expect(ringSlices([])).toEqual({ slices: [], leftOut: [], heldCount: 0, total: 0n })
  })

  it('the remainder never goes below zero when the rounded tenths pass 100.0', () => {
    // 9 equal stocks: each 11.1, the first eight show 88.8, Other is 11.2 (not 11.1): the exact remainder.
    const model = ringSlices(rowsOf(Array.from({ length: 9 }, (_, i) => held(`T${i}`, '100.0000'))))
    expect(model.slices.at(-1)!.weight).toBe('11.2')
  })
})
