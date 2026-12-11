import { describe, expect, it } from 'vitest'
import { adbeFinancials } from '@/test/financials-fixtures'
import { financialsSearch, formatFigure, marginColumns, readFinancialsView, treeRows } from './financials-model'

describe('financials model', () => {
  it('TC-U-2631: formatFigure shows thousands, two decimals and signs', () => {
    expect(formatFigure('25970000000', 'money')).toBe('25,970,000')
    expect(formatFigure('-2791000000', 'money')).toBe('-2,791,000')
    expect(formatFigure('406750000', 'shares')).toBe('406,750')
    expect(formatFigure('16.7', 'perShare')).toBe('16.70')
    expect(formatFigure('0.22', 'ratio')).toBe('0.22')
    expect(formatFigure('499', 'money')).toBe('0')
    expect(formatFigure('-499', 'money')).toBe('0')
    expect(formatFigure('500', 'money')).toBe('1')
    expect(formatFigure('-500', 'money')).toBe('-1')
  })

  it('TC-U-2632: treeRows shows the collapsed top level, then the children of an expanded row', () => {
    const income = adbeFinancials().statements.income
    const collapsed = treeRows(income.items, income.annual, new Set())
    expect(collapsed.slice(0, 3).map((r) => [r.label, r.depth])).toEqual([
      ['Total Revenue', 0],
      ['Cost of Revenue', 0],
      ['Gross Profit', 0],
    ])
    expect(collapsed.every((r) => r.depth === 0)).toBe(true)
    expect(collapsed[0]).toMatchObject({ hasChildren: true, expanded: false })
    const open = treeRows(income.items, income.annual, new Set(['totalRevenue']))
    expect(open.slice(0, 2).map((r) => [r.label, r.depth])).toEqual([
      ['Total Revenue', 0],
      ['Business Revenue', 1],
    ])
    expect(open[0]?.expanded).toBe(true)
    // An item found only in the quarterly file is not a row of the annual view.
    const all = new Set(income.items.map((i) => i.key))
    expect(treeRows(income.items, income.annual, all).some((r) => r.key === 'otherInvestmentIncome')).toBe(false)
    expect(treeRows(income.items, income.quarterly, all).some((r) => r.key === 'otherInvestmentIncome')).toBe(true)
  })

  it('TC-U-2634: margins of the annual view, TTM first', () => {
    const block = adbeFinancials().statements.income.annual
    expect(block.periods.map((p) => (p.ttm ? 'TTM' : p.periodEnd))).toEqual(['TTM', '2025-11-30', '2024-11-30', '2023-11-30', '2022-11-30'])
    const margins = marginColumns(block)
    expect(margins.gross[0]).toBe('89.3')
    expect(margins.net[2]).toBe('25.9')
  })

  it('reads and writes the view in the address', () => {
    expect(readFinancialsView(new URLSearchParams(''))).toEqual({ statement: 'income', frequency: 'annual', badStatement: null, badFrequency: null })
    expect(readFinancialsView(new URLSearchParams('fin=balance&freq=quarterly'))).toMatchObject({ statement: 'balance', frequency: 'quarterly' })
    expect(readFinancialsView(new URLSearchParams('fin=x&freq=y'))).toEqual({ statement: 'income', frequency: 'annual', badStatement: 'x', badFrequency: 'y' })
    const params = new URLSearchParams('tab=financials&tsort=date')
    expect(financialsSearch(params, { statement: 'balance' })).toBe('tab=financials&tsort=date&fin=balance')
    expect(financialsSearch(new URLSearchParams('fin=balance&freq=quarterly'), { statement: 'income' })).toBe('freq=quarterly')
    expect(financialsSearch(new URLSearchParams('fin=balance&freq=quarterly'), { frequency: 'annual' })).toBe('fin=balance')
  })
})
