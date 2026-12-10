import { describe, expect, it } from 'vitest'
import { applyStockFilters, filterOptions, groupConcentration } from './index.ts'
import type { FilterableStock, FilterState, Position, StockChain } from './index.ts'

const chain = (id: string, name: string, order: number, position: Position | null = null): StockChain => ({
  chainId: id,
  name,
  order,
  position,
})
const stock = (ticker: string, chains: StockChain[]): FilterableStock => ({
  id: ticker,
  favorite: false,
  ticker,
  name: ticker,
  exchange: 'NASDAQ',
  createdAt: '2026-01-01T00:00:00.000Z',
  market: 'US',
  gicsSector: null,
  setIndustryGroup: null,
  chains,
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
  ceoStyle: null,
  holding: null,
})
const group = (stocks: FilterableStock[], lens: 'valueChain' | 'valueChainPosition') =>
  groupConcentration({ stocks, lens, usdThbRate: null, threshold: 40 })

describe('value chain lenses (v2.0, by chain id)', () => {
  const a = (p: Position | null = null) => chain('a', 'AI & Semis', 1, p)
  const b = (p: Position | null = null) => chain('b', 'Gaming', 0, p)

  it('TC-U-1360: the valueChain lens counts a stock in each chain, by id', () => {
    const r = group([stock('s1', [a(), b()]), stock('s2', [a()]), stock('s3', [])], 'valueChain')
    expect(r.multiValue).toBe(true)
    expect(r.groups.map((g) => [g.key, g.label, g.count, g.notSet])).toEqual([
      ['a', 'AI & Semis', 2, false],
      ['b', 'Gaming', 1, false],
      [null, 'Not set', 1, true],
    ])
  })

  it('TC-U-1361: the position lens groups by chain and position', () => {
    const r = group([stock('s1', [a('Upstream'), b()]), stock('s2', [a('Upstream')])], 'valueChainPosition')
    expect(r.groups.map((g) => [g.key, g.label, g.count])).toEqual([
      ['a:Upstream', 'AI & Semis › Upstream', 2],
      ['b:', 'Gaming › No position', 1],
    ])
  })

  it('TC-U-1362: filter options follow the chain order and filter by id', () => {
    const stocks = [stock('s1', [a(), b()]), stock('s2', [a()]), stock('s3', [])]
    expect(filterOptions(stocks).valueChain).toEqual([
      { value: 'b', count: 1 },
      { value: 'a', count: 2 },
      { value: null, count: 1 },
    ])
    const state: FilterState = { q: '', picks: new Map([['valueChain', new Set<string | null>(['a'])]]) }
    expect(applyStockFilters(stocks, state).map((s) => s.ticker)).toEqual(['s1', 's2'])
  })

  it('TC-U-1362: position options sort by chain order, then position, with No position last', () => {
    const stocks = [stock('s1', [a('Downstream'), b()]), stock('s2', [a('Upstream')])]
    expect(filterOptions(stocks).valueChainPosition.map((o) => o.value)).toEqual(['b:', 'a:Upstream', 'a:Downstream', null])
  })
})
