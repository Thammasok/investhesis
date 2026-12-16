import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { PortfolioSummary } from '@investhesis/domain'
import { makeStock } from '@/test/stock-fixtures'
import type { Stock } from '@/features/stocks/types'
import { cardFigures } from '../portfolios-model'
import { foldSlices } from './fold-slices'
import { overviewOf } from './overview-model'

const portfolio = (id: string, name: string, o: Partial<PortfolioSummary> = {}): PortfolioSummary => ({
  id,
  name,
  description: null,
  currency: null,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  heldStocks: 0,
  transactions: 0,
  costBasis: { USD: null, THB: null },
  cash: { THB: '0.0000', USD: '0.0000' },
  ...o,
})
const pos = (portfolioId: string, shares: string, averageCost: string, costCurrency: 'USD' | 'THB') => ({ portfolioId, shares, averageCost, costCurrency })

const DIME = portfolio('dime', 'Dime', { currency: 'USD', transactions: 4, costBasis: { USD: '5000.00', THB: null }, cash: { THB: '0.0000', USD: '100.0000' } })
const MAIN = portfolio('main', 'Main', { currency: 'USD', transactions: 3, costBasis: { USD: '2990.00', THB: null }, cash: { THB: '10000.0000', USD: '0.0000' } })
const DIME_THB = portfolio('dthb', 'Dime THB', { currency: 'THB', transactions: 1, costBasis: { USD: null, THB: '34500.00' }, cash: { THB: '5500.0000', USD: '0.0000' } })
const OVA = [DIME, MAIN, DIME_THB]
const stocksA = (): Stock[] => [
  makeStock({ ticker: 'AAPL', portfolios: [pos('main', '2.0000', '200.0000', 'USD')] }),
  makeStock({ ticker: 'ADBE', portfolios: [pos('dime', '10.0000', '500.0000', 'USD'), pos('main', '5.0000', '518.0000', 'USD')] }),
  makeStock({ ticker: 'PTT', market: 'TH', currency: 'THB', portfolios: [pos('dthb', '1000.0000', '34.5000', 'THB')] }),
  makeStock({ ticker: 'KO', holding: { shares: null, averageCost: null, costCurrency: 'USD' } }),
]
const baht = (m: bigint | null) => (m === null ? null : (m / 10n ** 14n).toString())

