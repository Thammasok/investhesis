import type { PortfolioSummary } from '@investhesis/domain'
import { describe, expect, it } from 'vitest'
import { planView, readView } from '@/features/concentration/concentration-model'
import { makeList, makeStock } from '@/test/stock-fixtures'
import { DEFAULT_SETTINGS } from '@/test/stub-api'
import { readFilters } from './filter-address'
import { activeFilters } from './filter-labels'
import { readScope, scopeName, stocksInScope } from './scope'

const pf = (id: string, name: string): PortfolioSummary => ({
  id,
  name,
  description: null,
  currency: null,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  heldStocks: 0,
  transactions: 0,
  costBasis: { USD: null, THB: null }, cash: { THB: '0.0000', USD: '0.0000' },
})
const A = pf('a', 'Growth')
const B = pf('b', 'Income')
const row = (portfolioId: string, shares: string) => ({ portfolioId, shares, averageCost: '10.0000', costCurrency: 'USD' as const })
const held = makeStock({
  ticker: 'AAA',
  holding: { shares: '15.0000', averageCost: '10.0000', costCurrency: 'USD' },
  portfolios: [row('a', '10.0000'), row('b', '5.0000')],
})
const other = makeStock({ ticker: 'BBB', holding: { shares: '3.0000', averageCost: '10.0000', costCurrency: 'USD' }, portfolios: [row('b', '3.0000')] })
const none = makeStock({ ticker: 'CCC' })

describe('portfolio scope and filter', () => {
  it('TC-U-1960: readScope reads portfolio:<id> and falls back with the existing note for an unknown one', () => {
    const ok = readScope(new URLSearchParams('scope=portfolio:a'), [], [A, B])
    expect(ok).toMatchObject({ scope: 'portfolio:a', portfolio: A, list: null, notes: [] })
    const gone = readScope(new URLSearchParams('scope=portfolio:zzz'), [], [A, B])
    expect(gone).toMatchObject({ scope: 'all', portfolio: null, notes: ['That list no longer exists. Showing all stocks.'] })
    expect(readScope(new URLSearchParams('scope=portfolio:a'), [], []).scope).toBe('all')
  })

  it('TC-U-1961: stocksInScope keeps the stocks held there and swaps holding for that portfolio row', () => {
    const scoped = stocksInScope([held, other, none], 'portfolio:a')
    expect(scoped.map((s) => s.ticker)).toEqual(['AAA'])
    expect(scoped[0]?.holding).toEqual({ shares: '10.0000', averageCost: '10.0000', costCurrency: 'USD' })
    expect(stocksInScope([held, other, none], 'portfolio:b').map((s) => s.holding?.shares)).toEqual(['5.0000', '3.0000'])
    expect(held.holding?.shares).toBe('15.0000')
  })

  it('TC-U-1962: concentration reads the portfolio figures, not the total', () => {
    const view = readView(new URLSearchParams('scope=portfolio:a&measure=value'), [makeList('L1', 'Core')], [A, B])
    expect(view.portfolio).toBe(A)
    const plan = planView({ stocks: [held, other], view, settings: { ...DEFAULT_SETTINGS, usdThbRate: '30' } })
    expect(plan.scopeCount).toBe(1)
    expect(plan.result.totalValue).toBe('3000.00')
    expect(scopeName(view)).toBe('portfolio Growth')
  })

  it('TC-U-1963: the portfolio filter is repeatable, "" is not held in any, an unknown id is dropped with one note', () => {
    const read = readFilters(new URLSearchParams('portfolio=a&portfolio=&portfolio=nope'), { portfolios: [A, B] })
    expect([...(read.state.picks.get('portfolio') ?? [])]).toEqual(['a', null])
    expect(read.notes).toHaveLength(1)
    expect(read.notes[0]).toContain('nope')
  })

  it('TC-U-1964: filter badges are labelled from the loaded portfolios', () => {
    const read = readFilters(new URLSearchParams('portfolio=b&portfolio='), { portfolios: [A, B] })
    const names = new Map([['a', 'Growth'], ['b', 'Income']])
    expect(activeFilters(read.state, undefined, undefined, names).map((f) => f.text)).toEqual(['Portfolio: Income, Not held in any portfolio'])
  })
})