describe('overviewOf', () => {
  it('TC-U-3100 summary figures of OV-A', () => {
    const o = overviewOf({ portfolios: OVA, stocks: stocksA(), rate: '35' })
    expect(o.total).toBe(333150n * 10n ** 14n)
    expect(o.invested).toBe(314150n * 10n ** 14n)
    expect(o.cash).toBe(19000n * 10n ** 14n)
    expect(o.own).toEqual({ usStocks: '7990.00', thaiStocks: '34500.00', usdCash: '100.00', thbCash: '15500.00' })
    expect(o.counts).toEqual({ portfolios: 3, heldStocks: 3, trades: 8 })
    expect(o.heldUnknownCount).toBe(1)
    expect(o.usdLeftOut).toBe(false)
  })

  it('TC-U-3101 split by portfolio agrees with the cards', () => {
    const o = overviewOf({ portfolios: OVA, stocks: stocksA(), rate: '35' })
    expect(o.byPortfolio.map((p) => [p.name, baht(p.invested), baht(p.cash), baht(p.total), p.share])).toEqual([
      ['Dime', '175000', '3500', '178500', '53.6'],
      ['Main', '104650', '10000', '114650', '34.4'],
      ['Dime THB', '34500', '5500', '40000', '12.0'],
    ])
    o.byPortfolio.forEach((p, i) => expect(p.invested).toBe(cardFigures(OVA[i]!, '35').counted * 10n ** 12n))
  })

  it('TC-U-3102 split by currency and market', () => {
    const o = overviewOf({ portfolios: OVA, stocks: stocksA(), rate: '35' })
    expect(o.byCurrency.map((c) => [c.key, baht(c.value), c.share])).toEqual([
      ['usStocks', '279650', '83.9'],
      ['thaiStocks', '34500', '10.4'],
      ['usdCash', '3500', '1.1'],
      ['thbCash', '15500', '4.7'],
    ])
  })

  it('TC-U-3103 combined holdings merge across portfolios', () => {
    const o = overviewOf({ portfolios: OVA, stocks: stocksA(), rate: '35' })
    expect(o.holdings.map((h) => h.stock.ticker)).toEqual(['ADBE', 'PTT', 'AAPL'])
    expect(o.holdings.map((h) => h.weight)).toEqual(['84.6', '11.0', '4.5'])
    const adbe = o.holdings[0]!
    expect(adbe).toMatchObject({ shares: '15.0000', averageCost: '506.0000', costOwn: '7590.00' })
    expect(baht(adbe.costThb)).toBe('265650')
    expect(adbe.lines).toEqual([
      { portfolioId: 'dime', portfolioName: 'Dime', shares: '10.0000', averageCost: '500.0000', cost: '5000.00' },
      { portfolioId: 'main', portfolioName: 'Main', shares: '5.0000', averageCost: '518.0000', cost: '2590.00' },
    ])
    expect(o.holdings[1]!.lines).toHaveLength(1)
    expect(o.holdings[1]!.lines[0]!.portfolioName).toBe('Dime THB')
    expect(o.holdings.some((h) => h.stock.ticker === 'KO')).toBe(false)
  })

  it('TC-U-3104 no saved rate leaves USD out', () => {
    const o = overviewOf({ portfolios: OVA, stocks: stocksA(), rate: null })
    expect(o.usdLeftOut).toBe(true)
    expect([o.invested, o.cash, o.total].map(baht)).toEqual(['34500', '15500', '50000'])
    const by = Object.fromEntries(o.byCurrency.map((c) => [c.key, c]))
    expect(by.usStocks).toMatchObject({ value: null, share: null, own: '7990.00' })
    expect(by.usdCash).toMatchObject({ value: null, share: null, own: '100.00' })
    expect(by.thaiStocks!.share).toBe('69.0')
    expect(by.thbCash!.share).toBe('31.0')
    const h = Object.fromEntries(o.holdings.map((r) => [r.stock.ticker, r]))
    expect(h.ADBE).toMatchObject({ costThb: null, weight: null })
    expect(h.AAPL).toMatchObject({ costThb: null, weight: null })
    expect(h.PTT!.weight).toBe('100.0')
  })

  it('TC-U-3105 average cost rounds half up at 4 places', () => {
    const stocks = [makeStock({ ticker: 'PTT', market: 'TH', currency: 'THB', portfolios: [pos('a', '1.0000', '3.3300', 'THB'), pos('b', '2.0000', '3.3400', 'THB')] })]
    const o = overviewOf({ portfolios: [portfolio('a', 'A'), portfolio('b', 'B')], stocks, rate: null })
    expect(o.holdings[0]).toMatchObject({ shares: '3.0000', costOwn: '10.01', averageCost: '3.3367' })
  })

  it('TC-U-3106 zero and empty', () => {
    const empty = overviewOf({ portfolios: [portfolio('a', 'A'), portfolio('b', 'B')], stocks: [], rate: '35' })
    expect(empty.total).toBe(0n)
    expect(empty.byPortfolio.map((p) => p.share)).toEqual([null, null])
    expect(empty.byCurrency.map((c) => c.share)).toEqual([null, null, null, null])
    expect(empty.holdings).toEqual([])
    const cashOnly = overviewOf({ portfolios: [portfolio('a', 'A', { cash: { THB: '100.0000', USD: '0.0000' } }), portfolio('b', 'B')], stocks: [], rate: '35' })
    expect(cashOnly.total).toBe(100n * 10n ** 14n)
    expect(cashOnly.byPortfolio.map((p) => p.share)).toEqual(['100.0', '0.0'])
    expect(cashOnly.byCurrency.map((c) => c.share)).toEqual(['0.0', '0.0', '0.0', '100.0'])
  })
})

describe('foldSlices', () => {
  it('TC-U-3107 keeps the exact remainder in Other', () => {
    const values = [10n, 9n, 8n, 7n, 6n, 5n, 4n, 3n, 2n, 1n, 1n]
    const w = ['17.9', '16.1', '14.3', '12.5', '10.7', '8.9', '7.1', '5.4', '3.6', '1.8', '1.8']
    const parts = values.map((v, i) => ({ key: `k${String(i).padStart(2, '0')}`, value: v, weight: w[i]!, member: i }))
    const slices = foldSlices(parts, 8)
    expect(slices).toHaveLength(9)
    expect(slices.slice(0, 8).map((s) => s.weight)).toEqual(w.slice(0, 8))
    const other = slices[8]!
    expect(other).toMatchObject({ key: 'other', member: null, weight: '7.1', colorIndex: 0 })
    expect(other.members).toHaveLength(3)
    // the two parts of value 1 order by key
    expect(other.members.slice(1)).toEqual([9, 10])
  })
})

describe('exact math only', () => {
  it('TC-U-3108 the model and the fold use no float arithmetic', () => {
    for (const file of ['overview-model.ts', 'fold-slices.ts']) {
      const code = readFileSync(resolve(process.cwd(), 'src/features/portfolios/overview', file), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/gm, '')
        .replace(/'[^'\n]*'|"[^"\n]*"|`[^`]*`/g, '""')
      expect(code, file).not.toMatch(/Number\(|parseFloat|Math\.|\d\.\d|toFixed/)
    }
  })
})
